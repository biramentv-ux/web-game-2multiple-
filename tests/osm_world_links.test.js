'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {toGeo,metersBetween,sharedJunctions,manifest}=require('../src/osm_world_links');
const sofia=require('../src/sofia');
const district=require('../src/sofia_districts');
test('OSM world topology uses real geographic coordinates and refuses fabricated jumps',()=>{
  const a={center:{lat:42.69,lon:23.32},
    nodes:[{x:0,z:0},{x:30,z:0},{x:60,z:0}]};
  const b={center:{lat:42.69,lon:23.32},
    nodes:[{x:0,z:0},{x:30,z:0},{x:60,z:0}]};
  assert.ok(metersBetween(toGeo(a,a.nodes[0]),toGeo(b,b.nodes[0]))<.01);
  assert.equal(sharedJunctions(a,b).length,3);
  const remote={center:{lat:42.65,lon:23.38},nodes:[{x:0,z:0}]};
  assert.equal(sharedJunctions(a,remote).length,0);
  assert.ok(metersBetween(toGeo(a,a.nodes[0]),toGeo(remote,remote.nodes[0]))>5000);
});
test('real Sofia district bounds are disconnected until verified intermediary OSM street tiles exist',()=>{
  const result=manifest({'sofia-osm':sofia,...district.SOURCES});
  assert.equal(result.status,'verified-topology-only');
  assert.equal(result.sectors.length,4);
  assert.ok(result.sectors.every(s=>s.ready));
  assert.equal(result.links.length,0);
  assert.equal(result.seamlessReady,false);
  assert.match(result.limitation,/intermediary OSM street tiles/);
});
