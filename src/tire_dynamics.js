'use strict';

/**
 * Dyrak Drive 3: nonlinear dynamic single-track (bicycle) yaw model.
 * Original deterministic tire-slip approximation. SI units.
 *
 * Not a full 6-DoF rigid body or finite-element contact patch solver:
 * four vertical probes and load transfer remain in suspension.js.
 */
const MASS=1400,FRONT_ARM=1.27,REAR_ARM=1.45,IZZ=2350;
const CORNER_STIFF_FRONT=71500,CORNER_STIFF_REAR=75500;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const finite=(x,f=0)=>Number.isFinite(x)?x:f;
function nonlinearForce(alpha,cornerStiffness,maxForce){
  if(Math.abs(alpha)<1e-12)return 0;
  // Nonlinear saturating lateral response, monotonic up to tire grip.
  const raw=-cornerStiffness*Math.tanh(alpha*2.35)/2.35;
  return clamp(raw,-maxForce,maxForce);
}
function advanceYaw(p,options){
  const dt=clamp(finite(options.dt),0,1/30);
  const u=clamp(finite(options.forward),-80,80);
  const steer=clamp(finite(options.steer),-.7,.7);
  const rearHandbrake=options.handbrake===true;
  const lateral=clamp(finite(options.lateral),-80,80);
  const mu=clamp(finite(options.grip,1),.2,2.0);
  const ax=clamp(Math.abs(finite(options.longitudinalAccel)),0,30);
  const normalF=clamp(finite(options.frontLoad,MASS*9.81*.51),0,MASS*9.81*1.6);
  const normalR=clamp(finite(options.rearLoad,MASS*9.81*.49),0,MASS*9.81*1.6);
  const frictionBudget=clamp(Math.sqrt(Math.max(.10,1-(ax/(mu*9.81+1))**2)),.32,1);
  const gripF=mu*normalF*frictionBudget;
  const gripR=mu*normalR*frictionBudget*(rearHandbrake?.30:1);

  // The model is kinematic below 3 m/s to prevent turn-on-the-spot.
  if(Math.abs(u)<3){
    const target=u*Math.tan(steer)/(FRONT_ARM+REAR_ARM);
    const f=Math.min(1,dt*9);
    p.yawRate=finite(p.yawRate)+(target-finite(p.yawRate))*f;
    p.yaw+=p.yawRate*dt;
    p.lateralG=0;p.tireSlipFront=0;p.tireSlipRear=0;
    return {lateral:lateral*Math.exp(-dt*5),yawRate:p.yawRate,
      forceFront:0,forceRear:0,grip:mu};
  }

  const denom=Math.max(2,Math.abs(u));
  let r=clamp(finite(p.yawRate),-2.8,2.8);
  const af=Math.atan2(lateral+FRONT_ARM*r,denom)-steer;
  const ar=Math.atan2(lateral-REAR_ARM*r,denom);
  const fyF=nonlinearForce(af,CORNER_STIFF_FRONT,gripF);
  const fyR=nonlinearForce(ar,CORNER_STIFF_REAR,gripR);
  // Dynamic equations in body-local right/forward coordinates.
  const yawAccel=clamp((FRONT_ARM*fyF-REAR_ARM*fyR)/IZZ,-11,11);
  r=clamp(r+yawAccel*dt,-2.8,2.8);
  let lateralAcceleration=clamp((fyF+fyR)/MASS-u*r,-45,45);
  let nextLateral=lateral+lateralAcceleration*dt;
  // Tire and aero viscous lateral damping avoids limitless energy at high speed.
  nextLateral*=Math.exp(-dt*(rearHandbrake?.18:.34));
  nextLateral=clamp(nextLateral,-Math.max(8,Math.abs(u)*.85),
    Math.max(8,Math.abs(u)*.85));
  p.yawRate=r;
  p.yaw=(finite(p.yaw)+r*dt+Math.PI*4)%(Math.PI*2);
  p.lateralG=clamp((fyF+fyR)/(MASS*9.81),-2.2,2.2);
  p.tireSlipFront=clamp(af,-1.2,1.2);
  p.tireSlipRear=clamp(ar,-1.2,1.2);
  return {lateral:nextLateral,yawRate:r,forceFront:fyF,forceRear:fyR,
    grip:mu,lateralAcceleration};
}
module.exports={MASS,FRONT_ARM,REAR_ARM,IZZ,nonlinearForce,advanceYaw};
