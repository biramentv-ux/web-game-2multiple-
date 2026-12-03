'use strict';
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {MAPS}=require('../src/maps');
const {makePlayer,stepPlayer,safeInput,separateCars}=require('../src/race');
const map=MAPS['sofia-osm'];
if(!map)throw Error('Real Sofia graph unavailable');
const cars=Array.from({length:10},(_,i)=>
  makePlayer('benchmark-'+i,'Racer',i,'sofia-osm'));
const samples=[],dt=1/60;
for(let frame=0;frame<1200;frame++){
  const t0=performance.now();
  for(let i=0;i<cars.length;i++){
    const c=cars[i];c.input=safeInput({
      throttle:(frame%300)<240?1:0,brake:(frame%300)>=240?.3:0,
      steer:Math.sin(frame*.006+i)*.3});
    stepPlayer(c,dt,map);
  }
  separateCars(cars);
  if(frame>=200)samples.push(performance.now()-t0);
}
samples.sort((a,b)=>a-b);
const pct=p=>samples[Math.floor((samples.length-1)*p)];
const result={source:'10 synthetic-input server-authoritative cars on REAL Sofia OSM',
  hardware:'development device',warmupFrames:200,measuredFrames:samples.length,physicsHz:60,
  tenCarBudgetMs:1000/60,meanMs:samples.reduce((a,b)=>a+b,0)/samples.length,
  medianMs:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),maxMs:samples.at(-1),
  allFinite:cars.every(c=>[c.x,c.z,c.speed].every(Number.isFinite)),
  passesP95Budget:pct(.95)<1000/60,
  limitations:'Synchronous Node microbenchmark; no real phone, renderer, WS load, real obstacles, deck 3D collision, or thermal constraints'};
const output=path.join(__dirname,'..','data','benchmarks','sofia_physics_10cars.json');
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(!result.allFinite||!result.passesP95Budget)process.exitCode=1;
