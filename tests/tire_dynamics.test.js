'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {advanceYaw,nonlinearForce}=require('../src/tire_dynamics');
const {makePlayer,stepPlayer}=require('../src/race');
const {MAPS}=require('../src/maps');
function simulate(inputs,frames=220){
  const p=makePlayer('d','Dynamics',0,'neon-harbor');
  for(let i=0;i<frames;i++) {
    p.input=inputs(i);
    stepPlayer(p,1/60,MAPS['neon-harbor'],{weather:'clear'});
  }
  return p;
}
test('nonlinear tire force saturates at physical friction budget and opposes slip',()=>{
  assert.equal(nonlinearForce(0,70000,9000),0);
  assert.ok(nonlinearForce(.1,70000,9000)<0);
  assert.ok(nonlinearForce(-.1,70000,9000)>0);
  assert.ok(Math.abs(nonlinearForce(1,70000,9000))<=9000);
  assert.ok(Math.abs(nonlinearForce(-1,70000,9000))<=9000);
});
test('dynamic yaw is inertial, bounded, and cannot rotate a stationary vehicle indefinitely',()=>{
  const p={yaw:0,yawRate:0};
  for(let i=0;i<120;i++)advanceYaw(p,{
    dt:1/60,forward:0,lateral:0,steer:.6,grip:1,
    longitudinalAccel:0,frontLoad:7000,rearLoad:7000
  });
  assert.equal(p.yaw,0);
  assert.equal(p.yawRate,0);
  for(let i=0;i<180;i++)advanceYaw(p,{
    dt:1/60,forward:28,lateral:0,steer:.1,grip:1,
    longitudinalAccel:0,frontLoad:7000,rearLoad:7000
  });
  assert.ok(Number.isFinite(p.yaw)&&Number.isFinite(p.yawRate));
  assert.ok(Math.abs(p.yawRate)<2.8);
  assert.ok(Math.abs(p.lateralG)<=2.2);
});
test('four-wheel-tire model handles acceleration, brakes, road grip and handbrake drift deterministically',()=>{
  const control=i=>({throttle:i<140?1:0,brake:i>=140?1:0,
    steer:Math.sin(i*.04)*.35,nitro:i<70,handbrake:i>65&&i<110,focus:false});
  const a=simulate(control),b=simulate(control);
  const fields=p=>[p.x,p.z,p.speed,p.vx,p.vz,p.yaw,p.yawRate,p.lateralG,
    p.tireSlipFront,p.tireSlipRear,p.damage,p.wheels.FL.compression];
  assert.deepEqual(fields(a),fields(b));
  assert.ok(fields(a).every(Number.isFinite));
  assert.ok(Math.abs(a.speed)<=75);
  assert.ok(Math.abs(a.lateralG)<=2.2);
});
test('wet tires have reduced grip budget compared to dry surface at same speed',()=>{
  const base={dt:1/60,forward:32,lateral:4,steer:.24,
    longitudinalAccel:0,frontLoad:7000,rearLoad:6500,handbrake:false};
  const dry={yaw:0,yawRate:0},wet={yaw:0,yawRate:0};
  const a=advanceYaw(dry,{...base,grip:1});
  const b=advanceYaw(wet,{...base,grip:.48});
  assert.ok(Math.abs(b.forceFront)<=Math.abs(a.forceFront)+1e-7);
  assert.ok(Math.abs(b.forceRear)<=Math.abs(a.forceRear)+1e-7);
});
