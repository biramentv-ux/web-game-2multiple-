'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Plovdiv');
const manifest=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'),'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const original=JSON.parse(fs.readFileSync(path.join(root,'data/osm/plovdiv/qa_report.json')));
const meta=JSON.parse(fs.readFileSync(path.join(root,'data/osm/plovdiv/streetscape_manifest.json')));
const profile=require('../src/osm/city_profiles').cityProfile('plovdiv');
const names=new Set();
test('all available verified 512m Plovdiv road cells are present exactly once',()=>{
  assert.equal(manifest.city,'Plovdiv');
  assert.match(manifest.coverageKind,/NOT full municipality/);
  assert.equal(manifest.schema,'dyrak-unreal-osm-city-manifest-v1');
  assert.equal(manifest.purpose,'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE');
  assert.equal(manifest.roadCells,original.tileCount);
  assert.equal(manifest.roadCells,470);
  assert.deepEqual(manifest.bbox,profile.bbox);
  assert.deepEqual(manifest.origin,profile.origin);
  assert.equal(manifest.tileSizeMeters,512);
  assert.equal(manifest.graphSha256,original.graphSha256);
  assert.equal(manifest.license,'ODbL-1.0');
  assert.equal(manifest.uniqueOSMBuildingRecords,meta.stats.buildings);
  assert.equal(manifest.graphRoadEdges,original.edgeCount);
  assert.equal(manifest.graphNodes,original.nodeCount);
});
test('all 470 visual tile files have matching source SHA, complete DSM and checksums',()=>{
  let total=0;
  let roads=0;
  for(const entry of manifest.tiles){
    assert.match(entry.id,/^-?\d+:-?\d+$/);
    assert.match(entry.file,/^Tiles\/tile_[np]\d+_[np]\d+\.json$/);
    assert.ok(!names.has(entry.id));names.add(entry.id);
    const bytes=fs.readFileSync(path.join(base,entry.file));
    total+=bytes.length;
    assert.equal(bytes.length,entry.bytes,entry.id);
    assert.equal(sha(bytes),entry.sha256,entry.id);
    const tile=JSON.parse(bytes);
    assert.equal(tile.purpose,'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE');
    assert.equal(tile.city,'Plovdiv');
    assert.equal(tile.realOsm,true);
    assert.equal(tile.cell,entry.id);
    assert.deepEqual(tile.origin,profile.origin);
    assert.equal(tile.provenance.roadSourceSha256,manifest.snapshotSha256);
    assert.equal(tile.provenance.auditedGraphSha256,manifest.graphSha256);
    assert.equal(tile.provenance.license,'ODbL-1.0');
    assert.equal(tile.terrain.n**2,tile.terrain.values.length);
    assert.equal(tile.edges.length,entry.edgeOccurrences);
    assert.equal(tile.streetscape.buildings.length,entry.buildingOccurrences);
    assert.equal(tile.streetscape.trees.length,entry.trees);
    assert.equal(tile.streetscape.lamps.length,entry.lamps);
    assert.ok(tile.edges.length>0);
    for(const edge of tile.edges){
      assert.ok(edge.length>=8&&edge.slice(0,7).every(Number.isFinite));
    }
    roads+=entry.edgeOccurrences;
  }
  assert.equal(manifest.tiles.length,470);
  assert.equal(names.size,470);
  assert.equal(manifest.payloadBytes,total);
  assert.equal(manifest.edgeOccurrences,roads);
});
test('four verified districts resolve only to real exported cells',()=>{
  assert.deepEqual(manifest.districtTiles,{
    Center:'0:-1',Trakia:'7:-3',Karshiyaka:'-1:3',Komatevo:'-8:-8'
  });
  for(const [district,id] of Object.entries(manifest.districtTiles)){
    assert.ok(names.has(id),district);
    assert.ok(manifest.tiles.some(x=>x.id===id&&x.edgeOccurrences>0));
  }
});
test('heightmaps are explicitly DSM, not measured 3D decks or phototextures',()=>{
  assert.equal(manifest.terrainRoadDeckSurveyed,false);
  assert.equal(manifest.terrainBridgeClearanceSurveyed,false);
  assert.equal(manifest.terrainValidCoverage,1);
  assert.match(manifest.coverageKind,/rectangular urban BBOX/);
  assert.match(manifest.terrainSource,/Copernicus/);
  assert.equal(manifest.source,'OpenStreetMap/Geofabrik Bulgaria snapshot 2026-12-01');
  assert.equal(manifest.attribution,'© OpenStreetMap contributors');
});
test('exporter is source-pinned, read-only to gameplay, deterministic and reversible',()=>{
  const exporter=fs.readFileSync(path.join(root,'unreal/tools/export_verified_plovdiv_city.cjs'),'utf8');
  assert.match(exporter,/currentWorld,tilePayload/);
  assert.match(exporter,/qaPlovdiv\(\{requireData:true\}\)/);
  assert.match(exporter,/sha\(fs\.readFileSync\(target\)\)/);
  assert.match(exporter,/mode==='check'/);
  assert.doesNotMatch(exporter,/WebSocket|ChaosVehicle|SetActorLocation|GoogleMaps/);
});
