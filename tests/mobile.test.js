'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
async function mobile(){
  const src=fs.readFileSync(path.join(__dirname,'..','public','mobile.js'),'utf8');
  return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
test('ping and jitter meter smooths latency without collecting user data',async()=>{
  const {createNetworkMeter}=await mobile();
  const m=createNetworkMeter();
  assert.equal(m.stats().ping,null);
  assert.deepEqual(m.sample(40),{ping:40,jitter:0,samples:1});
  const later=m.sample(80);
  assert.ok(later.ping>40 && later.ping<80);
  assert.ok(later.jitter>0);
  const bad=m.sample(NaN);
  assert.equal(bad.samples,undefined);
  assert.equal(m.stats().samples,2);
});
test('analog gamepads apply deadzone and support triggers without a browser API',async()=>{
  const {gamepadInput}=await mobile();
  assert.equal(gamepadInput(null),null);
  const pad={connected:true,axes:[.51],buttons:Array.from({length:16},()=>({value:0,pressed:false}))};
  pad.buttons[7]={value:.73,pressed:true};
  pad.buttons[4]={value:1,pressed:true};
  assert.deepEqual(gamepadInput(pad),{
    steer:.51,throttle:.73,brake:0,nitro:true,handbrake:false,focus:false
  });
  pad.axes=[.03];assert.equal(gamepadInput(pad).steer,0);
});
test('visual extrapolation is clamped to 120 milliseconds, never authoritatively changes input',async()=>{
  const {extrapolateCar}=await mobile();
  const state={x:1,z:2,yaw:Math.PI/2,speed:40};
  const next=extrapolateCar(state,1000);
  assert.ok(next.x>5.7&&next.x<6);
  assert.ok(Math.abs(next.z-2)<1e-10);
  assert.deepEqual(state,{x:1,z:2,yaw:Math.PI/2,speed:40});
  assert.equal(extrapolateCar({x:10,z:5,yaw:0,speed:0},500).z,5);
});
test('adaptive quality only lowers resolution after sustained slow frames and cooldown',async()=>{
  const {createAdaptiveQuality}=await mobile();
  const calls=[];
  const quality=createAdaptiveQuality({onLower:(level,fps)=>calls.push({level,fps})});
  for(let i=0;i<150;i++)quality.frame(1/25,16000+i*40);
  assert.equal(calls.length,1);
  assert.equal(calls[0].level,1);
  assert.ok(calls[0].fps<27);
  for(let i=0;i<150;i++)quality.frame(1/25,17000+i*40);
  assert.equal(calls.length,1);
  for(let i=0;i<150;i++)quality.frame(1/25,40000+i*40);
  assert.equal(calls.length,2);
});
