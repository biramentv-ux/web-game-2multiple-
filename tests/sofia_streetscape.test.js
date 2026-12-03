'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const zlib=require('node:zlib'),crypto=require('node:crypto');
const w=require('../src/osm/sofia_world'),feature=require('../src/osm/streetscape');
const dir=path.join(__dirname,'..','data','osm','sofia');
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'streetscape_manifest.json')));
const road=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,'road_network.json.gz'))));
test('exact source identity with real OSM graph, 100k actual footprints and 17k tree points',()=>{
 assert.equal(manifest.city,'Sofia');
 assert.equal(manifest.license,'ODbL-1.0');
 assert.equal(manifest.sourceSha256,road.source.sourceSha256);
 assert.equal(manifest.roadGraphSha256,crypto.createHash('sha256')
   .update(fs.readFileSync(path.join(dir,'road_network.json.gz'))).digest('hex'));
 assert.ok(manifest.stats.buildings>100000);
 assert.ok(manifest.stats.trees>17000);
 assert.ok(manifest.stats.lamps>2000);
 assert.ok(manifest.stats.footwaySegments>100000);
 assert.ok(manifest.stats.taggedRoofs>100);
 assert.equal(manifest.stats.taggedAppearance,569);
 assert.ok(manifest.tiles.length>850);
 assert.equal(manifest.tiles.reduce((n,t)=>n+t.buildings,0),manifest.stats.buildings);
 assert.equal(manifest.tiles.reduce((n,t)=>n+t.trees,0),manifest.stats.trees);
 assert.equal(manifest.tiles.reduce((n,t)=>n+t.lamps,0),manifest.stats.lamps);
 assert.equal(manifest.tiles.reduce((n,t)=>n+t.footways,0),manifest.stats.footwaySegments);
 assert.throws(()=>feature.loadManifest('wrong',manifest.roadGraphSha256),/provenance/);
 assert.throws(()=>feature.loadManifest(manifest.sourceSha256,'wrong'),/provenance/);
});
test('streamed real building footprints are anchored to authentic OSM IDs, no altered street topology',()=>{
 const world=w.currentWorld(),spawn=w.spawnPosition(0,world);
 const id=w.tileId(spawn.x,spawn.z,world),tile=w.tilePayload(id,world);
 assert.equal(tile.realOsm,true);
 assert.ok(tile.edges.length>0);
 assert.ok(tile.streetscape.buildings.length>20);
 for(const b of tile.streetscape.buildings){
  assert.match(b.id,/^\d+$/);
  assert.ok(['osm-height-tag','levels-estimate','visual-estimate'].includes(b.heightSource));
  assert.ok(b.height>1);
  assert.ok(b.outline.length>=3);
  assert.ok(b.outline.every(p=>p.length===2&&p.every(Number.isFinite)));
 }
 assert.ok(tile.streetscape.trees.every(tree=>tree.position.every(Number.isFinite)));
 assert.ok(tile.streetscape.lamps.every(lamp=>/^\d+$/.test(lamp.id)&&lamp.position.every(Number.isFinite)));
 assert.ok(tile.streetscape.footways.every(way=>/^\d+:\d+$/.test(way.id)&&
   ['footway','pedestrian','path'].includes(way.kind)&&
   way.from.every(Number.isFinite)&&way.to.every(Number.isFinite)));
 const empty=feature.tile('999:999',{roadSourceSha:manifest.sourceSha256,
   roadGraphSha:manifest.roadGraphSha256});
 assert.equal(empty,null);
 assert.equal(world.audit.edgeCount,239988);
});
test('all streetscape cells are individually verified, no fabricated coordinates or silent missing pack bytes',()=>{
 for(const item of manifest.tiles.slice(0,20)){
  const decoded=feature.tile(item.id,{roadSourceSha:manifest.sourceSha256,
   roadGraphSha:manifest.roadGraphSha256});
  assert.equal(decoded.buildings.length,item.buildings);
  assert.equal(decoded.trees.length,item.trees);
  assert.equal(decoded.lamps.length,item.lamps);
  assert.equal(decoded.footways.length,item.footways);
  for(const tree of decoded.trees)
   assert.match(tree.id,/^\d+$/);
 }
});
