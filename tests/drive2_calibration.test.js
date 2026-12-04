'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {acceleration,braking,handling}=require('../scripts/benchmark_drive2.cjs');
const REPORT=require('../docs/drive2_calibration_report.json');
test('realistic-enough synthetic gameplay envelopes and weather penalties, NOT certified car values',()=>{
 for(const mode of ['arcade','sport','simulation']){
  const dryAccel=acceleration(mode,1);
  const wetAccel=acceleration(mode,.78);
  const dryBrake=braking(mode,1);
  const wetBrake=braking(mode,.78);
  const corner=handling(mode);
  const gold=REPORT.modes[mode];
  assert.deepEqual(dryAccel,gold.dry.acceleration);
  assert.deepEqual(wetAccel,gold.wet.acceleration);
  assert.deepEqual(dryBrake,gold.dry.braking);
  assert.deepEqual(wetBrake,gold.wet.braking);
  assert.deepEqual(corner,gold.handling);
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
