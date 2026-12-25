'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
const source=fs.readFileSync(require.resolve('../public/sofia_materials.js'),'utf8');
let sequence=0;
async function load(){
 const code=source.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__surfaceTestThree;')
  .replace("import {sharedRoadMicroTextures} from '/road_microdetail.js';",'const sharedRoadMicroTextures=()=>null;');
 return import('data:text/javascript;base64,'+Buffer.from(code+'\n// '+sequence++).toString('base64'));
}
function canvasFactory(){
 const canvases=[];
 const doc={createElement(type){
  assert.equal(type,'canvas');
  const ops=[];const ctx={fillStyle:'',strokeStyle:'',lineWidth:1,
   createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
   putImageData(d,x,y){this.pixels=new Uint8ClampedArray(d.data);ops.push(['putImageData',x,y]);},
   fillRect(...p){ops.push(['fillRect',this.fillStyle,...p]);},
   beginPath(){ops.push(['beginPath']);},moveTo(...p){ops.push(['moveTo',...p]);},lineTo(...p){ops.push(['lineTo',...p]);},
   stroke(){ops.push(['stroke',this.strokeStyle,this.lineWidth]);}
  };
  const canvas={width:0,height:0,ctx,ops,getContext(){return ctx;}};
  canvases.push(canvas);return canvas;
 }};
 return {doc,canvases};
}
// Frozen pre-optimization raster from bfe7ac8d. Execute in the same JS engine
// rather than requiring identical Math.sin rounding across different engines.
function makeRng(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
}
function clamp(v){return Math.max(0,Math.min(255,Math.round(v)));}
function referenceCanvas(type,quality,document){
 const low=quality==='low';
 const size=low?128:type==='grass'?256:
   quality==='ultra'?1024:quality==='high'?512:256;
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return null;
 const rng=makeRng(type==='asphalt'?712341:type==='pavement'?179321:327614);
 const ground=type==='asphalt'?[58,61,65]:type==='pavement'?[122,123,117]:[70,91,67];
 ctx.fillStyle=`rgb(${ground.join(',')})`;
 ctx.fillRect(0,0,size,size);
 // Base grain uses deterministic one-pixel aggregate and subtle large stains.
 const noise=ctx.createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4;
  const patch=Math.sin(x/17+y/23)*4 + Math.sin(x/43-y/37)*7;
  const raw=(rng()-.5)*(type==='asphalt'?33:42)+patch;
  const mark=type==='grass' ? (Math.sin(x*.15)*Math.cos(y*.11)*10):0;
  noise.data[i]=clamp(ground[0]+raw+mark);
  noise.data[i+1]=clamp(ground[1]+raw*.91+mark*.8);
  noise.data[i+2]=clamp(ground[2]+raw*.8);
  noise.data[i+3]=255;
 }
 ctx.putImageData(noise,0,0);
 if(type==='asphalt'){
  ctx.strokeStyle='rgba(12,18,24,.10)';ctx.lineWidth=1;
  for(let i=0;i<4;i++){
   let x=rng()*size,y=rng()*size;
   ctx.beginPath();ctx.moveTo(x,y);
   for(let j=0;j<4;j++){x+=4+rng()*18;y+=(rng()-.5)*8;ctx.lineTo(x,y);}
   ctx.stroke();
  }
 }else if(type==='pavement'){
  ctx.strokeStyle='rgba(28,30,30,.19)';ctx.lineWidth=1;
  for(let i=0;i<=size;i+=32){
   ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.stroke();
   for(let j=(i/32)%2?0:16;j<size;j+=32){
    ctx.beginPath();ctx.moveTo(j,i);ctx.lineTo(j,i+32);ctx.stroke();
   }
  }
 }else{
  for(let i=0;i<(low?160:440);i++){
   const x=rng()*size,y=rng()*size;
   ctx.fillStyle=rng()>.55?'rgba(152,145,86,.18)':'rgba(24,62,28,.26)';
   ctx.fillRect(x,y,1+rng()*5,1+rng()*3);
  }
 }
 return canvas;
}
function sameCanvas(actual,reference){
 assert.equal(actual.width,reference.width);assert.equal(actual.height,reference.height);
 assert.deepEqual(actual.ctx.pixels,reference.ctx.pixels,'all pre-overlay RGBA bytes');
 assert.deepEqual(actual.ops,reference.ops,'same ordered overlay operations including coordinates, alpha, color and stroke');
}
test('all 12 original raster configurations preserve image bytes and overlay calls',async()=>{
 const original=globalThis.document;const captured=canvasFactory();globalThis.document=captured.doc;globalThis.__surfaceTestThree=THREE;
 try{
  const m=await load(),reference=canvasFactory();
  for(const [type,method] of [['grass','groundMaterial'],['pavement','pavingMaterial'],['asphalt','asphaltMaterial']]){
   for(const quality of ['low','medium','high','ultra']){
    const mat=m[method](quality,{mobile:false}),tex=mat.map;
    sameCanvas(tex.image,referenceCanvas(type,quality,reference.doc));
    assert.equal(tex.anisotropy,quality==='ultra'?8:quality==='high'?4:2);
    assert.equal(tex.wrapS,THREE.RepeatWrapping);assert.equal(tex.wrapT,THREE.RepeatWrapping);
    assert.equal(tex.colorSpace,THREE.SRGBColorSpace);assert.equal(tex.generateMipmaps,true);
    assert.equal(tex.userData.sharedSofiaTexture,true);mat.dispose();
   }
  }
  assert.equal(captured.canvases.length,10,'2 grass, 4 paving, 4 asphalt source canvases');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;delete globalThis.__surfaceTestThree;}
});
test('grass reuses immutable pixels across quality changes but not texture settings',async()=>{
 const original=globalThis.document;const captured=canvasFactory();globalThis.document=captured.doc;globalThis.__surfaceTestThree=THREE;
 try{
  const m=await load();const high=m.groundMaterial('high').map,ultra=m.groundMaterial('ultra').map,medium=m.groundMaterial('medium').map,low=m.groundMaterial('low').map;
  assert.equal(captured.canvases.length,2);
  assert.equal(high.image,ultra.image);assert.equal(high.image,medium.image);assert.notEqual(low.image,high.image);
  assert.notEqual(high,ultra);assert.notEqual(high,medium);assert.notEqual(high.source,ultra.source);
  assert.deepEqual([low,medium,high,ultra].map(t=>t.anisotropy),[2,2,4,8]);
  assert.equal(m.groundMaterial('high').map,high);assert.equal(m.groundMaterial('ultra').map,ultra);
  assert.equal(m.pavingMaterial('ultra',{mobile:true}).map,m.pavingMaterial('medium').map);
  assert.equal(m.asphaltMaterial('high',{mobile:true}).map,m.asphaltMaterial('medium').map);
  assert.equal(captured.canvases.length,4,'mobile fallback preserves effective medium cache');
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original;delete globalThis.__surfaceTestThree;}
});
