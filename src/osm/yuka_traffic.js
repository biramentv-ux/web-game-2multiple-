'use strict';
/* Server-authoritative longitudinal Yuka AI advisor, NEVER a navigation source.
 * Only real OSM directed ways and restriction-aware transitions are allowed
 * to move traffic. Yuka computes a bounded advisory speed within that edge.
 */
const YUKA=require('yuka');
const advisors=new WeakMap();
const FORCE_CAP=9,ACCEL_CAP=2.8,BRAKE_CAP=8.5;
function clamp(value,a,b){return Math.max(a,Math.min(b,value));}
function stateFor(car){
 let state=advisors.get(car);
 if(!state){
  const vehicle=new YUKA.Vehicle();
  vehicle.maxForce=FORCE_CAP;
  vehicle.mass=1;
  vehicle.updateOrientation=false;
  const target=new YUKA.Vector3();
  const behavior=new YUKA.ArriveBehavior(target,2.1,0);
  vehicle.steering.add(behavior);
  state={vehicle,target,behavior,force:new YUKA.Vector3(),speed:Math.max(0,car.speed||0)};
  advisors.set(car,state);
 }
 return state;
}
function advisorySpeed(car,edgeStart,edgeEnd,{dt,stopAt=null,leadTravel=null}={}){
 const dx=edgeEnd[0]-edgeStart[0],dz=edgeEnd[1]-edgeStart[1],
   length=Math.hypot(dx,dz),step=clamp(Number(dt)||0,0,1/60);
 const nominal=Number(car.speed);
 if(length<.1||!Number.isFinite(nominal)||nominal<0||!Number.isFinite(car.travel))
   return 0;
 const {vehicle,target,force}=stateFor(car);
 const forwardX=dx/length,forwardZ=dz/length;
 const stopDistance=Number.isFinite(stopAt)?clamp(stopAt,0,length):Infinity;
 const followDistance=Number.isFinite(leadTravel)?clamp(leadTravel-7.5,0,length):Infinity;
 const maxTravel=Math.min(stopDistance,followDistance);
 const goal=Number.isFinite(maxTravel)?Math.min(maxTravel,car.travel+38):car.travel+Math.max(30,nominal*5);
 vehicle.position.set(car.x,0,car.z);
 vehicle.maxSpeed=Math.max(.01,nominal);
 vehicle.velocity.set(forwardX*clamp(stateFor(car).speed,0,nominal),0,
   forwardZ*clamp(stateFor(car).speed,0,nominal));
 target.set(edgeStart[0]+forwardX*goal,0,edgeStart[1]+forwardZ*goal);
 vehicle.steering.calculate(step,force);
 const longitudinal=force.x*forwardX+force.z*forwardZ;
 const change=clamp(longitudinal,-BRAKE_CAP,ACCEL_CAP)*step;
 const old=stateFor(car).speed;
 const updated=clamp(old+change,0,nominal);
 stateFor(car).speed=updated;
 return updated;
}
module.exports={advisorySpeed};
