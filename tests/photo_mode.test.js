'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');

async function loadPhotoModule(){
  const source=fs.readFileSync(path.join(root,'public','photo_mode.js'),'utf8');
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('scene studio presets, orbit and pinch zoom are bounded and inert outside photo mode',async()=>{
  const {createPhotoMode,PHOTO_PRESETS}=await loadPhotoModule();
  assert.deepEqual(PHOTO_PRESETS,['wide','close','top']);
  const camera=createPhotoMode();
  const original=camera.view();
  camera.orbit(200,100);camera.zoom(-200);
  assert.deepEqual(camera.view(),original,'camera gestures are inactive by default');
  camera.enter(false);
  assert.equal(camera.active,true);
  assert.ok(camera.distance>=100);
  camera.orbit(200,100);
  assert.ok(camera.pitch<1.43);
  camera.orbit(0,100000);
  assert.equal(camera.pitch,1.43);
  camera.zoom(-100000);
  assert.ok(camera.distance>=10);
  camera.zoom(100000);
  assert.ok(camera.distance<=480);
  assert.equal(camera.preset('unknown',false),false);
  assert.equal(camera.preset('top'),true);
  assert.ok(camera.pitch>1);
  camera.exit();
  assert.equal(camera.active,false);
});
test('photo camera follows a finite target and cannot inject non-finite vectors',async()=>{
  const {createPhotoMode}=await loadPhotoModule();
  const camera=createPhotoMode();
  camera.enter(true);
  camera.preset('close',true);
  assert.equal(camera.distance,16);
  camera.orbit(NaN,Infinity);
  camera.zoom(NaN);
  const pose=camera.view({x:18,y:2,z:-25});
  assert.deepEqual(pose.target,{x:18,y:2,z:-25});
  for(const key of ['x','y','z'])assert.ok(Number.isFinite(pose[key]));
  assert.deepEqual(camera.view({x:Infinity,y:NaN,z:undefined}).target,{x:0,y:10,z:0});
});
test('photo controls are accessible in lobby/waiting/finish; bundled for web and native',()=>{
  const html=fs.readFileSync(path.join(root,'public','index.html'),'utf8');
  const app=fs.readFileSync(path.join(root,'public','game.js'),'utf8');
  const css=fs.readFileSync(path.join(root,'public','styles.css'),'utf8');
  const worker=fs.readFileSync(path.join(root,'public','sw.js'),'utf8');
  for(const id of ['photo-toggle','photo-tools','photo-wide','photo-close','photo-top','photo-capture'])
    assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(app,/from '\/photo_mode\.js'/);
  assert.match(app,/room\.status\s*===\s*'waiting'\s*\|\|\s*room\.status\s*===\s*'finished'/);
  assert.match(app,/toBlob\(/);
  assert.match(css,/\.photo-mode-active #world/);
  assert.match(worker,/\'\/photo_mode\.js\'/);
  const bundle=fs.readFileSync(path.join(root,'scripts','build_native.mjs'),'utf8');
  assert.match(bundle,/cp\(source,output/);
  assert.ok(fs.statSync(path.join(root,'mobile','www','photo_mode.js')).size>500);
});
