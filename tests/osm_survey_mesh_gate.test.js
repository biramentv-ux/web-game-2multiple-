'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {requireSurvey,deckTrianglesForCell,availableDeck,baseElevation}=require('../src/osm/surface_world');
test('unverified or wrong vertical datum bridge survey is rejected',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sofia-survey-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'bridge.json');
  const data={kind:'verified_road_deck_mesh',verified:false,
    source:{license:'test-only synthetic fixture',url:'https://example.invalid/synthetic'},
    verticalCrs:'EPSG:3855 (EGM2008)',
    triangles:[{vertices:[[0,6,0],[10,6,0],[0,6,10]],source:'test'}],obstacles:[]};
  fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>requireSurvey(file),/Survey manifest/);
  data.verified=true;data.verticalCrs='UNKNOWN';fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>requireSurvey(file),/Survey manifest/);
  data.verticalCrs='EPSG:3855 (EGM2008)';fs.writeFileSync(file,JSON.stringify(data));
  assert.equal(requireSurvey(file).triangles.length,1);
  data.triangles[0].vertices[0][1]=NaN;fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>requireSurvey(file),/triangle vertex invalid/);
});
test('no licensed surveyed bridge deck is fabricated from OSM layer tags',()=>{
  assert.equal(deckTrianglesForCell('0:0').length,0);
  assert.equal(availableDeck(0,0),false);
  assert.ok(Number.isFinite(baseElevation));
});
