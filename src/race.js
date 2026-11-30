'use strict';

const TWO_PI = Math.PI * 2;
const MAX_NAME = 18;
const TRACK = Object.freeze({ rx: 140, rz: 95, width: 27, checkpoints: [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2] });

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function safeName(value) {
  if (typeof value !== 'string') return 'Шофьор';
  return value.replace(/[<>\u0000-\u001f]/g, '').replaceAll('/', '').trim().slice(0, MAX_NAME) || 'Шофьор';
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

function makePlayer(id, name, slot) {
  return {
    id, name: safeName(name), slot,
    color: slot === 0 ? 0x00e5ff : 0xffc44d,
    x: slot === 0 ? -5 : -5, z: slot === 0 ? -103 : -93,
    yaw: Math.PI / 2, speed: 0, nitro: 100,
    checkpoint: 0, finishedAt: null, input: safeInput()
  };
}

function resetPlayer(player) {
  Object.assign(player, makePlayer(player.id, player.name, player.slot));
}

function stepPlayer(p, dt) {
  dt = clamp(dt, 0, 0.07);
  const input = safeInput(p.input);
  const boosting = input.nitro && p.nitro > 0 && input.throttle > 0.1;
  const maxSpeed = boosting ? 88 : 67;
  const acceleration = boosting ? 41 : 27;
  const resistance = Math.abs(p.speed) * 0.22 + 3.5;
  if (input.throttle) p.speed += (acceleration * input.throttle - resistance) * dt;
  else if (input.brake && p.speed < 2) p.speed -= 11 * input.brake * dt;
  else p.speed -= Math.sign(p.speed) * Math.min(Math.abs(p.speed), resistance * dt);
  if (input.brake && p.speed > 0) p.speed = Math.max(0, p.speed - 49 * input.brake * dt);
  p.speed = clamp(p.speed, -12, maxSpeed);

  const steerScale = 0.25 + 0.75 * clamp(Math.abs(p.speed) / 24, 0, 1);
  p.yaw += input.steer * (input.handbrake ? 2.75 : 1.7) * steerScale * dt * (p.speed >= 0 ? 1 : -1);
  p.yaw = ((p.yaw % TWO_PI) + TWO_PI) % TWO_PI;
  p.x += Math.sin(p.yaw) * p.speed * dt;
  p.z += Math.cos(p.yaw) * p.speed * dt;
  p.x = clamp(p.x, -390, 390);
  p.z = clamp(p.z, -310, 310);

  const normalizedRadius = Math.hypot(p.x / TRACK.rx, p.z / TRACK.rz);
  if (Math.abs(normalizedRadius - 1) > 0.2) p.speed *= 1 - 0.75 * dt;
  p.nitro = clamp(p.nitro + (boosting ? -32 : 9) * dt, 0, 100);
}

function updateCheckpoint(p) {
  if (p.finishedAt !== null || p.checkpoint >= TRACK.checkpoints.length) return false;
  const a = TRACK.checkpoints[p.checkpoint];
  const cx = Math.cos(a) * TRACK.rx;
  const cz = Math.sin(a) * TRACK.rz;
  if (Math.hypot(p.x - cx, p.z - cz) < 23) {
    p.checkpoint += 1;
    return p.checkpoint === TRACK.checkpoints.length;
  }
  return false;
}

function publicPlayer(p) {
  return {
    id: p.id, name: p.name, slot: p.slot, color: p.color,
    x: p.x, z: p.z, yaw: p.yaw, speed: p.speed,
    nitro: Math.round(p.nitro), checkpoint: p.checkpoint, finishedAt: p.finishedAt
  };
}

module.exports = { TRACK, clamp, safeName, safeInput, makePlayer, resetPlayer, stepPlayer, updateCheckpoint, publicPlayer };
