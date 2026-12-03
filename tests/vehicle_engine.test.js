'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stepVehicle, roadSurface, ensureState } = require('../src/vehicle_engine');
const { makePlayer, safeInput, stepPlayer, stepNPCs, createNPCs, publicPlayer } = require('../src/race');
const { MAPS, TUNINGS, nearestRoadPoint, spawnPosition } = require('../src/maps');

function run(player, frames, input, map = MAPS[player.mapId]) {
  player.input = safeInput(input);
  for (let i = 0; i < frames; i++) stepPlayer(player, 1 / 60, map);
  return player;
}
test('vehicle acceleration, nitro boost, wheel angle and braking use finite velocity state', () => {
  const base = makePlayer('base', 'Base', 0);
  const boosted = makePlayer('boost', 'Boost', 0);
  run(base, 70, { throttle: 1 });
  run(boosted, 70, { throttle: 1, nitro: true });
  assert.ok(base.speed > 2, 'engine must accelerate');
  assert.ok(boosted.speed > base.speed, 'nitro adds acceleration');
  assert.ok(boosted.nitro < 100);
  assert.ok(boosted.nitro >= 0);
  const before = boosted.speed;
  run(boosted, 90, { brake: 1 });
  assert.ok(boosted.speed < before, 'brakes reduce forward velocity');
  assert.ok(Number.isFinite(boosted.vx) && Number.isFinite(boosted.vz));
  assert.ok(Number.isInteger(boosted.gear) && boosted.gear <= 6);
  assert.ok(Number.isFinite(boosted.rpm));
});
test('drifting reduces lateral tire grip and focus grants steering assistance with a bar', () => {
  const grip = makePlayer('grip','grip',0);
  const drift = makePlayer('drift','drift',0);
  run(grip, 65, { throttle: 1, steer: .6 });
  run(drift, 65, { throttle: 1, steer: .6, handbrake: true });
  assert.ok(Math.abs(grip.yawRate) > 0);
  assert.ok(Math.abs(drift.slip) > Math.abs(grip.slip) + 0.01, 'drift must have higher tire slip');
  const focused = makePlayer('focus','focus',0);
  run(focused, 65, { throttle: 1, steer: .5, focus: true });
  assert.ok(focused.focus < 100 && focused.focus > 0);
  const after = focused.focus;
  run(focused, 50, { throttle: 0 });
  assert.ok(focused.focus > after);
  assert.ok(focused.focus <= 100);
});
test('guard rails prevent cars leaving geometry on every track and damage stays bounded', () => {
  for (const map of Object.values(MAPS)) {
    const p = makePlayer('wall', 'wall', 0, map.id);
    const road = nearestRoadPoint(map, p.x, p.z);
    assert.ok(road.distance < map.width / 2);
    p.x += 100;
    p.vx = 50;
    p.vz = 0;
    stepVehicle(p, safeInput({ throttle: 1 }), 1 / 60, map, TUNINGS.balanced);
    const nearest = nearestRoadPoint(map, p.x, p.z);
    // Real Sofia OSM edges have individually mapped carriageway widths.
    const width=map.realWorld?nearest.width:map.width;
    assert.ok(nearest.distance <= width / 2 + 2.101, map.id + ' road boundary');
    assert.ok(p.damage >= 0 && p.damage <= 100);
    assert.ok(Number.isFinite(p.speed));
    assert.equal(roadSurface(map, p.x, p.z).offroad, nearest.distance > nearest.width * .48);
  }
});
test('handling engine tolerates high-frequency substeps and corrupted optional state', () => {
  const p = makePlayer('a','a',0,'industrial-night');
  p.vx = NaN; p.vz = Infinity; p.focus = -100; p.rpm = NaN;
  ensureState(p);
  assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vz) && Number.isFinite(p.rpm));
  assert.equal(p.focus, 0);
  for (let i=0;i<450;i++) {
    const steer = Math.sin(i * .08);
    stepPlayer(p, 1 / 60, MAPS['industrial-night']);
    p.input = safeInput({ throttle: 1, steer, handbrake: i % 37 < 5 });
  }
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
  assert.ok(Number.isFinite(p.yawRate) && Number.isFinite(p.slip));
  assert.ok(p.nitro >= 0 && p.nitro <= 100);
});
test('police pursuit increases heat with fast close racer, and can arrest a stationary target', () => {
  const map = MAPS['neon-harbor'];
  const p = makePlayer('target','target',0,map.id);
  const npcs = createNPCs(map, 'pursuit');
  const police = npcs.find(n => n.kind === 'police');
  for (let i=0;i<100;i++) {
    police.x = p.x + 2; police.z = p.z + 2;
    police.speed = 0;
    p.speed = 25; // simulate high-speed chase at contact range
    stepNPCs([police], 1/60, map, [p]);
  }
  assert.ok(p.heat > 0);
  p.speed = 0;
  for (let i=0;i<350;i++) {
    police.x = p.x + 2; police.z = p.z + 2; police.speed=0;
    stepNPCs([police], 1/60, map, [p]);
  }
  assert.equal(p.busted, true);
  assert.equal(publicPlayer(p).busted, true);
});
test('ten independently simulated cars retain finite multiplayer states', () => {
  const map = MAPS['red-canyon'];
  const racers = Array.from({length:10},(_,slot)=>makePlayer('id-'+slot,'Racer',slot,map.id));
  for(let frame=0;frame<75;frame++){
    for(const p of racers){
      p.input = safeInput({throttle:1,steer:Math.sin(frame/24+p.slot/5),nitro:p.slot%2===0});
      stepPlayer(p,1/60,map);
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z));
    }
  }
  assert.equal(new Set(racers.map(p=>p.id)).size,10);
});
