'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.join(__dirname,'..');
const {pathToFileURL}=require('node:url');
async function browserModule(pathname){
 const text=await fs.readFile(path.join(root,'public',pathname),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
}
test('three strictly bounded original 3D LODs, 2K ultra maps and independently sculpted geometry',async()=>{
 const manifest=JSON.parse(await fs.readFile(path.join(root,'public/assets/vehicles3d/manifest.json'),'utf8'));
 const {NodeIO}=await import('@gltf-transform/core');
 for(const id of ['street-fox','iron-v8','aero-r']){
  const lods=manifest.vehicles[id].lods;
  assert.deepEqual(Object.keys(lods).sort(),['high','low','ultra']);
  assert.ok(lods.high.triangles>lods.low.triangles*3,id+' low vs high');
  assert.ok(lods.ultra.triangles>lods.high.triangles*1.6,id+' high vs ultra');
  assert.equal(lods.ultra.textureResolution,2048);
  assert.equal(lods.high.textureResolution,1024);
  assert.equal(lods.low.textureResolution,128);
  assert.equal(lods.ultra.normalResolution,1024);
  assert.equal(lods.high.normalResolution,512);
  assert.equal(lods.low.normalResolution,0);
  assert.ok(lods.ultra.bytes<12*1024*1024);
  const bytes=await fs.readFile(path.join(root,'public/assets/vehicles3d',id+'-ultra.glb'));
  const doc=await new NodeIO().readBinary(new Uint8Array(bytes));
  const names=new Set(doc.getRoot().listNodes().map(n=>n.getName()));
  for(const name of ['SculptedMonocoque','FenderArchLeftFront','FenderArchRightRear',
   'DoorPanelGapLeft','DoorPanelGapRight','WheelLeftFront','WheelRightRear','SteeringWheel',
   'RotorSlot0','UnderfloorVortexFin-10','TireTread0']){
   assert.ok(names.has(name),id+': missing high fidelity geometry '+name);
  }
  assert.equal(doc.getRoot().listTextures().length,4);
 }
});
test('Sofia city reflection policy uses existing camera probe only for desktop High/Ultra',async()=>{
 const {cityCarReflectionPolicy}=await browserModule('vehicle_city_reflections.js');
 const live=cityCarReflectionPolicy({quality:'ultra',wet:1,probeActive:true,p95:8});
 assert.equal(live.enabled,true);
 assert.equal(live.source,'sofia-live-osm');
 assert.ok(live.intensity>1);
 assert.ok(live.intensity<=1.55);
 const slow=cityCarReflectionPolicy({quality:'ultra',probeActive:true,p95:80});
 assert.equal(slow.source,'horizon-fallback');
 assert.ok(slow.intensity<live.intensity);
 for(const quality of ['low','medium','auto'])
  assert.equal(cityCarReflectionPolicy({quality,probeActive:true}).enabled,false);
 assert.equal(cityCarReflectionPolicy({quality:'ultra',mobile:true,probeActive:true}).enabled,false);
});
test('city probe modifies only native DYRAK material and does not request new capture',async()=>{
 const {updateNativeCarCityReflections}=await browserModule('vehicle_city_reflections.js');
 const paint={name:'DYRAK_Studio_Paint',envMapIntensity:1};
 const roof={name:'DYRAK_Studio_Roof',envMapIntensity:1};
 const carbon={name:'DYRAK_CarbonWeave',envMapIntensity:1};
 const foreign={name:'Unrelated_Khronos',envMapIntensity:1};
 const scene={userData:{polyforkOverlay:{
  userData:{dyrakWheelGroups:[{}]},
  traverse(fn){for(const m of [paint,roof,carbon,foreign])fn({isMesh:true,material:m});}
 }}};
 const result=updateNativeCarCityReflections(scene,{quality:'ultra',probeActive:true,p95:7,wet:1});
 assert.equal(result.updated,3);assert.equal(result.source,'sofia-live-osm');
 assert.ok(paint.envMapIntensity>1);
 assert.equal(roof.envMapIntensity,paint.envMapIntensity);
 assert.ok(carbon.envMapIntensity<paint.envMapIntensity);
 assert.equal(foreign.envMapIntensity,1);
 assert.deepEqual(updateNativeCarCityReflections({},{}),{updated:0,source:'none'});
 const code=await fs.readFile(path.join(root,'public/vehicle_city_reflections.js'),'utf8');
 assert.doesNotMatch(code,/new\s+(?:THREE\.)?CubeCamera|fetch\(|https?:\/\//);
 const game=await fs.readFile(path.join(root,'public/game.js'),'utf8');
 assert.match(game,/spatialProbe\.update\(/);
 assert.match(game,/updateNativeCarCityReflections\(self/);
 assert.match(game,/probeActive:probe\?\.active===true/);
});
