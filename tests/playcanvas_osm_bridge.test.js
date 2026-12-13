'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.join(__dirname, '..');
async function loadBridge() {
  const content = await fs.readFile(path.join(root, 'public/playcanvas_osm_bridge.mjs'), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(content).toString('base64'));
}
const tile = (city = 'Sofia') => ({
  type: 'osm_tile', realOsm: true, city, cell: '0:0',
  terrain: { n: 2, values: [10, 10, 10, 10] },
  edges: [
    [0, 0, 30, 0, 8, 0, 0, 'way:0:forward'],
    [30, 0, 0, 0, 8, 0, 0, 'way:0:reverse'],
    [30, 20, 40, 20, 8, 1, 1, 'bridge:0:forward'],
    [30, 40, 40, 40, 8, -1, 2, 'tunnel:0:forward']
  ]
});
test('read-only renderer faithfully consumes exact OSM surface coordinates', async () => {
  const { describeOsmTileForPlayCanvas } = await loadBridge();
  const packet = tile();
  const before = JSON.stringify(packet);
  const out = describeOsmTileForPlayCanvas(packet, { city: 'sofia' });
  assert.equal(JSON.stringify(packet), before);
  assert.equal(out.city, 'sofia');
  assert.equal(out.cell, '0:0');
  assert.equal(out.acceptedRoads, 1);
  assert.equal(out.roadPositions.length, 18);
  assert.equal(out.terrainPositions.length, 18);
  assert.ok(out.roadPositions.includes(30));
  assert.ok(out.roadPositions.some((y, i) => i % 3 === 1 && Math.abs(y - 10.063) < 1e-4));
  assert.ok(!out.roadPositions.includes(40));
  assert.equal(out.skippedRoads, 2);
});
test('rejects unverified/mixed city data and unsafe terrain, fails closed', async () => {
  const { describeOsmTileForPlayCanvas: build } = await loadBridge();
  const packet = tile();
  assert.throws(() => build(packet, { city: 'plovdiv' }), /wrong-city/);
  assert.throws(() => build({ ...packet, realOsm: false }, { city: 'sofia' }), /Unverified/);
  assert.throws(() => build({ ...packet, cell: '../secret' }, { city: 'sofia' }), /Unverified/);
  assert.throws(() => build({ ...packet, terrain: { n: 2, values: [] } }, { city: 'sofia' }), /terrain/);
  assert.throws(() => build(packet, { city: 'unknown' }), /city/);
});
test('terrain no-data and unverified layer/bridge/tunnel geometry omitted', async () => {
  const { describeOsmTileForPlayCanvas: build } = await loadBridge();
  const bad = tile('Plovdiv');
  bad.terrain.values[1] = null;
  const out = build(bad, { city: 'plovdiv' });
  assert.equal(out.terrainPositions.length, 0);
  assert.equal(out.roadPositions.length, 0);
  assert.equal(out.acceptedRoads, 0);
  const wrong = tile('Sofia');
  wrong.edges[0][0] = 9000;
  const out2 = build(wrong, { city: 'sofia' });
  assert.equal(out2.acceptedRoads, 0);
});
test('positive and negative tile cell offsets preserve server x/z without reprojection', async () => {
  const { describeOsmTileForPlayCanvas: build } = await loadBridge();
  const packet = tile(); packet.cell = '-1:1';
  packet.edges = [[-512, 512, -480, 512, 8, 0, 0, 'known:0:forward']];
  const result = build(packet, { city: 'sofia' });
  assert.equal(result.acceptedRoads, 1);
  assert.ok(result.terrainPositions.includes(-512));
  assert.ok(result.terrainPositions.includes(1024));
});
test('server cars are copied as frozen presentation poses; no extrapolation or writes', async () => {
  const { readOnlyVehiclePoses } = await loadBridge();
  const raw = {cars: [
    {id:'p1',x:10,y:2,z:33,yaw:1.75, speed:55},
    {id:'p2',x:-2,z:20,yaw:0.1},
    {id:'bad',x:Infinity,z:4,yaw:0}
  ]};
  const before = JSON.stringify(raw);
  const poses = readOnlyVehiclePoses(raw);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(poses, [
    {id:'p1',x:10,y:2,z:33,yaw:1.75},
    {id:'p2',x:-2,y:0,z:20,yaw:0.1}
  ]);
  assert.equal(Object.isFrozen(poses[0]), true);
  assert.equal(Object.isFrozen(poses), true);
  assert.equal(readOnlyVehiclePoses({cars:Array.from({length:20},(_,i)=>({id:String(i),x:0,z:0,yaw:0}))}).length,10);
});
test('PlayCanvas GPU consumer has no transport, physics, or city transformation imports', async () => {
  const p = await fs.readFile(path.join(root,'public/playcanvas_osm_layer.mjs'),'utf8');
  assert.match(p,/MeshInstance/);
  assert.match(p,/describeOsmTileForPlayCanvas/);
  assert.doesNotMatch(p,/WebSocket|fetch\(|geolocation|city_profiles|physics|collisions|network|remoteSnapshot/);
  const a = await fs.readFile(path.join(root,'public/playcanvas_osm_bridge.mjs'),'utf8');
  assert.doesNotMatch(a,/WebSocket|fetch\(|geolocation|\bwindow\b|\bdocument\b/);
});

test('opt-in GPU preview fixture remains explicitly synthetic and never joins a race', async () => {
  const app = await fs.readFile(path.join(root, 'public/playcanvas_preview_app.mjs'), 'utf8');
  assert.match(app, /mountOsmVisualTile\(app, fixture/);
  assert.match(app, /bridge-fixture/);
  assert.match(app, /synthetic-fixture:0:forward/);
  assert.match(app, /fixtureOnly: true/);
  const game = await fs.readFile(path.join(root, 'public/game.js'), 'utf8');
  assert.doesNotMatch(game, /playcanvas_osm_bridge|playcanvas_osm_layer|bridge-fixture/);
  const html = await fs.readFile(path.join(root, 'public/index.html'), 'utf8');
  assert.match(html, /PlayCanvas 3D Lab/);
});
