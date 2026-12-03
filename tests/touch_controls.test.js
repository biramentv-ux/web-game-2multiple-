'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function load(){
 const src=fs.readFileSync(path.join(__dirname,'..','public','touch_controls.js'),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
class Target{
 constructor(name){this.dataset={control:name};this.events=new Map();this.classes=new Set();
  this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n)};
  this.style={setProperty:(name,value)=>this.cssValue=value};
 }
 addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(fn);}
 setAttribute(name,value){this[name]=value;}
 setPointerCapture(){}
 getBoundingClientRect(){return {left:20,top:0,width:140,height:140};}
 emit(name,id,x=90){
  const event={pointerId:id,clientX:x,preventDefault:()=>{this.prevented=true}};
  for(const fn of this.events.get(name)||[])fn(event);
 }
}
test('phone: independent fingers steer while accelerating and braking, releasing one never cancels the other',async()=>{
 const {createTouchControls,mergeDrivingInput}=await load();
 const wheel=new Target(),gas=new Target('throttle'),brake=new Target('brake'),
   drift=new Target('handbrake');
 const input=createTouchControls({wheel,buttons:[gas,brake,drift]});
 wheel.emit('pointerdown',1,131);
 gas.emit('pointerdown',2);
 let state=input.read();
 assert.ok(state.steer>.5);
 assert.equal(state.throttle,true);
 assert.equal(mergeDrivingInput({touch:state}).throttle,1);
 gas.emit('pointerup',100); // wrong pointer must NOT cancel gas
 assert.equal(input.read().throttle,true);
 brake.emit('pointerdown',3);
 assert.equal(input.read().brake,true);
 wheel.emit('pointermove',1,49);
 assert.ok(input.read().steer<0);
 wheel.emit('pointerup',1);
 assert.equal(input.read().steer,0);
 assert.equal(input.read().throttle,true);
 gas.emit('pointercancel',2);
 assert.equal(input.read().throttle,false);
 assert.equal(input.read().brake,true);
 input.reset();
 assert.equal(input.read().brake,false);
 assert.equal(brake.classes.has('active'),false);
});
test('input merge respects analog gamepad values, keeps keyboard and touch independent',async()=>{
 const {mergeDrivingInput}=await load();
 assert.deepEqual(mergeDrivingInput(),{steer:0,throttle:0,brake:0,reverse:false,nitro:false,handbrake:false,focus:false});
 const pad={throttle:.34,brake:.6,steer:.25,focus:true};
 let s=mergeDrivingInput({pad});
 assert.equal(s.throttle,.34);assert.equal(s.brake,.6);assert.equal(s.steer,.25);
 assert.equal(s.focus,true);
 s=mergeDrivingInput({keys:{left:true,throttle:true},touch:{steer:.8,brake:true}});
 assert.equal(s.steer,.8);assert.equal(s.throttle,1);assert.equal(s.brake,1);
 s=mergeDrivingInput({touch:{left:true,throttle:true},tiltEnabled:true,tiltSteer:.6});
 assert.equal(s.steer,-1);
 s=mergeDrivingInput({tiltEnabled:true,tiltSteer:-.75});
 assert.equal(s.steer,-.75);
});
