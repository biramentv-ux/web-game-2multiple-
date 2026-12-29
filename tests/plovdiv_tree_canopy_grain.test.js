'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const THREE=require('three'),pack=require('../src/osm/plovdiv_streetscape');
const manifest=require('../data/osm/plovdiv/streetscape_manifest.json');
globalThis.__CANOPY_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_streetscape.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__CANOPY_THREE;')
 .replace(/^import .*;$/gm,'');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const dispose=g=>g.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});
const fixture={cell:'0:0',streetscape:{trees:[{id:'100',position:[25,30]}],buildings:[],lamps:[]}};
const name='OSM-mapped tree crowns / visual approximations';
function sameMesh(a,b){
 assert.equal(a.name,b.name);assert.equal(a.count,b.count);assert.equal(a.castShadow,b.castShadow);assert.equal(a.receiveShadow,b.receiveShadow);
 assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array);assert.deepEqual(a.geometry.index?.array,b.geometry.index?.array);
 assert.deepEqual(Object.keys(a.geometry.attributes),Object.keys(b.geometry.attributes));
 for(const [key,attr] of Object.entries(a.geometry.attributes))assert.deepEqual(attr.array,b.geometry.attributes[key].array);
 assert.deepEqual(a.geometry.boundingSphere,b.geometry.boundingSphere);assert.deepEqual(a.geometry.boundingBox,b.geometry.boundingBox);
 assert.equal(a.material.color.getHex(),b.material.color.getHex());assert.equal(a.material.roughness,b.material.roughness);assert.equal(a.material.vertexColors,b.material.vertexColors);
 if(a.instanceColor)assert.deepEqual(a.instanceColor.array,b.instanceColor.array);
}
test('original canopy grain is shared only on Plovdiv desktop High/Ultra; no new geometry, requests, or per-tree maps',async()=>{
 const {generateStreetFeatures}=await load();let shared=null;
 for(const [quality,lowPower] of [['low',false],['medium',false],['high',true],['ultra',true],['high',false],['ultra',false]]){
  const a=generateStreetFeatures(fixture,()=>0,{quality,lowPower,city:'plovdiv'}),b=generateStreetFeatures(fixture,()=>0,{quality,lowPower,city:'sofia'});
  assert.equal(a.children.length,2);assert.equal(b.children.length,2);
  for(let i=0;i<2;i++)sameMesh(a.children[i],b.children[i]);
  const crown=a.getObjectByName(name),map=crown.material.map;
  assert.equal(b.getObjectByName(name).material.map,null);assert.equal(b.children[1].material.map,null);if(map)assert.notEqual(a.children[1].material.map,map);
  if(!lowPower&&['high','ultra'].includes(quality)){assert.ok(map?.isDataTexture);if(shared)assert.equal(map,shared);else shared=map;}
  else assert.equal(map,null);
  dispose(a);dispose(b);
 }
 assert.equal(shared.image.width,128);assert.equal(shared.image.height,128);assert.equal(shared.image.data.length,65536);
 assert.equal(shared.wrapS,THREE.RepeatWrapping);assert.equal(shared.wrapT,THREE.RepeatWrapping);
 assert.equal(shared.colorSpace,THREE.NoColorSpace);assert.equal(shared.generateMipmaps,true);assert.equal(shared.minFilter,THREE.LinearMipmapLinearFilter);
 assert.equal(shared.userData.sharedSofiaTexture,true);
 const tones=new Set(),d=shared.image.data;
 let dx=0,dy=0;
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  const i=4*(128*y+x),nextX=4*(128*y+(x+1)%128),nextY=4*(128*((y+1)%128)+x);
  assert.ok(d[i]>=195&&d[i]<=255);assert.equal(d[i],d[i+1]);assert.equal(d[i],d[i+2]);assert.equal(d[i+3],255);tones.add(d[i]);dx+=Math.abs(d[i]-d[nextX]);dy+=Math.abs(d[i]-d[nextY]);
 }
 assert.ok(tones.size>=20);assert.ok(dx>0&&dy>0&&dx/dy>.4&&dx/dy<2.5,'foliage grain varies across both UV axes');
});
test('all source-pinned Plovdiv tree cells preserve every accepted tree transform and geometry across profiles',async t=>{
 const {generateStreetFeatures}=await load();let shared=null;const results=[];
 for(const [quality,lowPower] of [['low',false],['medium',false],['high',true],['ultra',true],['high',false],['ultra',false]]){
  let cells=0,trees=0,triangles=0;
  for(const entry of manifest.tiles.filter(t=>t.trees>0)){
   const src=pack.tile(entry.id,{roadSourceSha:manifest.sourceSha256,roadGraphSha:manifest.roadGraphSha256});
   assert.equal(src.trees.length,entry.trees);assert.ok(src.trees.every(n=>/^\d+$/.test(n.id)&&n.position.every(Number.isFinite)));
   const tile={cell:entry.id,streetscape:{trees:src.trees,lamps:[],buildings:[]}},original=JSON.stringify(tile),surface=(x,z)=>3+.001*x+.002*z;
   const a=generateStreetFeatures(tile,surface,{quality,lowPower,city:'plovdiv'}),b=generateStreetFeatures(tile,surface,{quality,lowPower,city:'sofia'});
   assert.equal(JSON.stringify(tile),original);assert.equal(a.children.length,b.children.length);assert.equal(a.children.length,2);
   for(let i=0;i<2;i++)sameMesh(a.children[i],b.children[i]);
   const crown=a.getObjectByName(name),map=crown.material.map;
   if(!lowPower&&['high','ultra'].includes(quality)){assert.ok(map?.isDataTexture);if(shared)assert.equal(map,shared);else shared=map;}
   else assert.equal(map,null);
   cells++;trees+=crown.count;triangles+=crown.count*(crown.geometry.index?.count||crown.geometry.attributes.position.count)/3;
   dispose(a);dispose(b);
  }
  assert.equal(cells,60);assert.ok(trees>1000&&trees<=manifest.stats.trees);results.push({quality,lowPower,cells,trees,triangles});
 }
 t.diagnostic(JSON.stringify(results));
});
