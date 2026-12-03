'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {previewConfig}=require('../src/immersive3d_config');
const KEY='AIza'+'B'.repeat(40);
test('Google Maps JS 3D cannot issue paid requests by default or with incomplete credentials',()=>{
 const empty=previewConfig({});
 assert.equal(empty.enabled,false);
 assert.equal(empty.rawGoogleTilesEnabled,false);
 assert.equal(Object.hasOwn(empty,'browserKey'),false);
 assert.equal(empty.renderScope,'standalone-view-only');
 for(const env of [
  {GOOGLE_MAPS_JS_API_KEY:KEY},
  {GOOGLE_MAPS_JS_API_KEY:KEY,DYRAK_GOOGLE_MAPS_BROWSER_KEY_REVIEWED:'1'},
  {GOOGLE_MAPS_JS_API_KEY:KEY,DYRAK_GOOGLE_IMMERSIVE3D_ENABLED:'1'},
  {GOOGLE_MAPS_JS_API_KEY:'unsafe',DYRAK_GOOGLE_MAPS_BROWSER_KEY_REVIEWED:'1',
   DYRAK_GOOGLE_IMMERSIVE3D_ENABLED:'1'},
 ]){
  const disabled=previewConfig(env);
  assert.equal(disabled.enabled,false);
  assert.equal(Object.hasOwn(disabled,'browserKey'),false);
 }
});
test('reviewed, browser-restricted Maps JS key permits explicit visual-only mode, not raw tile API',()=>{
 const configured=previewConfig({GOOGLE_MAPS_JS_API_KEY:KEY,
  DYRAK_GOOGLE_IMMERSIVE3D_ENABLED:'1',
  DYRAK_GOOGLE_MAPS_BROWSER_KEY_REVIEWED:'1'});
 assert.equal(configured.enabled,true);
 assert.equal(configured.browserKey,KEY);
 assert.equal(configured.rawGoogleTilesEnabled,false);
 assert.equal(configured.provider,'google-maps-javascript-3d');
 assert.equal(configured.attribution,'google-maps-managed');
 assert.equal(configured.paidExternalApi,true);
});
test('3D preview config HTTP route uses exact Pages CORS, no-store, without enabling Google SDK',async()=>{
 const {server,wss}=require('../server');
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/api/immersive3d/config';
 try{
  const ok=await fetch(url,{headers:{Origin:'https://biramentv-ux.github.io'}});
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get('access-control-allow-origin'),'https://biramentv-ux.github.io');
  assert.equal(ok.headers.get('cache-control'),'no-store');
  const body=await ok.json();
  // CI must not contain secrets and must not accidentally activate billing.
  assert.equal(body.enabled,false);
  assert.equal(body.rawGoogleTilesEnabled,false);
  assert.equal(Object.hasOwn(body,'browserKey'),false);
  const hostile=await fetch(url,{headers:{Origin:'https://attacker.invalid'}});
  assert.equal(hostile.status,200);
  assert.equal(hostile.headers.get('access-control-allow-origin'),null);
 }finally{
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
 }
});
