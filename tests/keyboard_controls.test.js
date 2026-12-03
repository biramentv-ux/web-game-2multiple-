'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function load(){
 const src=fs.readFileSync(path.join(__dirname,'..','public','keyboard_controls.js'),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
class FakeWindow{
 constructor(){
  this.events=new Map();this.document={visibilityState:'visible',addEventListener:(name,fn)=>this.addEventListener(name,fn)};
 }
 addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,new Set());this.events.get(name).add(fn);}
 removeEventListener(name,fn){this.events.get(name)?.delete(fn);}
 fire(name,code,{target=null,repeat=false,ctrlKey=false,altKey=false,metaKey=false,key=''}={}){
  const ev={code,key,target,repeat,ctrlKey,altKey,metaKey,prevented:false,
   preventDefault(){this.prevented=true;}};
  for(const fn of this.events.get(name)||[])fn(ev);
  return ev;
 }
}
test('physical QWERTY W A S D works with Bulgarian keyboard glyphs and arrow aliases',async()=>{
 const {createKeyboardControls}=await load(),w=new FakeWindow();
 const keyboard=createKeyboardControls({target:w});
 assert.equal(w.fire('keydown','KeyW',{key:'ц'}).prevented,true);
 w.fire('keydown','KeyA',{key:'ф'});
 assert.equal(keyboard.read().throttle,true);
 assert.equal(keyboard.read().left,true);
 w.fire('keydown','Space');
 assert.equal(keyboard.read().brake,true);
 w.fire('keydown','KeyS',{key:'ы'});
 assert.equal(keyboard.read().reverse,true);
 w.fire('keydown','KeyB');
 assert.equal(keyboard.read().handbrake,true);
 w.fire('keyup','KeyW');
 assert.equal(keyboard.read().throttle,false);
 w.fire('keydown','ArrowUp');
 assert.equal(keyboard.read().throttle,true);
 w.fire('keyup','ArrowUp');
 assert.equal(keyboard.read().throttle,false);
 keyboard.dispose();
});
test('simultaneous nitro brake steering and focus, blur and hidden document clear held keys',async()=>{
 const {createKeyboardControls}=await load(),w=new FakeWindow(),keyboard=createKeyboardControls({target:w});
 for(const code of ['KeyW','KeyD','ShiftLeft','KeyE'])w.fire('keydown',code);
 assert.deepEqual(keyboard.read(),{
  throttle:true,reverse:false,brake:false,left:false,right:true,handbrake:false,nitro:true,focus:true
 });
 w.fire('blur');
 assert.equal(keyboard.read().throttle,false);
 w.fire('keydown','KeyS');
 w.document.visibilityState='hidden';w.fire('visibilitychange');
 assert.equal(keyboard.read().reverse,false);
 keyboard.dispose();
});
test('typing fields, Alt/Ctrl browser shortcuts and key repeats cannot accidentally steer',async()=>{
 const {createKeyboardControls}=await load(),w=new FakeWindow();
 let camera=0,help=0,blocked=false;
 const keyboard=createKeyboardControls({target:w,blocked:()=>blocked,
  onCamera:()=>camera++,onHelp:()=>help++});
 const input={tagName:'INPUT'};
 assert.equal(w.fire('keydown','KeyW',{target:input}).prevented,false);
 assert.equal(keyboard.read().throttle,false);
 assert.equal(w.fire('keydown','KeyW',{ctrlKey:true}).prevented,false);
 assert.equal(w.fire('keydown','KeyD',{altKey:true}).prevented,false);
 blocked=true;w.fire('keydown','KeyW');blocked=false;
 assert.equal(keyboard.read().throttle,false);
 w.fire('keydown','KeyC');w.fire('keydown','KeyC',{repeat:true});
 w.fire('keydown','KeyH');
 assert.equal(camera,1);assert.equal(help,1);
 keyboard.dispose();
});
test('remapping persists, swaps conflicts and Escape cancels capturing without leakage',async()=>{
 const {createKeyboardControls}=await load(),w=new FakeWindow(),state=new Map();
 const storage={
  getItem:k=>state.get(k)??null,setItem:(k,v)=>state.set(k,v),
  removeItem:k=>state.delete(k)
 };
 let keyboard=createKeyboardControls({target:w,storage});
 assert.equal(keyboard.captureBinding('throttle'),true);
 w.fire('keydown','KeyI');
 assert.equal(keyboard.bindingsCopy().throttle,'KeyI');
 keyboard.captureBinding('left');w.fire('keydown','KeyI');
 assert.equal(keyboard.bindingsCopy().left,'KeyI');
 assert.equal(keyboard.bindingsCopy().throttle,'KeyA');
 keyboard.captureBinding('right');
 w.fire('keydown','Escape');
 assert.equal(keyboard.bindingsCopy().right,'KeyD');
 keyboard.dispose();
 keyboard=createKeyboardControls({target:w,storage});
 w.fire('keydown','KeyI');
 assert.equal(keyboard.read().left,true);
 keyboard.resetBindings();
 assert.equal(keyboard.bindingsCopy().throttle,'KeyW');
 assert.equal(state.size,0);
 keyboard.dispose();
});
test('invalid saved controls and reserved keys are ignored; arrows remain accessible',async()=>{
 const {createKeyboardControls,validateBindings,validCode,resolveAction,DEFAULT_BINDINGS}=await load();
 assert.deepEqual(validateBindings({left:'PageDown'}),DEFAULT_BINDINGS);
 assert.equal(validCode('MetaLeft'),false);
 assert.equal(validCode('Escape'),false);
 assert.equal(resolveAction('ArrowLeft'),'left');
 assert.equal(resolveAction('KeyW'),'throttle');
});
