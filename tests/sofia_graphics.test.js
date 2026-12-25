'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function profile(){
 const source=fs.readFileSync(path.join(__dirname,'..','public','sofia_materials.js'),'utf8')
  .replace(/import \* as THREE from '\/vendor\/three\.module\.js';/,'')
  .replace(/import \{sharedRoadMicroTextures\} from '\/road_microdetail\.js';/,
    'const sharedRoadMicroTextures=()=>null;');
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('desktop high and ultra enable bounded real-time shadows; mobile auto stays battery-friendly',async()=>{
 const {qualityParameters}=await profile();
 const desktop=qualityParameters('high',{mobile:false,dpr:2,memory:8});
 assert.equal(desktop.quality,'high');assert.equal(desktop.shadows,true);
 assert.equal(desktop.shadowSize,1024);assert.ok(desktop.pixelRatio<=1.7);
 const ultra=qualityParameters('ultra',{mobile:false,dpr:3,memory:16});
 assert.equal(ultra.shadows,true);assert.equal(ultra.shadowSize,2048);
 assert.equal(ultra.pixelRatio,2);
 const mobile=qualityParameters('auto',{mobile:true,dpr:3,memory:4});
 assert.equal(mobile.quality,'low');assert.equal(mobile.shadows,false);
 assert.equal(mobile.pixelRatio,1);
});
test('ultra is opt-in and invalid quality settings downgrade safely',async()=>{
 const {normalizeQuality,qualityParameters}=await profile();
 assert.equal(normalizeQuality('unknown'),'medium');
 assert.equal(qualityParameters('bad',{mobile:false,dpr:1,memory:4}).quality,'medium');
 assert.equal(qualityParameters('auto',{mobile:false,dpr:1,memory:16}).quality,'high');
 assert.equal(qualityParameters('medium',{mobile:false,dpr:1.75}).shadows,false);
});
test('no proprietary game textures or invented roads, same World UV and verified OSM lamp source',()=>{
 const root=path.join(__dirname,'..');
 const materials=fs.readFileSync(path.join(root,'public','sofia_materials.js'),'utf8');
 const streets=fs.readFileSync(path.join(root,'public','sofia_streetscape.js'),'utf8');
 const osm=fs.readFileSync(path.join(root,'public','osm_world.js'),'utf8');
 assert.match(materials,/new THREE\.CanvasTexture/);
 assert.match(materials,/RepeatWrapping/);
 assert.match(osm,/uvs\.push\(p\[0\]\/12,p\[2\]\/12\)/);
 assert.match(streets,/data\.lamps/);
 assert.match(streets,/new THREE\.InstancedMesh/);
 assert.doesNotMatch(materials,/fetch\(|https?:\/\//);
});
