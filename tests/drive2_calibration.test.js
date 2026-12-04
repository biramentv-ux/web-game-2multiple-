'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {acceleration,braking,handling}=require('../scripts/benchmark_drive2.cjs');
const REPORT=require('../docs/drive2_calibration_report.json');
const TOLERANCE=Object.freeze({
 zeroTo100Seconds:.18,distanceM:1.6,finalSpeedMps:.08,engineRPM:15,
 brakingMeters:1.5,brakingSeconds:.16,endSpeed:.1,
 maxYawRateRadS:.03,maxSlipDegrees:.35
});
function matchesGolden(actual,golden){
 for(const [key,expected] of Object.entries(golden)){
  const value=actual[key];
  if(value===null||expected===null){
   assert.equal(value,expected,key+' missing timing must stay missing');
   continue;
  }
  assert.ok(Number.isFinite(value)&&Math.abs(value-expected)<=TOLERANCE[key],
   key+': actual '+value+' vs saved '+expected+' (tolerance '+TOLERANCE[key]+')');
 }
}
test('realistic-enough synthetic gameplay envelopes and weather penalties, NOT certified car values',()=>{
 for(const mode of ['arcade','sport','simulation']){
  const dryAccel=acceleration(mode,1);
  const wetAccel=acceleration(mode,.78);
  const dryBrake=braking(mode,1);
  const wetBrake=braking(mode,.78);
  const corner=handling(mode);
  const gold=REPORT.modes[mode];
  matchesGolden(dryAccel,gold.dry.acceleration);
  matchesGolden(wetAccel,gold.wet.acceleration);
  matchesGolden(dryBrake,gold.dry.braking);
  matchesGolden(wetBrake,gold.wet.braking);
  matchesGolden(corner,gold.handling);
  assert.deepEqual(dryAccel,acceleration(mode,1),'same-platform fixed-step replay');
  assert.ok(dryAccel.zeroTo100Seconds>=8&&dryAccel.zeroTo100Seconds<=20);
  assert.ok(wetAccel.zeroTo100Seconds>dryAccel.zeroTo100Seconds);
  assert.ok(wetAccel.zeroTo100Seconds<=40);
  assert.ok(dryBrake.brakingMeters>=25&&dryBrake.brakingMeters<=60);
  assert.ok(wetBrake.brakingMeters>dryBrake.brakingMeters+6);
  assert.ok(wetBrake.brakingMeters<110);
  assert.ok(wetBrake.endSpeed>=0&&wetBrake.endSpeed<=.5);
  assert.ok(corner.maxYawRateRadS>=0&&corner.maxYawRateRadS<=1.7);
 }
 const digest=createHash('sha256').update(JSON.stringify({
  modes:REPORT.modes,checks:REPORT.checks})).digest('hex');
 assert.equal(digest,REPORT.signatureSha256);
 assert.match(REPORT.disclaimer,/no measured real-world vehicle validation/);
});
