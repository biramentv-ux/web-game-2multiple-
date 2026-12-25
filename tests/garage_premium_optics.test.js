'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
const read=p=>fs.readFile(path.join(root,p),'utf8');

test('premium modeled ultra headlamp optics, windshield parts and red tail lenses',async()=>{
 const {NodeIO}=await import('@gltf-transform/core');
 const manifest=JSON.parse(await read('public/assets/vehicles3d/manifest.json'));
 for(const id of ['street-fox','iron-v8','aero-r']){
  const entry=manifest.vehicles[id].lods.ultra;
  assert.ok(entry.triangles>25000&&entry.triangles<90000);
  assert.ok(entry.bytes<12*1024*1024);
  const bytes=await fs.readFile(path.join(root,'public/assets/vehicles3d',id+'-ultra.glb'));
  const doc=await new NodeIO().readBinary(new Uint8Array(bytes));
  const names=new Set(doc.getRoot().listNodes().map(x=>x.getName()));
  for(const name of ['ProjectorLensLeft','ProjectorLensRight',
    'ProjectorBezelLeft','ProjectorBezelRight','WiperBladeLeft','WiperBladeRight',
    'WindshieldPillarLeft','WindshieldPillarRight','BrakeCoolingDuctLeft',
    'TailLensFacetLeft0','TailLensFacetRight2'])
    assert.ok(names.has(name),id+': missing modeled component '+name);
  assert.ok(doc.getRoot().listMaterials().some(m=>m.getName()==='DYRAK_LaminatedGlass'));
  assert.ok(doc.getRoot().listTextures().length===4);
 }
});

test('studio day/night mode adjusts existing three lights without allocating new ones',async()=>{
 let source=await read('public/garage_reflections.js');
 source=source.replace("import * as THREE from '/vendor/three.module.js';",
   'const THREE=globalThis.__DYRAK_STUDIO_LIGHT_TEST;');
 globalThis.__DYRAK_STUDIO_LIGHT_TEST=THREE;
 const {createGarageStudioReflections}=await import(
  'data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const scene=new THREE.Scene();
 const studio=createGarageStudioReflections(scene);
 const lights=scene.children.filter(x=>x.isSpotLight);
 assert.equal(lights.length,3);
 const dayIntensities=lights.map(x=>x.intensity);
 assert.deepEqual(dayIntensities,[55,44,28]);
 assert.equal(studio.setMode('night'),'night');
 assert.equal(scene.children.filter(x=>x.isSpotLight).length,3);
 assert.ok(lights.every((x,i)=>x.intensity<dayIntensities[i]));
 assert.equal(studio.setMode('day'),'day');
 assert.deepEqual(lights.map(x=>x.intensity),dayIntensities);
 assert.throws(()=>studio.setMode('extreme'),/Unknown/);
 studio.dispose();
 assert.equal(scene.children.filter(x=>x.isSpotLight).length,0);
});
test('game retains legal assets, existing PBR and soft contact shadows with new night control',async()=>{
 const [index,preview,skins,sw,loader]=await Promise.all(
  ['public/index.html','public/garage_3d_preview.js','public/polyfork.js',
   'public/sw.js','public/garage_3d.js'].map(read));
 assert.match(index,/id="garage-light-mode"/);
 assert.match(index,/aria-pressed="false"/);
 assert.match(preview,/nightButton\?\.addEventListener\('click'/);
 assert.match(preview,/setStudioLighting\(\)/);
 assert.match(preview,/studioEnv\?\.setMode\(/);
 assert.match(skins,/child\.name==='Soft vehicle contact shadow'/);
 assert.doesNotMatch(loader,/vehicle_physical_finish|vehicle_finish_tuning|garage_showroom/);
 assert.match(sw,/premium-optics-day-night|drive2-interpolation|ccd-replay-calibration|celestial-road-fxaa|four-tier-cinematic|independent-racing/);
 assert.doesNotMatch(sw,/vehicle_physical_finish|garage_showroom|vehicle_finish_tuning/);
});
