'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tagBridgeEdges,distanceToSegment}=require('../src/osm_bridge_links');
const {SOURCES}=require('../src/sofia_districts');
test('real tagged OSM bridge line matches only collinear road edges, not underpassing roads',()=>{
  const graph={
    nodes:[{x:0,z:0},{x:30,z:0},{x:15,z:-20},{x:15,z:20}],
    edges:[{a:0,b:1,length:30},{a:2,b:3,length:40}],
    bridges:[{layer:1,points:[{x:0,z:0},{x:30,z:0}]}]
  };
  assert.equal(tagBridgeEdges(graph),1);
  assert.equal(graph.edges[0].bridge,true);
  assert.equal(graph.edges[1].bridge,undefined);
  assert.equal(graph.edges[0].layer,1);
  assert.equal(distanceToSegment({x:15,z:0},graph.bridges[0].points[0],
    graph.bridges[0].points[1]),0);
  assert.equal(tagBridgeEdges(graph),1,'matching is idempotent');
});
test('legacy Mladost OSM bridge ways are not falsely promoted into motor-road bridges',()=>{
  const graph=SOURCES['sofia-mladost-osm'].getGraph();
  assert.ok(graph,'must have verified Mladost OSM source');
  assert.ok(graph.bridges.length>=1);
  // Current OSM bridge lines are not co-linear with drivable road edges.
  // Never invent a drivable flyover from an adjacent footbridge.
  assert.equal(graph.edges.filter(e=>e.bridge).length,0);
  assert.ok(graph.bridges.every(b=>b.points?.length>=2));
});
