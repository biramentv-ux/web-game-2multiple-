'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto');
const THREE=require('three');
globalThis.__DYRAK_MAPPED_THREE=THREE;
// Resolve both source modules through data URLs, keeping browser imports real.
const modUrl=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const mappedDataUrl=modUrl(fs.readFileSync(path.join(__dirname,'../public/plovdiv_mapped_objects_data.js'),'utf8'));
const mappedModuleUrl=modUrl(fs.readFileSync(path.join(__dirname,'../public/plovdiv_mapped_objects.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';","const THREE=globalThis.__DYRAK_MAPPED_THREE;")
 .replace("from '/plovdiv_mapped_objects_data.js'","from '"+mappedDataUrl+"'"));

const ROOT=path.join(__dirname,'..');
const {PROFILES}=require('../src/osm/city_profiles');
const {MAPS,spawnPosition,nearestRoadPoint,safeDistrictId}=require('../src/maps');
const FEATURE=require('../src/osm/urban_features');
const SOURCE_PINS={
 Sofia:{pack:'faf6c182f4051825d403d4fda93f9f405235276228e01a36eab5fa9ca509f315',
  manifest:'aabf5bd72145bd992bd87b8271528263b09d6e9594e64b767c5391fd10711bda'},
 Plovdiv:{pack:'cbd6ebcb33c15a8dc47f41a10aa1d0f9afc80847a822fb74a0210631cd6d7ff2',
  manifest:'e7e3095bab5f4ecd76adbe67491762ad81569a326141d239455dfc595c442c0e'}
};
const WORLD={Sofia:require('../src/osm/sofia_world'),
 Plovdiv:require('../src/osm/plovdiv_world')};
test('Sofia and Plovdiv visual packs match the original ODbL road source and every cell SHA',()=>{
 for(const [city,worldModule] of Object.entries(WORLD)){
  const dir=path.join(ROOT,'data/osm',city.toLowerCase());
  for(const [name,file] of [['pack','city_features.pack'],['manifest','city_features_manifest.json']]){
   const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,file))).digest('hex');
   assert.equal(actual,SOURCE_PINS[city][name],'immutable verified '+city+' '+file);
  }
  const world=worldModule.currentWorld();
  const options={roadSourceSha:world.graph.source.sourceSha256,
   roadGraphSha:world.audit.graphSha256};
  const source=FEATURE.manifest(city,options.roadSourceSha,options.roadGraphSha);
  assert.equal(source.meta.sourceSha256,world.graph.source.sourceSha256);
  assert.equal(source.meta.license,'ODbL-1.0');
  assert.match(source.meta.attribution,/OpenStreetMap/);
  const summed={signals:0,tram:0,roundabouts:0,boulevards:0,pedestrian:0};
  for(const entry of source.meta.tiles){
   const tile=FEATURE.tile(city,entry.id,options);
   assert.ok(tile);
   for(const kind of Object.keys(summed))summed[kind]+=tile[kind].length;
  }
  for(const kind of Object.keys(summed))assert.equal(summed[kind],source.meta.stats[kind]);
  assert.throws(()=>FEATURE.manifest(city,'0'.repeat(64),options.roadGraphSha));
 }
 const sofia=FEATURE.stats('Sofia',{roadSourceSha:WORLD.Sofia.currentWorld().graph.source.sourceSha256,
  roadGraphSha:WORLD.Sofia.currentWorld().audit.graphSha256});
 const plovdiv=FEATURE.stats('Plovdiv',{roadSourceSha:WORLD.Plovdiv.currentWorld().graph.source.sourceSha256,
  roadGraphSha:WORLD.Plovdiv.currentWorld().audit.graphSha256});
 assert.ok(sofia.tram>1000&&sofia.signals>100);
 assert.equal(plovdiv.tram,0,'Plovdiv cannot receive invented tram tracks');
 assert.ok(plovdiv.signals>100&&plovdiv.roundabouts>100);
});
test('all eight selectable district spawn choices are on real grade-level OSM streets',()=>{
 for(const [city,id] of [['Sofia','sofia-osm'],['Plovdiv','plovdiv-osm']]){
  const world=WORLD[city].currentWorld();
  const profile=PROFILES[city.toLowerCase()];
  assert.deepEqual(MAPS[id].districts,Object.keys(profile.districts));
  for(const district of MAPS[id].districts){
   const anchor=world.graph.nodes[world.audit.districtAnchors[district].nodeId];
   const cars=Array.from({length:10},(_,i)=>spawnPosition(id,i,district));
   const npc=require('../src/race').createNPCs(id,'explore',district);
   assert.equal(npc.length,8,'district-specific real OSM traffic density');
   for(const traffic of npc){
    assert.ok(Math.hypot(traffic.x-anchor[0],traffic.z-anchor[1])<760);
    assert.ok(nearestRoadPoint(id,traffic.x,traffic.z).distance<.15);
   }
   assert.equal(cars.length,10);
   for(const car of cars){
    assert.ok(nearestRoadPoint(id,car.x,car.z).distance<.15,
      'Verified source-backed spawn '+city+' '+district);
    assert.ok(Number.isFinite(car.yaw));
    assert.ok(Math.hypot(car.x-anchor[0],car.z-anchor[1])<800);
   }
   for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)
    assert.ok(Math.hypot(cars[i].x-cars[j].x,cars[i].z-cars[j].z)>10);
  }
  assert.equal(safeDistrictId(id,'not-real'),'Center','unknown client district must fail safe');
 }
 assert.equal(safeDistrictId('neon-harbor','Komatevo'),null);
});
test('3D OSM transit, pedestrian, roundabout and signal visuals follow verified feature arrays',async()=>{
 globalThis.__DYRAK_FEATURE_THREE=THREE;
 const source=fs.readFileSync(path.join(ROOT,'public/city_osm_features.js'),'utf8')
  .replace("import * as THREE from '/vendor/three.module.js';",
   'const THREE=globalThis.__DYRAK_FEATURE_THREE;')
  .replace("from '/plovdiv_mapped_objects.js'","from '"+mappedModuleUrl+"'");
 const {generateCityOsmFeatures}=await import('data:text/javascript;base64,'+
  Buffer.from(source).toString('base64'));
 for(const city of ['Sofia','Plovdiv']){
  const world=WORLD[city].currentWorld();
  const anchor=world.graph.nodes[world.audit.districtAnchors.Center.nodeId];
  const cell=WORLD[city].tileId(anchor[0],anchor[1]);
  const tile=WORLD[city].tilePayload(cell,world);
  const visual=generateCityOsmFeatures(tile,()=>0,{quality:'high',mobile:false});
  assert.equal(visual.name.startsWith(city),true);
  assert.ok(visual.userData.cityFeatureSummary);
  const expected=tile.urbanFeatures;
  if(city==='Sofia'&&expected.tram.length)
   assert.ok(visual.getObjectByName('OpenStreetMap railway=tram / visual gauge approximation'));
  if(city==='Plovdiv')assert.equal(visual.getObjectByName(
    'OpenStreetMap railway=tram / visual gauge approximation'),undefined);
  visual.traverse(obj=>{if(obj.geometry)obj.geometry.dispose();
   if(obj.material){const list=Array.isArray(obj.material)?obj.material:[obj.material];
    for(const material of list)material.dispose();}});
 }
});
test('city picker and provenance are bundled with source-backed rendered world',()=>{
 const html=fs.readFileSync(path.join(ROOT,'public/index.html'),'utf8');
 const game=fs.readFileSync(path.join(ROOT,'public/game.js'),'utf8');
 const world=fs.readFileSync(path.join(ROOT,'public/osm_world.js'),'utf8');
 assert.match(html,/id="district-choice"/);
 assert.match(game,/updateCityDistrictPicker/);
 assert.match(game,/districtId:mapCatalog\[selectedMapId\]/);
 assert.match(game,/TRACK.id==='plovdiv-osm'/);
 assert.match(world,/generateCityOsmFeatures/);
 assert.match(fs.readFileSync(path.join(ROOT,'public/sw.js'),'utf8'),/city_osm_features\.js/);
 assert.match(fs.readFileSync(path.join(ROOT,'public/keyboard_controls.js'),'utf8'),
 /throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space'/);
});
