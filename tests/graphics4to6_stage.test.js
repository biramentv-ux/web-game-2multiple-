'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const ROOT=path.join(__dirname,'..','public');
const source=file=>fs.readFile(path.join(ROOT,file),'utf8');
globalThis.__DYRAK_STAGE_THREE=THREE;
async function load(file,repls=[]){
 let s=await source(file);
 s=s.replace("import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__DYRAK_STAGE_THREE;');
 for(const [a,b] of repls)s=s.replace(a,b);
 return import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
}
test('Graphics 4: four-tier deterministic city LOD and draw-call budgets',async()=>{
 const p=await load('graphics4_policy.js');
 const close=p.cityFourTierLod(10,{quality:'ultra'});
 const farther=p.cityFourTierLod(990,{quality:'ultra'});
 assert.equal(close.level,0);
 assert.equal(close.windows,true);
 assert.equal(close.trim,true);
 assert.equal(farther.level,3);
 assert.equal(farther.urban,false);
 assert.equal(farther.roadPaint,false);
 assert.equal(farther.neverCullPhysicsRoad,true);
 assert.equal(p.cityFourTierLod(0,{quality:'low'}).windows,false);
 const pressure=p.graphicsStagePolicy({quality:'ultra',p95:32,drawCalls:2500});
 assert.equal(pressure.effective,'high');
 assert.equal(pressure.drawCallPressure,true);
 assert.equal(pressure.cascadedShadows,false);
 assert.equal(pressure.ambientOcclusion,false);
 assert.equal(p.graphicsStagePolicy({quality:'ultra',mobile:true}).filmicVignette,false);
 const gpu=p.graphicCostTelemetry({info:{render:{calls:41,triangles:12000},
  memory:{textures:9,geometries:21}}},{p95:17},pressure);
 assert.equal(gpu.drawCalls,41);assert.equal(gpu.triangles,12000);
 assert.equal(gpu.textures,9);assert.equal(gpu.geometries,21);
 assert.equal(gpu.gpuMemoryBytes,null);
 assert.equal(p.vehicleFourTierLod({quality:'ultra',distance:3}),3);
 assert.equal(p.vehicleFourTierLod({quality:'high',localPlayer:true,distance:0}),3);
 assert.equal(p.vehicleFourTierLod({quality:'ultra',distance:700}),0);
 assert.equal(p.vehicleFourTierLod({quality:'low',distance:3,mobile:true}),0);
});
test('Graphics 5: original rim/LED/car scuff generation is cosmetic and quality gated',async()=>{
 const m=await load('graphics5_cars.js');
 assert.equal(m.premiumCarPolicy({quality:'low',tier:3}).enabled,false);
 assert.equal(m.premiumCarPolicy({quality:'ultra',mobile:true,tier:3}).enabled,false);
 const car=new THREE.Group();
 car.userData={};
 assert.equal(m.attachPremiumCarAppearance(car,{quality:'low',tier:3}),null);
 assert.equal(m.attachPremiumCarAppearance(car,{quality:'high',tier:2}),null);
 const layer=m.attachPremiumCarAppearance(car,{quality:'ultra',tier:3});
 assert.ok(layer?.isGroup);
 assert.ok(layer.children.length<=13);
 assert.ok(layer.children.every(x=>x.isMesh&&!x.castShadow));
 assert.equal(m.attachPremiumCarAppearance(car,{quality:'ultra',tier:3}),null);
 assert.equal(m.updatePremiumCarAppearance(car,{damage:72},{quality:'ultra',tier:3}),true);
 assert.equal(car.userData.premiumVisual.damage.visible,true);
 assert.equal(m.updatePremiumCarAppearance(car,{damage:0},{quality:'medium',tier:1}),false);
 assert.equal(car.userData.premiumVisual.damage.visible,false);
 car.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
});
test('Graphics 5.1: rain spray stays pooled, never causes GPU work on mobile/low',async()=>{
 const policy=await load('graphics4_policy.js');
 globalThis.__DYRAK_STAGE_POLICY=policy.graphicsStagePolicy;
 const m=await load('graphics5_weather.js',[
  ["import {graphicsStagePolicy} from '/graphics4_policy.js';",
   'const graphicsStagePolicy=globalThis.__DYRAK_STAGE_POLICY;']
 ]);
 assert.equal(m.weatherVisualPolicy({quality:'low',weather:'rain'}).enabled,false);
 assert.equal(m.weatherVisualPolicy({quality:'ultra',mobile:true,weather:'rain'}).enabled,false);
 assert.equal(m.weatherVisualPolicy({quality:'ultra',weather:'clear'}).enabled,false);
 const car=new THREE.Group();car.userData={};
 assert.equal(m.attachWeatherVisual(car,{quality:'low'}),null);
 const spray=m.attachWeatherVisual(car,{quality:'high'});
 assert.ok(spray.isInstancedMesh);
 assert.ok(spray.count===0);
 assert.equal(m.updateWeatherVisual(car,{speed:35},
  {quality:'high',weather:'rain',time:4,p95:10}),true);
 assert.ok(spray.count>=2&&spray.count<=8);
 assert.equal(m.updateWeatherVisual(car,{speed:35},
  {quality:'high',weather:'rain',time:4,p95:55}),false);
 assert.equal(spray.visible,false);
 spray.geometry.dispose();spray.material.dispose();
});
test('Graphics 6.0: explicit WebGPU capability probe cannot switch production WebGL',async()=>{
 const p=await load('graphics6_webgpu.js');
 const absent=p.webgpuCapability({gpu:null,secure:true});
 assert.equal(absent.backend,'webgl2');
 assert.equal(absent.readyForProduction,false);
 assert.equal(absent.reason,'api-unavailable');
 const fake={requestAdapter:async()=>({features:new Set(['fake'])})};
 const probe=await p.inspectWebgpuAdapter({gpu:fake,secure:true});
 assert.equal(probe.adapterAvailable,true);
 assert.equal(probe.readyForProduction,false);
 const blocked=await p.inspectWebgpuAdapter({gpu:fake,secure:false});
 assert.equal(blocked.browserGpuApi,true);
 assert.equal(blocked.secureContext,false);
});
test('Graphics 4.2 + 5.3: optional OSM street lamp halos never fabricate lamp positions',async()=>{
 const [street,osm,game,fx,sw,qa]=await Promise.all(
 ['sofia_streetscape.js','osm_world.js','game.js','postfx.js','sw.js',
  'graphics_qa_report.js'].map(source));
 assert.match(street,/InstancedMesh/);
 assert.ok(street.includes('lampEntries[i]'));
 assert.match(street,/dyrakLampHalo/);
 assert.match(osm,/cityFourTierLod/);
 assert.match(osm,/osmRoadPaint/);
 assert.match(osm,/osmLampHalo/);
 assert.match(game,/vehicleFourTierLod/);
 assert.match(game,/attachPremiumCarAppearance/);
 assert.match(game,/updateWeatherVisual/);
 assert.match(fx,/VignetteEffect/);
 assert.ok(sw.includes('v0.65.0-independent-racing-plovdiv-overlay-packing'));
 assert.ok(sw.includes('/graphics4_policy.js'));
 assert.ok(sw.includes('/graphics6_webgpu.js'));
 assert.match(qa,/measuredGpuTimeMs:null/);
});
