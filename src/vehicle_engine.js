'use strict';

/**
 * Dyrak Drive v1: original, deterministic, server-authoritative arcade car model.
 * Coordinates: +Y up, heading yaw=0 toward +Z; meters, seconds, m/s.
 * This is an original handling model, not EA EAGL or an extracted NFS system.
 */
const { nearestRoadPoint } = require('./maps');
const { ensureSuspension, suspensionStep } = require('./suspension');
const SIXDOF=require('./osm/physics6dof');

const MAX_STEP = 1 / 30;
const WHEELBASE = 2.72;
const TOP_SPEED_MPS = 67;
const REVERSE_SPEED_MPS = -10;
const FOCUS_COST = 21;
const FOCUS_RECHARGE = 8;
function clamp(x, lo, hi) { return Math.min(Math.max(x, lo), hi); }
function finite(x, fallback = 0) { return Number.isFinite(x) ? x : fallback; }
function expFollow(current, target, sharpness, dt) {
  return current + (target - current) * (1 - Math.exp(-sharpness * dt));
}
function ensureState(p) {
  p.vx = finite(p.vx, Math.sin(finite(p.yaw)) * finite(p.speed));
  p.vz = finite(p.vz, Math.cos(finite(p.yaw)) * finite(p.speed));
  p.yawRate = finite(p.yawRate);
  p.wheelAngle = finite(p.wheelAngle);
  p.slip = finite(p.slip);
  p.focus = clamp(finite(p.focus, 100), 0, 100);
  p.rpm = finite(p.rpm, 950);
  p.gear = Number.isInteger(p.gear) ? p.gear : 1;
  p.damage = clamp(finite(p.damage), 0, 100);
  p.nitro = clamp(finite(p.nitro, 100), 0, 100);
  p.impact = clamp(finite(p.impact), 0, 100);
  p.heat = clamp(finite(p.heat), 0, 5);
  p.bustProgress = clamp(finite(p.bustProgress), 0, 100);
  ensureSuspension(p);
}
function roadSurface(map, x, z) {
  const nearest = nearestRoadPoint(map, x, z);
  return { distance: nearest.distance, width: nearest.width, kind: nearest.kind,
    offroad: nearest.distance > nearest.width * .48 };
}
function stepVehicle(p, input, seconds, map, tune) {
  if(map.realWorld)return SIXDOF.integrate(p,input,seconds,map,tune,
    map.id==='plovdiv-osm'?require('./osm/plovdiv_surface'):undefined);
  ensureState(p);
  let remaining = clamp(finite(seconds), 0, .08);
  const initial = remaining;
  while (remaining > 1e-7) {
    const dt = Math.min(remaining, MAX_STEP);
    remaining -= dt;
    if (p.busted) {
      p.vx = expFollow(p.vx, 0, 8, dt);
      p.vz = expFollow(p.vz, 0, 8, dt);
      p.speed = 0;
      continue;
    }
    const steer = clamp(finite(input.steer), -1, 1);
    const throttle = clamp(finite(input.throttle), 0, 1);
    const brake = clamp(finite(input.brake), 0, 1);
    // Reverse is an explicit drivetrain command, not the brake pedal.
    const reverse = input.reverse === true && throttle === 0 && brake === 0;
    const boosting = input.nitro === true && throttle > .05 && !reverse && p.nitro > 0;
    const focused = input.focus === true && p.focus > 1;
    const handbrake = input.handbrake === true;

    const surface = roadSurface(map, p.x, p.z);
    const grip = tune.grip * (surface.offroad ? .57 : 1);
    const frontX = Math.sin(p.yaw), frontZ = Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw), rightZ = -Math.sin(p.yaw);
    const localForward = p.vx * frontX + p.vz * frontZ;
    let localLateral = p.vx * rightX + p.vz * rightZ;

    // Torque curve is deliberately strong at launch; aero drag dominates top speed.
    const topSpeed = TOP_SPEED_MPS * tune.speed * (boosting ? 1.2 : 1) * (1 - p.damage / 650);
    const powerFactor = clamp(1.14 - Math.abs(localForward) / Math.max(topSpeed, 1) * .40, .55, 1.15);
    const engineAccel = 13.5 * tune.accel * powerFactor;
    const nitroAccel = boosting ? 11.5 * tune.boost : 0;
    const aeroDrag = .0027 * localForward * Math.abs(localForward);
    const rollDrag = Math.sign(localForward) * (.85 + (surface.offroad ? 6 : 0));
    let accel = (reverse ? -8.5 * tune.accel : throttle * (engineAccel + nitroAccel)) - aeroDrag - rollDrag;
    // Changing direction: decelerate to zero first, without an instant flip.
    if (reverse && localForward > 0) accel = -Math.max(14, 8.5 * tune.accel);
    if (brake) accel -= Math.sign(localForward || 1) * brake * 26 * (tune.brakeForce||1);
    // Braking to a stop must not engage reverse gear automatically.
    if (throttle === 0 && brake > 0 && Math.abs(localForward) < 1.2) {
      accel = -Math.sign(localForward) * Math.min(26 * brake * (tune.brakeForce||1), Math.abs(localForward) / dt);
    }
    // Four independent spring/damper probes generate axle and corner normal loads.
    // LSD/open/locked differential and tire contact bound the usable engine torque.
    const lateralAcceleration = p.yawRate * localForward;
    const suspension = suspensionStep(p, dt, accel, lateralAcceleration, tune, surface.offroad);
    if (accel > 0) accel = Math.min(accel, suspension.driveTraction * (boosting ? 1.28 : 1));
    else if (accel < 0 && (brake || reverse)) accel = Math.max(accel, -suspension.brakeTraction * (brake ? (tune.brakeForce||1) : 1));
    let nextForward = clamp(localForward + accel * dt, REVERSE_SPEED_MPS, topSpeed);
    // Space is always a true brake, including when W is held or velocity is zero.
    if (brake && localForward >= 0 && nextForward < 0) nextForward = 0;
    if (brake && localForward <= 0 && nextForward > 0) nextForward = 0;
    if (reverse && localForward > 0 && nextForward < 0) nextForward = 0;
    if (throttle && localForward < 0 && nextForward > 0) nextForward = 0;
    if (!throttle && !brake && !reverse && Math.abs(nextForward) < 0.23) nextForward = 0;

    // A soft steering rack at speed keeps the vehicle stable above 200 km/h.
    const maxAngle = .51 / (1 + Math.max(0, Math.abs(nextForward) - 8) / 38);
    const steerAssist = focused ? 1.25 : 1;
    p.wheelAngle = expFollow(p.wheelAngle, maxAngle * steer * steerAssist, 13, dt);
    const targetYaw = clamp(
      (nextForward / WHEELBASE) * Math.tan(p.wheelAngle) * .29,
      -1.55, 1.55
    );
    const agility = handbrake ? 2.5 : focused ? 10.5 : 7.5;
    p.yawRate = expFollow(p.yawRate, targetYaw * (handbrake ? 1.65 : 1), agility, dt);
    p.yaw = (p.yaw + p.yawRate * dt + Math.PI * 4) % (Math.PI * 2);

    // Lateral slip is retained during e-brake, then gripped back by tires.
    const lateralGripRate = (handbrake ? 1.3 : focused ? 15 : 9.5) * grip * Math.sqrt(suspension.grip);
    localLateral *= Math.exp(-lateralGripRate * dt);
    if (handbrake && Math.abs(nextForward) > 5) {
      localLateral += steer * Math.abs(nextForward) * .30 * dt;
      nextForward *= 1 - 1.25 * dt;
    }
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    p.vx = fx * nextForward + rx * localLateral;
    p.vz = fz * nextForward + rz * localLateral;
    p.x += p.vx * dt;
    p.z += p.vz * dt;

    // The circuit has soft guard rails; keep cars near the active drivable road.
    const nearest = nearestRoadPoint(map, p.x, p.z);
    const barrier = nearest.width / 2 + 2.1;
    if (nearest.distance > barrier) {
      const nx = (p.x - nearest.x) / nearest.distance;
      const nz = (p.z - nearest.z) / nearest.distance;
      const outwardVelocity = p.vx * nx + p.vz * nz;
      p.x = nearest.x + nx * barrier;
      p.z = nearest.z + nz * barrier;
      if (outwardVelocity > 0) {
        p.vx -= 1.35 * outwardVelocity * nx;
        p.vz -= 1.35 * outwardVelocity * nz;
        const severity = clamp(outwardVelocity / 26, 0, 1);
        p.damage = clamp(p.damage + (1.2 + 8 * severity) * dt * 2, 0, 100);
        p.impact = Math.max(p.impact, severity * 100);
      }
    }

    if(!map.realWorld){
      p.x = clamp(p.x, -650, 650);
      p.z = clamp(p.z, -540, 540);
    }
    p.speed = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw);
    p.slip = Math.atan2(
      p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw),
      Math.max(1, Math.abs(p.speed))
    ) * 180 / Math.PI;
    p.nitro = clamp(p.nitro + (boosting ? -28 : 9) * dt, 0, 100);
    p.focus = clamp(p.focus + (focused ? -FOCUS_COST : FOCUS_RECHARGE) * dt, 0, 100);
    p.impact *= Math.exp(-4 * dt);
    p.gear = p.speed < -0.15 ? -1 : clamp(Math.floor(Math.max(0, p.speed) / 12) + 1, 1, 6);
    p.rpm = clamp(950 + ((Math.max(0, p.speed) / 12) % 1) * 5800, 950, 7100);
  }
  return { dt: initial, offroad: roadSurface(map, p.x, p.z).offroad };
}
module.exports = { stepVehicle, roadSurface, ensureState, TOP_SPEED_MPS, WHEELBASE };
