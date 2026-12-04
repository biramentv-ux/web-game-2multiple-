'use strict';
// Integrated original 6-DOF chassis, server-authoritative at fixed 60Hz.
// Uses four independent downward raycasts against measured DSM mesh triangles
// plus optional independently surveyed decks. No fabricated bridge clearance.
const {WHEELS,STATIC_BODY_Y_M,WHEELBASE_M,TRACK_WIDTH_M}=require('../suspension');
const SOFIA=require('./sofia_world');
const {initializeTire,tireStep,combinedGrip}=require('../tire_dynamics');
const S=require('./surface_world');
const {brushTireForces}=require('../drive2/tire_forces');
const {stepDrivetrain}=require('../drive2/drivetrain');
const {progressiveWheelNormal,antiRollCornerLoads}=require('../drive2/suspension_model');
const {roadContact}=require('../drive2/road_grip');
const MASS=1400,G=9.81,I_PITCH=2400,I_ROLL=900,I_YAW=2800;
const RADIUS=.48,REST=.34,K=26500,DAMP=2900;
const MAX_STEP=1/60,TOP=64;
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function expFollow(a,b,k,dt){return a+(b-a)*(1-Math.exp(-k*dt));}
function finite(v,f=0){return Number.isFinite(v)?v:f;}
function init(p,surface=S){
  if(p.is6dof===true)return p;
  const ground=surface.sampleGround(p.x,p.z);
  if(!Number.isFinite(ground))throw Error('Missing measured city DSM at spawn');
  p.bodyY=ground+STATIC_BODY_Y_M;
  p.groundY=ground;
  p.y=ground;
  p.vy=finite(p.vy);
  p.pitch=finite(p.pitch);p.roll=finite(p.roll);
  p.pitchRate=finite(p.pitchRate);p.rollRate=finite(p.rollRate);
  p.yawRate=finite(p.yawRate);p.wheelAngle=finite(p.wheelAngle);
  p.vx=finite(p.vx);p.vz=finite(p.vz);
  p.focus=finite(p.focus,100);p.nitro=finite(p.nitro,100);
  p.damage=finite(p.damage);p.impact=finite(p.impact);
  p.rpm=finite(p.rpm,950);p.gear=finite(p.gear,1);
  p.wheels=Object.fromEntries(WHEELS.map(w=>[w.id,{compression:MASS*G/(4*K),
    normal:MASS*G/4,load:MASS*G/4,contact:true,slip:0,spin:0,
    temperatureC:27,wear:0,gripFactor:1}]));
  p.is6dof=true;
  return p;
}
function wheelPosition(p,w){
  const side=w.side*TRACK_WIDTH_M/2,axle=w.axle*WHEELBASE_M/2,
    s=Math.sin(p.yaw),c=Math.cos(p.yaw);
  return {x:p.x+c*side+s*axle,z:p.z-s*side+c*axle,
    y:p.bodyY+p.roll*side+p.pitch*axle,side,axle};
}
function integrate(p,input,dt,map,tune={},surface=S){
  init(p,surface);
  if(['arcade','sport','simulation'].includes(tune.drive2Mode))
    p.sweptFrom={x:p.x,z:p.z,y:p.y,bodyY:p.bodyY,yaw:p.yaw,pitch:p.pitch,roll:p.roll};
  else delete p.sweptFrom;
  dt=clamp(finite(dt),0,.1);
  const oldX=p.x,oldZ=p.z;
  const nearestRoadPoint=(x,z)=>typeof map.nearestRoadPoint==='function'
    ?map.nearestRoadPoint(x,z) // trusted in-process fixture for calibration only
    :map.id==='plovdiv-osm'
      ?require('./plovdiv_world').nearestRoadPoint(x,z):SOFIA.nearestRoadPoint(x,z);
  const airborn=()=>WHEELS.every(w=>!p.wheels[w.id].contact);
  let count=0;
  while(dt>1e-8){
    const step=Math.min(MAX_STEP,dt);dt-=step;count++;
    const steer=clamp(finite(input.steer),-1,1),
      throttle=clamp(finite(input.throttle),0,1),
      brake=clamp(finite(input.brake),0,1),
      reverse=input.reverse===true&&throttle===0&&brake===0,
      handbrake=input.handbrake===true,
      boosting=input.nitro===true&&p.nitro>0&&throttle>.1;
    const sx=Math.sin(p.yaw),sz=Math.cos(p.yaw),rx=sz,rz=-sx;
    let forward=p.vx*sx+p.vz*sz,lateral=p.vx*rx+p.vz*rz;
    const drive2=['arcade','sport','simulation'].includes(tune.drive2Mode)?
      tune.drive2Mode:null; // opt-in from authoritative server only
    const roadInfo=drive2?nearestRoadPoint(p.x,p.z):null;
    const road=drive2?roadContact({...roadInfo,
      offroad:roadInfo.distance>(roadInfo.width||6)*.49}):null;
    const normalLoads=[],heights=[];
    let forceY=0,pitchTorque=0,rollTorque=0,contacts=0;
    for(const w of WHEELS){
      const o=wheelPosition(p,w),hit=surface.raycastDown(o.x,o.y+1,o.z,6);
      const wheel=p.wheels[w.id];
      initializeTire(wheel);
      const ground=hit?.y??null;
      const compression=Number.isFinite(ground)?clamp(REST+RADIUS+ground-o.y,0,.32):0;
      const velocity=(compression-wheel.compression)/step;
      // Damping is calculated from wheel spring velocity; no future client
      // coordinates can influence authoritative force calculations.
      const normal=compression<1e-6?0:(drive2?
        progressiveWheelNormal({compression,compressionVelocity:velocity,spring:K,damper:DAMP}):
        clamp(K*compression+DAMP*velocity,0,35000));
      wheel.contact=normal>1;wheel.compression=compression;
      wheel.normal=normal;wheel.load=normal;
      if(!drive2)wheel.spin+=forward*step/RADIUS;
      wheel.slip=clamp(lateral/Math.max(3,Math.abs(forward)),-1,1);
      tireStep(wheel,{dt:step,normal,slip:wheel.slip,speed:forward});
      normalLoads.push(normal);heights.push(ground);
      if(wheel.contact)contacts++;
      forceY+=normal;
      pitchTorque+=normal*o.axle;
      rollTorque+=normal*o.side;
    }
    if(drive2){
      const adjusted=antiRollCornerLoads(p.wheels);
      forceY=0;pitchTorque=0;rollTorque=0;
      for(const wheel of WHEELS){
        const w=p.wheels[wheel.id],load=adjusted[wheel.id]||0;
        w.normal=load;w.load=load;
        forceY+=load;
        pitchTorque+=load*(wheel.axle*WHEELBASE_M/2);
        rollTorque+=load*(wheel.side*TRACK_WIDTH_M/2);
      }
    }
    const contactGrip=clamp(forceY/(MASS*G),0,1.8);
    const tireFactor=combinedGrip(WHEELS.map(w=>p.wheels[w.id]));
    const combinedTune=finite(tune.tireGrip,1)*finite(tune.grip,1);
    // Weather already modifies both legacy tuning fields. Drive2 uses a
    // single contact coefficient to avoid squaring the rain penalty.
    const grip=clamp(drive2?Math.sqrt(Math.max(0,combinedTune)):combinedTune,.35,1.8)*tireFactor;
    const traction=G*contactGrip*grip;
    const forwardSlope=heights.every(Number.isFinite)?
      clamp(((heights[0]+heights[1])-(heights[2]+heights[3]))/(2*WHEELBASE_M),-.7,.7):0;
    const sideSlope=heights.every(Number.isFinite)?
      clamp(((heights[1]+heights[3])-(heights[0]+heights[2]))/(2*TRACK_WIDTH_M),-.7,.7):0;
    let wheelFx=0,wheelFy=0,wheelMoment=0,driveState=null;
    if(drive2){
      const contactMu=clamp(grip*(road?.mu||1),.16,2.1);
      driveState=stepDrivetrain(p,{dt:step,throttle,brake,reverse,handbrake,
        forward,mode:drive2,differential:tune.differential||'lsd',mu:contactMu,
        loads:Object.fromEntries(WHEELS.map(w=>[w.id,p.wheels[w.id].load]))});
      const turnAngleNow=.51/(1+Math.max(0,Math.abs(forward)-8)/38);
      for(const wheel of WHEELS){
        const w=p.wheels[wheel.id],axle=wheel.axle*WHEELBASE_M/2;
        const side=wheel.side*TRACK_WIDTH_M/2;
        const contact=brushTireForces({
          normal:w.load,vForward:forward,
          vLateral:lateral+p.yawRate*axle,
          yawRate:0,omega:w.omega,radius:RADIUS,
          steer:wheel.axle>0?steer*turnAngleNow:0,
          mu:contactMu,requestedFx:driveState.forces[wheel.id].requestedFx
        });
        w.slipRatio=contact.slipRatio;
        w.slipAngle=contact.slipAngle;
        w.forceX=contact.fx;w.forceY=contact.fy;
        wheelFx+=contact.fx;wheelFy+=contact.fy;
        wheelMoment+=contact.fy*axle-contact.fx*side;
      }
    }
    const speedLimit=TOP*finite(tune.speed,1)*(boosting?1.12:1);
    const torque=reverse?-8.5*finite(tune.accel,1):
      throttle*(13*finite(tune.accel,1)+(boosting?10:0));
    const drag=.0027*forward*Math.abs(forward)+.62* Math.sign(forward);
    const stop=brake*25*(tune.brakeForce||1)*Math.sign(forward||1);
    let accel=torque-drag-stop-G*forwardSlope;
    // No gearbox teleport: request to reverse while moving forward must brake
    // to zero before negative velocity is permitted.
    if(reverse&&forward>0)accel=-Math.max(14,8.5*finite(tune.accel,1));
    if(drive2){
      accel=clamp(wheelFx/MASS,-24,24)-drag-G*forwardSlope;
      if(reverse&&forward>0)accel=-Math.max(3,Math.abs(accel));
    }
    accel=clamp(accel,-traction*(brake?2.2:1.6),traction*(boosting?1.5:1.3));
    if(contacts===0)accel=clamp(accel,-1,1);
    const previousForward=forward;
    forward=clamp(forward+accel*step,-9,speedLimit);
    if(reverse&&previousForward>0&&forward<0)forward=0;
    if(throttle&&previousForward<0&&forward>0)forward=0;
    if(brake&&previousForward*forward<=0)forward=0;
    if(brake&&Math.abs(forward)<.3)forward=0;
    const turnAngle=.51/(1+Math.max(0,Math.abs(forward)-8)/38);
    p.wheelAngle=expFollow(p.wheelAngle,turnAngle*steer,13,step);
    const targetYaw=clamp((forward/WHEELBASE_M)*Math.tan(p.wheelAngle)*.29,
      -1.55,1.55);
    const yawTarget=targetYaw*(handbrake?1.5:1);
    const yawTorque=I_YAW*(yawTarget-p.yawRate)*(contacts?6.6:0.3);
    if(drive2){
      const yawAccel=clamp(wheelMoment/I_YAW,-22,22)*
        clamp(Math.abs(forward)/3,0,1);
      const assist=drive2==='arcade'?.52:drive2==='sport'?.20:.04;
      p.yawRate=clamp((p.yawRate+yawAccel*step+
        (yawTarget-p.yawRate)*assist*step)*Math.exp(-.6*step),-1.7,1.7);
    }else p.yawRate=clamp(p.yawRate+(yawTorque/I_YAW)*step,-1.7,1.7);
    p.yaw=(p.yaw+p.yawRate*step+Math.PI*4)%(2*Math.PI);
    const tireDrag=(handbrake?1.3:9)*grip*contactGrip;
    if(drive2){
      lateral=clamp(lateral+clamp(wheelFy/MASS,-22,22)*step,-40,40);
      lateral*=Math.exp(-.25*step);
    }else lateral*=Math.exp(-tireDrag*step);
    lateral-=G*sideSlope*step;
    const fsx=Math.sin(p.yaw),fsz=Math.cos(p.yaw);
    p.vx=fsx*forward+fsz*lateral;
    p.vz=fsz*forward-fsx*lateral;
    const lateralAccel=p.yawRate*forward;
    // Rigid body moments: spring loads plus CG acceleration transfer.
    const pitchAccel=clamp((pitchTorque-MASS*accel*.54)/I_PITCH-
      7*p.pitchRate-15*p.pitch,-60,60);
    const rollAccel=clamp((rollTorque-MASS*lateralAccel*.54)/I_ROLL-
      9*p.rollRate-19*p.roll,-60,60);
    p.pitchRate=clamp(p.pitchRate+pitchAccel*step,-2.5,2.5);
    p.rollRate=clamp(p.rollRate+rollAccel*step,-2.5,2.5);
    p.pitch=clamp(p.pitch+p.pitchRate*step,-.36,.36);
    p.roll=clamp(p.roll+p.rollRate*step,-.36,.36);
    const ay=clamp(forceY/MASS-G-1.6*p.vy,-35,35);
    p.vy=clamp(p.vy+ay*step,-25,25);
    p.bodyY+=p.vy*step;
    p.x+=p.vx*step;p.z+=p.vz*step;
    const nearest=nearestRoadPoint(p.x,p.z);
    const barrier=(nearest.width||6)/2+2.1;
    if(Number.isFinite(nearest.distance)&&nearest.distance>barrier){
      const dx=p.x-nearest.x,dz=p.z-nearest.z,
        normalX=dx/nearest.distance,normalZ=dz/nearest.distance;
      const out=p.vx*normalX+p.vz*normalZ;
      p.x=nearest.x+normalX*barrier;p.z=nearest.z+normalZ*barrier;
      if(out>0){p.vx-=1.4*out*normalX;p.vz-=1.4*out*normalZ;
        p.damage=clamp(p.damage+out*.05,0,100);}
    }
    // With no surveyed bridge/tunnel mesh, DO NOT use an OSM layer tag as
    // road-deck height. Hold at the boundary rather than invent a surface.
    const finalRoad=nearestRoadPoint(p.x,p.z);
    if((finalRoad.bridge||finalRoad.layer!==0)&&!surface.availableDeck(p.x,p.z)){
      p.x=oldX;p.z=oldZ;p.vx=0;p.vz=0;forward=0;
      p.deckBlocked=true;
    }else p.deckBlocked=false;
    const obstacleHits=surface.collideObstacles(p);
    const soffitHits=typeof surface.collideBridgeUnderside==='function'?
      surface.collideBridgeUnderside(p):[];
    if(obstacleHits.length||soffitHits.length){
      p.x=oldX;p.z=oldZ;p.vx*=-.1;p.vz*=-.1;
      p.damage=clamp(p.damage+5,0,100);
      p.impact=65;
    }
    const ground=surface.sampleGround(p.x,p.z);
    if(Number.isFinite(ground)){
      p.groundY=ground;
      const minBody=ground+RADIUS+.16;
      if(p.bodyY<minBody){p.bodyY=minBody;p.vy=Math.max(0,p.vy);}
    }
    p.y=p.bodyY-STATIC_BODY_Y_M;
    p.speed=p.vx*Math.sin(p.yaw)+p.vz*Math.cos(p.yaw);
    p.slip=Math.atan2(lateral,Math.max(1,Math.abs(forward)))*180/Math.PI;
    p.nitro=clamp(p.nitro+(boosting?-27:8)*step,0,100);
    p.focus=clamp(p.focus+(input.focus===true?-21:8)*step,0,100);
    p.impact*=Math.exp(-4*step);
    if(drive2&&driveState){
      p.rpm=driveState.rpm;p.gear=driveState.gear;
      p.drive2Mode=drive2;
      p.drive2TractionControl=driveState.tractionControl;
    }else{
      p.rpm=clamp(950+((Math.max(0,p.speed)/12)%1)*5800,950,7100);
      p.gear=p.speed<-.15?-1:clamp(Math.floor(Math.max(0,p.speed)/12)+1,1,6);
    }
  }
  return {steps:count,airborne:airborn(),y:p.y,pitch:p.pitch,roll:p.roll,
    deckBlocked:!!p.deckBlocked};
}
module.exports={init,integrate,wheelPosition,MASS,I_PITCH,I_ROLL,I_YAW};
