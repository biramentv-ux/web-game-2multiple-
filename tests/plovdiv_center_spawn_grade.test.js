'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {MAPS,spawnPosition,nearestRoadPoint}=require('../src/maps');
const world=require('../src/osm/plovdiv_world');
const {sampleGround}=require('../src/osm/plovdiv_surface');
const {makePlayer}=require('../src/race');

test('Plovdiv Center selects ten separated, grade-level audited OSM starts with finite ground',t=>{
 assert.ok(MAPS['plovdiv-osm']?.realWorld);
 const w=world.currentWorld(),g=w.graph;
 assert.equal(w.spawnPoints.length,10);
 assert.equal(w.spawnEdges.length,10);
 const anchor=g.nodes[w.audit.districtAnchors.Center.nodeId];
 const picks=[];
 for(let slot=0;slot<10;slot++){
  const p=spawnPosition('plovdiv-osm',slot,'Center'),edge=g.edges[w.spawnEdges[slot]];
  assert.ok(edge,'source edge exists');
  assert.equal(edge.layer,0);assert.equal(Boolean(edge.bridge),false);assert.equal(Boolean(edge.tunnel),false);
  assert.doesNotMatch(edge.highway,/motorway|trunk/);
  const a=g.nodes[edge.a],b=g.nodes[edge.b];
  assert.ok(Math.hypot(b[0]-a[0],b[1]-a[1])>=11);
  assert.ok(Math.hypot(p.x-anchor[0],p.z-anchor[1])<250);
  assert.equal(p.x,(a[0]+b[0])/2);
  assert.equal(p.z,(a[1]+b[1])/2);
  assert.ok(Number.isFinite(sampleGround(p.x,p.z)));
  assert.ok(picks.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=11));
  // Assert the actual streamed surface packet can draw the selected way.
  const tile=world.tilePayload(world.tileId(p.x,p.z));
  const canonical=edge.osmId.replace(/:(forward|reverse)$/,'');
  assert.ok(tile.edges.some(e=>e[5]===0&&e[6]===0&&e[7].replace(/:(forward|reverse)$/,'')===canonical));
  const nearest=nearestRoadPoint('plovdiv-osm',p.x,p.z);
  assert.ok(nearest.distance<1e-6);
  assert.equal(nearest.layer,0);assert.equal(nearest.bridge,false);
  const player=makePlayer('start-'+slot,'Test',slot,'plovdiv-osm');
  assert.equal(player.x,p.x);assert.equal(player.z,p.z);
  picks.push(p);
 }
 assert.equal(new Set(w.spawnEdges).size,10);
 assert.equal(spawnPosition('plovdiv-osm',10,'Center').x,picks[0].x);
 assert.equal(g.edges.length,61210,'authoritative road graph unchanged');
 t.diagnostic(JSON.stringify({count:picks.length,source:w.spawnEdges.map(id=>g.edges[id].osmId)}));
});
