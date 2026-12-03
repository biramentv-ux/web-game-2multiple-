'use strict';

/**
 * Dyrak Drive / Phase 3. Original four-corner suspension and tire-contact
 * approximation for a flat 3D road world.
 *
 * This is an analytical downward wheel probe (against y=0 terrain), not a
 * triangle-mesh raycaster or a third-party rigid-body solver. Coordinates:
 * +Y up, +Z forward, +X right, meters, seconds, newtons.
 *
 * Runs inside the authoritative fixed 60 Hz Node simulation. No DOM/Three.js.
 */
const {initializeTire,tireStep,combinedGrip}=require('./tire_dynamics');
const MASS_KG = 1400;
const GRAVITY = 9.81;
const WHEELBASE_M = 2.72;
const TRACK_WIDTH_M = 1.72;
const TIRE_RADIUS_M = .48;
const SPRING_REST_M = .34;
const MAX_TRAVEL_M = .32;
const SPRING_N_M = 26500;
const DAMPER_N_S_M = 2900;
const CG_HEIGHT_M = .54;
const STATIC_COMPRESSION_M = MASS_KG * GRAVITY / (4 * SPRING_N_M);
const STATIC_BODY_Y_M = SPRING_REST_M + TIRE_RADIUS_M - STATIC_COMPRESSION_M;
const WHEELS = Object.freeze([
  Object.freeze({ id: 'FL', side: -1, axle: 1 }),
  Object.freeze({ id: 'FR', side: 1, axle: 1 }),
  Object.freeze({ id: 'RL', side: -1, axle: -1 }),
  Object.freeze({ id: 'RR', side: 1, axle: -1 })
]);
const DIFF_SETTINGS = Object.freeze({
  open: Object.freeze({ name: 'open', torqueBias: 1 }),
  lsd: Object.freeze({ name: 'lsd', torqueBias: 1.55 }),
  locked: Object.freeze({ name: 'locked', torqueBias: 2.0 })
});
function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}
function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
function makeCorner() {
  return { compression: STATIC_COMPRESSION_M, normal: MASS_KG * GRAVITY / 4,
    contact: true, spin: 0, slip: 0, load: MASS_KG * GRAVITY / 4,
    temperatureC:27,wear:0,gripFactor:1 };
}
function ensureSuspension(p) {
  if (!Number.isFinite(p.bodyY)) p.bodyY = STATIC_BODY_Y_M;
  if (!Number.isFinite(p.heaveVelocity)) p.heaveVelocity = 0;
  if (!Number.isFinite(p.pitch)) p.pitch = 0;
  if (!Number.isFinite(p.roll)) p.roll = 0;
  if (!p.wheels || typeof p.wheels !== 'object') p.wheels = {};
  for (const wheel of WHEELS) {
    const w = p.wheels[wheel.id];
    if (!w || typeof w !== 'object') p.wheels[wheel.id] = makeCorner();
    else for (const [key, fallback] of Object.entries(makeCorner())) {
      if (key === 'contact') {
        if (typeof w.contact !== 'boolean') w.contact = true;
      } else if (!Number.isFinite(w[key])) w[key] = fallback;
    }
  }
  return p;
}
function wheelMount(p, wheel) {
  const sideX = wheel.side * TRACK_WIDTH_M / 2;
  const axleZ = wheel.axle * WHEELBASE_M / 2;
  const s = Math.sin(p.yaw || 0), c = Math.cos(p.yaw || 0);
  return {
    x: p.x + c * sideX + s * axleZ,
    z: p.z - s * sideX + c * axleZ,
    y: p.bodyY + p.roll * sideX + p.pitch * axleZ
  };
}
/**
 * Deterministic ray-to-height-field sample; roads are flat in Phase 3.
 * Off-road areas lie slightly lower, giving subtle suspension travel.
 */
function groundHeight(x, z, offroad = false) {
  if (!offroad) return 0;
  return -.055 + Math.sin(x * .19) * Math.cos(z * .16) * .025;
}
function effectiveDifferentialLoad(left, right, mode = 'lsd') {
  left = Math.max(0, finite(left)); right = Math.max(0, finite(right));
  if (mode === 'locked') return (left + right) * .96;
  if (mode === 'open') return 2 * Math.min(left, right);
  // Limited slip transfers traction away from the unloaded wheel.
  const weak = Math.min(left, right), strong = Math.max(left, right);
  return Math.min(left + right, 2 * weak + (strong - weak) * .74);
}
function suspensionStep(p, dt, forwardAccel = 0, lateralAccel = 0, tune = {}, offroad = false) {
  ensureSuspension(p);
  dt = clamp(finite(dt), 0, .05);
  if (!dt) return { driveTraction: 0, brakeTraction: 0, grip: 0, contactCount: 0 };
  const springScale = clamp(finite(tune.suspension, 1), .65, 1.4);
  const tireGrip = clamp(finite(tune.tireGrip, 1) * finite(tune.grip, 1), .45, 1.55);
  const roadGrip = offroad ? .66 : 1;
  const k = SPRING_N_M * springScale;
  const damper = DAMPER_N_S_M * Math.sqrt(springScale);
  const frontWeightTransfer = MASS_KG * clamp(finite(forwardAccel), -16, 16) * CG_HEIGHT_M / WHEELBASE_M;
  const sideWeightTransfer = MASS_KG * clamp(finite(lateralAccel), -14, 14) * CG_HEIGHT_M / TRACK_WIDTH_M;
  let totalSpringForce = 0;
  let contactCount = 0;

  for (const wheel of WHEELS) {
    const w = p.wheels[wheel.id];
    initializeTire(w);
    const mount = wheelMount(p, wheel);
    const terrain = groundHeight(mount.x, mount.z, offroad);
    const compression = clamp(
      SPRING_REST_M + TIRE_RADIUS_M + terrain - mount.y, 0, MAX_TRAVEL_M
    );
    const velocity = (compression - w.compression) / dt;
    // Damping acts against spring compression velocity (upward when compressing).
    const rawNormal = compression <= 1e-5 ? 0
      : Math.max(0, k * compression + damper * velocity);
    w.contact = rawNormal > 1;
    w.compression = compression;
    w.normal = rawNormal;
    if (w.contact) contactCount++;
    totalSpringForce += rawNormal;
  }
  // Vertical body heave is a spring/damper mass equation.  Semi-implicit Euler.
  const heaveAcceleration = clamp((totalSpringForce - MASS_KG * GRAVITY) / MASS_KG, -25, 25);
  p.heaveVelocity = clamp(p.heaveVelocity + heaveAcceleration * dt, -2.5, 2.5);
  p.bodyY = clamp(p.bodyY + p.heaveVelocity * dt, .40, 1.08);
  if (p.bodyY === .40 && p.heaveVelocity < 0) p.heaveVelocity = 0;
  if (p.bodyY === 1.08 && p.heaveVelocity > 0) p.heaveVelocity = 0;

  // Longitudinal acceleration loads the rear axle; cornering loads outer tires.
  for (const wheel of WHEELS) {
    const w = p.wheels[wheel.id];
    const longitudinal = -wheel.axle * frontWeightTransfer / 2;
    const lateral = -wheel.side * sideWeightTransfer / 2;
    w.load = w.contact ? clamp(w.normal + longitudinal + lateral, 0, MASS_KG * GRAVITY * 1.6) : 0;
    tireStep(w,{dt,normal:w.load,slip:finite(p.slip)/65,
      speed:finite(p.speed),offroad});
  }
  const { FL, FR, RL, RR } = p.wheels;
  const tireFactor=combinedGrip([FL,FR,RL,RR]);
  const diff = ['open', 'lsd', 'locked'].includes(tune.differential) ? tune.differential : 'lsd';
  const usableDrive = effectiveDifferentialLoad(RL.load, RR.load, diff);
  const driveTraction = (usableDrive / MASS_KG) * tireGrip * roadGrip * tireFactor * 2.42;
  const allLoad = FL.load + FR.load + RL.load + RR.load;
  const brakeTraction = (allLoad / MASS_KG) * tireGrip * roadGrip * tireFactor * 1.72;
  const grip = allLoad>1?
    clamp(tireGrip * roadGrip * tireFactor * (allLoad / (MASS_KG * GRAVITY)),.18,2.0):0;

  const alpha = 1 - Math.exp(-dt * 5);
  p.pitch += (clamp(forwardAccel * .0011, -.08, .08) - p.pitch) * alpha;
  p.roll += (clamp(lateralAccel * .0013, -.10, .10) - p.roll) * alpha;
  for (const wheel of WHEELS) {
    const w = p.wheels[wheel.id];
    w.spin += finite(p.speed) * dt / TIRE_RADIUS_M;
    w.slip = Math.max(-1, Math.min(1, finite(p.slip) / 65));
  }
  return { driveTraction, brakeTraction, grip, contactCount, totalSpringForce,
    differential: diff,tireFactor };
}
function publicSuspension(p) {
  ensureSuspension(p);
  return {
    rideHeight: Number((p.is6dof? p.bodyY-(p.groundY||0):p.bodyY).toFixed(3)),
    pitch: Number(p.pitch.toFixed(4)),
    roll: Number(p.roll.toFixed(4)),
    wheels: Object.fromEntries(WHEELS.map(w => [w.id, {
      compression: Number(p.wheels[w.id].compression.toFixed(3)),
      contact: p.wheels[w.id].contact,
      load: Math.round(p.wheels[w.id].load),
      temperatureC: Math.round(p.wheels[w.id].temperatureC ?? 27),
      wearPct: Math.round(100*(p.wheels[w.id].wear??0))
    }]))
  };
}
module.exports = {
  MASS_KG, WHEELBASE_M, TRACK_WIDTH_M, STATIC_BODY_Y_M, STATIC_COMPRESSION_M,
  WHEELS, DIFF_SETTINGS, ensureSuspension, wheelMount, groundHeight,
  effectiveDifferentialLoad, suspensionStep, publicSuspension
};
