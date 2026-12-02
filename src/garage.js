'use strict';

/** Original garage catalogue and strictly bounded loadout math. */
const MAX_TIER = 3;
const VEHICLES = Object.freeze({
  'street-fox': Object.freeze({ id:'street-fox', name:'STREET FOX', class:'TUNER',
    price:0, speed:1, accel:1.04, grip:1.04, suspension:1.04 }),
  'iron-v8': Object.freeze({ id:'iron-v8', name:'IRON V8', class:'MUSCLE',
    price:1500, speed:1.10, accel:1.13, grip:.91, suspension:.9 }),
  'aero-r': Object.freeze({ id:'aero-r', name:'AERO R', class:'SPORT',
    price:3000, speed:1.15, accel:1.02, grip:1.14, suspension:1.12 })
});
const PARTS = Object.freeze(['engine','tires','brakes']);
const PART_NAMES = Object.freeze({engine:'Двигател',tires:'Гуми',brakes:'Спирачки'});
const PRICES = Object.freeze([0, 350, 650, 1100]);
const DEFAULT_VEHICLE = 'street-fox';
function safeVehicle(value) {
  return Object.hasOwn(VEHICLES,value) ? value : DEFAULT_VEHICLE;
}
function safeUpgrades(value) {
  const result={};
  for(const part of PARTS) {
    const v=value && typeof value==='object' ? value[part] : 0;
    result[part]=Number.isInteger(v) && v>=0 && v<=MAX_TIER ? v : 0;
  }
  return result;
}
function safeLoadout(vehicle,upgrades) {
  return {vehicle:safeVehicle(vehicle),upgrades:safeUpgrades(upgrades)};
}
function handlingFor(base, vehicle, upgrades) {
  const car=VEHICLES[safeVehicle(vehicle)];
  const u=safeUpgrades(upgrades);
  return {
    ...base,
    speed:base.speed*car.speed*(1+.04*u.engine),
    accel:base.accel*car.accel*(1+.07*u.engine),
    grip:base.grip*car.grip*(1+.055*u.tires),
    tireGrip:(base.tireGrip||1)*(1+.065*u.tires),
    suspension:(base.suspension||1)*car.suspension,
    brakeForce:1+.095*u.brakes
  };
}
function partPrice(nextTier) {
  return Number.isInteger(nextTier) && nextTier>=1 && nextTier<=MAX_TIER ? PRICES[nextTier] : null;
}
function careerReward(mode, won, busted=false) {
  const base=mode==='explore' ? 0 : mode==='pursuit' ? 320 : mode==='time-attack'?270:200;
  return busted ? 50 : base+(won ? 430:0);
}
module.exports={VEHICLES,PARTS,PART_NAMES,PRICES,MAX_TIER,DEFAULT_VEHICLE,
  safeVehicle,safeUpgrades,safeLoadout,handlingFor,partPrice,careerReward};
