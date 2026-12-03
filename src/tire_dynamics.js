'use strict';

/**
 * Dyrak Drive tire-contact response. Bounded gameplay approximation, not a
 * certified Pacejka tire model or measured manufacturer characteristic.
 * Deterministic fixed-step math; belongs on the authoritative Node server.
 *
 * Slip ratio and normal load are inputs from the independent corner/6DoF
 * suspension solvers; clients never supply wheel temperature or wear.
 */
const AMBIENT_C=22, INITIAL_C=27, REFERENCE_N=1400*9.81/4;
function clamp(value,lo,hi){return Math.max(lo,Math.min(hi,value));}
function finite(v,f=0){return Number.isFinite(v)?v:f;}
function initializeTire(w){
  if(!Number.isFinite(w.temperatureC))w.temperatureC=INITIAL_C;
  if(!Number.isFinite(w.wear))w.wear=0;
  if(!Number.isFinite(w.gripFactor))w.gripFactor=1;
  return w;
}
function tireStep(w,{dt=1/60,normal=0,slip=0,speed=0,offroad=false}={}){
  initializeTire(w);
  const step=clamp(finite(dt),0,.05);
  const load=clamp(finite(normal),0,35000);
  const travel=clamp(Math.abs(finite(speed)),0,100);
  const sliding=clamp(Math.abs(finite(slip)),0,2);
  // Heat builds slowly under sustained high-speed sliding; cools at speed
  // and while unloaded. Both are bounded to prevent unstable feedback.
  const heat=load>1?sliding*travel*.14:0;
  const cooling=(w.temperatureC-AMBIENT_C)*(.018+travel*.0007);
  w.temperatureC=clamp(w.temperatureC+step*(heat-cooling),AMBIENT_C,145);
  const abrasion=load>1?step*sliding*travel*(offroad?1.6:1)*.000035:0;
  w.wear=clamp(w.wear+abrasion,0,1);
  // Street tires are most consistent while warm, with a penalty for major
  // sustained slip, overload and severely worn rubber.
  const thermal=clamp(1-Math.max(0,Math.abs(w.temperatureC-76)-32)*.0015,.83,1);
  const loadFactor=clamp(1-Math.max(0,load/REFERENCE_N-1)*.035,.85,1);
  const slipFactor=clamp(1-Math.max(0,sliding-.15)*.14,.77,1);
  const wearFactor=clamp(1-w.wear*.24,.76,1);
  w.gripFactor=load<=1?0:clamp(thermal*loadFactor*slipFactor*wearFactor,.42,1);
  return w.gripFactor;
}
function combinedGrip(wheels){
  let total=0,usable=0;
  for(const w of wheels||[]){
    const load=clamp(finite(w?.load),0,35000);
    total+=load;usable+=load*clamp(finite(w?.gripFactor,1),0,1);
  }
  return total>1?clamp(usable/total,0,1):0;
}
module.exports={AMBIENT_C,INITIAL_C,initializeTire,tireStep,combinedGrip};
