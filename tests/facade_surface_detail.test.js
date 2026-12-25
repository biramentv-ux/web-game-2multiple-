'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const THREE=require('three');

const source=fs.readFileSync(path.join(__dirname,'../public/sofia_facade_pbr.js'),'utf8');
globalThis.__facadeTestTHREE=THREE;
const load=(suffix='')=>import('data:text/javascript;base64,'+Buffer.from(source.replace(
 "import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__facadeTestTHREE;')+suffix).toString('base64'));
function digest(texture){return crypto.createHash('sha256').update(texture.image.data).digest('hex');}
test('original high-detail plaster is periodic, deterministic and bounded',async()=>{
 const {sampleFacadeSurface:sample}=await load();
 for(let i=0;i<100;i++){
  const u=(i*17%101)/101,v=(i*29%103)/103,s=sample(u,v);
  assert.deepEqual(s,sample(u,v));
  for(const other of [sample(u+1,v),sample(u,v-1)]){
   for(const k of Object.keys(s))assert.ok(Math.abs(s[k]-other[k])<1e-10,k);
  }
  assert.ok(s.height>=.325&&s.height<=.675);
  assert.ok(s.tone>=211&&s.tone<=259);
  assert.ok(s.roughness>=179&&s.roughness<=231);
 }
 // Edges are C1-like: crossing a seam does not create a shading jump.
 for(let i=0;i<16;i++){
  const v=i/16,eps=1e-6;
  for(const key of ['height','tone','roughness']){
   assert.ok(Math.abs(sample(-eps,v)[key]-sample(eps,v)[key])<.001);
   assert.ok(Math.abs(sample(v,-eps)[key]-sample(v,eps)[key])<.001);
  }
 }
});
test('facade texture reuse preserves tier budget, color spaces and low fallback',async()=>{
 const m=await load();
 const low=m.facadeMaterial('low');
 assert.equal(low.map,null);
 assert.equal(m.facadeTextureCacheSize(),0);
 const medium=m.facadeMaterial('medium');
 // Exact legacy Medium bytes from the previous release, not just resolution.
 assert.equal(digest(medium.map),'9ef06d4e8af638f3097d9d9870cdb6dacb7ba096307a6f9813baf531bac10102');
 assert.equal(digest(medium.normalMap),'83647ff3f3d9d2f5545d97cfa9a1a8299616bffcadda2fcb7492257779d2d87b');
 assert.equal(digest(medium.roughnessMap),'8093e6f4c36b37b8f33b0bdd1d591b32cfe311d59aa58ab4d6385b14fe2d0e2a');
 const high=m.facadeMaterial('high'),ultra=m.facadeMaterial('ultra');
 assert.equal(m.facadeTextureCacheSize(),2);
 for(const name of ['map','normalMap','roughnessMap']){
  assert.equal(high[name],ultra[name]);
  assert.equal(high[name].image.width,256);
  assert.equal(high[name].image.data.byteLength,256*256*4);
  assert.equal(medium[name].image.width,128);
  assert.equal(high[name].wrapS,THREE.RepeatWrapping);
  assert.equal(high[name].wrapT,THREE.RepeatWrapping);
  assert.equal(high[name].generateMipmaps,true);
  assert.equal(high[name].userData.sharedSofiaTexture,true);
 }
 assert.equal(high.map.colorSpace,THREE.SRGBColorSpace);
 assert.equal(high.roughnessMap.colorSpace,THREE.NoColorSpace);
 assert.equal(high.normalMap.colorSpace,THREE.NoColorSpace);
 assert.equal(high.vertexColors,true);
 const regenerated=(await load('\n// fresh instance')).facadeMaterial('high');
 for(const name of ['map','normalMap','roughnessMap'])assert.equal(digest(high[name]),digest(regenerated[name]));
});

test('High/Ultra facade raster preserves every original RGBA byte after CPU optimization',async()=>{
 const m=await load('\n// exact previous main');
 const expected={
  map:'b10b44493b695b9a3b9cd7f770e76d4ea277c65cbe5e062a2a0496ce0f717808',
  normalMap:'d449409444803404e3de1d0b34df6c45a80fad17bc9bfabb50750eeb564d49ff',
  roughnessMap:'503cc26dd0ba0510bf81b62492c0eaaed8681daaac16242effd900f9b0f5941c'
 };
 // Exact prior main 5d2cb439be24272c60ae0d1a34437db0d388a9ab,
 // measured using real THREE.DataTexture arrays before changing the raster.
 for(const quality of ['high','ultra']){
  const material=m.facadeMaterial(quality);
  for(const name of Object.keys(expected))assert.equal(digest(material[name]),expected[name],quality+' '+name);
 }
 assert.equal(m.facadeTextureCacheSize(),1);
});
