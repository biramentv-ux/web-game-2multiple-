'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {currentTerrain,sampleTerrain,sampleMeters,report}=require('../src/osm/terrain');
const {DISTRICTS,project}=require('../src/osm/road_network');
test('real Copernicus GLO-30 samples are measured, attributed and cover every district',()=>{
  const g=currentTerrain();
  assert.ok(g,'GLO30 dataset not imported');
  const qa=report(g).qa;
  assert.equal(qa.validSamples,qa.sampleCount);
  assert.ok(qa.validCoverage>=.98);
  assert.equal(g.kind,'DSM');
  assert.equal(g.verticalCrs,'EPSG:3855 (EGM2008)');
  assert.equal(g.heights.length,g.width*g.height);
  for(const [district,[lat,lon]] of Object.entries(DISTRICTS)){
    const value=sampleTerrain(g,lat,lon);
    assert.ok(Number.isFinite(value),district+' missing sample');
    const [x,z]=project(lat,lon);
    assert.ok(Math.abs(value-sampleMeters(g,x,z))<.001);
  }
  assert.equal(qa.validForRoadDeck,false);
  assert.equal(qa.validForBridgeClearance,false);
  assert.equal(sampleTerrain(g,0,0),null);
});
test('bilinear DEM interpolation is deterministic and never extrapolates nodata',()=>{
  const g={width:2,height:2,heights:[10,20,30,40],
    originLat:1,originLon:1,latStep:-.5,lonStep:.5};
  assert.equal(sampleTerrain(g,.75,1.25),25);
  assert.equal(sampleTerrain(g,1.2,1.25),null);
  const nodata={...g,heights:[10,null,30,40]};
  assert.equal(sampleTerrain(nodata,.75,1.25),null);
});
