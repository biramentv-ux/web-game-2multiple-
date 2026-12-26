'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
globalThis.__WALKER_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_pedestrians.js'),'utf8').replace(/^import .*;$/gm,'');
const load=s=>import('data:text/javascript;base64,'+Buffer.from('const THREE=globalThis.__WALKER_THREE;\n'+s).toString('base64'));
const baseline=source.replace("const detailed=['high','ultra'].includes(quality)&&","const detailed=false&&");
const tile={cell:'0:0',streetscape:{footways:Array.from({length:200},(_,i)=>({id:i+':0',kind:'footway',from:[i,100],to:[i,135]}))}};
const name='Original ambient pedestrian backpack';
function compare(a,b){
 assert.deepEqual(a.walkers,b.walkers);
 for(const n of a.group.children){
  const m=b.group.getObjectByName(n.name);
  assert.deepEqual(m.instanceMatrix.array,n.instanceMatrix.array);
 }
}
test('desktop High/Ultra original backpack is one bounded instanced draw, exactly follows existing walker poses',async()=>{
 const [current,old]=await Promise.all([load(source),load(baseline)]);
 for(const [quality,max] of [['high',16],['ultra',28]]){
  const a=old.createPedestrianVisuals(tile,()=>3,{quality});
  const b=current.createPedestrianVisuals(tile,()=>3,{quality});
  const bag=b.group.getObjectByName(name),body=b.group.getObjectByName('Pedestrian ambient visual body');
  assert.equal(b.group.children.length,3);assert.equal(bag.count,max);
  assert.equal(bag.material.map,null);assert.equal(bag.castShadow,false);
  assert.ok(bag.geometry.attributes.position.count/3<=28);
  bag.geometry.computeBoundingBox();
  const bb=bag.geometry.boundingBox;
  assert.ok(bb.min.z>=-.361&&bb.max.z<=-.179&&bb.max.x<=.181);
  for(const time of [0,.15,.4,1,30,65,125]){
   a.update(time,256,256);b.update(time,256,256);
   compare(a,b);assert.deepEqual(bag.instanceMatrix.array,body.instanceMatrix.array);
  }
  a.update(140,2000,2000);b.update(140,2000,2000);
  assert.equal(a.group.visible,false);assert.equal(b.group.visible,false);
 }
});
test('Low, Medium and coarse-pointer High/Ultra preserve original walker meshes and budgets',async()=>{
 const [current,old]=await Promise.all([load(source),load(baseline)]);
 const original=globalThis.matchMedia;
 try{
  for(const [quality,coarse] of [['low',false],['medium',false],['high',true],['ultra',true]]){
   globalThis.matchMedia=()=>({matches:coarse});
   const a=old.createPedestrianVisuals(tile,()=>3,{quality}),b=current.createPedestrianVisuals(tile,()=>3,{quality});
   if(!a){assert.equal(b,null);continue;}
   assert.equal(b.group.children.length,2);
   assert.equal(b.group.getObjectByName(name),undefined);compare(a,b);
  }
 }finally{if(original===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=original;}
});
test('nonfinite heights hide new backpack without adding paths or default-origin visuals',async()=>{
 const {createPedestrianVisuals}=await load(source);
 const out=createPedestrianVisuals(tile,()=>NaN,{quality:'high'});
 const bag=out.group.getObjectByName(name),mat=new THREE.Matrix4(),scale=new THREE.Vector3();
 for(let i=0;i<bag.count;i++){
  bag.getMatrixAt(i,mat);scale.setFromMatrixScale(mat);
  assert.deepEqual(scale.toArray(),[0,0,0]);
 }
});
