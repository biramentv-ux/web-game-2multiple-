'use strict';
/* Optional WASM Rapier 3D SHADOW collision QA.
 * No contact impulses are applied to gameplay. Existing 60 Hz
 * server-authoritative Dyrak Drive/6DoF physics remains the only source.
 */
const MAX_ROOMS=24,MAX_CARS=10;
const CONTACTS=require('./rigid_contacts3d');
const states=new WeakMap();
let ready=null,rapier=null,activeRooms=0,frames=0,totalOverlaps=0;
let comparedPairs=0,falsePositives=0,falseNegatives=0;
const durations=[];
function finite(value,defaultValue=0){return Number.isFinite(value)?value:defaultValue;}
// Quaternion from the same world-space right/up/forward basis used by
// the server's OBB SAT solver. This is diagnostic only: Rapier cannot move cars.
function bodyRotation(axes){
 const m00=axes[0][0],m01=axes[1][0],m02=axes[2][0];
 const m10=axes[0][1],m11=axes[1][1],m12=axes[2][1];
 const m20=axes[0][2],m21=axes[1][2],m22=axes[2][2];
 const trace=m00+m11+m22;let x,y,z,w,s;
 if(trace>0){s=2*Math.sqrt(trace+1);w=s/4;x=(m21-m12)/s;
  y=(m02-m20)/s;z=(m10-m01)/s;}
 else if(m00>m11&&m00>m22){s=2*Math.sqrt(1+m00-m11-m22);
  w=(m21-m12)/s;x=s/4;y=(m01+m10)/s;z=(m02+m20)/s;}
 else if(m11>m22){s=2*Math.sqrt(1+m11-m00-m22);
  w=(m02-m20)/s;x=(m01+m10)/s;y=s/4;z=(m12+m21)/s;}
 else{s=2*Math.sqrt(1+m22-m00-m11);w=(m10-m01)/s;
  x=(m02+m20)/s;y=(m12+m21)/s;z=s/4;}
 const n=Math.hypot(x,y,z,w)||1;
 return {x:x/n,y:y/n,z:z/n,w:w/n};
}
function init(){
 if(ready)return ready;
 ready=(async()=>{
  const module=require('@dimforge/rapier3d-compat');
  await module.init();
  rapier=module;
  return true;
 })().catch(error=>{ready=null;throw error;});
 return ready;
}
function makeState(){
 if(!rapier)throw Error('Rapier WASM is not initialized');
 const world=new rapier.World({x:0,y:0,z:0});
 world.timestep=1/60;
 activeRooms++;
 return {world,actors:new Map()};
}
function addActor(state,id,p){
 const t=CONTACTS.transform(p);
 const body=state.world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
 // Sensor-only: no impulses, no modifying player coordinates.
 const collider=state.world.createCollider(
  rapier.ColliderDesc.cuboid(...t.half).setSensor(true)
   .setActiveCollisionTypes(rapier.ActiveCollisionTypes.ALL),body);
 const actor={body,collider};
 state.actors.set(id,actor);
 return actor;
}
function sample(room,players){
 if(!rapier||!room||!Array.isArray(players)||players.length>MAX_CARS)return null;
 let state=states.get(room);
 if(!state){
  if(activeRooms>=MAX_ROOMS)return null;
  state=makeState();states.set(room,state);
 }
 const start=performance.now(),live=new Set();
 const accepted=players.filter(p=>p&&typeof p.id==='string'&&
  Number.isFinite(p.x)&&Number.isFinite(p.z)&&
  Number.isFinite(p.yaw)).slice(0,MAX_CARS).sort((a,b)=>a.id.localeCompare(b.id));
 for(const p of accepted){
  live.add(p.id);
  const a=state.actors.get(p.id)||addActor(state,p.id,p);
  const t=CONTACTS.transform(p);
  a.body.setTranslation({x:t.center[0],y:t.center[1],z:t.center[2]},true);
  a.body.setRotation(bodyRotation(t.axes),true);
 }
 for(const [id,a] of state.actors){
  if(!live.has(id)){state.world.removeRigidBody(a.body);state.actors.delete(id);}
 }
 state.world.step();
 const overlaps=[],referencePairs=[],mismatches=[];
 for(let i=0;i<accepted.length;i++)for(let j=i+1;j<accepted.length;j++){
  const a=state.actors.get(accepted[i].id),b=state.actors.get(accepted[j].id);
  const shadow=state.world.intersectionPair(a.collider,b.collider)===true;
  const reference=CONTACTS.detectPair(accepted[i],accepted[j])!==null;
  comparedPairs++;
  if(shadow)overlaps.push([accepted[i].id,accepted[j].id]);
  if(reference)referencePairs.push([accepted[i].id,accepted[j].id]);
  if(shadow!==reference){
   if(shadow)falsePositives++;else falseNegatives++;
   mismatches.push({a:accepted[i].id,b:accepted[j].id,shadow,reference});
  }
 }
 frames++;totalOverlaps+=overlaps.length;
 durations.push(performance.now()-start);
 if(durations.length>240)durations.shift();
 return {pairs:overlaps,referencePairs,mismatches,players:accepted.length};
}
function release(room){
 const state=states.get(room);if(!state)return;
 state.world.free();states.delete(room);activeRooms=Math.max(0,activeRooms-1);
}
function report(){
 const sorted=[...durations].sort((a,b)=>a-b);
 return {enabled:process.env.DYRAK_RAPIER_CONTACT_AUDIT==='1',
   initialized:!!rapier,activeRooms,frames,totalOverlaps,
   comparedPairs,falsePositives,falseNegatives,
   agreementPercent:comparedPairs?+(100*(1-(falsePositives+falseNegatives)/comparedPairs)).toFixed(2):null,
   p95Ms:sorted.length?+sorted[Math.ceil(sorted.length*.95)-1].toFixed(3):null,
   simulationChanged:false};
}
module.exports={init,sample,release,report,bodyRotation};
