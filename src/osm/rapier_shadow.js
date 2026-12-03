'use strict';
/* Optional WASM Rapier 3D SHADOW collision QA.
 * No contact impulses are applied to gameplay. Existing 60 Hz
 * server-authoritative Dyrak Drive/6DoF physics remains the only source.
 */
const MAX_ROOMS=24,MAX_CARS=10;
const states=new WeakMap();
let ready=null,rapier=null,activeRooms=0,frames=0,totalOverlaps=0;
const durations=[];
function finite(value,defaultValue=0){return Number.isFinite(value)?value:defaultValue;}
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
function addActor(state,id){
 const body=state.world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
 // Sensor-only: no impulses, no modifying player coordinates.
 const collider=state.world.createCollider(
  rapier.ColliderDesc.cuboid(1.175,.875,2.325).setSensor(true)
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
  const a=state.actors.get(p.id)||addActor(state,p.id);
  const y=finite(p.bodyY,finite(p.y,.69)+.69);
  a.body.setTranslation({x:p.x,y,z:p.z},true);
  const half=p.yaw/2;
  a.body.setRotation({x:0,y:Math.sin(half),z:0,w:Math.cos(half)},true);
 }
 for(const [id,a] of state.actors){
  if(!live.has(id)){state.world.removeRigidBody(a.body);state.actors.delete(id);}
 }
 state.world.step();
 const overlaps=[];
 for(let i=0;i<accepted.length;i++)for(let j=i+1;j<accepted.length;j++){
  const a=state.actors.get(accepted[i].id),b=state.actors.get(accepted[j].id);
  if(state.world.intersectionPair(a.collider,b.collider))
   overlaps.push([accepted[i].id,accepted[j].id]);
 }
 frames++;totalOverlaps+=overlaps.length;
 durations.push(performance.now()-start);
 if(durations.length>240)durations.shift();
 return {pairs:overlaps,players:accepted.length};
}
function release(room){
 const state=states.get(room);if(!state)return;
 state.world.free();states.delete(room);activeRooms=Math.max(0,activeRooms-1);
}
function report(){
 const sorted=[...durations].sort((a,b)=>a-b);
 return {enabled:process.env.DYRAK_RAPIER_CONTACT_AUDIT==='1',
   initialized:!!rapier,activeRooms,frames,totalOverlaps,
   p95Ms:sorted.length?+sorted[Math.ceil(sorted.length*.95)-1].toFixed(3):null,
   simulationChanged:false};
}
module.exports={init,sample,release,report};
