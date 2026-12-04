'use strict';

/**
 * Deterministic, server-authoritative 2D impulse collision approximations.
 * Cars use circles for broad-phase + contact resolution, not full OBB rigid bodies.
 */
const RIGID=require('./osm/rigid_contacts3d');
const CCD=require('./drive2/ccd');
const {ccdEnabled}=require('./drive2/config');
const DEFAULT_MASS_KG = 1400;
const COLLISION_RADIUS_M = 1.75;
const RESTITUTION = .18;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function resolveVehicleContacts(cars) {
  if(cars.length>0&&cars.every(c=>c.is6dof===true)){
    const enhanced=cars.some(c=>c.drive2Mode);
    const swept=enhanced&&ccdEnabled()?CCD.resolveSweptFleet(cars):0;
    return swept+RIGID.resolveFleet(cars,{iterations:enhanced?4:3});
  }
  let contacts = 0;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      // A verified multilevel 3D road must never collide with an underpass
      // simply because the horizontal footprints overlap.
      if(a.is6dof && b.is6dof && Math.abs(a.bodyY-b.bodyY)>2.0)continue;
      let dx = a.x - b.x, dz = a.z - b.z;
      let distance = Math.hypot(dx, dz);
      const minimum = COLLISION_RADIUS_M * 2;
      if (distance >= minimum) continue;
      // Coincident centers still have the full penetration depth.
      // Use a deterministic normal, but never substitute a fake distance.
      if (distance < .00001) {
        dx = 1;
        dz = 0;
        distance = 0;
      }
      const denominator = Math.hypot(dx, dz) || 1;
      const nx = dx / denominator, nz = dz / denominator;
      const ma = Math.max(600, Number.isFinite(a.massKg) ? a.massKg : DEFAULT_MASS_KG);
      const mb = Math.max(600, Number.isFinite(b.massKg) ? b.massKg : DEFAULT_MASS_KG);
      const invA = 1 / ma, invB = 1 / mb;
      const correction = (minimum - distance) / (invA + invB);
      a.x += nx * correction * invA;
      a.z += nz * correction * invA;
      b.x -= nx * correction * invB;
      b.z -= nz * correction * invB;
      const avx = Number.isFinite(a.vx) ? a.vx : 0;
      const avz = Number.isFinite(a.vz) ? a.vz : 0;
      const bvx = Number.isFinite(b.vx) ? b.vx : 0;
      const bvz = Number.isFinite(b.vz) ? b.vz : 0;
      const closing = (avx - bvx) * nx + (avz - bvz) * nz;
      if (closing < 0) {
        const impulse = -(1 + RESTITUTION) * closing / (invA + invB);
        a.vx = avx + impulse * invA * nx;
        a.vz = avz + impulse * invA * nz;
        b.vx = bvx - impulse * invB * nx;
        b.vz = bvz - impulse * invB * nz;
        const severity = clamp(Math.abs(closing) / 43, 0, 1);
        for (const car of [a, b]) {
          car.damage = clamp((car.damage || 0) + severity * 8, 0, 100);
          car.impact = Math.max(car.impact || 0, severity * 100);
        }
      } else {
        a.damage = clamp((a.damage || 0) + .02, 0, 100);
        b.damage = clamp((b.damage || 0) + .02, 0, 100);
      }
      for (const car of [a,b]) {
        car.speed = (car.vx || 0) * Math.sin(car.yaw || 0) + (car.vz || 0) * Math.cos(car.yaw || 0);
      }
      contacts++;
    }
  }
  return contacts;
}
module.exports = { DEFAULT_MASS_KG, COLLISION_RADIUS_M, resolveVehicleContacts };
