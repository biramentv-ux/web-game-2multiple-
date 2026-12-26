'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
globalThis.__LAMP_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_streetscape.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__LAMP_THREE;')
 .replace(/^import .*;$/gm,'');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const countTriangles=g=>g.index?g.index.count/3:g.attributes.position.count/3;
function dispose(group){group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}

test('original metal housing is indexed, compact and keeps exact original pole attributes',async()=>{
 const {makeStreetLampPoleGeometry}=await load();
 const legacy=new THREE.CylinderGeometry(.065,.11,1,7);
 for(const [quality,lowPower] of [['low',false],['medium',false],['high',true],['ultra',true]]){
  const g=makeStreetLampPoleGeometry(quality,lowPower);
  assert.deepEqual(g.index.array,legacy.index.array);
  for(const name of Object.keys(legacy.attributes))assert.deepEqual(g.attributes[name].array,legacy.attributes[name].array);
 }
 const detailed=makeStreetLampPoleGeometry('high'),ultra=makeStreetLampPoleGeometry('ultra');
 assert.equal(countTriangles(legacy),28);assert.equal(countTriangles(detailed),56);
 assert.equal(detailed.groups.length,0);assert.ok(detailed.index.array instanceof Uint16Array);
 assert.ok(detailed.boundingBox&&detailed.boundingSphere);
 for(const [name,attr] of Object.entries(legacy.attributes)){
  const a=detailed.attributes[name],b=ultra.attributes[name];
  assert.deepEqual(a.array.slice(0,attr.array.length),attr.array);
  assert.deepEqual(a.array,b.array);assert.notEqual(a.array.buffer,b.array.buffer);
 }
 assert.deepEqual(detailed.index.array.slice(0,legacy.index.count),legacy.index.array);
 const p=detailed.attributes.position;
 for(let i=legacy.attributes.position.count;i<p.count;i++){
  assert.ok(p.getY(i)>=.507-1e-6&&p.getY(i)<=.537+1e-6);
  assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=.25+1e-6);
 }
 assert.equal(detailed.boundingBox.min.y,-.5);assert.ok(detailed.boundingBox.max.y<.538);
 const keep=ultra.attributes.position.array.slice();detailed.dispose();assert.deepEqual(ultra.attributes.position.array,keep);
});

test('mapped lamp counts, anchor matrices, bulb and halo draw budgets stay unchanged',async()=>{
 const {generateStreetFeatures}=await load();
 const lamps=Array.from({length:220},(_,i)=>({id:String(i+2000),position:[i%24*8,Math.floor(i/24)*9]}));
 const tile={cell:'0:0',streetscape:{lamps,trees:[],buildings:[]}};
 const before=JSON.stringify(tile),surface=(x,z)=>3+.01*x+.02*z;
 for(const [quality,lowPower,n,nHalo] of [['low',true,45,0],['medium',false,115,0],['high',false,115,48],['ultra',false,210,96],['ultra',true,45,0]]){
  const group=generateStreetFeatures(tile,surface,{quality,lowPower}),[pole,bulbs,halo]=group.children;
  assert.equal(group.children.length,nHalo?3:2);assert.equal(pole.count,n);assert.equal(bulbs.count,n);
  assert.equal(countTriangles(pole.geometry),nHalo?56:28);assert.equal(countTriangles(bulbs.geometry),80);
  assert.equal(pole.castShadow,false);assert.equal(bulbs.userData.osmStreetLamp,true);
  assert.equal(pole.material.map,null);assert.equal(bulbs.material.map,null);
  assert.equal(group.userData.osmLampSites.length,n);
  if(nHalo){assert.equal(halo.count,nHalo);assert.equal(halo.userData.dyrakLampHalo,true);assert.equal(halo.visible,false);}
  for(let i=0;i<n;i++){
   const m=new THREE.Matrix4(),v=new THREE.Vector3();pole.getMatrixAt(i,m);v.setFromMatrixPosition(m);
   const [x,z]=lamps[i].position,site=group.userData.osmLampSites[i],h=site.y-surface(x,z);
   assert.equal(v.x,x);assert.equal(v.z,z);assert.ok(Math.abs(v.y-(surface(x,z)+h/2))<.001);
   assert.equal(site.id,lamps[i].id);assert.equal(site.x,x);assert.equal(site.z,z);
   bulbs.getMatrixAt(i,m);v.setFromMatrixPosition(m);assert.ok(Math.abs(v.y-site.y)<.001);assert.equal(v.x,x);assert.equal(v.z,z);
   if(halo&&i<nHalo){halo.getMatrixAt(i,m);v.setFromMatrixPosition(m);assert.ok(Math.abs(v.y-site.y)<.001);assert.equal(v.x,x);assert.equal(v.z,z);}
  }
  dispose(group);
 }
 assert.equal(JSON.stringify(tile),before);
});

test('real Plovdiv and Sofia Center cells add only bounded fixture triangles at existing lamp positions',async t=>{
 const maps=require('../src/maps'),{generateStreetFeatures}=await load();
 let found=0;
 for(const [id,n] of [['plovdiv-osm','plovdiv'],['sofia-osm','sofia']]){
  if(!maps.MAPS[id])continue;
  const w=require('../src/osm/'+n+'_world'),spawn=maps.spawnPosition(id,0,'Center');
  let cells=0,lamps=0,extraTriangles=0;
  for(const key of w.tileAround(spawn.x,spawn.z,1)){
   const tile=w.tilePayload(key),entry=tile.streetscape.lamps;if(!entry.length)continue;
   const before=JSON.stringify(entry),[ix,iz]=key.split(':').map(Number),terrain=tile.terrain;
   const height=(x,z)=>{
    const step=512/(terrain.n-1),u=Math.max(0,Math.min(terrain.n-1,(x-ix*512)/step)),v=Math.max(0,Math.min(terrain.n-1,(z-iz*512)/step));
    const i=Math.min(terrain.n-2,Math.floor(u)),j=Math.min(terrain.n-2,Math.floor(v)),tx=u-i,tz=v-j;
    const a=terrain.values[j*terrain.n+i],b=terrain.values[j*terrain.n+i+1],c=terrain.values[(j+1)*terrain.n+i],d=terrain.values[(j+1)*terrain.n+i+1];
    return a*(1-tx)*(1-tz)+b*tx*(1-tz)+c*(1-tx)*tz+d*tx*tz;
   };
   const group=generateStreetFeatures({...tile,streetscape:{trees:[],buildings:[],lamps:entry}},height,{quality:'ultra'});
   const [pole,bulbs,halo]=group.children,selected=entry.slice(0,210).filter(e=>Number.isFinite(height(...e.position)));
   assert.equal(pole.count,selected.length);assert.equal(group.children.length,3);assert.equal(countTriangles(pole.geometry),56);
   assert.equal(bulbs.count,selected.length);assert.equal(halo.count,Math.min(selected.length,96));
   for(let i=0;i<selected.length;i++){
    const m=new THREE.Matrix4(),v=new THREE.Vector3();bulbs.getMatrixAt(i,m);v.setFromMatrixPosition(m);
    assert.ok(Math.abs(v.x-selected[i].position[0])<.001);assert.ok(Math.abs(v.z-selected[i].position[1])<.001);
    assert.equal(group.userData.osmLampSites[i].id,selected[i].id);
   }
   assert.equal(JSON.stringify(entry),before);cells++;lamps+=pole.count;extraTriangles+=(countTriangles(pole.geometry)-28)*pole.count;dispose(group);
  }
  assert.equal(extraTriangles,28*lamps);if(lamps>0)found++;
  t.diagnostic(JSON.stringify({city:n,cells,lamps,extraFixtureTriangles:extraTriangles,extraDrawObjects:0}));
 }
 assert.ok(found>0);
});

test('desktop lamp bulbs index only exact attribute tuples with identical bounds and unchanged low tiers',async()=>{
 const {generateStreetFeatures}=await load();
 const tile={cell:'0:0',streetscape:{lamps:[{id:'17',position:[10,24]}],trees:[],buildings:[]}};
 const old=new THREE.IcosahedronGeometry(.2,1);
 const payload=g=>Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(g.index?.array.byteLength||0);
 old.computeBoundingBox();old.computeBoundingSphere();
 for(const [quality,lowPower,indexed] of [['low',true,false],['medium',false,false],['high',true,false],['ultra',true,false],['high',false,true],['ultra',false,true]]){
  const group=generateStreetFeatures(tile,()=>4,{quality,lowPower}),bulbs=group.children[1],g=bulbs.geometry;
  assert.equal(Boolean(g.index),indexed);assert.equal(countTriangles(g),80);
  for(const [key,original] of Object.entries(old.attributes)){
   const current=g.attributes[key],a=new Uint32Array(original.array.buffer),b=new Uint32Array(current.array.buffer);
   const expanded=Array.from({length:original.count},(_,i)=>Array.from(b.subarray((g.index?.array[i]??i)*original.itemSize,(g.index?.array[i]??i)*original.itemSize+original.itemSize))).flat();
   assert.deepEqual(expanded,Array.from(a),key);
  }
  g.computeBoundingBox();g.computeBoundingSphere();assert.deepEqual(g.boundingBox,old.boundingBox);assert.deepEqual(g.boundingSphere,old.boundingSphere);
  if(indexed){assert.equal(g.attributes.position.count,57);assert.equal(payload(g),2304);assert.ok(payload(g)<payload(old)*.31);}
  else assert.equal(payload(g),payload(old));
  assert.equal(bulbs.material.emissiveIntensity,1.55);
  dispose(group);
 }
 old.dispose();
});
