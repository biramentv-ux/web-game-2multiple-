'use strict';
/* Reproducible, synthetic on-flat-road acceleration/braking/handling QA.
 * The course is NOT Copernicus/OSM scanned geometry or manufacturer telemetry.
 * It demonstrates engineering envelopes, not real-car calibration certification. */
const SIX=require('../src/osm/physics6dof');
const {makePlayer}=require('../src/race');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const DT=1/60;
const flat={
 sampleGround:()=>0,
 raycastDown:(_x,y,_z,_length)=>y>=0?{y:0,source:'synthetic-flat-track'}:null,
 availableDeck:()=>true,collideObstacles:()=>[],collideBridgeUnderside:()=>[]
};
const map={id:'drive2-test-course',
 nearestRoadPoint(x,z){return {x:0,z,distance:Math.abs(x),width:500,layer:0,bridge:false,
   kind:'synthetic-flat-test'};}};
function createCar(){
 const p=makePlayer('calibration','Test car',0,'sofia-osm');
 p.x=0;p.z=0;p.yaw=0;p.vx=0;p.vz=0;p.speed=0;
 SIX.init(p,flat);return p;
}
function integrate(p,input,mode='legacy',weather=1){
 return SIX.integrate(p,input,DT,map,{
  drive2Mode:mode,tireGrip:weather,grip:weather,brakeForce:1,
  differential:'lsd',speed:1,accel:1
 },flat);
}
function acceleration(mode,weather){
 const p=createCar(),startZ=p.z,goal=27.7778;
 let seconds=null;
 for(let tick=0;tick<2400;tick++){
  integrate(p,{throttle:1},mode,weather);
  if(p.speed>=goal){seconds=(tick+1)*DT;break;}
 }
 return {zeroTo100Seconds:seconds===null?null:+seconds.toFixed(3),
  distanceM:+Math.abs(p.z-startZ).toFixed(2),finalSpeedMps:+p.speed.toFixed(2),
  engineRPM:+p.rpm.toFixed(0)};
}
function braking(mode,weather){
 const p=createCar();p.vz=27.7778;p.speed=27.7778;
 p.yaw=0;p.drive2=undefined;
 let ticks=0;
 const startZ=p.z;
 for(;ticks<600;ticks++){
  integrate(p,{brake:1},mode,weather);
  if(p.speed<=.5)break;
 }
 return {brakingMeters:+Math.abs(p.z-startZ).toFixed(2),
  brakingSeconds:+((ticks+1)*DT).toFixed(3),endSpeed:+p.speed.toFixed(2)};
}
function handling(mode){
 const p=createCar();p.vz=22;p.speed=22;
 let maxYaw=0,maxLateral=0;
 for(let tick=0;tick<300;tick++){
  integrate(p,{steer:.20,throttle:.25},mode,1);
  maxYaw=Math.max(maxYaw,Math.abs(p.yawRate));
  maxLateral=Math.max(maxLateral,Math.abs(p.slip));
 }
 return {maxYawRateRadS:+maxYaw.toFixed(4),
  maxSlipDegrees:+maxLateral.toFixed(2),
  distanceM:+Math.hypot(p.x,p.z).toFixed(2)};
}
function main(){
 const results={};
 for(const mode of ['legacy','arcade','sport','simulation']){
  results[mode]={
   dry:{acceleration:acceleration(mode,1),braking:braking(mode,1)},
   wet:{acceleration:acceleration(mode,.78),braking:braking(mode,.78)},
   handling:handling(mode)
  };
 }
 const checks=[];
 for(const [mode,result] of Object.entries(results)){
  const a=result.dry.acceleration,b=result.dry.braking,w=result.wet.braking;
  checks.push({mode,finite:Object.values({ ...a,...b,...w,
   ...result.handling}).every(v=>v===null||Number.isFinite(v)),
   brakingDistanceValid:Number.isFinite(b.brakingMeters)&&
     b.brakingMeters>0&&b.brakingMeters<250,
   noReverseBrakeOvershoot:b.endSpeed>=-.5,
   wetNotBetterThanDry:w.brakingMeters>=b.brakingMeters-1});
 }
 const report={
  schemaVersion:1,
  description:'Synthetic flat track: 1400kg, 60Hz, 0-100 km/h, 100-0 km/h, 22 m/s steering.',
  disclaimer:'Tuning QA estimates only; no measured real-world vehicle validation.',
  modes:results,checks
 };
 report.signatureSha256=createHash('sha256').update(JSON.stringify({modes:results,checks})).digest('hex');
 if(process.argv.includes('--write')){
  const output=path.join(__dirname,'..','docs','drive2_calibration_report.json');
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
 }
 console.log(JSON.stringify(report,null,2));
 if(checks.some(x=>!x.finite||!x.brakingDistanceValid||!x.noReverseBrakeOvershoot))
  process.exitCode=1;
}
if(require.main===module)main();
module.exports={acceleration,braking,handling,createCar,integrate};
