'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  safeName, safeInput, makePlayer, resetPlayer, stepPlayer, updateCheckpoint,
  publicPlayer, createNPCs, stepNPCs, separateCars
} = require('../src/race');
const {
  MAPS, MIN_PLAYERS, MAX_PLAYERS, DEFAULT_MAP_ID, CHECKPOINT_ANGLES, TUNINGS, PAINTS,
  safeMapId, safeCapacity, safeTune, safePaint, safeMode,
  pointOnTrack, spawnPosition, distanceToRoad
} = require('../src/maps');

test('names are bounded and stripped of markup/control chars', () => {
  assert.equal(safeName('<script>Hello</script>'), 'scriptHelloscript');
  assert.equal(safeName(' '), 'Шофьор');
  assert.ok(safeName('123456789012345678901234').length <= 18);
});
test('input controls cannot inject NaN, infinity or out-of-range values', () => {
  assert.deepEqual(safeInput({ throttle: Infinity, brake: -12, steer: 90, nitro: 'true', handbrake: true }),
    { throttle: 0, brake: 0, steer: 1, nitro: false, handbrake: true, focus: false });
});
test('map selectors, capacity, garage tuning and paint are validated', () => {
  assert.equal(Object.keys(MAPS).length, 10);
  for(const name of ['sofia-lozenets-osm','sofia-mladost-osm','sofia-lyulin-osm'])
    assert.ok(MAPS[name]?.osm,name+' must be an OSM map');
  assert.ok(MAPS['sofia-osm'].osm,'Sofia must use actual external road geometry');
  assert.ok(MAPS['plovdiv-osm'].osm,'real OSM maps are distinct from procedural circuits');
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, 10);
  assert.equal(safeCapacity(30), 10);
  assert.equal(safeCapacity(-1), 2);
  assert.equal(safeCapacity(7), 7);
  assert.equal(safeCapacity('bad'), 2);
  assert.equal(safeMapId('unknown'), DEFAULT_MAP_ID);
  assert.equal(safeTune('unknown'), 'balanced');
  assert.equal(safePaint('hack', 5), Object.keys(PAINTS)[5]);
  assert.equal(safeMode('secret'), 'circuit');
  assert.equal(safeMode('pursuit'), 'pursuit');
  assert.equal(safeMode('explore'), 'explore');
  assert.equal(Object.keys(TUNINGS).length, 4);
});
test('all 10 starting slots are unique and lie on each road map', () => {
  for (const map of Object.values(MAPS).filter(m=>!m.osm)) {
    const spawns = Array.from({ length: 10 }, (_, slot) => spawnPosition(map, slot));
    for (let i = 0; i < spawns.length; i++) {
      assert.ok(distanceToRoad(map, spawns[i].x, spawns[i].z) < map.width / 2, map.id);
      for (let j = i + 1; j < spawns.length; j++) {
        assert.ok(Math.hypot(spawns[i].x - spawns[j].x, spawns[i].z - spawns[j].z) > 3, map.id + ' spawn overlap');
      }
    }
  }
});
test('maps have visibly different geometry and symmetric checkpoints', () => {
  const points = Object.values(MAPS).filter(m=>!m.osm).map(map => pointOnTrack(map, .8));
  assert.equal(new Set(points.map(p => Math.round(p.x))).size, 5);
  assert.equal(CHECKPOINT_ANGLES.length, 4);
  for (const map of Object.values(MAPS).filter(m=>!m.osm)) {
    const left = pointOnTrack(map, Math.PI);
    assert.ok(Math.abs(left.x) > 60);
  }
});
test('server physics accelerates, steers and uses finite nitro capacity', () => {
  const p = makePlayer('a', 'Alice', 0, 'red-canyon', 'violet', 'speed');
  const q = makePlayer('b', 'Bob', 1);
  assert.notEqual(p.color, q.color);
  assert.notEqual(p.z, q.z);
  assert.equal(p.tune, 'speed');
  p.input = safeInput({ throttle: 1, steer: .8, nitro: true });
  for (let i = 0; i < 50; i++) stepPlayer(p, .033);
  assert.ok(p.speed > 0 && p.speed < 101);
  assert.ok(p.nitro < 100);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw));
  p.input = safeInput({ brake: 1 });
  for (let i = 0; i < 50; i++) stepPlayer(p, .033);
  assert.ok(p.speed < 5);
  resetPlayer(p, 'alpine-pass');
  assert.equal(p.speed, 0);
  assert.equal(p.mapId, 'alpine-pass');
  assert.equal(p.paint, 'violet');
  assert.equal(p.tune, 'speed');
});
test('sequential checkpoints require two laps, no instant finish', () => {
  for (const map of Object.values(MAPS).filter(m=>!m.osm)) {
    const p = makePlayer('x', 'x', 0, map.id);
    const other = pointOnTrack(map, Math.PI / 2);
    p.x = other.x; p.z = other.z;
    assert.equal(updateCheckpoint(p), false);
    assert.equal(p.checkpoint, 0);
    for (let i = 0; i < map.laps * 4; i++) {
      const target = pointOnTrack(map, CHECKPOINT_ANGLES[i % 4]);
      p.x = target.x; p.z = target.z;
      assert.equal(updateCheckpoint(p), i === map.laps * 4 - 1);
      assert.equal(p.checkpoint, i + 1);
    }
    assert.equal(publicPlayer(p).checkpoint, map.laps * 4);
    assert.equal(updateCheckpoint(p), false);
  }
});
test('NPC traffic and police are deterministic, limited and physically finite', () => {
  for (const map of Object.values(MAPS).filter(m=>!m.osm)) {
    const p = makePlayer('x', 'Alice', 0, map.id);
    const traffic = createNPCs(map, 'circuit');
    const pursuit = createNPCs(map, 'pursuit');
    assert.equal(traffic.length, map.city ? 8 : 5);
    assert.equal(pursuit.length, map.city ? 10 : 7);
    assert.equal(pursuit.filter(n => n.kind === 'police').length, 2);
    for (let i = 0; i < 70; i++) stepNPCs(pursuit, .033, map, [p]);
    for (const npc of pursuit) assert.ok(Number.isFinite(npc.x) && Number.isFinite(npc.z));
    assert.equal(pursuit[0].kind, 'traffic');
  }
});
test('close cars are separated without teleporting to unrelated coordinates', () => {
  const a = makePlayer('a', 'a', 0), b = makePlayer('b', 'b', 1);
  b.x = a.x; b.z = a.z;
  separateCars([a,b]);
  assert.ok(Math.hypot(a.x-b.x, a.z-b.z) > 3);
});
