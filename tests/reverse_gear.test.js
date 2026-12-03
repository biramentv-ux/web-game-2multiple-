'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {safeInput,makePlayer,stepPlayer}=require('../src/race');
const {MAPS}=require('../src/maps');
async function load(src){
 const contents=fs.readFileSync(path.join(__dirname,'..','public',src),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(contents).toString('base64'));
}
const frames=(player,input,n,map)=>{
 player.input=safeInput(input);
 for(let i=0;i<n;i++)stepPlayer(player,1/60,map);
 return player.speed;
};
test('explicit requested QWERTY layout: W forward S reverse A left D right Space brake',async()=>{
 const {DEFAULT_BINDINGS,resolveAction,createKeyboardControls}=await load('keyboard_controls.js');
 assert.deepEqual({
  W:resolveAction('KeyW'),S:resolveAction('KeyS'),
  A:resolveAction('KeyA'),D:resolveAction('KeyD'),
  Space:resolveAction('Space'),B:resolveAction('KeyB')
 },{W:'throttle',S:'reverse',A:'left',D:'right',Space:'brake',B:'handbrake'});
 assert.equal(DEFAULT_BINDINGS.reverse,'KeyS');
 assert.equal(resolveAction('ArrowDown'),'reverse');
 const fake={
  events:{},addEventListener(n,fn){this.events[n]=fn;},
  removeEventListener(n){delete this.events[n];},
  document:{addEventListener(){}}
 };
 const keyboard=createKeyboardControls({target:fake});
 for(const code of ['KeyS','KeyA'])fake.events.keydown({
  code,repeat:false,altKey:false,metaKey:false,ctrlKey:false,
  target:null,preventDefault(){}
 });
 assert.equal(keyboard.read().reverse,true);
 assert.equal(keyboard.read().left,true);
 assert.equal(keyboard.read().brake,false);
 keyboard.dispose();
});
test('mobile R button is present, release-safe and steers simultaneously',async()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','public','index.html'),'utf8');
 assert.match(html,/class="touch-button reverse-gear-control" data-control="reverse"/);
 const {mergeDrivingInput}=await load('touch_controls.js');
 let packet=mergeDrivingInput({touch:{reverse:true,steer:-.75}});
 assert.equal(packet.reverse,true);assert.equal(packet.steer,-.75);
 assert.equal(packet.throttle,0);assert.equal(packet.brake,0);
 packet=mergeDrivingInput({touch:{reverse:true,brake:true}});
 assert.equal(packet.reverse,false);assert.equal(packet.brake,1);
 packet=mergeDrivingInput({keys:{reverse:true,throttle:true}});
 assert.equal(packet.reverse,false);assert.equal(packet.throttle,0);
 packet=mergeDrivingInput({touch:{reverse:false}});
 assert.equal(packet.reverse,false);
});
test('server sanitizer accepts only Boolean true reverse, never treats brake as reverse',()=>{
 assert.equal(safeInput({reverse:true}).reverse,true);
 for(const fake of ['true',1,-1,{},null])
  assert.equal(safeInput({reverse:fake}).reverse,false);
 assert.equal(safeInput({brake:1}).reverse,false);
});
test('arcade engine safely drives backwards, brakes to zero, then drives forwards',()=>{
 const map=MAPS['neon-harbor'];
 const p=makePlayer('reverse-arcade','Reverse',0,map.id);
 const stalled=frames(p,{throttle:1,brake:1},15,map);
 assert.ok(stalled>=-.001,'Space + W at rest never engages reverse: '+stalled);
 const backwards=frames(p,{reverse:true,steer:.1},100,map);
 assert.ok(backwards<-1,'arcade car moves backwards: '+backwards);
 assert.equal(p.gear,-1);
 let stopped=frames(p,{brake:1},100,map);
 assert.ok(Math.abs(stopped)<.2,'Space stops car, no reverse from brake: '+stopped);
 assert.notEqual(p.gear,-1);
 const forwards=frames(p,{throttle:1},85,map);
 assert.ok(forwards>1,'W moves forwards: '+forwards);
 const prev=forwards;
 const afterOne=frames(p,{reverse:true},1,map);
 assert.ok(afterOne>=-.02,'reverse must not instantly flip from forward motion');
 assert.ok(afterOne<prev,'reverse request decelerates');
 const afterReverse=frames(p,{reverse:true},240,map);
 assert.ok(afterReverse<-.5,'arcade eventually goes backwards');
});
test('Sofia 6DoF server physics supports reverse and Space stops without flip',()=>{
 const map=MAPS['sofia-osm'];
 const p=makePlayer('reverse-sofia','Reverse',0,map.id);
 let backwards=frames(p,{reverse:true,steer:0},120,map);
 assert.ok(backwards<-.5,'Sofia 6DoF reverse: '+backwards);
 assert.equal(p.gear,-1);
 let halted=frames(p,{brake:1},105,map);
 assert.ok(Math.abs(halted)<.3,'Space brakes Sofia car: '+halted);
 assert.ok(halted>=-.3,'Space does not silently select reverse');
 const forwards=frames(p,{throttle:1},100,map);
 assert.ok(forwards>.3,'W forward after reverse: '+forwards);
 const switchFrame=frames(p,{reverse:true},1,map);
 assert.ok(switchFrame>=-.1,'Sofia cannot instantaneously change sign');
});
