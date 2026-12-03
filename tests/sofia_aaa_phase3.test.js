'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),root=path.join(__dirname,'..');
function src(n){return fs.readFileSync(path.join(root,'public',n),'utf8');}
async function moduleFromText(src){
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
test('OSM material and wall/roof colors import only explicit supported tags',()=>{
 const {normalizedColor,appearanceTags}=require('../src/osm/architecture_tags');
 assert.equal(normalizedColor('red'),'#a94b3c');
 assert.equal(normalizedColor('#A1C'),'#aa11cc');
 assert.equal(normalizedColor('#ccffaa'),'#ccffaa');
 assert.equal(normalizedColor('rgb(1,2,3)'),null);
 assert.equal(appearanceTags({'building:material':'glass'}).material,'glass');
 assert.equal(appearanceTags({'building:material':'Unknown'}),null);
 assert.equal(appearanceTags({}),null);
 assert.deepEqual(appearanceTags({'building:colour':'#123ABC','roof:colour':'white'}),{
  material:null,facade:'#123abc',roof:'#e9e9df'
 });
});
test('reproducible OSM archive authentic facade appearance tags and verified source identity',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/osm/sofia/streetscape_manifest.json'),'utf8'));
 assert.equal(manifest.stats.taggedAppearance,569);
 const roads=JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(root,'data/osm/sofia/road_network.json.gz'))));
 assert.equal(manifest.sourceSha256,roads.source.sourceSha256);
 let seen=0;
 const streets=require('../src/osm/streetscape');
 for(const entry of manifest.tiles){
  const cell=streets.tile(entry.id,{roadSourceSha:manifest.sourceSha256,
   roadGraphSha:manifest.roadGraphSha256});
  for(const building of cell.buildings){
   if(!building.appearance)continue;
   seen++;
   const {material,facade,roof}=building.appearance;
   assert.ok(material||facade||roof);
   for(const color of [facade,roof])if(color)assert.match(color,/^#[0-9a-f]{6}$/);
  }
 }
 assert.equal(seen,manifest.stats.taggedAppearance);
});
test('building palette uses only OSM-backed colors when supplied',async()=>{
 const {buildingColors}=await moduleFromText(src('sofia_building_colors.js'));
 assert.deepEqual(buildingColors({},0xff0000,0x0000ff),{
  facade:0xff0000,roof:0x0000ff,tagged:false
 });
 const tagged=buildingColors({appearance:{facade:'#0a00cc',roof:'#554433'}},0xff0000,0x0000ff);
 assert.deepEqual(tagged,{facade:0x0a00cc,roof:0x554433,tagged:true});
 assert.equal(buildingColors({appearance:{material:'brick'}},0xffffff,0x123456).facade,0x9c6e5d);
});
test('scene reflection probe constrained to PC High/Ultra and performance gate',async()=>{
 let source=src('sofia_spatial_reflections.js');
 source=source.replace("import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__DYRAK_SPATIAL_THREE;');
 globalThis.__DYRAK_SPATIAL_THREE=THREE;
 const {probePolicy,createSpatialReflectionProbe}=await moduleFromText(source);
 assert.equal(probePolicy({quality:'medium'}).enabled,false);
 assert.equal(probePolicy({quality:'ultra',mobile:true}).enabled,false);
 assert.equal(probePolicy({quality:'high',p95:17}).healthy,false);
 assert.equal(probePolicy({quality:'ultra',p95:9}).healthy,true);
 assert.equal(probePolicy({quality:'high'}).size,64);
 assert.equal(probePolicy({quality:'ultra'}).size,128);
 assert.equal(createSpatialReflectionProbe({quality:'low'}).enabled,false);
 const original=THREE.CubeCamera.prototype.update;
 let calls=0;
 THREE.CubeCamera.prototype.update=function(){calls++;};
 try{
  const probe=createSpatialReflectionProbe({quality:'high'});
  const scene=new THREE.Scene(),fallback=new THREE.CubeTexture(),position=new THREE.Vector3(14,20,19);
  const object=new THREE.Object3D();scene.add(object);
  const args={renderer:{},scene,position,baselineTexture:fallback,p95:8,
   exclude:[object],nowSeconds:1};
  assert.equal(probe.update(args),true);
  assert.equal(calls,1);
  assert.equal(object.visible,true);
  assert.equal(scene.environment,probe.texture);
  assert.equal(probe.update({...args,nowSeconds:2}),false);
  assert.equal(probe.update({...args,nowSeconds:16,position:new THREE.Vector3(14,20,19)}),false);
  assert.equal(probe.update({...args,nowSeconds:24,
   position:new THREE.Vector3(80,20,19),p95:18}),false);
  assert.equal(probe.update({...args,nowSeconds:24,
   position:new THREE.Vector3(80,20,19),p95:8}),true);
  assert.equal(probe.stats().captures,2);
  probe.dispose();
  assert.equal(probe.stats().active,false);
 }finally{
  THREE.CubeCamera.prototype.update=original;
 }
});
test('probe source never streams reflection images and original racing controls are unchanged',()=>{
 assert.doesNotMatch(src('sofia_spatial_reflections.js'),/fetch\(|https?:\/\//);
 assert.match(src('game.js'),/createSpatialReflectionProbe/);
 assert.match(src('game.js'),/spatialProbe\.update/);
 assert.match(src('sofia_streetscape.js'),/visual approximation/);
 assert.match(src('keyboard_controls.js'),/throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space'/);
});
