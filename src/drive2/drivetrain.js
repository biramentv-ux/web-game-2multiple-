'use strict';
/* Original fixed-step rear-wheel-drive transfer model.
 * Tunable profile controls game assists, not user-provided physical forces.
 * Gear ratios and torque curve are first-party gameplay estimates, not measured cars. */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const RADIUS=.48,INERTIA=1.42,FINAL_DRIVE=3.85;
const FORWARD_GEARS=Object.freeze([3.65,2.25,1.58,1.18,.94,.76]);
const MODES=Object.freeze({
 arcade:Object.freeze({abs:.91,tcs:.83,steerAssist:1,brakeScale:1.04}),
 sport:Object.freeze({abs:.68,tcs:.64,steerAssist:.70,brakeScale:1}),
 simulation:Object.freeze({abs:.12,tcs:.16,steerAssist:.25,brakeScale:.96})
});
function engineTorque(rpm){
 const r=clamp(finite(rpm,950),900,7400);
 const peak=1-Math.pow((r-4100)/3700,2);
 return clamp(520*(.53+.47*peak),125,540); // gameplay Nm, synthetic tune
}
function ensureDrivetrain(p){
 if(!p.drive2||typeof p.drive2!=='object')p.drive2={gear:1,rpm:950,clutch:1};
 const d=p.drive2;
 d.gear=Number.isInteger(d.gear)?clamp(d.gear,-1,6):1;
 d.rpm=clamp(finite(d.rpm,950),900,7400);
 d.clutch=clamp(finite(d.clutch,1),0,1);
 for(const id of ['FL','FR','RL','RR']){
  const w=p.wheels?.[id];if(!w)continue;
  w.omega=clamp(finite(w.omega,finite(p.speed)/RADIUS),-300,300);
  w.slipRatio=clamp(finite(w.slipRatio),-2,2);
 }
 return d;
}
function stepDrivetrain(p,{dt=1/60,throttle=0,brake=0,reverse=false,handbrake=false,
  forward=0,mu=1,mode='sport',differential='lsd',loads={}}={}){
 const profile=MODES[mode]||MODES.sport,d=ensureDrivetrain(p);
 const h=clamp(finite(dt),0,1/30);
 const speed=finite(forward);
 const gas=clamp(finite(throttle),0,1),pedal=clamp(finite(brake),0,1);
 // No shifting to reverse while travelling forward.
 const requested=reverse&&speed<.5?-1:Math.max(1,d.gear);
 d.gear=requested;
 if(requested>0){
  const shiftUp=[0,12,22,32,43,54,1e9],shiftDown=[0,0,9,19,29,39,50];
  if(d.gear<6&&Math.abs(speed)>shiftUp[d.gear])d.gear++;
  if(d.gear>1&&Math.abs(speed)<shiftDown[d.gear])d.gear--;
 }
 const ratio=(d.gear<0?-3.2:FORWARD_GEARS[d.gear-1])*FINAL_DRIVE;
 const driven=['RL','RR'];
 const weighted=driven.map(id=>clamp(finite(loads[id]),0,35000));
 const sum=weighted[0]+weighted[1];
 const split=weighted.map(v=>differential==='locked'?.5:
   differential==='open'?.5:
   sum>0?clamp(.5+(v-sum/2)/sum*.32,.24,.76):.5);
 const rpmFromAxle=Math.abs(speed/RADIUS*ratio)*60/(Math.PI*2);
 d.rpm=clamp(d.rpm+(Math.max(950,rpmFromAxle+gas*1250)-d.rpm)*
   (1-Math.exp(-h*12)),950,7400);
 const baseTorque=engineTorque(d.rpm)*gas*Math.abs(ratio)*.79;
 const forces={};
 let slipControl=0;
 for(const id of ['FL','FR','RL','RR']){
  const w=p.wheels[id],normal=clamp(finite(loads[id]),0,35000);
  const isRear=id[0]==='R',rearIndex=id==='RL'?0:1;
  let wheelTorque=isRear?baseTorque*split[rearIndex]*(d.gear<0?-1:1):0;
  let braking=(pedal*3200+(handbrake&&isRear?2500:0))*profile.brakeScale;
  const slip=(w.omega*RADIUS-speed)/Math.max(3,Math.abs(speed));
  // Assists preserve steering authority; zero throttle or no contact are stable.
  if(isRear&&gas>0&&slip>.14){
   const cut=clamp((slip-.14)*profile.tcs,0,.92);
   wheelTorque*=1-cut;slipControl=Math.max(slipControl,cut);
  }
  if(braking>0&&slip<-.18)braking*=1-clamp((-slip-.18)*profile.abs*.30,0,.45);
  // Keep the commanded brake direction opposing vehicle travel. A locked
  // wheel may reverse spin numerically; using omega alone would APPLY GAS.
  const brakeSign=Math.sign(Math.abs(speed)>.5?speed:w.omega||1);
  // Available longitudinal reaction at contact is bounded.
  const tractionLimit=normal*clamp(finite(mu),0,2.4)*RADIUS;
  const groundTorque=clamp((w.omega*RADIUS-speed)*4800*RADIUS,
    -tractionLimit,tractionLimit);
  const acceleration=clamp((wheelTorque-braking*brakeSign-groundTorque)/INERTIA,-1500,1500);
  w.omega=clamp(w.omega+acceleration*h,-260,260);
  if(braking>0&&Math.abs(w.omega)<.1)w.omega=0;
  w.spin=finite(w.spin)+w.omega*h;
  w.slipRatio=clamp((w.omega*RADIUS-speed)/Math.max(3,Math.abs(speed)),-2,2);
  forces[id]={
   requestedFx:clamp((wheelTorque-braking*brakeSign)/RADIUS,-normal*2.4,normal*2.4),
   slipRatio:w.slipRatio
  };
 }
 return {gear:d.gear,rpm:d.rpm,forces,tractionControl:slipControl,profile:mode};
}
module.exports={MODES,engineTorque,ensureDrivetrain,stepDrivetrain,RADIUS,FORWARD_GEARS};
