'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');

async function browserModule(pathname,{injectThree=false}={}){
 let src=await fs.readFile(path.join(root,'public',pathname),'utf8');
 if(injectThree){
  src=src.replace("import * as THREE from '/vendor/three.module.js';",
    'const THREE=globalThis.__DRIVING_THREE;');
  globalThis.__DRIVING_THREE=THREE;
 }
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
test('real-city LOD: keep local car detailed, reduce mobile and distant traffic, avoid thrashing',async()=>{
 const {carDetailPolicy:policy}=await browserModule('car_lod_policy.js');
 assert.equal(policy({localPlayer:true,mobile:true,distance:250}),'full');
 assert.equal(policy({mobile:true,quality:'ultra',distance:1}),'lite');
 assert.equal(policy({mobile:false,quality:'low',distance:10}),'lite');
 assert.equal(policy({quality:'high',distance:90,previous:'full'}),'lite');
 assert.equal(policy({quality:'high',distance:70,previous:'lite'}),'lite');
 assert.equal(policy({quality:'high',distance:50,previous:'lite'}),'full');
 assert.equal(policy({quality:'ultra',distance:100,previous:'full'}),'full');
 assert.equal(policy({quality:'ultra',distance:120,previous:'full'}),'lite');
 assert.equal(policy({quality:'medium',distance:Infinity,previous:'full'}),'lite');
});
test('lite visual car has animated wheels, bounded triangles and two police lights',async()=>{
 const {buildLiteCar,animateCarModel}=await browserModule('graphics.js',{injectThree:true});
 for(const kind of ['traffic','police']){
  const model=buildLiteCar(0x33aadd,kind);
  assert.equal(model.userData.lod,'lite');
  assert.equal(model.userData.wheels.length,4);
  let faces=0,meshes=0;
  model.traverse(o=>{
   if(!o.isMesh)return;
   meshes++;
   faces+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;
  });
  assert.ok(meshes<=20,meshes+' meshes for '+kind);
  assert.ok(faces<850,'lite triangles '+faces+' kind='+kind);
  if(kind==='police')assert.equal(model.userData.lights.length,2);
  assert.doesNotThrow(()=>animateCarModel(model,{
   speed:22,wheelAngle:.14,roll:.05,pitch:0,wheels:{FL:{compression:.15}},
  },1/60,1.3));
  assert.ok(model.userData.wheels[0].tire.rotation.x!==0);
 }
});
test('local report stores only aggregate browser metrics and handles invalid samples',async()=>{
 const {createGraphicsQaRecorder}=await browserModule('graphics_qa_report.js');
 const qa=createGraphicsQaRecorder({maxSeconds:30});
 assert.equal(qa.sample({pacing:{count:12,avgFps:60,p95:16}}),false);
 assert.equal(qa.sample({pacing:{count:180,avgFps:60,p95:16.4},
  rendererInfo:{calls:39,triangles:43300},quality:'high',map:'sofia-osm',
  pixelRatio:1.75,opponentCount:8}),true);
 assert.equal(qa.sample({pacing:{count:180,avgFps:29,p95:39.7},
  rendererInfo:{calls:44,triangles:48500},quality:'auto',map:'metro-core'}),true);
 const r=qa.report();
 assert.equal(r.actualDeviceVerification,false);
 assert.equal(r.includesIdentityOrGeolocation,false);
 assert.equal(r.elapsedSamplesSeconds,2);
 assert.equal(r.p95FrameMs,39.7);
 assert.deepEqual(r.maps,['metro-core','sofia-osm']);
 assert.equal(r.averageFps,44.5);
 assert.equal(r.samples.length,2);
 assert.ok(!JSON.stringify(r).includes('userAgent'));
 qa.reset();assert.equal(qa.report().elapsedSamplesSeconds,0);
});
test('active client uses LOD and creates a no-upload graphics JSON export',async()=>{
 const game=await fs.readFile(path.join(root,'public','game.js'),'utf8');
 const html=await fs.readFile(path.join(root,'public','index.html'),'utf8');
 const sw=await fs.readFile(path.join(root,'public','sw.js'),'utf8');
 assert.match(game,/carDetailPolicy\(/);
 assert.match(game,/buildLiteCar\(/);
 assert.match(game,/graphicsQa\.sample\(/);
 assert.match(game,/graphicsQa\.report\(/);
 assert.match(game,/URL\.createObjectURL\(blob\)/);
 assert.match(html,/id="download-perf"/);
 assert.match(sw,/\/car_lod_policy\.js/);
 assert.match(sw,/\/graphics_qa_report\.js/);
 assert.match(game,/from '\/car_lod_policy\.js'/);
 assert.match(game,/from '\/graphics_qa_report\.js'/);
});
