'use strict';
/* Original bounded swept OBB CCD gate for real-world 6DoF vehicles.
 * Swept broadphase + adaptive temporal SAT samples + 8-step bisection.
 * The SAT solver is the existing server-owned 3D collision engine.
 * Rotation between snapshots is interpolated, not assumed static.
 * Not a full continuous solver for articulated vehicle bodies. */
const {detectPair,resolvePair}=require('../osm/rigid_contacts3d');
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function poseAt(p,t){
 const from=p?.sweptFrom;
 if(!from||typeof from!=='object')return null;
 const lerp=(key,fallback=0)=>{
  const current=finite(p[key],fallback);
  return finite(from[key],current)+(current-finite(from[key],current))*t;
 };
 return {x:lerp('x'),z:lerp('z'),bodyY:lerp('bodyY'),
  yaw:lerp('yaw'),pitch:lerp('pitch'),roll:lerp('roll'),
  widthM:p.widthM,heightM:p.heightM,lengthM:p.lengthM,
  massKg:p.massKg,kinematic:p.kinematic,
  vx:p.vx,vy:p.vy,vz:p.vz,
  pitchRate:p.pitchRate,rollRate:p.rollRate,yawRate:p.yawRate};
}
function sweepCandidate(a,b){
 const pa=a.sweptFrom,pb=b.sweptFrom;
 if(!pa||!pb)return false;
 const ar=Math.hypot(finite(a.lengthM,4.65)/2,finite(a.widthM,2.35)/2),
   br=Math.hypot(finite(b.lengthM,4.65)/2,finite(b.widthM,2.35)/2);
 const dx=(finite(a.x)-finite(pa.x))-(finite(b.x)-finite(pb.x)),
   dz=(finite(a.z)-finite(pa.z))-(finite(b.z)-finite(pb.z));
 const displacement=Math.hypot(dx,dz);
 // Avoid accidental CCD on network teleports; server position is authoritative.
 if(!(displacement>.20)||displacement>9)return false;
 // Swept AABBs in three dimensions. Overpass cars must not collide.
 for(const [axis,radius] of [['x',ar+br],['z',ar+br],['bodyY',2.2]]){
  const alo=Math.min(finite(pa[axis]),finite(a[axis]))-radius/2;
  const ahi=Math.max(finite(pa[axis]),finite(a[axis]))+radius/2;
  const blo=Math.min(finite(pb[axis]),finite(b[axis]))-radius/2;
  const bhi=Math.max(finite(pb[axis]),finite(b[axis]))+radius/2;
  if(ahi<blo||bhi<alo)return false;
 }
 return displacement;
}
function sweptTimeOfImpact(a,b,{maximumSamples=24}={}){
 // Existing overlap is handled by resolvePair; duplicate impulses are forbidden.
 if(detectPair(a,b))return null;
 const displacement=sweepCandidate(a,b);
 if(!displacement)return null;
 const samples=clamp(Math.ceil(displacement/.18),4,
   clamp(Math.round(finite(maximumSamples,24)),4,32));
 let previous=0;
 for(let i=1;i<=samples;i++){
  const t=i/samples;
  if(detectPair(poseAt(a,t),poseAt(b,t))){
   let lo=previous,hi=t;
   for(let j=0;j<8;j++){
    const mid=(lo+hi)/2;
    if(detectPair(poseAt(a,mid),poseAt(b,mid)))hi=mid;
    else lo=mid;
   }
   return {t:hi,relativeDistance:displacement,samples};
  }
  previous=t;
 }
 return null;
}
function resolveSweptPair(a,b){
 const hit=sweptTimeOfImpact(a,b);
 if(!hit)return null;
 // Set physical poses to the first real OBB intersection. Resolving as an
 // ordinary impulse prevents vehicles passing through without inventing
 // energy or allowing clients to submit collision flags.
 const t=clamp(hit.t+.0001,0,1);
 const aa=poseAt(a,t),bb=poseAt(b,t);
 for(const key of ['x','z','bodyY','yaw','pitch','roll']){
  a[key]=aa[key];b[key]=bb[key];
 }
 if(Number.isFinite(a.y))a.y=a.bodyY-(a.sweptFrom.bodyY-a.sweptFrom.y||.69);
 if(Number.isFinite(b.y))b.y=b.bodyY-(b.sweptFrom.bodyY-b.sweptFrom.y||.69);
 const impact=resolvePair(a,b);
 return impact?{t,impulse:impact.impulse,depth:impact.depth}:null;
}
function resolveSweptFleet(cars){
 const ordered=[...(cars||[])].filter(c=>c?.is6dof&&c.sweptFrom)
  .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 let hits=0;
 for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
  if(resolveSweptPair(ordered[i],ordered[j]))hits++;
 }
 return hits;
}
module.exports={poseAt,sweepCandidate,sweptTimeOfImpact,resolveSweptPair,resolveSweptFleet};
