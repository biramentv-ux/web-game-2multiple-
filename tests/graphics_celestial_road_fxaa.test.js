'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
const read=name=>fs.readFile(path.join(root,'public',name),'utf8');

async function browserModule(name,replacements=[]){
 let source=await read(name);
 source=source.replace("import * as THREE from '/vendor/three.module.js';",
   'const THREE=globalThis.__DYRAK_SKY_TEST_THREE;');
 for(const [a,b] of replacements)source=source.replace(a,b);
 globalThis.__DYRAK_SKY_TEST_THREE=THREE;
 return import('data:text/javascript;base64,'+
  Buffer.from(source).toString('base64'));
}

test('celestial GPU budget: Low and all coarse-touch modes allocate no sky mesh',async()=>{
 const {celestialPolicy,solarDirection,celestialBrightness,createCelestialSky}=
  await browserModule('celestial_sky.js');
 assert.equal(celestialPolicy({quality:'low'}).maxDrawCalls,0);
 assert.equal(celestialPolicy({quality:'ultra',mobile:true}).stars,0);
 assert.equal(celestialPolicy({quality:'high'}).stars,200);
 assert.equal(celestialPolicy({quality:'ultra'}).stars,360);
 assert.ok(solarDirection(12).y>.7);
 assert.ok(solarDirection(0).y<-.7);
 assert.ok(celestialBrightness(0).stars>celestialBrightness(12).stars);
 assert.ok(celestialBrightness(0,'fog').stars<celestialBrightness(0,'clear').stars);
 const scene=new THREE.Scene();
 const low=createCelestialSky(scene,{quality:'low'});
 assert.equal(scene.children.length,0);
 assert.equal(low.update({hour:20}),false);
 low.dispose();
 const mobile=createCelestialSky(scene,{quality:'ultra',mobile:true});
 assert.equal(scene.children.length,0);
 assert.equal(mobile.enabled,false);
 mobile.dispose();
});

test('new sky has bounded draw calls, follows camera and fades sun/moon/stars over 24h',async()=>{
 const {createCelestialSky}=await browserModule('celestial_sky.js');
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
 camera.position.set(550,4,-390);
 const sky=createCelestialSky(scene,{quality:'ultra',mobile:false});
 assert.equal(sky.enabled,true);
 assert.equal(sky.policy.maxDrawCalls,4);
 assert.equal(scene.children.length,1);
 const root=scene.children[0];
 assert.equal(root.children.length,4);
 const [dome,sun,moon,stars]=root.children;
 assert.equal(dome.geometry.parameters.radius,1060);
 assert.equal(dome.material.side,THREE.BackSide);
 assert.equal(dome.material.depthWrite,false);
 assert.equal(dome.material.uniforms.uSunGlow.value,.3);
 assert.ok(dome.material.fragmentShader.includes('colorspace_fragment'));
 assert.equal(stars.geometry.attributes.position.count,360);
 assert.equal(stars.material.depthWrite,false);
 assert.equal(sky.update({hour:0,weather:'clear',camera}),true);
 assert.equal(sun.visible,false);
 assert.equal(moon.visible,true);
 assert.equal(stars.visible,true);
 assert.ok(sky.stats().starVisibility>.5);
 assert.equal(root.position.x,550);
 camera.position.set(-80,10,205);
 assert.equal(sky.syncCamera(camera),true);
 assert.equal(root.position.z,205);
 const paint=new THREE.Color(0x688fba);
 assert.equal(sky.update({hour:12,weather:'clear',
  camera,palette:{sky:paint,twilight:0}}),true);
 assert.equal(sun.visible,true);
 assert.equal(moon.visible,false);
 assert.equal(stars.visible,false);
 assert.equal(sky.update({hour:2,weather:'fog',camera}),true);
 assert.ok(sky.stats().starVisibility<.7);
 sky.dispose();
 assert.equal(scene.children.length,0);
 assert.equal(sky.stats().drawCalls,0);
 assert.equal(sky.update({hour:10}),false);
 assert.equal(sky.syncCamera(camera),false);
});

test('normal and roughness textures are shared, repeat world UV, non-color and capped at 8 MiB raw',async()=>{
 const {roadMicroPolicy,sharedRoadMicroTextures,roadMicroCacheStats}=
  await browserModule('road_microdetail.js');
 assert.equal(roadMicroPolicy({quality:'low'}).enabled,false);
 assert.equal(roadMicroPolicy({quality:'medium'}).enabled,false);
 assert.equal(roadMicroPolicy({quality:'ultra',mobile:true}).enabled,false);
 assert.equal(sharedRoadMicroTextures({quality:'low'}),null);
 assert.equal(sharedRoadMicroTextures({quality:'ultra',mobile:true}),null);
 const high=sharedRoadMicroTextures({quality:'high'});
 assert.equal(high.normal.image.width,512);
 assert.equal(high.roughness.image.height,512);
 assert.equal(high.normal.colorSpace,THREE.NoColorSpace);
 assert.equal(high.normal.wrapS,THREE.RepeatWrapping);
 assert.equal(high.normal.wrapT,THREE.RepeatWrapping);
 assert.equal(high.normal.userData.sharedSofiaTexture,true);
 assert.equal(high.normal.minFilter,THREE.LinearMipmapLinearFilter);
 assert.equal(sharedRoadMicroTextures({quality:'high'}),high);
 const ultra=sharedRoadMicroTextures({quality:'ultra'});
 assert.equal(ultra.normal.image.width,1024);
 assert.equal(ultra.roughness.image.height,1024);
 assert.equal(roadMicroPolicy({quality:'ultra'}).baseTextureBytes,8*1024*1024);
 assert.equal(roadMicroCacheStats().textures,4);
 assert.ok(roadMicroCacheStats().rawBytes<=10*1024*1024);
 assert.ok(ultra.normal.image.data.every((v,i)=>i%4!==3||v===255));
 assert.ok(ultra.roughness.image.data.every((v,i)=>i%4!==3||v===255));
 assert.equal(ultra.roughness.image.data[1],ultra.roughness.image.data[0]);
});

test('road asphalt uses microdetail on desktop only; mobile keeps baseline 256 px canvas',async()=>{
 let source=await read('sofia_materials.js');
 source=source.replace("import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__DYRAK_ROAD_TEST_THREE;');
 source=source.replace("import {sharedRoadMicroTextures} from '/road_microdetail.js';",
  'const {sharedRoadMicroTextures}=globalThis.__DYRAK_ROAD_TEST_MICRO;');
 globalThis.__DYRAK_ROAD_TEST_THREE=THREE;
 globalThis.__DYRAK_ROAD_TEST_MICRO=await browserModule('road_microdetail.js');
 const oldDocument=globalThis.document;
 globalThis.document={createElement(type){
  assert.equal(type,'canvas');
  return {width:0,height:0,getContext(){
   return {fillStyle:'',strokeStyle:'',lineWidth:1,
    fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},
    createImageData(width,height){
     return {data:new Uint8ClampedArray(width*height*4)};
    },putImageData(){}};
  }};
 }};
 try{
  const {asphaltMaterial,pavingMaterial}=await import('data:text/javascript;base64,'+
   Buffer.from(source).toString('base64'));
  const desktop=asphaltMaterial('ultra',{mobile:false});
  assert.equal(desktop.map.image.width,1024);
  assert.equal(desktop.normalMap.image.width,1024);
  assert.equal(desktop.roughnessMap.image.width,1024);
  assert.ok(desktop.clearcoat>0);
  const low=asphaltMaterial('low',{mobile:false});
  assert.equal(low.normalMap,null);
  assert.equal(low.map.image.width,128);
  const lowPhone=asphaltMaterial('low',{mobile:true});
  assert.equal(lowPhone.map.image.width,128);
  assert.equal(lowPhone.normalMap,null);
  const mobile=asphaltMaterial('ultra',{mobile:true});
  assert.equal(mobile.normalMap,null);
  assert.equal(mobile.roughnessMap,null);
  assert.equal(mobile.map.image.width,256);
  const paving=pavingMaterial('high',{mobile:false});
  assert.equal(paving.map.image.width,512);
  const touchPaving=pavingMaterial('ultra',{mobile:true});
  assert.equal(touchPaving.map.image.width,256);
  for(const mat of [desktop,low,lowPhone,mobile,paving,touchPaving])mat.dispose();
 }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});

test('High/Ultra FXAA is merged with Bloom pass and disabled for mobile/medium/slow P95',async()=>{
 const {edgeSmoothingPolicy,postfxAllowed,createPostfxBudget}=
  await browserModule('postfx_policy.js');
 assert.equal(edgeSmoothingPolicy({quality:'low'}).enabled,false);
 assert.equal(edgeSmoothingPolicy({quality:'medium'}).enabled,false);
 assert.equal(edgeSmoothingPolicy({quality:'high'}).mode,'fxaa');
 assert.equal(edgeSmoothingPolicy({quality:'ultra'}).additionalPostFxPasses,0);
 assert.equal(edgeSmoothingPolicy({quality:'ultra',mobile:true}).lowGpuCost,true);
 assert.equal(postfxAllowed({quality:'high',p95:22}),false);
 const budget=createPostfxBudget();
 assert.equal(budget.allow({quality:'ultra',p95:14,dt:1/60}),true);
 assert.equal(budget.allow({quality:'ultra',p95:24,dt:1/60}),false);
 const fx=await read('postfx.js');
 assert.match(fx,/FXAAEffect/);
 assert.match(fx,/new EffectPass\(c,b,aa\)/);
 assert.match(fx,/renderer\.render\(scene,camera\)/);
});

test('runtime and PWA include new original modules, preserve network ownership and Low fallback',async()=>{
 const [atmosphere,game,sw,material,postfx]=await Promise.all(
  ['atmosphere.js','game.js','sw.js','sofia_materials.js','postfx.js'].map(read));
 assert.match(atmosphere,/createCelestialSky/);
 assert.match(atmosphere,/celestial\.update/);
 assert.match(atmosphere,/syncCamera/);
 assert.match(game,/atmosphereFx\?\.syncCamera\(camera\)/);
 assert.match(game,/mobile:isTouch/);
 assert.match(sw,/v0\.33\.0-celestial-road-fxaa|v0\.34\.0-four-tier-cinematic|v0\.35\.0-independent-racing/);
 assert.match(sw,/\/celestial_sky\.js/);
 assert.match(sw,/\/road_microdetail\.js/);
 assert.match(material,/normalMap:micro\?\.normal/);
 assert.match(postfx,/edgeSmoothingPolicy/);
 assert.doesNotMatch(await read('celestial_sky.js'),/fetch\(|https?:\/\//);
 assert.doesNotMatch(await read('road_microdetail.js'),/fetch\(|https?:\/\//);
});
