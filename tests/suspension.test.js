'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MASS_KG, STATIC_BODY_Y_M, STATIC_COMPRESSION_M, WHEELS, ensureSuspension,
  wheelMount, effectiveDifferentialLoad, suspensionStep, publicSuspension, groundHeight
} = require('../src/suspension');
const { resolveVehicleContacts } = require('../src/collisions');
const { MAPS, TUNINGS, nearestRoadPoint, realCity } = require('../src/maps');
const { makePlayer, safeInput, stepPlayer, publicPlayer } = require('../src/race');

test('four independent wheel probes support the chassis at rest on flat ground', () => {
  const p = makePlayer('rest', 'Rest', 0);
  ensureSuspension(p);
  assert.equal(WHEELS.length, 4);
  assert.ok(Math.abs(p.bodyY - STATIC_BODY_Y_M) < 1e-8);
  assert.ok(p.bodyY > .55 && p.bodyY < .8);
  const data = suspensionStep(p, 1/60, 0, 0, TUNINGS.balanced, false);
  assert.equal(data.contactCount, 4);
  assert.ok(Math.abs(data.totalSpringForce - MASS_KG * 9.81) < 1);
  for (const wheel of WHEELS) {
    const w = p.wheels[wheel.id];
    assert.equal(w.contact, true);
    assert.ok(Math.abs(w.compression - STATIC_COMPRESSION_M) < .002);
    assert.ok(Math.abs(w.load - MASS_KG * 9.81 / 4) < 5);
    const worldMount = wheelMount(p, wheel);
    assert.ok(Number.isFinite(worldMount.x) && Number.isFinite(worldMount.y));
  }
});
test('acceleration transfers load toward rear tires; hard braking shifts it forward', () => {
  const accelerating = makePlayer('a', 'Accel', 0);
  const braking = makePlayer('b', 'Brake', 0);
  suspensionStep(accelerating, 1/60, 8, 0, TUNINGS.balanced, false);
  suspensionStep(braking, 1/60, -8, 0, TUNINGS.balanced, false);
  const a = accelerating.wheels, b = braking.wheels;
  assert.ok(a.RL.load + a.RR.load > a.FL.load + a.FR.load);
  assert.ok(b.FL.load + b.FR.load > b.RL.load + b.RR.load);
  assert.ok(accelerating.pitch > 0);
  assert.ok(braking.pitch < 0);
});
test('cornering transfers weight side to side and creates nonzero roll', () => {
  const p = makePlayer('turn', 'Turn', 0);
  suspensionStep(p, 1/60, 1, 8, TUNINGS.grip, false);
  const left = p.wheels.FL.load + p.wheels.RL.load;
  const right = p.wheels.FR.load + p.wheels.RR.load;
  assert.notEqual(left, right);
  assert.ok(p.roll > 0);
});
test('open differential loses traction under unequal rear loads; LSD recovers some', () => {
  const left = 800, right = 5200;
  const open = effectiveDifferentialLoad(left, right, 'open');
  const lsd = effectiveDifferentialLoad(left, right, 'lsd');
  const locked = effectiveDifferentialLoad(left, right, 'locked');
  assert.ok(open < lsd && lsd < locked);
  assert.equal(effectiveDifferentialLoad(-100, NaN, 'open'), 0);
  assert.equal(TUNINGS.speed.differential, 'open');
  assert.equal(TUNINGS.drift.differential, 'locked');
});
test('airborne wheels have no contact, grounded wheels use offroad height field', () => {
  const p = makePlayer('jump', 'Jump', 0);
  p.bodyY = 1.45;
  const airborne = suspensionStep(p, 1/60, 0, 0, TUNINGS.balanced, false);
  assert.equal(airborne.contactCount, 0);
  assert.ok(Object.values(p.wheels).every(w => !w.contact && w.load === 0));
  assert.equal(groundHeight(0, 0, false), 0);
  assert.ok(groundHeight(17, 12, true) < 0);
});
test('real crash impulse separates cars and changes their velocities and damage', () => {
  const a = makePlayer('a', 'A', 0), b = makePlayer('b', 'B', 1);
  a.x = 0; a.z = 0; b.x = 2; b.z = 0;
  a.vx = 20; a.vz = 0; b.vx = -20; b.vz = 0;
  a.yaw = Math.PI/2; b.yaw = -Math.PI/2;
  assert.equal(resolveVehicleContacts([a,b]), 1);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z) >= 3.49);
  assert.ok(a.vx < 0 && b.vx > 0, 'head-on velocities rebound');
  assert.ok(a.damage > 0 && b.damage > 0);
  assert.ok(a.impact > 0 && b.impact > 0);
  assert.ok(Math.abs(a.vx + b.vx) < .00001, 'momentum conservation for equal mass');
});
test('suspension reset and network snapshot are finite, serializable and bounded', () => {
  const p = makePlayer('snapshot', 'Snapshot', 0, 'metro-core');
  p.input = safeInput({ throttle: 1, steer: .3, nitro: true });
  for (let i = 0; i < 120; i++) stepPlayer(p, 1/60, MAPS['metro-core']);
  const snapshot = publicPlayer(p);
  assert.ok(snapshot.rideHeight > 0);
  assert.equal(Object.keys(snapshot.wheels).length, 4);
  assert.ok(Math.abs(snapshot.roll) <= .101);
  assert.ok(Math.abs(snapshot.pitch) <= .081);
  assert.ok(Number.isFinite(snapshot.speed));
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)).wheels, snapshot.wheels);
  const nearest = nearestRoadPoint(MAPS['metro-core'],p.x,p.z);
  assert.ok(nearest.distance <= nearest.width/2 + 2.101);
});
test('fixed-step replay is deterministic on all ready race maps and 10 players', () => {
  function replay(mapId) {
    const cars = Array.from({length:10},(_,i) => makePlayer('p'+i,'Player'+i,i,mapId));
    for(let frame=0;frame<90;frame++){
      for(let i=0;i<cars.length;i++){
        const c=cars[i];
        c.input=safeInput({
          throttle: frame < 75 ? 1 : 0,
          brake: frame >= 75 ? 1 : 0,
          steer: Math.sin(frame*.07 + i*.15)*.7,
          nitro: i%3===0 && frame<50,
          handbrake: i%4===0 && frame%31>24
        });
        stepPlayer(c,1/60,MAPS[mapId]);
      }
    }
    return cars.map(c=>({x:c.x,z:c.z,speed:c.speed,damage:c.damage,
      rideHeight:c.bodyY,pitch:c.pitch,roll:c.roll,
      wheels: Object.values(c.wheels).map(w=>[w.compression,w.load,w.contact])}));
  }
  for(const mapId of Object.keys(MAPS).filter(id=>!MAPS[id].osm||realCity(id)?.getGraph())) {
    const first=replay(mapId),second=replay(mapId);
    assert.deepEqual(first,second, 'deterministic replay on '+mapId);
    for(const c of first){
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z));
      assert.ok(Number.isFinite(c.rideHeight));
      assert.ok(c.wheels.every(w=>w.every((v,i)=>i===2||Number.isFinite(v))));
    }
  }
});
