'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { server, wss, rooms, simulateRoom } = require('../server');
const { checkpointPosition, MAPS } = require('../src/maps');

function waitFor(ws, type, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('Timeout waiting for ' + type)); }, 8000);
    function cleanup() { clearTimeout(timer); ws.off('message', onMessage); }
    function onMessage(buffer) {
      let value;
      try { value = JSON.parse(buffer.toString()); } catch { return; }
      if (value.type === type && predicate(value)) { cleanup(); resolve(value); }
    }
    ws.on('message', onMessage);
  });
}
function send(ws, data) { ws.send(JSON.stringify(data)); }
test('ten real WebSocket drivers share one chosen map, private QR code, countdown, and synchronized AI traffic', async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  const sockets = Array.from({ length: 11 }, () => new WebSocket('ws://127.0.0.1:' + port + '/ws'));
  try {
    await Promise.all(sockets.map(s => once(s, 'open')));
    const mapsResponse = await fetch(origin + '/api/maps');
    assert.equal(mapsResponse.status, 200);
    // Regression: all browser UI modules and the control HUD are actually served.
    const [home, gameplay, graphics, vendor] = await Promise.all([
      fetch(origin + '/'), fetch(origin + '/game.js'),
      fetch(origin + '/graphics.js'), fetch(origin + '/vendor/three.module.js')
    ]);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /id="radar"/);
    assert.match(html, /data-control="focus"/);
    assert.match(html, /id="audio"/);
    assert.match(html,/id="weather"/);
    assert.match(html,/id="time-of-day"/);
    assert.match(html,/id="apply-atmosphere"/);
    assert.equal(gameplay.status, 200);
    assert.match(await gameplay.text(), /buildDetailedCar/);
    assert.equal(graphics.status, 200);
    assert.match(await graphics.text(), /function buildDetailedCar/);
    assert.equal(vendor.status, 200);
    assert.match(vendor.headers.get('content-type'), /javascript/);

    const meta = await mapsResponse.json();
    assert.ok(meta.maps.length>=5&&meta.maps.length<=10);
    assert.equal(meta.cityGraph.nodes.length, 49);
    assert.equal(meta.cityGraph.edges.length, 84);
    assert.ok(meta.maps.some(map => map.id === 'metro-core'));
    assert.equal(meta.maxPlayers, 10);
    const plovdivEntry=meta.maps.find(m=>m.id==='plovdiv-osm');
    if(plovdivEntry){
      const road=await (await fetch(origin+'/api/plovdiv')).json();
      assert.equal(road.ready,true);
      assert.equal(road.graph.license,'ODbL-1.0');
      assert.ok(road.graph.edges.length>=20);
    }else{
      assert.ok(!meta.maps.some(m=>m.id==='plovdiv-osm'),'no unverified Plovdiv OSM advertised');
    }
    const sofiaEntry=meta.maps.find(m=>m.id==='sofia-osm');
    if(sofiaEntry){
      const road=await (await fetch(origin+'/api/sofia')).json();
      assert.equal(road.ready,true);
      assert.equal(road.graph.mapId,'sofia-osm');
      assert.equal(road.graph.license,'ODbL-1.0');
      assert.equal(road.graph.route.checkpoints.length,4);
      assert.ok(road.graph.edges.length>=20);
    }
    const mapButton=(await (await fetch(origin+'/')).text());
    assert.match(mapButton,/data-map="plovdiv-osm"/);
    assert.match(mapButton,/data-map="sofia-osm"/);
    for(const sector of ['sofia-lozenets','sofia-mladost','sofia-lyulin']){
      assert.match(mapButton,new RegExp('data-map="'+sector+'-osm"'));
      const entry=meta.maps.find(m=>m.id===sector+'-osm');
      if(entry){
        const road=await (await fetch(origin+'/api/'+sector)).json();
        assert.equal(road.ready,true);
        assert.equal(road.graph.mapId,sector+'-osm');
        assert.equal(road.graph.license,'ODbL-1.0');
        assert.ok(road.graph.route.checkpoints.length===4);
        assert.ok(road.graph.edges.length>=25);
        assert.ok(road.graph.buildings.length>=10);
      }
    }
    assert.match(mapButton,/© OpenStreetMap contributors/);
    const wx=await (await fetch(origin+'/api/atmosphere')).json();
    assert.equal(wx.weather.length,4);
    const catalogResponse = await fetch(origin + '/api/garage');
    assert.equal(catalogResponse.status, 200);
    const catalog = await catalogResponse.json();
    assert.equal(catalog.vehicles.length, 3);
    assert.equal(catalog.modes.length, 6);
    assert.equal(catalog.storage, 'local-browser-demo');

    const first = waitFor(sockets[0], 'welcome');
    send(sockets[0], {
      type: 'create', name: 'HOST', mapId: 'red-canyon', maxPlayers: 10,
      mode: 'pursuit', paint: 'red', tune: 'speed'
    });
    const created = await first;
    assert.match(created.code, /^[0-9]{6}$/);
    const roomCode = created.code;
    assert.equal(rooms.get(roomCode).maxPlayers, 10);
    assert.equal(rooms.get(roomCode).mapId, 'red-canyon');

    const qr = await fetch(origin + '/api/qr?room=' + roomCode);
    assert.equal(qr.status, 200);
    assert.match(await qr.text(), /<svg/);
    const missing = await fetch(origin + '/api/qr?room=not-a-code');
    assert.equal(missing.status, 404);

    for (let slot = 1; slot < 10; slot++) {
      const promised = waitFor(sockets[slot], 'welcome');
      send(sockets[slot], { type: 'join', name: 'RACER-' + slot, code: roomCode });
      const joined = await promised;
      assert.equal(joined.code, roomCode);
      assert.equal(joined.slot, slot);
    }
    const garageUpdate = waitFor(sockets[9], 'room',
      data => data.players.some(p => p.slot === 9 && p.vehicle === 'aero-r'));
    send(sockets[9], {type:'garage',vehicle:'aero-r',
      upgrades:{engine:999,tires:2,brakes:1}});
    const garageRoom=await garageUpdate;
    const modified=garageRoom.players.find(p=>p.slot===9);
    assert.equal(modified.upgrades.engine,0);
    assert.equal(modified.upgrades.tires,2);
    assert.equal(modified.upgrades.brakes,1);
    assert.equal(rooms.get(roomCode).players.size, 10);
    assert.deepEqual(Array.from(rooms.get(roomCode).players.values(), p => p.car.slot),
      Array.from({ length: 10 }, (_, i) => i));
    const denied = waitFor(sockets[10], 'error');
    send(sockets[10], { type: 'join', name: 'OVERFLOW', code: roomCode });
    assert.match((await denied).message, /пълна/);

    // The host can switch the course before start. Everyone gets one shared selection.
    const changed = waitFor(sockets[9], 'room', data => data.mapId === 'alpine-pass');
    send(sockets[0], { type: 'configure', maxPlayers: 10, mapId: 'alpine-pass', mode: 'pursuit' });
    const config = await changed;
    assert.equal(config.players.length, 10);
    assert.equal(config.laps, 2);
    assert.equal(config.mode, 'pursuit');

    const countdownHost = waitFor(sockets[0], 'room', data => data.status === 'countdown');
    const countdownLast = waitFor(sockets[9], 'room', data => data.status === 'countdown');
    send(sockets[0], { type: 'start' });
    const [a, b] = await Promise.all([countdownHost, countdownLast]);
    assert.equal(a.players.length, 10);
    assert.equal(a.countdownUntil, b.countdownUntil);
    assert.equal(a.mapId, b.mapId);

    const rejectedLate = waitFor(sockets[10], 'error');
    send(sockets[10], { type: 'join', name: 'TOO LATE', code: roomCode });
    assert.match((await rejectedLate).message, /започнало/);

    const stateHost = waitFor(sockets[0], 'state', data => data.cars.length === 10 && data.npcs.length === 7);
    const stateLast = waitFor(sockets[9], 'state', data => data.cars.length === 10 && data.npcs.length === 7);
    send(sockets[9], { type: 'input', input: { throttle: 1, steer: .2, nitro: true } });
    const [sa, sb] = await Promise.all([stateHost, stateLast]);
    assert.deepEqual(sa.cars.map(car => car.id), sb.cars.map(car => car.id));
    assert.equal(sa.npcs.filter(n => n.kind === 'police').length, 2);
    assert.equal(sa.cars[0].tune, 'speed');
    assert.equal(Object.keys(sa.cars[0].wheels).length, 4);
    assert.ok(Number.isFinite(sa.cars[0].rideHeight));
    assert.ok(sa.cars[0].wheels.FL.contact !== undefined);
    assert.ok(Number.isFinite(sa.cars[0].wheels.RR.load));
    assert.equal(sa.cars[0].paint, 'red');

    // This result is produced from authoritative map checkpoints, not client x/z.
    const liveRoom=rooms.get(roomCode);
    liveRoom.status='racing';
    liveRoom.raceStartAt=Date.now()-3000;
    const leader=liveRoom.players.get(created.id).car;
    leader.checkpoint=7;
    const finish=checkpointPosition(MAPS['alpine-pass'],7);
    leader.x=finish.x;
    leader.z=finish.z;
    const rewardPromise=waitFor(sockets[0],'career_reward');
    const resultPromise=waitFor(sockets[9],'room',data=>data.status==='finished');
    simulateRoom(liveRoom,1/60,Date.now());
    const [reward,results]=await Promise.all([rewardPromise,resultPromise]);
    assert.equal(results.winnerId,created.id);
    assert.equal(results.results.length,10);
    assert.ok(reward.credits>0);
    assert.match(reward.rewardId,/^[0-9]{6}:/);
    assert.equal(liveRoom.status,'finished');

    const invalidHostChange = waitFor(sockets[1], 'error');
    send(sockets[1], { type: 'configure', maxPlayers: 2, mapId: 'neon-harbor' });
    assert.match((await invalidHostChange).message, /домакинът/);
  } finally {
    for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.close();
    await Promise.all(sockets.map(ws => ws.readyState === WebSocket.CLOSED ? Promise.resolve() : once(ws, 'close')));
    await new Promise(resolve => wss.close(resolve));
    await new Promise(resolve => server.close(resolve));
  }
});
