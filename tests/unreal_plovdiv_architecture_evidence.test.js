'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Plovdiv/ArchitectureEvidence');
const manifest=JSON.parse(fs.readFileSync(path.join(base,'manifest.json')));
const bytes=fs.readFileSync(path.join(base,'building_evidence.jsonl.gz'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const rows=zlib.gunzipSync(bytes).toString('utf8').trim().split('\n').map(JSON.parse);
test('all Plovdiv individual building IDs are pinned to 470 unchanged OSM cells',()=>{
 assert.equal(manifest.city,'Plovdiv');
 assert.equal(manifest.sourceLicense,'ODbL-1.0');
 assert.equal(manifest.purpose,'QA_METADATA_ONLY_NOT_SURVEYED_NOT_AUTHORITATIVE');
 assert.equal(manifest.sourceTileCount,470);
 assert.equal(manifest.records,22510);
 assert.equal(rows.length,22510);
 assert.equal(new Set(rows.map(r=>r.osmWayId)).size,rows.length);
 assert.equal(sha(bytes),manifest.recordsSha256);
 assert.equal(sha(zlib.gunzipSync(bytes)),manifest.expandedSha256);
 assert.equal(manifest.auditedRoadGraphSha256,'daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14');
 for(const r of rows){
  assert.match(r.osmWayId,/^\d+$/);
  assert.match(r.footprintSha256,/^[a-f0-9]{64}$/);
  assert.ok(r.footprintCorners>=3);
  assert.equal(r.sourceHeightTagIsSurveyVerified,false);
  assert.ok(['osm-height-tag-unverified','levels-derived-estimate','fallback-visual-estimate'].includes(r.heightEvidenceClass));
 }
});
test('source height tags are not mislabeled as survey data',()=>{
 assert.deepEqual(manifest.stats.heightEvidence,{
  'visual-estimate':20938,'levels-estimate':1520,'osm-height-tag':52
 });
 assert.equal(manifest.surveyedVerified,0);
 assert.equal(manifest.sourceHeightTagsAreSurveyMeasurements,false);
 assert.equal(rows.filter(r=>r.heightSource==='osm-height-tag').length,52);
 assert.equal(manifest.stats.taggedRoofs,19);
 assert.equal(manifest.stats.appearanceTags,83);
 assert.equal(manifest.stats.taggedFacadeColors,50);
 assert.equal(manifest.stats.taggedRoofColors,10);
 assert.equal(rows.filter(r=>r.roof?.shape==='gabled').length,19);
});
test('there are zero unaudited external height overrides, with a strict import contract',()=>{
 const claims=JSON.parse(fs.readFileSync(path.join(base,'surveyed_height_claims.json')));
 assert.equal(claims.city,'Plovdiv');
 assert.equal(claims.licensePolicy,'SOURCE_SPECIFIC_PERMISSION_REQUIRED');
 assert.deepEqual(claims.claims,[]);
 const {verifySurveyClaims}=require('../unreal/tools/export_plovdiv_architecture_evidence.cjs');
 const ids=new Set(rows.map(r=>r.osmWayId));
 assert.doesNotThrow(()=>verifySurveyClaims(claims,ids));
 assert.throws(()=>verifySurveyClaims({...claims,claims:[{osmWayId:'0000'}]},ids));
});
test('native Unreal QA uses only original OSM-tagged color metadata and visual meshes',()=>{
 const cpp=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakPlovdivVisuals.cpp'),'utf8');
 const actor=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakVerifiedTileActor.cpp'),'utf8');
 const assetTool=fs.readFileSync(path.join(root,'unreal/tools/build_osm_tagged_pbr.py'),'utf8');
 assert.match(cpp,/SourceHexColour/);
 assert.match(cpp,/TaggedWall/);
 assert.match(cpp,/TaggedRoof/);
 assert.match(cpp,/VertexColors/);
 assert.match(cpp,/FColor::FromHex/);
 assert.match(cpp,/osm-height-tag/);
 assert.match(cpp,/M_OSMTaggedFacade/);
 assert.match(cpp,/M_OSMTaggedRoof/);
 assert.match(actor,/independently_surveyed=0/);
 assert.match(assetTool,/MaterialExpressionVertexColor/);
 assert.match(assetTool,/Refusing to overwrite/);
 assert.doesNotMatch(cpp,/SetSimulatePhysics|QueryAndPhysics|SetActorEnableCollision\(true\)/);
});
test('native tagged PBR assets carry Unreal package magic',()=>{
 for(const item of ['M_OSMTaggedFacade','M_OSMTaggedRoof']){
  const file=path.join(root,'unreal/DyrakRacingUE/Content/Materials',item+'.uasset');
  const bytes=fs.readFileSync(file);
  assert.equal(bytes.readUInt32LE(0),0x9E2A83C1);
  assert.ok(bytes.length>4096);
 }
});

test('native OSM-tagged materials and manually selected QA map are pinned',()=>{
 const map=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Content/QA/PlovdivTaggedAppearance_VisualOnly.umap'));
 assert.equal(map.readUInt32LE(0),0x9E2A83C1);
 assert.equal(sha(map),'09366834f3d6769bdfd14298f49c4c056a4c601eb855cf7288c1687343c3a004');
 const header=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakPlovdivVisualStreamer.h'),'utf8');
 const cpp=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakPlovdivVisualStreamer.cpp'),'utf8');
 assert.match(header,/bUseManualEvidenceCenter/);
 assert.match(header,/EvidenceCenterX = -1/);
 assert.match(header,/EvidenceCenterZ = -3/);
 assert.match(cpp,/AvailableTiles.Contains\(Requested\)/);
 assert.match(cpp,/bFollowCamera && !bUseManualEvidenceCenter/);
 assert.match(cpp,/manual source cell/);
});
test('real Stage 9 Unreal PIE evidence captures are SHA pinned',()=>{
 const dir=path.join(root,'docs/evidence');
 const shots=[
  ['unreal-stage9-tagged-architecture-overview.png','31081d1af8c0ba933f786cd2d5f868e578afa272f8bff282104c4f8f91e4bf8b'],
  ['unreal-stage9-tagged-facades-closeup.png','4038b95472a6bbfceec7fc542ddf9696995a509f54b7befe961f95c2b9c2cd88']
 ];
 for(const [name,hash] of shots){
  const b=fs.readFileSync(path.join(dir,name));
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16),1280);
  assert.equal(b.readUInt32BE(20),720);
  assert.equal(sha(b),hash);
 }
 const gz=fs.readFileSync(path.join(dir,'unreal-stage9-tagged-architecture-2320frames.csv.gz'));
 assert.equal(sha(gz),'ae56da6dcd6a876b1be8ed05cb963466dd926bc08b153f2ca1e651b98350c1c7');
 const csv=zlib.gunzipSync(gz).toString('utf8');
 assert.match(csv.split(/\r?\n/)[0],/FrameTime/);
 assert.match(csv.split(/\r?\n/)[0],/GPUTime/);
 assert.ok(csv.length>4000000);
});
test('strict 200-target architecture survey priority CSV is reproducible and NOT measured',()=>{
 const file=fs.readFileSync(path.join(root,'docs/evidence/plovdiv-architecture-survey-priorities-200.csv'),'utf8');
 assert.equal(sha(Buffer.from(file)),'a7aaa7e368a83c36dc58b1d51d0ee45d7399c8d5ab0e676bba4177ad2d013392');
 assert.equal(file.trim().split('\n').length,201);
 assert.match(file,/NOT_SURVEY_VERIFIED/);
 assert.match(file,/https:\/\/www.openstreetmap.org\/way\//);
 assert.doesNotMatch(file,/INDEPENDENTLY_SURVEYED|SURVEY_COMPLETE/);
});
