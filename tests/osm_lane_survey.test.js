'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sha}=require('../src/osm/survey_qa');
const {validate,load,link,cellGeometry}=require('../src/osm/lane_survey');
const {buildGraph}=require('../src/osm/road_network');
const SURFACE=require('../src/osm/surface_world');
const base=SURFACE.baseElevation,evidence=Buffer.alloc(64,85);
const origin={lat:42.6977,lon:23.3219};
const DEG=Math.PI/180,R=6378137;
function latlon(x,z){return [origin.lat+z/(DEG*R),
  origin.lon+x/(DEG*R*Math.cos(origin.lat*DEG))];}
function fixture(){
  const nodes=new Map([['A',latlon(500,0)],['B',latlon(520,0)],['C',latlon(540,0)]]);
  const graph=buildGraph({nodes,ways:[
    {id:'1',refs:['A','B'],tags:{highway:'primary',oneway:'yes',lanes:'2'}},
    {id:'2',refs:['B','C'],tags:{highway:'primary',oneway:'yes',lanes:'1'}}],
  bbox:{},source:{license:'ODbL-1.0'}});
  const data={kind:'independent_lane_survey_v1',
    horizontalCrs:'LOCAL_SOFIA_METERS',verticalCrs:'EPSG:3855 (EGM2008)',
    elevationRepresentation:'EGM2008_ABSOLUTE',baseElevationMeters:base,
    origin,source:{url:'https://example.invalid/measured-lanes',
      license:'test fixture only',provider:'unit test',
      horizontalAccuracyMeters:.1,evidenceSha256:sha(evidence)},
    lanes:[
      {osmWayId:'1',direction:'forward',laneIndex:0,
        centerline:[[500,base+1,1.5],[520,base+1,1.5]]},
      {osmWayId:'1',direction:'forward',laneIndex:1,
        centerline:[[500,base+1,-1.5],[520,base+1,-1.5]]},
      {osmWayId:'2',direction:'forward',laneIndex:0,
        centerline:[[520,base+1,1],[540,base+1,1]]}],
    connections:[{via:'B',from:'1',to:'2',fromDirection:'forward',toDirection:'forward',
      fromLane:0,toLane:0,centerline:[[518,base+1,1.5],[522,base+1,1]]}]};
  return {graph,data};
}
test('evidence-hashed surveyed lanes validate, stream clipped cell geometry and preserve topology',t=>{
  const {graph,data}=fixture(),survey=validate(data,graph,{evidenceBytes:evidence});
  assert.equal(survey.audit.measuredLaneCount,3);
  assert.equal(survey.audit.measuredConnections,1);
  assert.ok(Math.abs(survey.lanes[0].centerline[0][1]-1)<1e-8);
  assert.equal(link('B','1','2',0,0,survey).toLane,0);
  assert.equal(link('B','1','2',1,0,survey),null);
  const a=cellGeometry('0:0',512,survey),b=cellGeometry('1:0',512,survey);
  const l=a.find(v=>v.osmWayId==='1'&&v.laneIndex===0);
  const r=b.find(v=>v.osmWayId==='1'&&v.laneIndex===0);
  assert.ok(l&&r);
  assert.ok(Math.abs(l.segments[0][1][0]-512)<1e-8);
  assert.ok(Math.abs(r.segments[0][0][0]-512)<1e-8);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lanes-qa-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'sofia_lanes.json');
  fs.writeFileSync(file,JSON.stringify(survey));
  assert.equal(load(file).verified,true);
});
test('unverified lane offsets, missing OSM shared node and evidence mismatch are rejected',()=>{
  const {graph,data}=fixture();
  assert.throws(()=>validate(data,graph,{evidenceBytes:Buffer.alloc(64,1)}),/provenance/);
  const bad=structuredClone(data);bad.lanes[0].centerline[0][2]=100;
  assert.throws(()=>validate(bad,graph,{evidenceBytes:evidence}),/too far/);
  const noTop=structuredClone(data);noTop.connections[0].via='A';
  assert.throws(()=>validate(noTop,graph,{evidenceBytes:evidence}),/no OSM shared node/);
  const wrongBase=structuredClone(data);wrongBase.baseElevationMeters+=10;
  assert.throws(()=>validate(wrongBase,graph,{evidenceBytes:evidence}),/provenance/);
});
