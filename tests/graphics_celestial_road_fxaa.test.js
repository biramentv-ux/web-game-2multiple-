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

test('coherent asphalt maps share world UV and preserve the three-map memory budget',async()=>{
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
 assert.equal(high.albedo.colorSpace,THREE.SRGBColorSpace);
 assert.equal(high.albedo.image.width,512);
 assert.equal(ultra.albedo.image.width,1024);
 assert.equal(roadMicroPolicy({quality:'ultra'}).surfaceTextureBytes,12*1024*1024);
 assert.equal(roadMicroPolicy({quality:'low'}).maxTextureAllocations,0);
 assert.equal(roadMicroCacheStats().textures,6);
 assert.equal(roadMicroCacheStats().rawBytes,15*1024*1024);
 assert.ok(ultra.normal.image.data.every((v,i)=>i%4!==3||v===255));
 assert.ok(ultra.roughness.image.data.every((v,i)=>i%4!==3||v===255));
 assert.equal(ultra.roughness.image.data[1],ultra.roughness.image.data[0]);
});

test('authored asphalt is periodic, deterministic and physically coherent across quality tiers',async()=>{
 const {sampleRoadSurface,sharedRoadMicroTextures}=await browserModule('road_microdetail.js');
 const close=(a,b)=>{for(const key of ['shade','height','roughness'])assert.ok(Math.abs(a[key]-b[key])<1e-8,key);};
 for(const [u,v] of [[.27,.14],[.001,.999],[.915,.37],[-.2,1.3],[0,0]]){
  close(sampleRoadSurface(u,v),sampleRoadSurface(u+1,v));
  close(sampleRoadSurface(u,v),sampleRoadSurface(u,v-1));
  close(sampleRoadSurface(u,v),sampleRoadSurface(u,v));
 }
 // Limit actual cross-edge discontinuity to the same range as neighboring
 // interior texels; confirms periodic raster, not just periodic helper.
 for(const quality of ['high','ultra']){
  const maps=sharedRoadMicroTextures({quality}),size=maps.albedo.image.width;
  const sample=(data,x,y,c=0)=>data[(y*size+x)*4+c];
  const deltas=[];
  for(const name of ['albedo','normal','roughness']){
   const {data}=maps[name].image;
   let seam=0,inside=0,count=0;
   for(let p=0;p<size;p++)for(let c=0;c<3;c++){
    seam+=Math.abs(sample(data,0,p,c)-sample(data,size-1,p,c))+
     Math.abs(sample(data,p,0,c)-sample(data,p,size-1,c));
    for(let i=1;i<17;i++){
     const x=Math.floor(i*size/17);
     inside+=Math.abs(sample(data,x,p,c)-sample(data,x-1,p,c))+
      Math.abs(sample(data,p,x,c)-sample(data,p,x-1,c));count++;
    }
   }
   assert.ok(seam/(size*6)<=1.35*inside/(count*2)+.6,name+' seam');
   deltas.push(inside);
  }
  assert.ok(deltas.every(v=>v>0),'all maps contain detail');
  let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0,min=255,max=0;
  const a=maps.albedo.image.data,r=maps.roughness.image.data;
  for(let i=0;i<a.length;i+=40){
   const x=a[i],y=r[i+1];n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
   min=Math.min(min,x);max=Math.max(max,x);
   assert.ok(y>=212&&y<=250);
  }
  const correlation=(n*sxy-sx*sy)/Math.sqrt((n*sxx-sx*sx)*(n*syy-sy*sy));
  assert.ok(correlation>.65,'lighter aggregate shares roughness response');
  assert.ok(max-min>=18&&max-min<=55,'restrained but visible contrast');
 }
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
  assert.equal(desktop.map,globalThis.__DYRAK_ROAD_TEST_MICRO.sharedRoadMicroTextures({quality:'ultra'}).albedo);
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
 assert.match(sw,/v0\.33\.0-celestial-road-fxaa|v0\.34\.0-four-tier-cinematic|v0\.35\.0-independent-racing|v0\.36\.0-independent-racing-asphalt|v0\.40\.0-independent-racing-plovdiv-road-drape|v0\.41\.0-independent-racing-adaptive-detail|v0\.65\.0-independent-racing-plovdiv-overlay-packing/);
 assert.match(sw,/\/celestial_sky\.js/);
 assert.match(sw,/\/road_microdetail\.js/);
 assert.match(material,/normalMap:micro\?\.normal/);
 assert.match(postfx,/edgeSmoothingPolicy/);
 assert.doesNotMatch(await read('celestial_sky.js'),/fetch\(|https?:\/\//);
 assert.doesNotMatch(await read('road_microdetail.js'),/fetch\(|https?:\/\//);
});

test('asphalt grid acceleration preserves every source pixel on both desktop tiers',async()=>{
 const {createHash}=require('node:crypto');
 const {sharedRoadMicroTextures,roadMicroCacheStats}=await browserModule('road_microdetail.js');
 // SHA256 of full RGBA source bytes from main 471bbde1, before the grid path.
 const expected={
  high:{albedo:'0f348d08e838e176819ff29c0825845da83440d50ffa76e1ff2df528ee34d378',
   normal:'00f8271590992892720c3867aaae5d01d11f48f495ff4a1af11b124cf3c96498',
   roughness:'9d6dc5ec51dfc48cbc49a3993041745936b646d0b9fe7d42c3bea43fa5746d4a'},
  ultra:{albedo:'a5af018f31ce27e1924172d58c30d6e4f7bed3e648a00e52fd9e14b6df5a9cfa',
   normal:'22a43702f49c48ec596145037208cd361ce06fc82120a529f7137e25096cdf86',
   roughness:'b51b510f582a13bae5e243c58a15d2254e611c25da92c8aa853726b31c1a64a2'}
 };
 for(const quality of ['high','ultra']){
  const maps=sharedRoadMicroTextures({quality}),size=quality==='ultra'?1024:512;
  for(const name of Object.keys(expected[quality])){
   const texture=maps[name];
   assert.equal(texture.image.data.byteLength,size*size*4);
   assert.equal(createHash('sha256').update(texture.image.data).digest('hex'),expected[quality][name]);
   assert.equal(texture.wrapS,THREE.RepeatWrapping);
   assert.equal(texture.wrapT,THREE.RepeatWrapping);
   assert.equal(texture.generateMipmaps,true);
   assert.equal(texture.anisotropy,quality==='ultra'?8:4);
  }
  assert.equal(sharedRoadMicroTextures({quality}),maps);
  assert.equal(sharedRoadMicroTextures({quality,mobile:true}),null);
 }
 assert.equal(roadMicroCacheStats().rawBytes,15*1024*1024);
});
