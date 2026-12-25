'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('real-city frame reflection update has no environment-local scope dependency on desktop or touch',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','public','game.js'),'utf8');
 // Exercise the actual frame branch, not an imitation of the mobile option.
 const frame=source.slice(source.indexOf('function frame(time)'));
 const branch=frame.match(/  if\(TRACK\.realWorld&&self&&roadClock-lastNativeReflectionAt>\.65\)\{[\s\S]*?\n  \}\n(?=  atmosphereFx\?\.syncCamera)/);
 assert.ok(branch,'native city reflection frame branch');
 for(const mobile of [false,true]){
  const calls=[],car={};
  const context={
   TRACK:{realWorld:true},self:car,roadClock:2,lastNativeReflectionAt:0,
   latestAtmosphere:{weather:'rain'},lastAtmosphereAt:0,visualProfile:{quality:'ultra'},
   performance:{now:()=>1000},progressedHour:()=>20,
   lightingState:()=>({wet:true,night:true}),spatialProbe:{stats:()=>({active:true})},
   pacing:{snapshot:()=>({p95:19})},location:{hostname:'example.test'},
   matchMedia(query){assert.equal(query,'(pointer:coarse)');return {matches:mobile};},
   updateNativeCarCityReflections(player,options){calls.push([player,options]);}
  };
  vm.runInNewContext(branch[0],context);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],car);
  const options=calls[0][1];
  assert.equal(options.mobile,mobile);
  assert.equal(options.quality,'ultra');
  assert.equal(options.wet,true);
  assert.equal(options.night,true);
  assert.equal(options.probeActive,true);
  assert.equal(options.p95,19);
  assert.equal(context.lastNativeReflectionAt,2);
 }
});
