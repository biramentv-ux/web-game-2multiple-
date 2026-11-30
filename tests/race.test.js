'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { safeName, safeInput, makePlayer, resetPlayer, stepPlayer, updateCheckpoint, publicPlayer, TRACK } = require('../src/race');

test('names are bounded and stripped of markup/control chars', () => {
  assert.equal(safeName('<script>Hello</script>'), 'scriptHelloscript');
  assert.equal(safeName(' '), 'Шофьор');
  assert.ok(safeName('123456789012345678901234').length <= 18);
});
test('input controls cannot inject NaN, infinity or out-of-range values', () => {
  assert.deepEqual(safeInput({ throttle: Infinity, brake: -12, steer: 90, nitro: 'true', handbrake: true }),
    { throttle: 0, brake: 0, steer: 1, nitro: false, handbrake: true });
});
test('two players receive separate identities and predictable starting places', () => {
  const first = makePlayer('a', 'Alice', 0), second = makePlayer('b', 'Bob', 1);
  assert.notEqual(first.color, second.color);
  assert.notEqual(first.z, second.z);
  assert.equal(first.checkpoint, 0);
  assert.equal(second.checkpoint, 0);
});
test('server physics accelerates, steers and uses finite nitro capacity', () => {
  const p = makePlayer('a', 'Alice', 0);
  p.input = safeInput({ throttle: 1, steer: .8, nitro: true });
  for (let i = 0; i < 50; i++) stepPlayer(p, .033);
  assert.ok(p.speed > 0 && p.speed < 89);
  assert.ok(p.nitro < 100);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw));
  p.input = safeInput({ brake: 1 });
  for (let i = 0; i < 50; i++) stepPlayer(p, .033);
  assert.ok(p.speed < 5);
  assert.ok(p.nitro > 0);
  resetPlayer(p);
  assert.equal(p.speed, 0);
  assert.equal(p.checkpoint, 0);
});
test('sequential checkpoints prevent skipping the course and detect finish', () => {
  const p = makePlayer('x', 'x', 0);
  p.x = 0; p.z = TRACK.rz;
  assert.equal(updateCheckpoint(p), false);
  assert.equal(p.checkpoint, 0);
  for (let i = 0; i < 4; i++) {
    p.x = Math.cos(TRACK.checkpoints[i]) * TRACK.rx;
    p.z = Math.sin(TRACK.checkpoints[i]) * TRACK.rz;
    assert.equal(updateCheckpoint(p), i === 3);
    assert.equal(p.checkpoint, i + 1);
  }
  assert.equal(publicPlayer(p).checkpoint, 4);
});
