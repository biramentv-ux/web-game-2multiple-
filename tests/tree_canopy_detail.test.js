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
  const detailed=!lowPower&&['high','ultra'].includes(quality);
  if(detailed){assert.equal(crown.geometry.index.count,240);assert.equal(crown.geometry.attributes.position.count,57);}
  else{assert.equal(crown.geometry.index,null);assert.equal(crown.geometry.attributes.position.count,quality==='ultra'?240:60);}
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

test('indexed crown preserves every vertex attribute bit-for-bit and tile buffer ownership',async()=>{
 const {makeTreeCanopy,makeIndexedTreeCanopy}=await load();
 const source=makeTreeCanopy('high'),a=makeIndexedTreeCanopy(),b=makeIndexedTreeCanopy();
 assert.notEqual(a,b);assert.equal(a.index.count,240);assert.equal(a.attributes.position.count,57);
 assert.equal(a.index.count/3,source.attributes.position.count/3);
 assert.deepEqual(a.boundingSphere,source.boundingSphere);
 assert.deepEqual(Object.keys(a.attributes),Object.keys(source.attributes));
 function bytes(g){return Object.values(g.attributes).reduce((n,v)=>n+v.array.byteLength,0)+(g.index?.array.byteLength||0);}
 assert.equal(bytes(source),10560);assert.equal(bytes(a),2988);
 assert.notEqual(a.index.array.buffer,b.index.array.buffer);
 for(const [name,attr] of Object.entries(source.attributes)){
  const packed=a.attributes[name],bits=new Uint32Array(attr.array.buffer),comp=new Uint32Array(packed.array.buffer);
  assert.notEqual(packed.array.buffer,b.attributes[name].array.buffer);
  assert.equal(packed.itemSize,attr.itemSize);assert.equal(packed.normalized,attr.normalized);
  for(let i=0;i<a.index.count;i++)for(let j=0;j<attr.itemSize;j++)
   assert.equal(comp[a.index.array[i]*attr.itemSize+j],bits[i*attr.itemSize+j],name);
 }
 const baseline=b.attributes.position.array.slice();a.attributes.position.array[0]=42;a.dispose();
 assert.deepEqual(b.attributes.position.array,baseline);
 const fresh=makeIndexedTreeCanopy();assert.deepEqual(fresh.attributes.position.array,baseline);
 assert.notEqual(fresh.attributes.position.array.buffer,b.attributes.position.array.buffer);
 source.dispose();b.dispose();fresh.dispose();
});
test('real Sofia and Plovdiv Center cells keep every mapped canopy and reduce only vertex/index bytes',async t=>{
 const maps=require('../src/maps'),{generateStreetFeatures}=await load();
 let found=0;
 for(const [id,n,expected] of [['plovdiv-osm','plovdiv',6],['sofia-osm','sofia',9]]){
  if(!maps.MAPS[id])continue;
  const w=require('../src/osm/'+n+'_world'),spawn=maps.spawnPosition(id,0,'Center');
  let cells=0,trees=0,oldBytes=0,newBytes=0;
  for(const key of w.tileAround(spawn.x,spawn.z,1)){
   const tile=w.tilePayload(key),entry=tile.streetscape.trees;
   if(!entry.length)continue;
   const source=JSON.stringify(entry),[ix,iz]=key.split(':').map(Number),terrain=tile.terrain;
   const height=(x,z)=>{
    const step=512/(terrain.n-1),u=Math.max(0,Math.min(terrain.n-1,(x-ix*512)/step)),v=Math.max(0,Math.min(terrain.n-1,(z-iz*512)/step));
    const i=Math.min(terrain.n-2,Math.floor(u)),j=Math.min(terrain.n-2,Math.floor(v)),tx=u-i,tz=v-j;
    const a=terrain.values[j*terrain.n+i],b=terrain.values[j*terrain.n+i+1],c=terrain.values[(j+1)*terrain.n+i],d=terrain.values[(j+1)*terrain.n+i+1];
    return a*(1-tx)*(1-tz)+b*tx*(1-tz)+c*(1-tx)*tz+d*tx*tz;
   };
   const group=generateStreetFeatures({...tile,streetscape:{trees:entry,buildings:[],lamps:[]}},height,{quality:'ultra'});
   const crown=group.children[0],matrix=new THREE.Matrix4(),v=new THREE.Vector3();
   const selected=entry.slice(0,550).filter(e=>Number.isFinite(height(...e.position)));
   assert.equal(crown.count,selected.length);
   for(let i=0;i<selected.length;i++){
    crown.getMatrixAt(i,matrix);v.setFromMatrixPosition(matrix);
    assert.ok(Math.abs(v.x-selected[i].position[0])<.001);
    assert.ok(Math.abs(v.z-selected[i].position[1])<.001);
   }
   assert.equal(crown.geometry.index.count,240);
   assert.equal(JSON.stringify(entry),source);
   trees+=crown.count;cells++;oldBytes+=10560;
   newBytes+=Object.values(crown.geometry.attributes).reduce((n,a)=>n+a.array.byteLength,0)+crown.geometry.index.array.byteLength;
   group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  }
  assert.equal(cells,expected);assert.equal(newBytes,cells*2988);
  assert.ok(trees>0);found++;
  t.diagnostic(JSON.stringify({city:n,cells,trees,originalCanopyBufferBytes:oldBytes,packedCanopyBufferBytes:newBytes,reduction:oldBytes-newBytes}));
 }
 assert.ok(found>0);
});
