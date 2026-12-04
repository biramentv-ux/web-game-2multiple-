'use strict';
/* Dyrak Drive 2.0: original bounded transient tire-force approximation.
 * Inspired by brush/Fiala principles, NOT a calibrated Fiala/Pacejka model.
 * Server-only: no client-supplied forces, deterministic numeric inputs.
 * Coordinates: X local right, Z forward. Forces: Newtons.
 */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const REFERENCE_LOAD=1400*9.81/4;
function signedBrush(slip,capacity,stiffness){
 if(!(capacity>0))return 0;
 const x=clamp(stiffness*Math.abs(slip)/(3*capacity),0,100);
 // Cubic brush transition: matches initial cornering stiffness, smooth peak.
 const normalized=x<1?3*x-3*x*x+x*x*x:1;
 return -Math.sign(slip)*capacity*normalized;
}
function brushTireForces({normal=0,vForward=0,vLateral=0,omega=0,
  radius=.48,steer=0,yawRate=0,axle=0,
  mu=1,stiffness=65000,longitudinalStiffness=52000,
  requestedFx=null}={}){
 const fz=clamp(finite(normal),0,35000),surface=clamp(finite(mu),0,2.4);
 const capacity=fz*surface;
 if(capacity<1)return {fx:0,fy:0,slipRatio:0,slipAngle:0,utilization:0,capacity};
 const longitudinal=finite(vForward),lateral=finite(vLateral)+finite(yawRate)*finite(axle);
 const alpha=clamp(Math.atan2(lateral,Math.max(2,Math.abs(longitudinal)))-
   clamp(finite(steer),-.7,.7),-1.25,1.25);
 const slipRatio=clamp((finite(omega)*clamp(finite(radius,.48),.25,.75)-longitudinal)/
   Math.max(3,Math.abs(longitudinal)),-2,2);
 const fy=signedBrush(Math.tan(alpha),capacity,
   clamp(finite(stiffness,65000),10000,160000)*
   Math.pow(clamp(fz/REFERENCE_LOAD,.05,6),.83));
 // Positive slip -> forward traction, negative -> braking.
 const rawFx=requestedFx===null?
   -signedBrush(slipRatio,capacity,clamp(finite(longitudinalStiffness,52000),10000,140000)):
   clamp(finite(requestedFx),-capacity*3,capacity*3);
 // Combined-force budget: no double-spending the same friction circle.
 const magnitude=Math.hypot(rawFx,fy);
 const scale=magnitude>capacity?capacity/magnitude:1;
 const fx=rawFx*scale,side=fy*scale;
 return {fx,fy:side,slipRatio,slipAngle:alpha,
   utilization:capacity>0?Math.hypot(fx,side)/capacity:0,capacity};
}
function frictionEllipse(fx,fy,{normal,muLong=1,muLat=1}={}){
 const fz=clamp(finite(normal),0,35000);
 const maxX=fz*clamp(finite(muLong),0,2.4),maxY=fz*clamp(finite(muLat),0,2.4);
 if(!(maxX>0&&maxY>0))return {fx:0,fy:0,usage:0};
 const x=finite(fx)/maxX,y=finite(fy)/maxY;
 const usage=Math.hypot(x,y);
 const scale=usage>1?1/usage:1;
 return {fx:finite(fx)*scale,fy:finite(fy)*scale,usage:Math.min(1,usage)};
}
module.exports={brushTireForces,frictionEllipse,signedBrush};
