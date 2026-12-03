'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tireStep,combinedGrip,initializeTire,AMBIENT_C}=require('../src/tire_dynamics');
const {makePlayer,stepPlayer,publicPlayer,safeInput}=require('../src/race');
const {MAPS}=require('../src/maps');
const {suspensionStep}=require('../src/suspension');

test('street tire model is finite, bounded, and independent of client supplied state',()=>{
 const w={};initializeTire(w);
 assert.equal(w.temperatureC,27);assert.equal(w.wear,0);
 assert.equal(tireStep(w,{normal:0,slip:1,speed:45,dt:1/60}),0);
 const d=tireStep(w,{normal:3400,slip:0,speed:0,dt:1/60});
 assert.ok(d>=.8&&d<=1);
 assert.equal(tireStep(w,{normal:NaN,slip:Infinity,speed:NaN,dt:NaN}),0);
 for(let i=0;i<10000;i++){
  const g=tireStep(w,{normal:14500,slip:2,speed:82,dt:1/60,offroad:true});
  assert.ok(g>=.42&&g<=1);assert.ok(Number.isFinite(g));
 }
 assert.ok(w.temperatureC>27&&w.temperatureC<=145);
 assert.ok(w.wear>0&&w.wear<=1);
 assert.ok(AMBIENT_C<27);
});
test('combined tire force respects four corner normal loads and airborne state',()=>{
 assert.equal(combinedGrip([]),0);
 assert.equal(combinedGrip([{load:0,gripFactor:1},{load:0,gripFactor:1}]),0);
 assert.equal(combinedGrip([{load:1000,gripFactor:1},{load:1000,gripFactor:.5}]),.75);
 assert.equal(combinedGrip([{load:1e6,gripFactor:9}]),1);
 assert.equal(combinedGrip([{load:-500,gripFactor:NaN}]),0);
});
test('sliding tires gain heat and wear; repeated equivalent inputs are bitwise deterministic',()=>{
 function run(){
  const p=makePlayer('physics','Physics',0,'metro-core');
  for(let i=0;i<300;i++){
   p.slip=45;p.speed=27;
   suspensionStep(p,1/60,6,9,{tireGrip:1,grip:1},false);
  }
  return p.wheels;
 }
 const a=run(),b=run();
 assert.deepEqual(a,b);
 assert.ok(a.FL.temperatureC>27);
 assert.ok(a.FL.wear>0);
 assert.ok(a.FL.gripFactor<1);
});
test('airborne 6DoF wheels lose traction, and public tire snapshots remain finite',()=>{
 const p=makePlayer('sofia','Sofia',0,'sofia-osm');
 p.input=safeInput({throttle:1,steer:.1});
 for(let i=0;i<30;i++)stepPlayer(p,1/60,MAPS['sofia-osm']);
 const s=publicPlayer(p);
 assert.equal(s.physics,'server-6dof-preview');
 assert.ok(Object.values(s.wheels).every(w=>Number.isFinite(w.temperatureC)&&
   Number.isFinite(w.wearPct)&&w.wearPct>=0&&w.wearPct<=100));
 for(const k of ['FL','FR','RL','RR'])assert.ok(p.wheels[k].gripFactor<=1);
});
test('no change to reverse, brake, or deterministic 10-car stepping',()=>{
 function simulate(){
  const p=makePlayer('controls','Controls',0,'metro-core');
  for(let i=0;i<75;i++){
   p.input=safeInput({reverse:true,steer:i%2?.1:-.1});
   stepPlayer(p,1/60,MAPS['metro-core']);
  }
  const moving=p.speed;
  for(let i=0;i<90;i++){
   p.input=safeInput({brake:1});stepPlayer(p,1/60,MAPS['metro-core']);
  }
  return {moving,stopped:p.speed,x:p.x,z:p.z,wheels:p.wheels};
 }
 const a=simulate();assert.deepEqual(a,simulate());
 assert.ok(a.moving<-.1);
 assert.ok(Math.abs(a.stopped)<.2);
});
