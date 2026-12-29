'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness(reduced=false){
 const listeners=()=>({handlers:{},addEventListener(key,fn){this.handlers[key]=fn;},setAttribute(){},value:'street-fox'});
 const button=listeners(),canvas=listeners(),stage={clientWidth:320},vehicle=listeners(),status={};
 const window=listeners();window.devicePixelRatio=1;
 const motion={matches:reduced},frames=new Map();let next=0,rotor,renders=0;
 class Node {
  constructor(){this.position={set(){},y:0};this.rotation={x:0,y:0};this.color={setHex(){}};this.children=[];}
  add(n){this.children.push(n);} traverse(fn){fn(this);for(const n of this.children)n.traverse(fn);}
  removeFromParent(){} lookAt(){} updateProjectionMatrix(){}
 }
 class Group extends Node {constructor(){super();rotor=this;}}
 class Renderer {
  setPixelRatio(){ } getPixelRatio(){return 1;} setSize(w,h){canvas.width=w;canvas.height=h;}
  render(){renders++;} dispose(){}
 }
 const THREE={WebGLRenderer:Renderer,Scene:Node,Group,PerspectiveCamera:Node,HemisphereLight:Node,DirectionalLight:Node,Mesh:Node,CircleGeometry:Node,MeshBasicMaterial:Node};
 const code=fs.readFileSync(require.resolve('../public/garage_3d_preview.js'),'utf8').replace(/^import .*;$/gm,'').replace(/export function/g,'function').replace(/export async function/g,'async function');
 const ctx={THREE,loadNativeGarageCar:()=>new Promise(()=>{}),choose3DQuality:()=> 'low',document:{hidden:false,getElementById:()=>null},window,matchMedia:q=>q==='(prefers-reduced-motion: reduce)'?motion:{matches:true},requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id),console};
 vm.runInNewContext(code+'\nthis.preview=createGarage3DPreview;',ctx);
 ctx.preview({button,canvas,stage,vehicle,status});
 button.handlers.click();
 return {motion,canvas,button,rotation:()=>rotor.rotation.y,renders:()=>renders,frame(now){const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now);},pending:()=>frames.size};
}

test('reduced motion stops automatic studio rotation without disabling rendering or manual control',()=>{
 const h=harness(true); const start=h.rotation();
 h.frame(40);h.frame(80);assert.equal(h.rotation(),start);assert.equal(h.renders(),2);
 let prevented=false;
 h.canvas.handlers.keydown({key:'ArrowLeft',preventDefault(){prevented=true;}});
 assert.equal(h.rotation(),start+.17);assert.equal(prevented,true);
 h.canvas.handlers.pointerdown({clientX:10,pointerId:1});
 h.canvas.handlers.pointermove({clientX:30});
 h.canvas.handlers.pointerup({});
 assert.equal(h.rotation(),start+.17+20*.009);
 const manual=h.rotation();h.frame(120);assert.equal(h.rotation(),manual);
});
test('motion preference is read dynamically; normal rotation and close are unchanged',()=>{
 const h=harness(false);const start=h.rotation();
 h.frame(40);assert.equal(h.rotation(),start+.0035);
 h.motion.matches=true;const stopped=h.rotation();h.frame(80);h.frame(120);assert.equal(h.rotation(),stopped);
 h.motion.matches=false;h.frame(160);assert.equal(h.rotation(),stopped+.0035);
 h.button.handlers.click();assert.equal(h.pending(),0);
});
