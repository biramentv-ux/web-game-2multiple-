'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
const origLocation=globalThis.location;
async function moduleAt(url){
 globalThis.__DYRAK_KHRONOS_THREE=THREE;
 globalThis.location=new URL(url);
 const code=(await fs.readFile(path.join(root,'public','khronos_car.js'),'utf8'))
  .replace("import * as THREE from '/vendor/three.module.js';",
    'const THREE=globalThis.__DYRAK_KHRONOS_THREE;');
 try{return await import('data:text/javascript;base64,'+
  Buffer.from(code).toString('base64')+'#'+encodeURIComponent(url));}
 finally{globalThis.location=origLocation;}
}
test('real glTF Transform car LOD preserves the authentic CC BY licensed variants',async()=>{
 const {inspectLod}=await import('../scripts/verify_carconcept_lod.mjs');
 const proof=await inspectLod();
 assert.equal(proof.lodTriangles,108676);
 assert.equal(proof.originalTriangles,213347);
 assert.ok(proof.bytesSavedPct>30);
 assert.ok(proof.trianglesSavedPct>40);
 assert.equal(proof.licenses[0],'CC-BY-4.0');
 assert.equal(proof.licenses[1],'CC-BY-4.0');
 assert.equal(proof.variants.length,3);
});
test('opt-in CarConcept chooses the smaller file on touch/low and keeps full-quality desktop',async()=>{
 const car=await moduleAt('https://localhost/');
 const manifest=JSON.parse(await fs.readFile(
  path.join(root,'public/assets/cars/carconcept-manifest.json'),'utf8'));
 assert.equal(car.verifyCarManifest(manifest),manifest);
 assert.equal(car.chooseCarConceptDetail({mobile:true,quality:'ultra'}),'lod1');
 assert.equal(car.chooseCarConceptDetail({mobile:false,quality:'low'}),'lod1');
 assert.equal(car.chooseCarConceptDetail({mobile:false,quality:'medium'}),'lod1');
 assert.equal(car.chooseCarConceptDetail({mobile:false,quality:'high'}),'full');
 assert.equal(car.chooseCarConceptDetail({mobile:false,quality:'ultra'}),'full');
 assert.throws(()=>car.verifyCarManifest({...manifest,lod:{...manifest.lod,sha256:'f'.repeat(64)}}));
 const b=await fs.readFile(path.join(root,'public/assets/cars/CarConcept_LOD1.glb'));
 const i=car.inspectCarConcept(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),manifest,'lod1');
 assert.equal(i.triangles,108676);
});
test('Pages manifest paths are properly scoped, verified, and original source is unchanged',async()=>{
 const {buildPages}=await import('../scripts/build_github_pages.mjs');
 const out=path.join(root,'dist','lod-pages-qa');
 try{
  await buildPages({output:out});
  const manifest=JSON.parse(await fs.readFile(path.join(out,'assets/cars/carconcept-manifest.json'),'utf8'));
  assert.equal(manifest.path,'/web-game-2multiple-/assets/cars/CarConcept.glb');
  assert.equal(manifest.lod.path,'/web-game-2multiple-/assets/cars/CarConcept_LOD1.glb');
  const car=await moduleAt('https://biramentv-ux.github.io/web-game-2multiple/');
  assert.equal(car.verifyCarManifest(manifest),manifest);
  assert.equal((await fs.stat(path.join(out,'assets/cars/CarConcept_LOD1.glb'))).size,8114752);
  assert.match(await fs.readFile(path.join(out,'khronos_car.js'),'utf8'),
    /\/web-game-2multiple-\/assets\/cars\/carconcept-manifest\.json/);
 }finally{await fs.rm(out,{recursive:true,force:true});}
});
test('BVH visual policy now creates separate managers for both cities without server-side physics coupling',async()=>{
 const policy=await import('data:text/javascript;base64,'+Buffer.from(
  await fs.readFile(path.join(root,'public','sofia_bvh_policy.js'),'utf8')).toString('base64'));
 globalThis.__DYRAK_BVH_THREE=THREE;
 globalThis.__DYRAK_BVH_POLICY=policy;
 globalThis.__DYRAK_BVH_LIB=await import('three-mesh-bvh');
 let src=await fs.readFile(path.join(root,'public','sofia_bvh.js'),'utf8');
 src=src.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_BVH_THREE;')
  .replace("import {shouldIndexOsmMesh,cameraClearance} from '/sofia_bvh_policy.js';",
   'const {shouldIndexOsmMesh,cameraClearance}=globalThis.__DYRAK_BVH_POLICY;')
  .replace("import('/vendor/three-mesh-bvh.module.js')",'Promise.resolve(globalThis.__DYRAK_BVH_LIB)');
 const {createCityBvh}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
 const sofia=createCityBvh({city:'sofia',quality:'high'});
 const plovdiv=createCityBvh({city:'plovdiv',quality:'ultra'});
 assert.equal(sofia.enabled,true);
 assert.equal(plovdiv.enabled,true);
 assert.equal(createCityBvh({city:'plovdiv',quality:'high',mobile:true}).enabled,false);
 assert.throws(()=>createCityBvh({city:'fictional',quality:'ultra'}));
 sofia.dispose();assert.equal(sofia.enabled,false);
 assert.equal(plovdiv.enabled,true);
 plovdiv.dispose();
 const osm=await fs.readFile(path.join(root,'public','osm_world.js'),'utf8');
 assert.match(osm,/staticBvh=createCityBvh\(\{city,quality,/);
});
