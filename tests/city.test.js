'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CITY_GRAPH, closestStreetPoint, makeCityTraffic, stepCityTraffic } = require('../src/city');
const { MAPS, nearestRoadPoint, distanceToRoad } = require('../src/maps');
const { makePlayer, stepPlayer, safeInput, createNPCs, stepNPCs } = require('../src/race');
const { simulateRoom } = require('../server');

test('Metro Core has an original, fully connected 49-junction / 84-street graph', () => {
  assert.equal(CITY_GRAPH.mapId, 'metro-core');
  assert.equal(CITY_GRAPH.nodes.length, 49);
  assert.equal(CITY_GRAPH.edges.length, 84);
  assert.equal(MAPS['metro-core'].city, true);
  const adjacency = new Map(CITY_GRAPH.nodes.map(n => [n.id, new Set()]));
  for (const edge of CITY_GRAPH.edges) {
    assert.ok(adjacency.has(edge.a));
    assert.ok(adjacency.has(edge.b));
    adjacency.get(edge.a).add(edge.b);
    adjacency.get(edge.b).add(edge.a);
    assert.equal(edge.length, 80);
  }
  assert.ok([...adjacency.values()].every(n => n.size >= 2));
  const visited = new Set([0]), queue = [0];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adjacency.get(current)) if (!visited.has(next)) {
      visited.add(next);
      queue.push(next);
    }
  }
  assert.equal(visited.size, CITY_GRAPH.nodes.length);
});
test('graph-collisions agree at every street node and intermediate road segment', () => {
  const city = MAPS['metro-core'];
  for (const node of CITY_GRAPH.nodes) {
    const road = nearestRoadPoint(city, node.x, node.z);
    assert.equal(road.kind, 'street');
    assert.ok(road.distance <= .0001);
    assert.equal(road.width, CITY_GRAPH.roadWidth);
    assert.equal(distanceToRoad(city, node.x, node.z), 0);
  }
  for (const edge of CITY_GRAPH.edges) {
    const a = CITY_GRAPH.nodes[edge.a], b = CITY_GRAPH.nodes[edge.b];
    const mid = { x: (a.x+b.x)/2, z: (a.z+b.z)/2 };
    const p = closestStreetPoint(mid.x, mid.z);
    assert.ok(p.distance <= .0001);
    assert.equal(nearestRoadPoint(city, mid.x, mid.z).kind, 'street');
  }
});
test('eight synchronized traffic agents actually turn at intersections, never leave road network', () => {
  const traffic = Array.from({ length: 8 }, (_, i) => makeCityTraffic(i));
  const first = traffic.map(t => ({ x:t.x,z:t.z,from:t.from,to:t.to }));
  for (let frame = 0; frame < 840; frame++) {
    for (const npc of traffic) stepCityTraffic(npc, 1/60);
  }
  assert.ok(traffic.every(npc => npc.turns >= 2));
  for (let i=0;i<traffic.length;i++) {
    const npc = traffic[i];
    assert.ok(Number.isFinite(npc.x) && Number.isFinite(npc.z));
    assert.ok(closestStreetPoint(npc.x,npc.z).distance < .001);
    assert.ok(npc.x >= -240 && npc.x <= 240 && npc.z >= -240 && npc.z <= 240);
    assert.notDeepEqual({x:npc.x,z:npc.z}, {x:first[i].x,z:first[i].z});
  }
});
test('ten cars can drive on real city roads far inside the original racing circuit', () => {
  const city = MAPS['metro-core'];
  const racers = Array.from({ length: 10 }, (_, i) => makePlayer('city-'+i, 'city', i, city.id));
  for (let i=0;i<racers.length;i++) {
    const car = racers[i];
    car.x = 0;
    car.z = (i-5) * 6;
    car.yaw = 0;
    car.input = safeInput({ throttle: 1, steer: 0 });
    for (let frame=0; frame<150; frame++) stepPlayer(car,1/60,city);
    assert.ok(Number.isFinite(car.x) && Number.isFinite(car.z));
    assert.ok(Math.abs(car.x) < 12);
    assert.equal(nearestRoadPoint(city,car.x,car.z).kind,'street');
  }
  const npcs=createNPCs(city,'explore');
  assert.equal(npcs.length,8);
  for(let frame=0;frame<90;frame++)stepNPCs(npcs,1/60,city,racers);
  assert.ok(npcs.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.z)));
});
test('exploration sessions never finish by checkpoint count; racing rooms still use same authoritative engine', () => {
  const city = MAPS['metro-core'];
  const p = makePlayer('one','One',0,city.id);
  const q = makePlayer('two','Two',1,city.id);
  p.checkpoint = 8;
  q.checkpoint = 8;
  p.input = safeInput({ throttle: 1 });
  const ws = { readyState: 0, send() {} };
  const room = {
    status: 'racing', mode: 'explore', mapId: city.id,
    players: new Map([['one',{ ws,car:p }],['two',{ ws,car:q }]]),
    npcs: createNPCs(city,'explore'), code:'123456', lastActive:Date.now()
  };
  for(let i=0;i<180;i++)simulateRoom(room,1/60,Date.now());
  assert.equal(room.status,'racing');
  assert.equal(room.winnerId,undefined);
  assert.equal(p.checkpoint,8);
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z));
});
