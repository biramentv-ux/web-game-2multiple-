'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const vendor=pathToFileURL(path.resolve(__dirname,'../node_modules/three/build/three.module.js')).href;
const source=(name)=>fs.readFileSync(require.resolve('../public/'+name),'utf8');
const data=(s)=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const vortexURL=data(source('vortex_gt.js').replace("'/vendor/three.module.js'",JSON.stringify(vendor)));
const obsidianURL=data(source('obsidian_rs.js').replace("'/vendor/three.module.js'",JSON.stringify(vendor)));
const mockThree=data(`export * from ${JSON.stringify(vendor)};
export const renderers=[];
export class WebGLRenderer{
 constructor({canvas}){if(canvas.lost)throw Error('WebGL context lost on reused canvas');this.canvas=canvas;renderers.push(this);}
 setPixelRatio(n){this.ratio=n;}
 getPixelRatio(){return this.ratio;}
 setSize(w,h){this.canvas.width=w*this.ratio;this.canvas.height=h*this.ratio;}
 render(scene,camera){this.scene=scene;this.camera=camera;}
 dispose(){this.disposed=true;} forceContextLoss(){this.lost=true;this.canvas.lost=true;}
}`);
const nativeURL=data(`import * as THREE from ${JSON.stringify(vendor)};
export const calls=[];
export let pending=null;
export function hold(){let resolve;const promise=new Promise(r=>resolve=r);pending={promise,resolve};return pending;}
export function choose3DQuality({quality,mobile}){return mobile||!['high','ultra'].includes(quality)?'low':quality;}
export async function loadNativeGarageCar(id,options){
 const model=new THREE.Group();model.name='Native '+id;
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());model.add(mesh);
 const call={id,options,model,disposed:0};calls.push(call);
 mesh.geometry.addEventListener('dispose',()=>call.disposed++);
 if(pending){const p=pending;pending=null;await p.promise;}
 return model;
}`);
const reflectionURL=data("export const studios=[];export function createGarageStudioReflections(){const v={setMode(mode){this.mode=mode;},dispose(){this.disposed=true;}};studios.push(v);return v;}");
const previewURL=data(source('garage_3d_preview.js')
 .replace("'/vendor/three.module.js'",JSON.stringify(mockThree))
 .replace("'/garage_3d.js'",JSON.stringify(nativeURL))
 .replace("'/garage_reflections.js'",JSON.stringify(reflectionURL))
 .replace("'/vortex_gt.js'",JSON.stringify(vortexURL))
 .replace("'/obsidian_rs.js'",JSON.stringify(obsidianURL)));
class Control{
 constructor(value=''){this.value=value;this.events=new Map();this.attrs={};this.hidden=false;this.disabled=false;this.clientWidth=480;this.width=480;this.height=260;}
 addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(fn);}
 fire(name,args={}){for(const fn of this.events.get(name)||[])fn(args);}
 setAttribute(n,v){this.attrs[n]=v;}
 focus(){this.focused=true;}scrollIntoView(){this.scrolled=true;}
}
const settle=async(predicate)=>{
 for(let i=0;i<80;i++){if(predicate())return;await new Promise(r=>setImmediate(r));}
 assert.ok(predicate(),'async model selection did not settle');
};
test('studio previews the same first-party Vortex model only by explicit click; live LOD and native fallback are isolated',async()=>{
 const real=await import(vendor),mock=await import(mockThree),native=await import(nativeURL),reflections=await import(reflectionURL),m=await import(previewURL),factory=await import(vortexURL);
 const button=new Control(),canvas=new Control(),stage=new Control(),vehicle=new Control('street-fox'),status=new Control(),nightButton=new Control(),visualStyle=new Control('procedural'),visualPreviewButton=new Control(),graphics=new Control('ultra');
 stage.hidden=true;let mobile=false,lastFrame;const restore={document:global.document,window:global.window,matchMedia:global.matchMedia,requestAnimationFrame:global.requestAnimationFrame,cancelAnimationFrame:global.cancelAnimationFrame};
 global.document={hidden:false};global.window=new Control();global.window.devicePixelRatio=1;
 global.matchMedia=()=>({matches:mobile});global.requestAnimationFrame=(fn)=>{lastFrame=fn;return 1;};global.cancelAnimationFrame=()=>{};
 const count=(root)=>{let n=0;root.traverse(o=>{if(o.isMesh)n+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});return n;};
 try{
  const viewer=m.createGarage3DPreview({button,canvas,stage,vehicle,status,nightButton,visualStyle,visualPreviewButton,graphics});
  assert.equal(visualPreviewButton.disabled,true);assert.equal(mock.renderers.length,0);
  visualStyle.value='dyrak-vortex-gt';visualStyle.fire('change');
  assert.equal(visualPreviewButton.disabled,false);assert.equal(mock.renderers.length,0);assert.equal(native.calls.length,0);
  visualPreviewButton.fire('click');
  await settle(()=>status.textContent?.includes('VORTEX GT · ULTRA'));
  assert.equal(mock.renderers.length,1);assert.equal(canvas.focused,true);assert.equal(stage.scrolled,true);assert.equal(stage.hidden,false);
  assert.equal(button.attrs['aria-pressed'],'true');assert.equal(native.calls.length,0);assert.equal(visualStyle.value,'dyrak-vortex-gt');assert.equal(vehicle.value,'street-fox');
  lastFrame(100);
  const scene=mock.renderers[0].scene;
  let v=scene.getObjectByName('DYRAK Vortex GT / original cosmetic');
  assert.ok(v);assert.equal(count(v),count(factory.createVortexGT({quality:'ultra'})));assert.equal(count(v),2836);
  assert.ok(Math.abs(new real.Box3().setFromObject(v).min.y-.12)<1e-5);
  assert.doesNotMatch(status.textContent,/SHA-256|GLB/);
  const rotor=v.parent,angle=rotor.rotation.y;let prevented=false;
  canvas.fire('keydown',{key:'ArrowLeft',preventDefault(){prevented=true;}});
  assert.ok(rotor.rotation.y>angle&&prevented);
  nightButton.fire('click');assert.equal(nightButton.attrs['aria-pressed'],'true');assert.equal(reflections.studios[0].mode,'night');
  let disposed=0;v.traverse(o=>{if(o.isMesh)o.geometry.addEventListener('dispose',()=>disposed++);});
  graphics.value='high';graphics.fire('change');await settle(()=>status.textContent.includes('VORTEX GT · HIGH'));
  v=scene.getObjectByName('DYRAK Vortex GT / original cosmetic');assert.equal(count(v),2056);assert.ok(disposed>0);
  mobile=true;graphics.value='ultra';graphics.fire('change');await settle(()=>status.textContent.includes('VORTEX GT · LOW'));
  v=scene.getObjectByName('DYRAK Vortex GT / original cosmetic');assert.equal(count(v),1288);
  vehicle.value='iron-v8';vehicle.fire('change');assert.ok(status.textContent.includes('VORTEX GT'));assert.equal(native.calls.length,0);
  visualStyle.value='procedural';visualStyle.fire('change');await settle(()=>status.textContent.includes('IRON-V8'));
  assert.equal(visualPreviewButton.disabled,true);assert.equal(scene.getObjectByName('DYRAK Vortex GT / original cosmetic'),undefined);
  assert.equal(native.calls[0].id,'iron-v8');assert.equal(native.calls[0].options.mobile,true);assert.match(status.textContent,/SHA-256 проверен/);
  // Race between a pending career GLB and a new explicit original style.
  const slow=native.hold();vehicle.value='aero-r';vehicle.fire('change');
  visualStyle.value='dyrak-vortex-gt';visualStyle.fire('change');await settle(()=>status.textContent.includes('VORTEX GT'));
  slow.resolve();await settle(()=>native.calls.at(-1).disposed===1);
  assert.ok(scene.getObjectByName('DYRAK Vortex GT / original cosmetic'));assert.equal(scene.getObjectByName('Native aero-r'),undefined);
  viewer.dispose();assert.equal(stage.hidden,true);assert.equal(button.attrs['aria-pressed'],'false');assert.equal(mock.renderers[0].disposed,true);
  assert.equal(reflections.studios[0].disposed,true);assert.equal(scene.getObjectByName('DYRAK Vortex GT / original cosmetic'),undefined);
  // Physical RTX QA reproduced a lost context on reopen after forceContextLoss().
  // A second renderer must be able to reuse the canvas after resource cleanup.
  assert.equal(!!canvas.lost,false);
  visualPreviewButton.fire('click');await settle(()=>status.textContent.includes('VORTEX GT · LOW'));
  assert.equal(mock.renderers.length,2);assert.equal(stage.hidden,false);assert.equal(mock.renderers[1].canvas,canvas);
  lastFrame(200);
  assert.ok(mock.renderers[1].scene.getObjectByName('DYRAK Vortex GT / original cosmetic'));
  viewer.dispose();assert.equal(mock.renderers[1].disposed,true);assert.equal(!!canvas.lost,false);
  // A second original model shares the canvas, then swaps back to Vortex in-place.
  visualStyle.value='dyrak-obsidian-rs';visualStyle.fire('change');
  assert.equal(visualPreviewButton.disabled,false);assert.match(visualPreviewButton.textContent,/OBSIDIAN RS/);
  assert.equal(mock.renderers.length,2);visualPreviewButton.fire('click');
  await settle(()=>status.textContent.includes('OBSIDIAN RS · LOW'));lastFrame(300);
  assert.equal(mock.renderers.length,3);const newScene=mock.renderers[2].scene;
  const obsidian=newScene.getObjectByName('DYRAK Obsidian RS / original cosmetic');assert.ok(obsidian);
  assert.ok(Math.abs(new real.Box3().setFromObject(obsidian).min.y-.12)<1e-5);
  assert.equal(count(obsidian),count((await import(obsidianURL)).createObsidianRS({quality:'ultra',mobile:true})));
  let obsidianDisposals=0;obsidian.traverse(o=>{if(o.isMesh)o.geometry.addEventListener('dispose',()=>obsidianDisposals++);});
  visualStyle.value='dyrak-vortex-gt';visualStyle.fire('change');await settle(()=>status.textContent.includes('VORTEX GT · LOW'));
  assert.equal(mock.renderers.length,3);assert.ok(obsidianDisposals>0);assert.equal(newScene.getObjectByName(obsidian.name),undefined);
  viewer.dispose();assert.equal(mock.renderers[2].disposed,true);assert.equal(!!canvas.lost,false);
  // Career GLB also reopens on the same studio canvas.
  visualStyle.value='procedural';visualStyle.fire('change');button.fire('click');
  await settle(()=>status.textContent.includes('AERO-R'));
  assert.equal(mock.renderers.length,4);assert.equal(mock.renderers[3].canvas,canvas);
  viewer.dispose();assert.equal(mock.renderers[3].disposed,true);assert.equal(!!canvas.lost,false);

 }finally{Object.assign(global,restore);}
});
test('Visual Lab preview control is keyboard-accessible and references the existing studio, not a second canvas',()=>{
 const html=source('index.html'),css=source('styles.css'),sw=source('sw.js');
 assert.match(html,/id="vortex-studio-preview" aria-controls="garage-3d-stage" disabled/);
 assert.equal((html.match(/id="garage-3d-canvas"/g)||[]).length,1);
 assert.match(css,/#vortex-studio-preview:focus-visible/);
 assert.match(sw,/'\/vortex_gt\.js'/);
 assert.match(sw,/'\/obsidian_rs\.js'/);
 assert.match(sw,/v0\.65\.0-independent-racing-plovdiv-overlay-packing/);
});
