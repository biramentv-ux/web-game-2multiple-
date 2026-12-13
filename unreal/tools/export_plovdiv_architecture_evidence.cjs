#!/usr/bin/env node
'use strict';
// Source-audited per-building architecture evidence for optional Unreal QA.
// NEVER alters the OSM road graph, terrain, or driving/multiplayer authority.
// Treat OSM height=* as an unsurveyed, user-entered height tag, NOT ground truth.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Plovdiv');
const outDir=path.join(base,'ArchitectureEvidence');
const destination=path.join(outDir,'building_evidence.jsonl.gz');
const manifestPath=path.join(outDir,'manifest.json');
const surveyPath=path.join(outDir,'surveyed_height_claims.json');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=x=>fs.readFileSync(x);
const load=x=>JSON.parse(read(x));
const persist=(p,bytes)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes)};
const tagSource={
 'osm-height-tag':'osm-height-tag-unverified',
 'levels-estimate':'levels-derived-estimate',
 'visual-estimate':'fallback-visual-estimate'
};
const counter=(obj,key)=>{obj[key]=(obj[key]||0)+1};
function verifySurveyClaims(claims, ids) {
 assert.equal(claims.schema,'dyrak-surveyed-height-claims-v1');
 assert.equal(claims.city,'Plovdiv');
 assert.equal(claims.licensePolicy,'SOURCE_SPECIFIC_PERMISSION_REQUIRED');
 assert.ok(Array.isArray(claims.claims));
 for(const claim of claims.claims){
  assert.ok(ids.has(String(claim.osmWayId)),'unknown OSM building ID');
  assert.ok(Number.isFinite(claim.heightMeters)&&claim.heightMeters>=2&&claim.heightMeters<=250);
  assert.ok(Number.isFinite(claim.accuracyMeters)&&claim.accuracyMeters>0&&claim.accuracyMeters<=2);
  assert.match(claim.sourceUrl,/^https:\/\//);
  assert.match(claim.sourceSha256,/^[a-f0-9]{64}$/i);
  assert.match(claim.measuredOn,/^\d{4}-\d\d-\d\d$/);
  assert.ok(['ground-survey','licensed-lidar-classified','licensed-photogrammetry'].includes(claim.method));
  assert.ok(['EVRF2019','EVRF2007','BGS2005','ellipsoid-WGS84'].includes(claim.verticalDatum));
  assert.ok(['CC0-1.0','ODbL-1.0','CC-BY-4.0','explicit-project-license'].includes(claim.license));
  assert.equal(claim.legalReuseConfirmed,true);
  // A self-declared claim does not itself become verified ground truth.
  assert.equal(claim.independentVerification,'PENDING_INDEPENDENT_REVIEW');
 }
}
function calculate() {
 const input=load(path.join(base,'manifest.json'));
 assert.equal(input.city,'Plovdiv');
 assert.equal(input.purpose,'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE');
 assert.equal(input.license,'ODbL-1.0');
 assert.equal(input.graphSha256,'daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14');
 assert.equal(input.roadCells,470);
 assert.ok(Array.isArray(input.tiles)&&input.tiles.length===input.roadCells);
 const src=load(path.join(root,'data/osm/plovdiv/streetscape_manifest.json'));
 assert.equal(src.license,'ODbL-1.0');
 assert.equal(src.sourceSha256,input.snapshotSha256);
 const ids=new Set(),rows=[];
 const stats={heightEvidence:{},buildingKinds:{},appearanceTags:0,
              taggedFacadeColors:0,taggedRoofColors:0,taggedRoofs:0,
              roofShapeCounts:{},surveyVerified:0,unverifiedHeightCount:0};
 for(const tileMeta of input.tiles){
  assert.match(tileMeta.file,/^Tiles\/tile_[np]\d+_[np]\d+\.json$/);
  const bytes=read(path.join(base,tileMeta.file));
  assert.equal(bytes.length,tileMeta.bytes);
  assert.equal(sha(bytes),tileMeta.sha256,'OSM tile must not change');
  const tile=JSON.parse(bytes);
  assert.equal(tile.city,'Plovdiv');assert.equal(tile.cell,tileMeta.id);
  assert.equal(tile.purpose,input.purpose);
  assert.equal(tile.provenance.roadSourceSha256,input.snapshotSha256);
  assert.equal(tile.provenance.auditedGraphSha256,input.graphSha256);
  assert.ok(Array.isArray(tile.streetscape.buildings));
  assert.equal(tile.streetscape.buildings.length,tileMeta.buildingOccurrences);
  for(const b of tile.streetscape.buildings){
   assert.match(String(b.id),/^\d+$/);
   assert.ok(!ids.has(String(b.id)),'duplicate OSM building ID '+b.id);
   ids.add(String(b.id));
   assert.ok(Number.isFinite(b.height)&&b.height>=2&&b.height<=250);
   assert.ok(Object.hasOwn(tagSource,b.heightSource),'Unknown height evidence');
   assert.ok(Array.isArray(b.outline)&&b.outline.length>=3&&b.outline.length<=129);
   assert.ok(b.outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)));
   const roof=b.roof||null,appearance=b.appearance||null;
   if(roof){assert.ok(['gabled','skillion'].includes(roof.shape));counter(stats.roofShapeCounts,roof.shape);stats.taggedRoofs++;}
   if(appearance){stats.appearanceTags++;if(appearance.facade)stats.taggedFacadeColors++;if(appearance.roof)stats.taggedRoofColors++;}
   counter(stats.heightEvidence,b.heightSource);counter(stats.buildingKinds,b.kind);
   if(b.heightSource!=='osm-height-tag')stats.unverifiedHeightCount++;
   const row={
    osmWayId:String(b.id),cell:tile.cell,footprintSource:'OSM-way',
    footprintSha256:sha(Buffer.from(JSON.stringify(b.outline))),
    footprintCorners:b.outline.length,buildingKind:b.kind,
    heightMeters:b.height,heightSource:b.heightSource,
    heightEvidenceClass:tagSource[b.heightSource],
    sourceHeightTagIsSurveyVerified:false,
    roof:roof?{shape:roof.shape,heightMeters:roof.height??null,
      ridgeDirectionSurveyed:false}:null,
    appearance:appearance?{material:appearance.material||null,
      facadeColor:appearance.facade||null,roofColor:appearance.roof||null}:null
   };
   rows.push(row);
  }
 }
 rows.sort((a,b)=>a.osmWayId.localeCompare(b.osmWayId,'en',{numeric:true}));
 assert.equal(rows.length,22510,'unexpected building data footprint change');
 const lines=Buffer.from(rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
 const gzip=zlib.gzipSync(lines,{level:9,mtime:0});
 return {ids,rows,manifest:{
  schema:'dyrak-plovdiv-architecture-evidence-v1',city:'Plovdiv',
  purpose:'QA_METADATA_ONLY_NOT_SURVEYED_NOT_AUTHORITATIVE',
  source:'OpenStreetMap/Geofabrik Bulgaria 2026-12-01',
  sourceLicense:'ODbL-1.0',sourceSnapshotSha256:input.snapshotSha256,
  auditedRoadGraphSha256:input.graphSha256,originalManifestSha256:sha(read(path.join(base,'manifest.json'))),
  osmStreetscapeIndexSha256:sha(read(path.join(root,'data/osm/plovdiv/streetscape_manifest.json'))),
  sourceTileCount:input.tiles.length,records:rows.length,
  surveyedVerified:0,sourceHeightTagsAreSurveyMeasurements:false,
  recordsFile:'building_evidence.jsonl.gz',
  recordsBytes:gzip.length,recordsSha256:sha(gzip),expandedSha256:sha(lines),
  stats
 },gzip};
}
function run(){
 const mode=process.argv.includes('--check')?'check':'write';
 const {manifest,gzip,ids,rows}=calculate();
 const claims={schema:'dyrak-surveyed-height-claims-v1',city:'Plovdiv',
  licensePolicy:'SOURCE_SPECIFIC_PERMISSION_REQUIRED',
  description:'No licensed per-building independent height surveys are available in this repository. None are claimed.',
  claims:[]};
 if(mode==='check'){
  assert.deepEqual(load(manifestPath),manifest,'Evidence manifest drift');
  assert.deepEqual(load(surveyPath),claims,'Unsourced survey claims forbidden');
  verifySurveyClaims(load(surveyPath),ids);
  assert.equal(sha(read(destination)),manifest.recordsSha256,'Evidence records changed');
  const inflated=zlib.gunzipSync(read(destination));
  assert.equal(sha(inflated),manifest.expandedSha256);
  assert.equal(inflated.toString().trim().split('\n').length,rows.length);
 } else {
  for(const f of [destination,manifestPath,surveyPath])
   assert.ok(!fs.existsSync(f),'Refusing to overwrite: '+f);
  persist(destination,gzip);
  persist(manifestPath,Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
  persist(surveyPath,Buffer.from(JSON.stringify(claims,null,2)+'\n'));
 }
 console.log(JSON.stringify({mode,buildings:manifest.records,sourceHeightTags:manifest.stats.heightEvidence['osm-height-tag'],
   levelsEstimates:manifest.stats.heightEvidence['levels-estimate'],
   visualEstimates:manifest.stats.heightEvidence['visual-estimate'],
   taggedRoofs:manifest.stats.taggedRoofs,taggedAppearance:manifest.stats.appearanceTags,
   independentlySurveyVerified:0,license:manifest.sourceLicense,hash:manifest.recordsSha256},null,2));
}
if(require.main===module)run();
module.exports={calculate,verifySurveyClaims};
