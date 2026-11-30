'use strict';

const {
  MAPS, TUNINGS, PAINTS, DEFAULT_MAP_ID, CHECKPOINT_ANGLES, resolveMap,
  safeMapId, safeTune, safePaint, pointOnTrack, tangentOnTrack,
  spawnPosition, distanceToRoad, checkpointPosition
} = require('./maps');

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
    steer: clamp(Number.isFinite(v.steer) ? v.steer : 0, -1, 1),
    nitro: v.nitro === true,
    handbrake: v.handbrake === true
  };
}
function makePlayer(id, name, slot, mapId = DEFAULT_MAP_ID, paint, tune) {
  mapId = safeMapId(mapId);
  const pos = spawnPosition(mapId, slot);
  const paintId = safePaint(paint, slot);
  const tuneId = safeTune(tune);
  return {
    id, name: safeName(name), slot, mapId, paint: paintId, tune: tuneId,
    color: PAINTS[paintId], ...pos, speed: 0, nitro: 100, damage: 0,
    checkpoint: 0, finishedAt: null, input: safeInput()
  };
}
function resetPlayer(player, mapId = player.mapId) {
  Object.assign(player, makePlayer(
    player.id, player.name, player.slot, mapId, player.paint, player.tune
  ));
}
function stepPlayer(p, dt, map = resolveMap(p.mapId)) {
  dt = clamp(dt, 0, .07);
  const input = safeInput(p.input);
  const tune = TUNINGS[p.tune] || TUNINGS.balanced;
  const offroad = distanceToRoad(map, p.x, p.z) > map.width / 2 + 2;
  const boosting = input.nitro && p.nitro > 0 && input.throttle > .1;
  const maxSpeed = (boosting ? 88 : 67) * tune.speed * (1 - p.damage * .001);
  const acceleration = (boosting ? 41 * tune.boost : 27) * tune.accel;
  const resistance = Math.abs(p.speed) * .22 + 3.5;
  if (input.throttle) p.speed += (acceleration * input.throttle - resistance) * dt;
  else if (input.brake && p.speed < 2) p.speed -= 11 * input.brake * dt;
  else p.speed -= Math.sign(p.speed) * Math.min(Math.abs(p.speed), resistance * dt);
  if (input.brake && p.speed > 0) p.speed = Math.max(0, p.speed - 49 * input.brake * dt);
  p.speed = clamp(p.speed, -12, maxSpeed);

  const steerScale = .25 + .75 * clamp(Math.abs(p.speed) / 24, 0, 1);
  p.yaw += input.steer * (input.handbrake ? 2.75 : 1.7) * tune.grip
    * steerScale * dt * (p.speed >= 0 ? 1 : -1);
  p.yaw = ((p.yaw % TAU) + TAU) % TAU;
  p.x += Math.sin(p.yaw) * p.speed * dt;
  p.z += Math.cos(p.yaw) * p.speed * dt;
  p.x = clamp(p.x, -580, 580);
  p.z = clamp(p.z, -480, 480);

  if (offroad) {
    p.speed *= (1 - 1.2 * dt);
    p.damage = clamp(p.damage + .025 * dt, 0, 100);
  }
  p.nitro = clamp(p.nitro + (boosting ? -32 : 9) * dt, 0, 100);
}
function updateCheckpoint(p, map = resolveMap(p.mapId)) {
  const total = CHECKPOINT_ANGLES.length * map.laps;
  if (p.finishedAt !== null || p.checkpoint >= total) return false;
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
    x: p.x, z: p.z, yaw: p.yaw, speed: p.speed, damage: Math.round(p.damage),
    nitro: Math.round(p.nitro), checkpoint: p.checkpoint, finishedAt: p.finishedAt
  };
}
function createNPCs(mapOrId, mode = 'circuit') {
  const map = typeof mapOrId === 'string' ? resolveMap(mapOrId) : mapOrId;
  const traffic = Array.from({ length: 5 }, (_, i) => {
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
  const perimeter = TAU * Math.hypot(map.rx, map.rz) / Math.SQRT2;
  for (const npc of npcs) {
    if (npc.kind === 'traffic') {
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
  // Lightweight contact response for traffic/pursuit. Not rigid-body physics.
  for (const p of players) {
    for (const npc of npcs) {
      if (Math.hypot(p.x - npc.x, p.z - npc.z) < 3.9) {
        p.speed *= (1 - 2 * dt);
        p.damage = clamp(p.damage + 4 * dt, 0, 100);
      }
    }
  }
}
function separateCars(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j], dx = a.x - b.x, dz = a.z - b.z;
      const d = Math.hypot(dx, dz);
      if (d >= 3.2) continue;
      const x = d < 0.001 ? .9 : dx / d, z = d < 0.001 ? .4 : dz / d;
      const push = (3.2 - d) * .5;
      a.x += x * push; a.z += z * push;
      b.x -= x * push; b.z -= z * push;
      a.speed *= .97; b.speed *= .97;
    }
  }
}
module.exports = {
  TRACK: Object.freeze({ rx: 140, rz: 95, width: 27, checkpoints: CHECKPOINT_ANGLES }),
  MAPS, clamp, safeName, safeInput, makePlayer, resetPlayer, stepPlayer,
  updateCheckpoint, publicPlayer, createNPCs, stepNPCs, separateCars
};
