'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
function src(n){return fs.readFileSync(path.join(root,n),'utf8');}
test('Plovdiv remains unavailable until independently imported OSM and DEM are present',()=>{
 const maps=require('../src/maps'),{cityProfile}=require('../src/osm/city_profiles');
 const data=require('../scripts/qa_plovdiv_data.cjs').run();
 if(!data.ready){
   assert.equal(maps.MAPS['plovdiv-osm'],undefined);
   assert.equal(maps.worldForMap('plovdiv-osm'),null);
 }else{
   assert.equal(data.city,'Plovdiv');
   assert.equal(maps.MAPS['plovdiv-osm'].realWorld,true);
   const p=maps.spawnPosition('plovdiv-osm',0);
   assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z));
   const nearest=maps.nearestRoadPoint('plovdiv-osm',p.x,p.z);
   assert.equal(nearest.kind,'osm');
   assert.ok(nearest.distance<2);
   assert.notDeepEqual(cityProfile('sofia').origin,cityProfile('plovdiv').origin);
 }
});
test('client isolates geographic tiles and preserves phone + QWERTY controls',()=>{
 const osm=src('public/osm_world.js'),game=src('public/game.js');
 assert.match(osm,/activeCity==='plovdiv'&&packet.city!=='Plovdiv'/);
 assert.match(osm,/if\(activeCity!==city\)received.clear\(\)/);
 assert.match(game,/data-map="plovdiv-osm"/.test(src('public/index.html')) ? /plovdivButton/ : /!!DUMMY!!/);
 assert.match(src('public/index.html'),/data-map="plovdiv-osm" hidden/);
 assert.match(src('public/keyboard_controls.js'),/throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space'/);
 assert.match(src('public/index.html'),/data-control="reverse"/);
});
test('Plovdiv height samples never come from the Sofia DEM',()=>{
 const surface=src('src/osm/plovdiv_surface.js'),
  roads=src('src/osm/plovdiv_world.js'),
  renderer=src('public/game.js');
 assert.match(surface,/plovdiv_copdem_glo30\.json\.gz/);
 assert.match(surface,/cityProfile\('plovdiv'\)/);
 assert.match(roads,/plovdiv_streetscape/);
 assert.match(roads,/graph.city!=='Plovdiv'/);
 assert.match(renderer,/city:TRACK.id==='plovdiv-osm'\?'plovdiv':'sofia'/);
 assert.match(src('server.js'),/const city=worldForMap\(room.mapId\)/);
});
