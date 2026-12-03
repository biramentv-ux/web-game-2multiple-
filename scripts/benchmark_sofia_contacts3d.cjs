'use strict';
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {resolveFleet}=require('../src/osm/rigid_contacts3d');
const samples=[],contacts=[],COUNT=10,STEPS=1200,WARM=200;
const cars=Array.from({length:COUNT},(_,i)=>({id:'car-'+i,
  x:0,z:0,bodyY:.69,y:0,is6dof:true,
  vx:0,vy:0,vz:0,yaw:0,pitch:0,roll:0,
  pitchRate:0,yawRate:0,rollRate:0,massKg:1400}));
for(let frame=0;frame<STEPS;frame++){
  // Reset deliberately overlapping vehicles in each frame to measure the
  // expensive narrow phase rather than 10 separated cars coasting.
  cars.forEach((car,i)=>{
    car.x=i%5*1.52+Math.sin(frame*.006+i)*.15;
    car.z=Math.floor(i/5)*1.6+Math.cos(frame*.003+i)*.13;
    car.bodyY=.69+Math.sin(frame*.004+i)*.18;
    car.yaw=Math.sin(frame*.001+i)*.17;
    car.pitch=Math.sin(frame*.002+i)*.05;
    car.roll=Math.cos(frame*.003+i)*.08;
    car.vx=i%2?7:-7;car.vz=i%3?4:-4;car.vy=0;
    car.pitchRate=car.rollRate=car.yawRate=0;
  });
  const start=performance.now();
  const hits=resolveFleet(cars,{iterations:3});
  const time=performance.now()-start;
  if(frame>=WARM){samples.push(time);contacts.push(hits);}
}
samples.sort((a,b)=>a-b);
const pct=p=>samples[Math.floor((samples.length-1)*p)];
const result={source:'10 heavily overlapping 6DoF OBB vehicles, 15-axis SAT, impulse+friction, 3 solver passes',
  measuredDevice:'DyrakARMYS local Node process',
  physicsHz:60,frameBudgetMs:1000/60,warmupFrames:WARM,measuredFrames:samples.length,
  meanMs:samples.reduce((a,b)=>a+b,0)/samples.length,
  p95Ms:pct(.95),p99Ms:pct(.99),maxMs:samples.at(-1),
  meanContacts:contacts.reduce((a,b)=>a+b,0)/contacts.length,
  allFinite:cars.every(c=>[c.x,c.z,c.bodyY,c.vx,c.vy,c.vz,c.rollRate,c.pitchRate,c.yawRate].every(Number.isFinite)),
  passesP95Budget:pct(.95)<1000/60,
  limitations:'Pure CPU narrow-phase stress test. Not coupled to full WS game loop, render, physical tyre validation, measured bridge meshes or phone QA.'};
const out=path.join(__dirname,'..','data','benchmarks','sofia_contacts3d_10cars.json');
fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(!result.allFinite||!result.passesP95Budget)process.exitCode=1;
