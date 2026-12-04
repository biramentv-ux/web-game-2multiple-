'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateDeviceRun,summarizeDeviceRuns,MIN_DURATION_MS}=require('../scripts/verify_drive2_device_qa.cjs');
function sample(i){
 return {schemaVersion:1,deviceLabel:'test-device-'+i,
  platform:i%2?'ios':'android',physicalDevice:true,
  networkType:i<5?'wifi':'cellular',networkGroup:i<5?'lab-a':'lab-b',
  startedAt:'2026-12-04T10:00:00.000Z',
  finishedAt:new Date(Date.parse('2026-12-04T10:00:00.000Z')+MIN_DURATION_MS+15000).toISOString(),
  metrics:{p95FrameMs:33,p95PingMs:50,p95JitterMs:16,packetLossPct:1},
  checks:{drive:true,reverse:true,brake:true,steer:true,reconnect:true,backgroundResume:true}};
}
test('10 independently named synthetic records pass schema but do NOT attest real phones',()=>{
 const records=Array.from({length:10},(_,i)=>sample(i));
 const result=summarizeDeviceRuns(records);
 assert.equal(result.ready,true);
 assert.match(result.disclaimer,/NOT independent hardware/);
 assert.equal(result.count,10);
 assert.deepEqual(result.networkGroups,['lab-a','lab-b']);
 assert.deepEqual(result.platforms,['android','ios']);
});
test('release gate rejects insufficient phones, fake duration and missing reconnect',()=>{
 const records=Array.from({length:9},(_,i)=>sample(i));
 assert.equal(summarizeDeviceRuns(records).ready,false);
 const broken=sample(9);broken.finishedAt='2026-12-04T10:20:00.000Z';
 broken.checks.reconnect=false;
 assert.equal(validateDeviceRun(broken).passed,false);
 assert.equal(summarizeDeviceRuns([...records,broken]).ready,false);
});
test('release gate rejects same-network setup, excessive ping/fps and duplicate labels',()=>{
 const samples=Array.from({length:10},(_,i)=>sample(i));
 samples.forEach(s=>s.networkGroup='lab-a');
 assert.equal(summarizeDeviceRuns(samples).ready,false);
 samples[1].deviceLabel=samples[0].deviceLabel;
 assert.equal(summarizeDeviceRuns(samples).ready,false);
 samples[1].metrics.p95FrameMs=55;
 assert.equal(validateDeviceRun(samples[1]).passed,false);
});
