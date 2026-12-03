'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {importVerifiedSurvey,sha}=require('../src/osm/survey_qa');
const S=require('../src/osm/surface_world');
const {buildGraph}=require('../src/osm/road_network');
const base=S.baseElevation,original=Buffer.alloc(64,97);
const ABS=h=>base+h;
function square(minX,maxX,minZ,maxZ,h){
  return [
    [[minX,ABS(h),minZ],[maxX,ABS(h),minZ],[maxX,ABS(h),maxZ]],
    [[minX,ABS(h),minZ],[maxX,ABS(h),maxZ],[minX,ABS(h),maxZ]]
  ];
}
function fixture(){
  const nodes=new Map();
  const deg=Math.PI/180,R=6378137,origin={lat:42.6977,lon:23.3219};
  for(const [id,x,z] of [['A',0,0],['B',10,0]]){
    nodes.set(id,[origin.lat+z/(deg*R),
      origin.lon+x/(deg*R*Math.cos(origin.lat*deg))]);
  }
  const graph=buildGraph({nodes,ways:[{id:'survey-way',refs:['A','B'],
    tags:{highway:'primary',bridge:'yes',layer:'1'}}],bbox:{},source:{}});
  const data={kind:'independent_bridge_survey_v1',
    horizontalCrs:'LOCAL_SOFIA_METERS',
    verticalCrs:'EPSG:3855 (EGM2008)',
    elevationRepresentation:'EGM2008_ABSOLUTE',
    unit:'meters',origin,baseElevationMeters:base,
    source:{url:'https://example.invalid/survey-evidence',license:'synthetic test only',
      provider:'test fixture, not a real survey',method:'synthetic-unit-test',
      measuredAt:'2026-01-01',verticalAccuracyMeters:.05,
      evidenceSha256:sha(original)},
    bridges:[{osmWayId:'survey-way',
      deckTriangles:square(-2,12,-2,2,6),
      undersideTriangles:square(-2,12,-2,2,5.3),
      clearanceSamples:[{x:5,z:0,lowerRoadY:ABS(.3),
        undersideY:ABS(5.3),clearanceMeters:5}],
      obstacles:[{polygon:[[2,-2],[3,-2],[3,2],[2,2]],
        bottom:ABS(0),top:ABS(6)}]}]};
  return {graph,data};
}
test('evidence-hashed real bridge survey import validates full span, underside and clearance',t=>{
  const {graph,data}=fixture();
  const generated=importVerifiedSurvey(data,graph,{baseElevation:base},
    {evidenceBytes:original});
  assert.equal(generated.kind,'verified_road_deck_mesh');
  assert.equal(generated.audit.coveredBridgeWays,1);
  assert.equal(generated.audit.uncoveredBridgeWays,0);
  assert.equal(generated.audit.bridges[0].measuredMinimumClearanceMeters,5);
  assert.equal(generated.triangles[0].vertices[0][1],6);
  assert.ok(Math.abs(generated.undersideTriangles[0].vertices[0][1]-5.3)<1e-8);
  assert.equal(generated.obstacles[0].bottom,0);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'survey-audit-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'sofia_decks.json');
  fs.writeFileSync(file,JSON.stringify(generated));
  assert.equal(S.requireSurvey(file).triangles.length,2);
});
test('surveys without genuine evidence, matching datum or clearance fail closed',()=>{
  const {graph,data}=fixture();
  assert.throws(()=>importVerifiedSurvey(data,graph,{baseElevation:base},
    {evidenceBytes:Buffer.alloc(64,0)}),/checksum/);
  const bad=structuredClone(data);bad.baseElevationMeters+=10;
  assert.throws(()=>importVerifiedSurvey(bad,graph,{baseElevation:base},
    {evidenceBytes:original}),/datum conflict/);
  const gap=structuredClone(data);
  gap.bridges[0].deckTriangles=square(0,4,-2,2,6);
  assert.throws(()=>importVerifiedSurvey(gap,graph,{baseElevation:base},
    {evidenceBytes:original}),/does not cover/);
  const roof=structuredClone(data);
  roof.bridges[0].clearanceSamples[0].clearanceMeters=50;
  assert.throws(()=>importVerifiedSurvey(roof,graph,{baseElevation:base},
    {evidenceBytes:original}),/Clearance/);
  const faux=structuredClone(data);faux.source.verticalAccuracyMeters=7;
  assert.throws(()=>importVerifiedSurvey(faux,graph,{baseElevation:base},
    {evidenceBytes:original}),/accuracy/);
});
