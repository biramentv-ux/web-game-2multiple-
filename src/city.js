'use strict';

/**
 * Original 7×7 street graph for METRO CORE, independent from any commercial game map.
 * All units in meters. Edges are bidirectional and both rendering and physics
 * use precisely these coordinates to avoid mismatched visual/physical roads.
 */
const GRID = Object.freeze([-240, -160, -80, 0, 80, 160, 240]);
const CITY_ROAD_WIDTH = 24;
const CITY_ID = 'metro-core';
const nodes = [];
const edges = [];
for (let iz = 0; iz < GRID.length; iz++) {
  for (let ix = 0; ix < GRID.length; ix++) {
    const id = iz * GRID.length + ix;
    const x = GRID[ix], z = GRID[iz];
    const district = iz <= 1 ? 'HARBOR' : ix >= 5 ? 'INDUSTRIAL' : iz >= 5 ? 'RESIDENTIAL' : 'DOWNTOWN';
    nodes.push(Object.freeze({ id, x, z, district }));
    if (ix > 0) edges.push(Object.freeze({ id: edges.length, a: id - 1, b: id, length: 80 }));
    if (iz > 0) edges.push(Object.freeze({ id: edges.length, a: id - GRID.length, b: id, length: 80 }));
  }
}
const adjacency = Array.from({ length: nodes.length }, () => []);
for (const edge of edges) {
  adjacency[edge.a].push(edge.b);
  adjacency[edge.b].push(edge.a);
}
for (const row of adjacency) Object.freeze(row);
const CITY_GRAPH = Object.freeze({
  mapId: CITY_ID, roadWidth: CITY_ROAD_WIDTH, extent: 240, spacing: 80,
  nodes: Object.freeze(nodes), edges: Object.freeze(edges)
});
function closestStreetPoint(x, z) {
  let best = { distance: Infinity, x: 0, z: 0, width: CITY_ROAD_WIDTH, edgeId: -1 };
  for (const edge of edges) {
    const a = nodes[edge.a], b = nodes[edge.b];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (edge.length * edge.length)));
    const px = a.x + t * dx, pz = a.z + t * dz;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) {
      best = { distance, x: px, z: pz, width: CITY_ROAD_WIDTH, edgeId: edge.id };
    }
  }
  return best;
}
function stepCityTraffic(npc, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const speed = Math.max(0, Math.min(35, npc.speed));
  npc.travel = Math.max(0, npc.travel || 0) + Math.min(dt, .07) * speed;
  for (let turns = 0; turns < 3; turns++) {
    const start = nodes[npc.from], end = nodes[npc.to];
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    if (npc.travel < length) break;
    npc.travel -= length;
    const nextNodes = adjacency[npc.to].filter(id => id !== npc.from);
    const options = nextNodes.length ? nextNodes : adjacency[npc.to];
    const oldNode = npc.to;
    npc.to = options[(npc.routeSeed + npc.turns * 7) % options.length];
    npc.from = oldNode;
    npc.turns++;
  }
  const a = nodes[npc.from], b = nodes[npc.to];
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.min(1, npc.travel / Math.hypot(dx, dz));
  npc.x = a.x + dx * t;
  npc.z = a.z + dz * t;
  npc.yaw = Math.atan2(dx, dz);
}
function makeCityTraffic(index) {
  const edge = edges[(index * 11 + 4) % edges.length];
  const from = index % 2 === 0 ? edge.a : edge.b;
  const to = index % 2 === 0 ? edge.b : edge.a;
  const a = nodes[from], b = nodes[to], travel = (index % 4) * 8;
  const t = travel / edge.length;
  return {
    id: 'street-' + index, kind: 'traffic', from, to,
    turns: 0, travel, routeSeed: index * 13 + 3, speed: 13 + index * 1.4,
    x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
    yaw: Math.atan2(b.x - a.x, b.z - a.z), color: index % 2 ? 0x6987a3 : 0xb9a082
  };
}
module.exports = { CITY_GRAPH, GRID, CITY_ID, closestStreetPoint, stepCityTraffic, makeCityTraffic };
