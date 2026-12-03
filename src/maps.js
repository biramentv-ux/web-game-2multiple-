'use strict';

const { CITY_GRAPH, CITY_ID, closestStreetPoint } = require('./city');
const { safeMode } = require('./race_modes');
const plovdiv = require('./plovdiv');
const sofia = require('./sofia');
const districts = require('./sofia_districts');
const REAL_CITIES=Object.freeze({
  [plovdiv.MAP_ID]:plovdiv,
  [sofia.MAP_ID]:sofia,
  ...districts.SOURCES
});
function realCity(id){return REAL_CITIES[id]||null;}

const TAU = Math.PI * 2;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const DEFAULT_MAP_ID = 'neon-harbor';
const CHECKPOINT_ANGLES = Object.freeze([0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]);
const MAPS = Object.freeze({
  'neon-harbor': Object.freeze({
    id: 'neon-harbor', name: 'NEON HARBOR', subtitle: 'Нощно пристанище', biome: 'city',
    rx: 148, rz: 102, width: 30, warp: .08, warp2: .04, lobes: 3, phase: .4,
    laps: 2, sky: 0x0b1725, ground: 0x182832, road: 0x273440, accent: 0x00e5ff, buildings: 145
  }),
  'red-canyon': Object.freeze({
    id: 'red-canyon', name: 'RED CANYON', subtitle: 'Пустинен каньон', biome: 'desert',
    rx: 198, rz: 111, width: 34, warp: .19, warp2: .08, lobes: 4, phase: 1.1,
    laps: 2, sky: 0x452f35, ground: 0x67412d, road: 0x453b39, accent: 0xffa94b, buildings: 110
  }),
  'industrial-night': Object.freeze({
    id: 'industrial-night', name: 'INDUSTRIAL NIGHT', subtitle: 'Индустриална зона', biome: 'industrial',
    rx: 142, rz: 132, width: 30, warp: .12, warp2: .07, lobes: 5, phase: .8,
    laps: 2, sky: 0x131624, ground: 0x2a282e, road: 0x353740, accent: 0xff5368, buildings: 165
  }),
  'alpine-pass': Object.freeze({
    id: 'alpine-pass', name: 'ALPINE PASS', subtitle: 'Планински проход', biome: 'mountain',
    rx: 195, rz: 116, width: 29, warp: .24, warp2: .09, lobes: 2, phase: 1.7,
    laps: 2, sky: 0x1b384d, ground: 0x2c4b4c, road: 0x37464c, accent: 0xb8e9ff, buildings: 100
  }),
  'sofia-lozenets-osm': Object.freeze({
    id:'sofia-lozenets-osm',name:'SOFIA · LOZENETS',
    subtitle:'Лозенец · OSM реални улици',biome:'sofia',rx:550,rz:490,width:10,
    warp:0,warp2:0,lobes:0,phase:0,laps:1,sky:0x9caec2,
    ground:0x536e60,road:0x303a44,accent:0xb1eb8d,buildings:0,osm:true
  }),
  'sofia-mladost-osm': Object.freeze({
    id:'sofia-mladost-osm',name:'SOFIA · MLADOST',
    subtitle:'Младост · OSM реални улици',biome:'sofia',rx:550,rz:490,width:10,
    warp:0,warp2:0,lobes:0,phase:0,laps:1,sky:0x9caec2,
    ground:0x536e60,road:0x303a44,accent:0xffc68a,buildings:0,osm:true
  }),
  'sofia-lyulin-osm': Object.freeze({
    id:'sofia-lyulin-osm',name:'SOFIA · LYULIN',
    subtitle:'Люлин · OSM реални улици',biome:'sofia',rx:550,rz:490,width:10,
    warp:0,warp2:0,lobes:0,phase:0,laps:1,sky:0x9caec2,
    ground:0x536e60,road:0x303a44,accent:0xa9d6ff,buildings:0,osm:true
  }),
  'sofia-osm': Object.freeze({
    id:'sofia-osm',name:'SOFIA · REAL STREETS',
    subtitle:'Реални улици в централна София · © OpenStreetMap',
    biome:'sofia',rx:550,rz:490,width:10,warp:0,warp2:0,
    lobes:0,phase:0,laps:1,sky:0x9caec2,ground:0x536e60,
    road:0x303a44,accent:0xe9c87a,buildings:0,osm:true
  }),
  'plovdiv-osm': Object.freeze({
    id:'plovdiv-osm',name:'PLOVDIV · REAL STREETS',
    subtitle:'Реални улици в централния Пловдив · © OpenStreetMap',
    biome:'plovdiv',rx:550,rz:490,width:10,warp:0,warp2:0,
    lobes:0,phase:0,laps:1,sky:0x9ab8cd,ground:0x526d61,
    road:0x303a44,accent:0xe6a24f,buildings:0,osm:true
  }),
  'metro-core': Object.freeze({
    id: 'metro-core', name: 'METRO CORE', subtitle: 'Отворен град', biome: 'metro',
    rx: 215, rz: 172, width: 32, warp: .07, warp2: .035, lobes: 3, phase: .45,
    laps: 2, sky: 0x111f33, ground: 0x25323b, road: 0x27303a, accent: 0xf6ac3a, buildings: 0,
    city: true
  })
});

const TUNINGS = Object.freeze({
  balanced: Object.freeze({ id: 'balanced', name: 'Баланс', speed: 1, accel: 1, grip: 1, boost: 1, suspension: 1, tireGrip: 1, differential: 'lsd' }),
  grip: Object.freeze({ id: 'grip', name: 'Завои', speed: .96, accel: 1, grip: 1.2, boost: .95, suspension: 1.17, tireGrip: 1.12, differential: 'lsd' }),
  speed: Object.freeze({ id: 'speed', name: 'Скорост', speed: 1.13, accel: .92, grip: .86, boost: 1, suspension: 1.05, tireGrip: .98, differential: 'open' }),
  drift: Object.freeze({ id: 'drift', name: 'Дрифт', speed: 1, accel: 1.05, grip: .78, boost: 1.05, suspension: .88, tireGrip: .9, differential: 'locked' })
});
const PAINTS = Object.freeze({
  cyan: 0x00e5ff, amber: 0xffc44d, red: 0xff5368, violet: 0xa77bff,
  lime: 0xc2ff64, white: 0xf0f8ff, magenta: 0xff75d8, blue: 0x438bff,
  orange: 0xff8e48, silver: 0xb8c4d4
});
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function resolveMap(id) { return MAPS[id] || MAPS[DEFAULT_MAP_ID]; }
function safeMapId(id) {
  if(!Object.hasOwn(MAPS,id))return DEFAULT_MAP_ID;
  const source=realCity(id);
  return source&&!source.getGraph()?DEFAULT_MAP_ID:id;
}
function safeCapacity(value) {
  const n = Number(value);
  return Number.isInteger(n) ? clamp(n, MIN_PLAYERS, MAX_PLAYERS) : MIN_PLAYERS;
}
function safeTune(id) { return Object.hasOwn(TUNINGS, id) ? id : 'balanced'; }
function safePaint(id, slot = 0) {
  if (Object.hasOwn(PAINTS, id)) return id;
  return Object.keys(PAINTS)[slot % Object.keys(PAINTS).length];
}

function pointOnTrack(mapOrId, angle) {
  const m = typeof mapOrId === 'string' ? resolveMap(mapOrId) : mapOrId;
  const k = 1 + m.warp * Math.sin(m.lobes * angle + m.phase)
    + m.warp2 * Math.cos(2 * angle - m.phase);
  return { x: m.rx * Math.cos(angle) * k, z: m.rz * Math.sin(angle) * k };
}
function tangentOnTrack(map, angle) {
  const p1 = pointOnTrack(map, angle - .001);
  const p2 = pointOnTrack(map, angle + .001);
  const dx = p2.x - p1.x, dz = p2.z - p1.z;
  const mag = Math.hypot(dx, dz) || 1;
  return { x: dx / mag, z: dz / mag, yaw: Math.atan2(dx, dz) };
}
function spawnPosition(mapOrId, slot) {
  const map = typeof mapOrId === 'string' ? resolveMap(mapOrId) : mapOrId;
  if(map.osm)return realCity(map.id).spawn(slot);
  const row = Math.floor(clamp(slot, 0, 9) / 2);
  const angle = Math.PI * 1.5 - .15 - row * .07;
  const center = pointOnTrack(map, angle);
  const tangent = tangentOnTrack(map, angle);
  const side = slot % 2 === 0 ? -1 : 1;
  return {
    x: center.x + side * tangent.z * 5,
    z: center.z - side * tangent.x * 5,
    yaw: tangent.yaw
  };
}
const roadSampleCache = new WeakMap();
function roadSamples(map) {
  let points = roadSampleCache.get(map);
  if (!points) {
    points = Array.from({ length: 97 }, (_, i) => pointOnTrack(map, i * TAU / 96));
    roadSampleCache.set(map, points);
  }
  return points;
}
function nearestRoadPoint(mapOrId, x, z) {
  const map = typeof mapOrId === 'string' ? resolveMap(mapOrId) : mapOrId;
  if(map.osm)return realCity(map.id).closestRoad(x,z);
  let best = { distance: Infinity, x: 0, z: 0, progress: 0, width: map.width, kind: 'circuit' };
  const samples = roadSamples(map);
  let old = samples[0];
  for (let i = 1; i < samples.length; i++) {
    const next = samples[i];
    const dx = next.x - old.x, dz = next.z - old.z;
    const lengthSquared = dx * dx + dz * dz || 1;
    const t = clamp(((x - old.x) * dx + (z - old.z) * dz) / lengthSquared, 0, 1);
    const px = old.x + dx * t, pz = old.z + dz * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) best = { distance, x: px, z: pz, progress: (i - 1 + t) / 96, width: map.width, kind: 'circuit' };
    old = next;
  }
  if (map.id === CITY_ID) {
    const city = closestStreetPoint(x, z);
    if (city.distance < best.distance) {
      best = { ...city, kind: 'street', progress: null };
    }
  }
  return best;
}
function distanceToRoad(mapOrId, x, z) {
  return nearestRoadPoint(mapOrId, x, z).distance;
}
function checkpointPosition(mapOrId, checkpoint) {
  const map=typeof mapOrId==='string'?resolveMap(mapOrId):mapOrId;
  if(map.osm) {
    const points=realCity(map.id)?.getGraph()?.route?.checkpoints;
    if(!points)throw Error('Real road graph unavailable');
    return points[Math.max(0,checkpoint%4)];
  }
  const angle = CHECKPOINT_ANGLES[checkpoint % CHECKPOINT_ANGLES.length];
  return pointOnTrack(mapOrId, angle);
}

module.exports = {
  MAPS, TUNINGS, PAINTS, CITY_GRAPH, realCity, DEFAULT_MAP_ID, MIN_PLAYERS, MAX_PLAYERS, CHECKPOINT_ANGLES,
  resolveMap, safeMapId, safeCapacity, safeTune, safePaint, safeMode,
  pointOnTrack, tangentOnTrack, spawnPosition, distanceToRoad, nearestRoadPoint, checkpointPosition
};
