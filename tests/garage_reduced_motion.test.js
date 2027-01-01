'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness(reduced=false,{dpr=1,width=320}={}){
 const listeners=()=>({handlers:{},addEventListener(key,fn){this.handlers[key]=fn;},setAttribute(){},value:'street-fox'});
 const button=listeners(),canvas=listeners(),stage={clientWidth:width},vehicle=listeners(),status={};
 canvas.width=300;canvas.height=150;
 const window=listeners();window.devicePixelRatio=dpr;
 const motion={matches:reduced},frames=new Map();let next=0,rotor,renders=0,resizes=0,projections=0;
 class Node {
  constructor(){this.position={set(){},y:0};this.rotation={x:0,y:0};this.color={setHex(){}};this.children=[];}
  add(n){this.children.push(n);} traverse(fn){fn(this);for(const n of this.children)n.traverse(fn);}
  removeFromParent(){} lookAt(){} updateProjectionMatrix(){projections++;}
 }
 class Group extends Node {constructor(){super();rotor=this;}}
 class Renderer {
  constructor(){this.width=canvas.width;this.height=canvas.height;}
  // Three 0.180.0 setPixelRatio also sets the initial backing size; count only loop resizes.
  setPixelRatio(value){this.dpr=value;this.setSize(this.width,this.height);resizes--;} getPixelRatio(){return this.dpr;}
  setSize(w,h){resizes++;this.width=w;this.height=h;canvas.width=Math.floor(w*this.dpr);canvas.height=Math.floor(h*this.dpr);}
  render(){renders++;} dispose(){}
 }
 const THREE={WebGLRenderer:Renderer,Scene:Node,Group,PerspectiveCamera:Node,HemisphereLight:Node,DirectionalLight:Node,Mesh:Node,CircleGeometry:Node,MeshBasicMaterial:Node};
 const code=fs.readFileSync(require.resolve('../public/garage_3d_preview.js'),'utf8').replace(/^import .*;$/gm,'').replace(/export function/g,'function').replace(/export async function/g,'async function');
 const ctx={THREE,loadNativeGarageCar:()=>new Promise(()=>{}),choose3DQuality:()=> 'low',document:{hidden:false,getElementById:()=>null},window,matchMedia:q=>q==='(prefers-reduced-motion: reduce)'?motion:{matches:true},requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id),console};
 vm.runInNewContext(code+'\nthis.preview=createGarage3DPreview;',ctx);
 ctx.preview({button,canvas,stage,vehicle,status});
 button.handlers.click();
 return {motion,canvas,stage,button,resizes:()=>resizes,projections:()=>projections,rotation:()=>rotor.rotation.y,renders:()=>renders,frame(now){const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now);},pending:()=>frames.size};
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


test('fractional DPR backing-size rounding converges on stable odd stage width',()=>{
 const h=harness(false,{dpr:1.5,width:321});
 h.frame(40);h.frame(80);h.frame(120);
 assert.equal(h.canvas.width,481);assert.equal(h.canvas.height,270);
 assert.equal(h.renders(),3);assert.equal(h.resizes(),1);assert.equal(h.projections(),1);
 h.stage.clientWidth=323;
 h.frame(160);h.frame(200);h.frame(240);
 assert.equal(h.canvas.width,484);assert.equal(h.renders(),6);
 assert.equal(h.resizes(),2);assert.equal(h.projections(),2);
 h.button.handlers.click();assert.equal(h.pending(),0);
 h.button.handlers.click();h.frame(280);h.frame(320);
 assert.equal(h.renders(),8);assert.equal(h.pending(),1);
 assert.equal(h.resizes(),3);assert.equal(h.projections(),3);
 h.button.handlers.click();assert.equal(h.pending(),0);
});
test('integer DPR resizes only on actual stage-size changes',()=>{
 const h=harness(true,{dpr:1,width:321});
 h.frame(40);h.frame(80);h.frame(120);
 assert.equal(h.resizes(),1);assert.equal(h.projections(),1);
 h.stage.clientWidth=322;h.frame(160);h.frame(200);
 assert.equal(h.resizes(),2);assert.equal(h.projections(),2);
 assert.equal(h.renders(),5);
});
