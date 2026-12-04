'use strict';
/* Server-only progressive chassis loads. Inputs are current wheel probes; no
 * invented road decks or client-side physical state.
 * Independent static load with anti-roll redistribution, clamped to remain stable. */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
function progressiveWheelNormal({compression=0,compressionVelocity=0,
  spring=26500,damper=2900,travel=.32}={}){
 const c=clamp(finite(compression),0,travel),v=clamp(finite(compressionVelocity),-6,6);
 if(c<=1e-6)return 0;
 const progressive=1+Math.pow(c/travel,3)*.35;
 const bump=c>.86*travel?135000*Math.pow(c-.86*travel,2):0;
 const damping=damper*(1+Math.min(1,Math.abs(v))*.25)*v;
 return clamp(spring*c*progressive+bump+damping,0,35000);
}
function antiRollCornerLoads(wheels,{front=5500,rear=4200}={}){
 const result={};
 for(const [a,b,stiffness] of [['FL','FR',front],['RL','RR',rear]]){
  const left=wheels?.[a],right=wheels?.[b];
  const l=left?.contact?clamp(finite(left.normal),0,35000):0;
  const r=right?.contact?clamp(finite(right.normal),0,35000):0;
  const leftTravel=left?.contact?clamp(finite(left.compression),0,.32):0;
  const rightTravel=right?.contact?clamp(finite(right.compression),0,.32):0;
  const delta=clamp((leftTravel-rightTravel)*clamp(finite(stiffness),0,16000),
    -Math.min(4500,l),Math.min(4500,r));
  result[a]=clamp(l-delta,0,35000);
  result[b]=clamp(r+delta,0,35000);
 }
 return result;
}
module.exports={progressiveWheelNormal,antiRollCornerLoads};
