'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
globalThis.__TREE_THREE=THREE;
const source=fs.readFileSync(path.join(__dirname,'../public/sofia_streetscape.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__TREE_THREE;')
 .replace(/^import .*;$/gm,'');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('original crown uses bounded deterministic vertex detail and no textures',async()=>{
 const {makeTreeCanopy}=await load();
 const high=makeTreeCanopy('high'),ultra=makeTreeCanopy('ultra'),legacy=new THREE.IcosahedronGeometry(1,1);
 for(const g of [high,ultra]){
  const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color;
  assert.equal(p.count,240);assert.equal(n.count,p.count);assert.equal(c.count,p.count);
  assert.notDeepEqual(p.array,legacy.attributes.position.array);
  const radii=[];
  for(let i=0;i<p.count;i++){
   const radius=Math.hypot(p.getX(i),p.getY(i),p.getZ(i));radii.push(radius);
   assert.ok(radius>=.779&&radius<=1.001);
   assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
   assert.ok([c.getX(i),c.getY(i),c.getZ(i)].every(v=>v>=.70&&v<=1.001));
  }
  assert.ok(Math.max(...radii)-Math.min(...radii)>.08);
  assert.ok(g.boundingSphere.radius<1.02);
 }
 assert.deepEqual(high.attributes.position.array,ultra.attributes.position.array);
 for(const [quality,lowPower,detail] of [['low',false,0],['medium',false,0],['high',true,0],['ultra',true,1]]){
  const g=makeTreeCanopy(quality,lowPower),old=new THREE.IcosahedronGeometry(1,detail);
  assert.equal(g.attributes.color,undefined);
  assert.deepEqual(g.attributes.position.array,old.attributes.position.array);
  assert.deepEqual(g.attributes.normal.array,old.attributes.normal.array);
 }
});
test('OSM tree positions, counts and instance transforms stay intact in all tiers',async()=>{
 const {generateStreetFeatures}=await load();
 const trees=Array.from({length:600},(_,i)=>({id:String(1000+i),position:[i%30*8,Math.floor(i/30)*11]}));
 const tile={cell:'0:0',streetscape:{trees,buildings:[],lamps:[]}};
 const original=JSON.stringify(tile),surface=(x,z)=>3+x*.01+z*.02;
 const runs=[];
 for(const [quality,lowPower,count] of [['low',true,160],['medium',false,400],['high',false,400],['ultra',false,550],['ultra',true,160]]){
  const group=generateStreetFeatures(tile,surface,{quality,lowPower});
  assert.equal(group.children.length,2,'two instanced draws only');
  const [crown,trunk]=group.children;
  assert.equal(crown.count,count);assert.equal(trunk.count,count);
  assert.equal(crown.geometry.attributes.position.count,(!lowPower&&['high','ultra'].includes(quality))||quality==='ultra'?240:60);
  assert.equal(crown.material.vertexColors,!lowPower&&['high','ultra'].includes(quality));
  assert.equal(crown.material.map,null);
  for(let i=0;i<count;i++){
   const m=new THREE.Matrix4();crown.getMatrixAt(i,m);
   const v=new THREE.Vector3().setFromMatrixPosition(m);
   assert.equal(v.x,trees[i].position[0]);assert.equal(v.z,trees[i].position[1]);
   assert.ok(v.y>surface(v.x,v.z));
   trunk.getMatrixAt(i,m);v.setFromMatrixPosition(m);
   assert.equal(v.x,trees[i].position[0]);assert.equal(v.z,trees[i].position[1]);
  }
  runs.push({crown:Array.from(crown.instanceMatrix.array),trunk:Array.from(trunk.instanceMatrix.array)});
  group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
 }
 assert.deepEqual(runs[1],runs[2],'Medium/high instance matrices unchanged');
 assert.deepEqual(runs[3].crown.slice(0,400*16),runs[2].crown);
 assert.deepEqual(runs[0],runs[4],'mobile fallback positions and counts match');
 assert.equal(JSON.stringify(tile),original,'source geodata unchanged');
});
