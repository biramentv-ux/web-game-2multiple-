'use strict';

const {
  MAPS, TUNINGS, PAINTS, DEFAULT_MAP_ID, CHECKPOINT_ANGLES, resolveMap,
  safeMapId, safeTune, safePaint, pointOnTrack, tangentOnTrack,
  spawnPosition, distanceToRoad, checkpointPosition, worldForMap, safeDistrictId
} = require('./maps');

const { stepVehicle } = require('./vehicle_engine');
const { publicSuspension, MASS_KG } = require('./suspension');
const { resolveVehicleContacts } = require('./collisions');
const { CITY_ID, makeCityTraffic, stepCityTraffic } = require('./city');
function citySurface(map){return map.id==='plovdiv-osm'?require('./osm/plovdiv_surface'):
  require('./osm/surface_world');}
const OSM_TRAFFIC=require('./osm/traffic');
const RIGID=require('./osm/rigid_contacts3d');
const { safeLoadout, handlingFor } = require('./garage');
const { updatePursuit } = require('./pursuit');
const { tireWeatherModifiers } = require('./atmosphere');
const {physicsMode}=require('./drive2/config');

const TAU = 2 * Math.PI;
const MAX_NAME = 18;
function clamp(value, low, high) { return Math.min(high, Math.max(low, value)); }
function safeName(value) {
  if (typeof value !== 'string') return 'Шофьор';
  return value.replace(/[<>\u0000-\u001f/]/g, '').trim().slice(0, MAX_NAME) || 'Шофьор';
}
function safeInput(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    throttle: clamp(Number.isFinite(v.throttle) ? v.throttle : 0, 0, 1),
    brake: clamp(Number.isFinite(v.brake) ? v.brake : 0, 0, 1),
    reverse: v.reverse === true,
    steer: clamp(Number.isFinite(v.steer) ? v.steer : 0, -1, 1),
    nitro: v.nitro === true,
    handbrake: v.handbrake === true,
    focus: v.focus === true
  };
}
function makePlayer(id, name, slot, mapId = DEFAULT_MAP_ID, paint, tune, vehicle, upgrades,district='Center') {
  mapId = safeMapId(mapId);
  const districtId=safeDistrictId(mapId,district);
  const pos = spawnPosition(mapId, slot, districtId||'Center');
  const paintId = safePaint(paint, slot);
  const tuneId = safeTune(tune);
  const loadout = safeLoadout(vehicle, upgrades);
  return {
    id, name: safeName(name), slot, mapId, districtId, paint: paintId, tune: tuneId, ...loadout,
    color: PAINTS[paintId], ...pos, massKg: MASS_KG, speed: 0, nitro: 100, damage: 0,
    vx: 0, vz: 0, yawRate: 0, wheelAngle: 0, slip: 0, focus: 100, gear: 1, rpm: 950,
    impact: 0, heat: 0, bustProgress: 0, busted: false,
    pursuitState: 'clear', escaped: false, escapeProgress: 0, pursuitScore: 0, dispatchCooldown: 0,
    distanceM: 0, raceTimeMs: null, checkpoint: 0, finishedAt: null, input: safeInput()
  };
}
function resetPlayer(player, mapId = player.mapId,district=player.districtId||'Center') {
  Object.assign(player, makePlayer(
    player.id, player.name, player.slot, mapId, player.paint, player.tune, player.vehicle, player.upgrades,district
  ));
}
function stepPlayer(p, dt, map = resolveMap(p.mapId), atmosphere = null) {
  const tune=handlingFor(TUNINGS[p.tune] || TUNINGS.balanced, p.vehicle, p.upgrades);
  if(map.realWorld)tune.drive2Mode=physicsMode(); // server-only configuration
  if(atmosphere){
    const conditions=tireWeatherModifiers(atmosphere.weather);
    tune.grip*=conditions.grip;
    tune.tireGrip*=conditions.grip;
    tune.brakeForce*=conditions.braking;
  }
  return stepVehicle(p,safeInput(p.input),dt,map,tune);
}
function updateCheckpoint(p, map = resolveMap(p.mapId)) {
  const total = CHECKPOINT_ANGLES.length * map.laps;
  if (p.finishedAt !== null || p.busted || p.checkpoint >= total) return false;
  const point = checkpointPosition(map, p.checkpoint);
  if (Math.hypot(p.x - point.x, p.z - point.z) < Math.max(22, map.width * .74)) {
    p.checkpoint++;
    return p.checkpoint >= total;
  }
  return false;
}
function publicPlayer(p) {
  return {
    id: p.id, name: p.name, slot: p.slot, color: p.color, paint: p.paint, tune: p.tune,
    vehicle: p.vehicle, upgrades: p.upgrades,
    x: p.x, z: p.z, y: p.is6dof ? p.y : undefined,
    physics: p.is6dof ? (p.drive2Mode?'drive2-'+p.drive2Mode:'server-6dof-preview') : 'arcade-4corner',
    deckBlocked: !!p.deckBlocked,
    yaw: p.yaw, speed: p.speed, damage: Math.round(p.damage),
    nitro: Math.round(p.nitro), focus: Math.round(p.focus), heat: Number(p.heat.toFixed(1)),
    bustProgress: Math.round(p.bustProgress), busted: !!p.busted,
    pursuitState: p.pursuitState, escaped: !!p.escaped,
    escapeProgress: Math.round(p.escapeProgress||0), pursuitScore: Math.round(p.pursuitScore||0),
    raceTimeMs: p.raceTimeMs, distanceM: Math.round(p.distanceM||0),
    rpm: Math.round(p.rpm), gear: p.gear, slip: Math.round(p.slip), impact: Math.round(p.impact),
    wheelAngle: Number(p.wheelAngle.toFixed(3)), checkpoint: p.checkpoint, finishedAt: p.finishedAt,
    ...publicSuspension(p)
  };
}
function createNPCs(mapOrId, mode = 'circuit',district='Center') {
  const map = typeof mapOrId === 'string' ? resolveMap(mapOrId) : mapOrId;
  const real=worldForMap(map.id);
  const traffic = real ? OSM_TRAFFIC.createTraffic(real.currentWorld(),8,citySurface(map),district) : map.id === CITY_ID ? Array.from({ length: 8 }, (_, i) => makeCityTraffic(i)) : Array.from({ length: 5 }, (_, i) => {
    const angle = (i * TAU / 5 + .65) % TAU;
    const pos = pointOnTrack(map, angle);
    return { id: 'traffic-' + i, kind: 'traffic', angle, speed: 14 + i * 2,
      x: pos.x, z: pos.z, yaw: tangentOnTrack(map, angle).yaw, color: 0x8497a6 };
  });
  if (mode !== 'pursuit') return traffic;
  const police = Array.from({ length: 2 }, (_, i) => {
    const angle = .45 + i * 2.35, pos = pointOnTrack(map, angle);
    return { id: 'police-' + i, kind: 'police', angle, speed: 0,
      x: pos.x, z: pos.z, yaw: tangentOnTrack(map, angle).yaw, color: 0x2234b8 };
  });
  return traffic.concat(police);
}
function stepNPCs(npcs, dt, map, players) {
  dt = clamp(dt, 0, .07);
  const real=worldForMap(map.id);
  if(real)OSM_TRAFFIC.stepTrafficFleet(npcs,dt,real.currentWorld(),citySurface(map));
  const perimeter = TAU * Math.hypot(map.rx, map.rz) / Math.SQRT2;
  for (const npc of npcs) {
    if (npc.kind === 'traffic') {
      if(map.realWorld===true)continue; // already advanced on exact directed OSM edges
      if (map.id === CITY_ID && Number.isInteger(npc.from)) {
        stepCityTraffic(npc, dt);
        continue;
      }
      npc.angle = (npc.angle + (npc.speed / perimeter) * TAU * dt) % TAU;
      const pos = pointOnTrack(map, npc.angle);
      npc.x = pos.x; npc.z = pos.z;
      npc.yaw = tangentOnTrack(map, npc.angle).yaw;
    } else if (npc.kind === 'police') {
      let target = null, closest = Infinity;
      for (const p of players) {
        const distance = Math.hypot(p.x - npc.x, p.z - npc.z);
        if (distance < closest) { closest = distance; target = p; }
      }
      if (!target) continue;
      const desired = Math.atan2(target.x - npc.x, target.z - npc.z);
      const delta = Math.atan2(Math.sin(desired - npc.yaw), Math.cos(desired - npc.yaw));
      npc.yaw += clamp(delta, -1.5 * dt, 1.5 * dt);
      npc.speed += (Math.min(52, Math.max(30, target.speed * 1.1 + 8)) - npc.speed) * Math.min(1, dt * .8);
      npc.x += Math.sin(npc.yaw) * npc.speed * dt;
      npc.z += Math.cos(npc.yaw) * npc.speed * dt;
    }
  }
  // Contact with roadblocks, traffic and police stays authoritative.
  for (const p of players) {
    for (const npc of npcs) {
      if(map.realWorld===true && p.is6dof && npc.kind==='traffic'){
        if(Math.abs(p.x-npc.x)<6.5&&Math.abs(p.z-npc.z)<6.5){
          const kin={...npc,kinematic:true,bodyY:(npc.y||0)+.69,
            vx:Math.sin(npc.yaw||0)*(npc.speed||0),vy:0,
            vz:Math.cos(npc.yaw||0)*(npc.speed||0)};
          RIGID.resolvePair(p,kin);
        }
        continue;
      }
      if(map.realWorld===true && p.is6dof && Number.isFinite(npc.y) &&
        Math.abs(p.bodyY-(npc.y+.69))>2.2)continue;
      if (Math.hypot(p.x-npc.x,p.z-npc.z) < (npc.kind==='roadblock'?6:3.9)) {
        const impact=Math.max(0,Math.abs(p.speed-(npc.speed||0)));
        p.vx*=1-.55*dt; p.vz*=1-.55*dt;
        p.damage=clamp(p.damage+(3+impact*.3)*dt,0,100);
        p.impact=Math.max(p.impact,clamp(impact/45*100,0,100));
      }
    }
  }
  if (npcs.some(n=>n.kind==='police')) updatePursuit(npcs,dt,map,players);
}
function separateCars(players) {
  return resolveVehicleContacts(players);
}
module.exports = {
  TRACK: Object.freeze({ rx: 140, rz: 95, width: 27, checkpoints: CHECKPOINT_ANGLES }),
  MAPS, clamp, safeName, safeInput, makePlayer, resetPlayer, stepPlayer,
  updateCheckpoint, publicPlayer, createNPCs, stepNPCs, separateCars
};
