'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { server, wss } = require('../server');

function waitFor(ws, type, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('Timeout waiting for ' + type)); }, 5000);
    function cleanup() { clearTimeout(timer); ws.off('message', onMessage); }
    function onMessage(buffer) {
      let value;
      try { value = JSON.parse(buffer.toString()); } catch { return; }
      if (value.type === type && predicate(value)) { cleanup(); resolve(value); }
    }
    ws.on('message', onMessage);
  });
}
test('two real sockets join the same room, QR link exists, and countdown is shared', async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  const a = new WebSocket('ws://127.0.0.1:' + port + '/ws');
  const b = new WebSocket('ws://127.0.0.1:' + port + '/ws');
  try {
    await Promise.all([once(a, 'open'), once(b, 'open')]);
    const first = waitFor(a, 'welcome');
    a.send(JSON.stringify({ type: 'create', name: 'Alpha' }));
    const created = await first;
    assert.match(created.code, /^[0-9]{6}$/);
    const second = waitFor(b, 'welcome');
    b.send(JSON.stringify({ type: 'join', name: 'Beta', code: created.code }));
    const joined = await second;
    assert.equal(joined.code, created.code);
    const qr = await fetch(origin + '/api/qr?room=' + created.code);
    assert.equal(qr.status, 200);
    assert.match(await qr.text(), /<svg/);
    const roomA = waitFor(a, 'room', r => r.status === 'countdown');
    const roomB = waitFor(b, 'room', r => r.status === 'countdown');
    a.send(JSON.stringify({ type: 'start' }));
    const [r1, r2] = await Promise.all([roomA, roomB]);
    assert.equal(r1.players.length, 2);
    assert.equal(r2.countdownUntil, r1.countdownUntil);
    const stateA = waitFor(a, 'state', s => s.cars.length === 2);
    const stateB = waitFor(b, 'state', s => s.cars.length === 2);
    a.send(JSON.stringify({ type: 'input', input: { throttle: 1, steer: .2 } }));
    const [s1, s2] = await Promise.all([stateA, stateB]);
    assert.deepEqual(s1.cars.map(c => c.id), s2.cars.map(c => c.id));
    const missing = await fetch(origin + '/api/qr?room=000000');
    // The random room number could itself be 000000, so only reject if not the issued code.
    if (created.code !== '000000') assert.equal(missing.status, 404);
  } finally {
    a.close(); b.close();
    await Promise.all([once(a, 'close'), once(b, 'close')]);
    await new Promise(resolve => wss.close(resolve));
    await new Promise(resolve => server.close(resolve));
  }
});
