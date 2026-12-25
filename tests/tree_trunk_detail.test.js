'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
globalThis.__TRUNK_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_streetscape.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__TRUNK_THREE;')
 .replace(/^import .*;$/gm,'');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const triangles=g=>g.index.count/3;
const dispose=group=>group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});

test('original high-tier root flare has a fixed triangle budget, finite bark shading and independent buffers',async()=>{
 const {makeTreeTrunk}=await load(),legacy=new THREE.CylinderGeometry(.13,.21,1,6);
 for(const [quality,lowPower] of [['low',false],['medium',false],['high',true],['ultra',true]]){
  const g=makeTreeTrunk(quality,lowPower);
  assert.deepEqual(g.index.array,legacy.index.array);
  for(const [name,attr] of Object.entries(legacy.attributes))assert.deepEqual(g.attributes[name].array,attr.array);
  g.dispose();
 }
 const high=makeTreeTrunk('high'),ultra=makeTreeTrunk('ultra');
 assert.equal(triangles(legacy),24);assert.equal(triangles(high),72);
 assert.equal(high.groups.length,0);assert.ok(high.boundingSphere);
 for(const [name,attr] of Object.entries(high.attributes)){
  assert.deepEqual(attr.array,ultra.attributes[name].array);
  assert.notEqual(attr.array.buffer,ultra.attributes[name].array.buffer);
  assert.ok(attr.array.every(Number.isFinite));
 }
 const p=high.attributes.position,c=high.attributes.color;
 assert.equal(p.count,49);assert.equal(c.count,p.count);
 assert.equal(high.boundingBox.min.y,-.5);assert.equal(high.boundingBox.max.y,.5);
 let radius=0;
 for(let i=0;i<p.count;i++){
  radius=Math.max(radius,Math.hypot(p.getX(i),p.getZ(i)));
  assert.ok([c.getX(i),c.getY(i),c.getZ(i)].every(v=>v>=.74&&v<=1));
 }
 assert.ok(radius>.28&&radius<.291);
 legacy.dispose();high.dispose();ultra.dispose();
});

test('all quality tiers retain the two mapped tree draws, unchanged placement, caps and shadow policy',async()=>{
 const {generateStreetFeatures}=await load();
 const trees=Array.from({length:620},(_,i)=>({id:String(i+2000),position:[i%24*8,Math.floor(i/24)*9]}));
 const tile={cell:'0:0',streetscape:{trees,lamps:[],buildings:[]}};
 const before=JSON.stringify(tile),surface=(x,z)=>3+.01*x+.02*z;
 let reference;
 for(const [quality,lowPower,n,detailed] of [['low',true,160,false],['medium',false,400,false],['high',false,400,true],['ultra',false,550,true],['ultra',true,160,false]]){
  const group=generateStreetFeatures(tile,surface,{quality,lowPower}),[crown,trunk]=group.children;
  assert.equal(group.children.length,2);assert.equal(trunk.count,n);assert.equal(crown.count,n);
  assert.equal(triangles(trunk.geometry),detailed?72:24);
  assert.equal(trunk.castShadow,false);assert.equal(trunk.material.map,null);assert.equal(trunk.material.vertexColors,detailed);
  assert.equal(crown.castShadow,detailed);
  const matrices=Array.from(trunk.instanceMatrix.array);
  if(reference)assert.deepEqual(matrices.slice(0,160*16),reference);else reference=matrices;
  for(let i=0;i<n;i++){
   const m=new THREE.Matrix4(),v=new THREE.Vector3(),s=new THREE.Vector3(),q=new THREE.Quaternion();
   trunk.getMatrixAt(i,m);m.decompose(v,q,s);
   const [x,z]=trees[i].position;
   assert.equal(v.x,x);assert.equal(v.z,z);assert.ok(Math.abs(v.y-s.y/2-surface(x,z))<.001);
  }
  dispose(group);
 }
 assert.equal(JSON.stringify(tile),before);
});
