'use strict';
/* Server-authoritative longitudinal Yuka AI advisor, NEVER a navigation source.
 * Only real OSM directed ways and restriction-aware transitions are allowed
 * to move traffic. Yuka computes a bounded advisory speed within that edge.
 */
const YUKA=require('yuka');
const advisors=new WeakMap();
const FORCE_CAP=9,ACCEL_CAP=2.8,BRAKE_CAP=8.5;
const MAX_TIME_GAP_SECONDS=.6,MIN_HEADWAY=6;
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
// A conservative braking envelope for verified road geometry only.
// This constrains Yuka suggestions, not the authoritative OSM lane solver.
function brakingLimit(distance,finalSpeed=0){
 if(!Number.isFinite(distance))return Infinity;
 const meters=Math.max(0,distance);
 const target=clamp(Number.isFinite(finalSpeed)?finalSpeed:0,0,50);
 return Math.sqrt(target*target+2*BRAKE_CAP*meters);
}
function advisorySpeed(car,edgeStart,edgeEnd,{dt,stopAt=null,leadTravel=null,
 turnAngle=0}={}){
 const dx=edgeEnd[0]-edgeStart[0],dz=edgeEnd[1]-edgeStart[1],
   length=Math.hypot(dx,dz),step=clamp(Number(dt)||0,0,1/60);
 const nominal=Number(car.speed);
 if(length<.1||!Number.isFinite(nominal)||nominal<0||!Number.isFinite(car.travel))
   return 0;
 const {vehicle,target,force}=stateFor(car);
 const forwardX=dx/length,forwardZ=dz/length;
 const stopDistance=Number.isFinite(stopAt)?clamp(stopAt,0,length):Infinity;
 const followDistance=Number.isFinite(leadTravel)?
  clamp(leadTravel-(MIN_HEADWAY+Math.min(12,nominal*MAX_TIME_GAP_SECONDS)),0,length):Infinity;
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
 // Maintain a bounded physics-like stopping distance before traffic
 // queues, red lights and real OSM corners. No new road edges are invented.
 const roadBrake=Number.isFinite(maxTravel)?
   brakingLimit(maxTravel-car.travel,0):Infinity;
 const turning=clamp(Number.isFinite(turnAngle)?Math.abs(turnAngle):0,0,Math.PI);
 const cornerSpeed=clamp(nominal*(1-.64*turning/Math.PI),3.3,nominal);
 const cornerBrake=turning>.13?brakingLimit(length-car.travel,cornerSpeed):Infinity;
 const bounded=Math.min(updated,roadBrake,cornerBrake);
 stateFor(car).speed=bounded;
 return bounded;
}
module.exports={advisorySpeed,brakingLimit};
