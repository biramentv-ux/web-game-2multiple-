'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const assert=require('node:assert/strict'),test=require('node:test');
const root=path.resolve(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Sofia');
const manifest=JSON.parse(fs.readFileSync(path.join(base,'manifest.json')));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
test('the 1119 verified Sofia tiles are entirely source-pinned and are NOT Plovdiv',()=>{
 assert.equal(manifest.city,'Sofia');
 assert.equal(manifest.purpose,'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE');
 assert.equal(manifest.license,'ODbL-1.0');
 assert.equal(manifest.roadCells,1119);
 assert.equal(manifest.tiles.length,1119);
 assert.equal(manifest.graphSha256,'d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f');
 assert.equal(manifest.snapshotSha256,'ae189e1667890e2810134f163488ac820ef61067863303243ee72ce5d327b059');
 assert.deepEqual(manifest.districtTiles,{Center:'-1:-1',Lozenets:'1:-8',Mladost:'9:-12',Lyulin:'-12:3'});
 assert.equal(manifest.uniqueOSMBuildingRecords,101400);
 assert.equal(manifest.visualBuildingRecords,101293);
 assert.equal(manifest.originalStreetscapeCells,1053);
 assert.equal(manifest.renderableTrees,17211);
 assert.equal(manifest.renderableLamps,2435);
 assert.equal(manifest.terrainRoadDeckSurveyed,false);
 assert.equal(manifest.terrainBridgeClearanceSurveyed,false);
 const names=new Set;
 for(const entry of manifest.tiles){
  assert.match(entry.file,/^Tiles\/tile_[np]\d+_[np]\d+\.json$/);
  assert.ok(!names.has(entry.id));
  names.add(entry.id);
  const bytes=fs.readFileSync(path.join(base,entry.file));
  assert.equal(bytes.length,entry.bytes);
  assert.equal(sha(bytes),entry.sha256);
  const tile=JSON.parse(bytes);
  assert.equal(tile.city,'Sofia');
  assert.equal(tile.cell,entry.id);
  assert.equal(tile.realOsm,true);
  assert.equal(tile.provenance.license,'ODbL-1.0');
  assert.equal(tile.provenance.auditedGraphSha256,manifest.graphSha256);
  assert.equal(tile.edges.length,entry.edgeOccurrences);
  assert.equal(tile.streetscape.buildings.length,entry.buildingOccurrences);
  assert.equal(tile.terrain.values.length,tile.terrain.n**2);
 }
});
test('Sofia architecture 101293 source buildings have honest survey provenance',()=>{
 const dir=path.join(base,'ArchitectureEvidence');
 const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
 const gz=fs.readFileSync(path.join(dir,'building_evidence.jsonl.gz'));
 assert.equal(m.city,'Sofia');
 assert.equal(m.records,101293);
 assert.equal(m.sourceTileCount,1119);
 assert.equal(m.surveyedVerified,0);
 assert.equal(m.sourceHeightTagsAreSurveyMeasurements,false);
 assert.deepEqual(m.stats.heightEvidence,{
  'visual-estimate':80436,'levels-estimate':20290,'osm-height-tag':567
 });
 assert.equal(m.stats.taggedRoofs,346);
 assert.equal(m.stats.appearanceTags,566);
 assert.equal(sha(gz),m.recordsSha256);
 const lines=zlib.gunzipSync(gz).toString().trim().split('\n');
 assert.equal(lines.length,101293);
 const ids=new Set;
 for(const line of lines){
  const b=JSON.parse(line);
  assert.ok(!ids.has(b.osmWayId));
  ids.add(b.osmWayId);
  assert.equal(b.sourceHeightTagIsSurveyVerified,false);
  assert.match(b.footprintSha256,/^[a-f0-9]{64}$/);
 }
 const claims=JSON.parse(fs.readFileSync(path.join(dir,'surveyed_height_claims.json')));
 assert.equal(claims.city,'Sofia');
 assert.deepEqual(claims.claims,[]);
});
test('1500 Sofia building field surveys are planned but NOT represented as complete',()=>{
 const file=fs.readFileSync(path.join(root,'docs/evidence/sofia-architecture-survey-priorities-1500.csv'),'utf8');
 assert.equal(sha(Buffer.from(file)),'a0e22c1237b34c8e14aedbbff2a0aa9c4a87d0577771cef42512f5f79827381e');
 assert.equal(file.trim().split('\n').length,1501);
 assert.match(file,/NOT_SURVEY_VERIFIED/);
 assert.match(file,/https:\/\/www.openstreetmap.org\/way\//);
});
test('Sofia native streamer is distinct, does not alter original GPS, physics or networking',()=>{
 const read=(name)=>fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE',name),'utf8');
 const h=read('DyrakSofiaVisualStreamer.h'),cpp=read('DyrakSofiaVisualStreamer.cpp');
 const a=read('DyrakVerifiedTileActor.cpp'),vis=read('DyrakPlovdivVisuals.cpp');
 assert.match(h,/UCLASS\(\)/);
 assert.match(h,/ADyrakSofiaVisualStreamer/);
 assert.match(cpp,/ExpectedVerifiedCells = 1119/);
 assert.match(cpp,/TEXT\("Sofia"\)/);
 assert.match(cpp,/TEXT\("manifest\.json"\)/);
 assert.match(cpp,/ConfigureVerifiedSofiaTile/);
 assert.match(cpp,/ReadPinnedManifest/);
 assert.match(cpp,/bFollowCamera && !bUseManualEvidenceCenter/);
 assert.match(a,/OSM\/Sofia\/Tiles\//);
 assert.match(a,/RequiredCity==TEXT\("Sofia"\)/);
 assert.match(a,/bSofia/);
 assert.match(vis,/CellX==-1 && CellZ==-1 && bSofia/);
 assert.match(vis,/M_PhotoPlaster/);
 assert.match(vis,/M_OSMTaggedFacade/);
 assert.match(vis,/M_PhotoRoofTiles/);
 assert.doesNotMatch(cpp,/SetSimulatePhysics|QueryAndPhysics|SetActorEnableCollision\(true\)/);
 assert.doesNotMatch(vis,/SetSimulatePhysics|QueryAndPhysics|SetActorEnableCollision\(true\)/);
});

test('five real Sofia native Unreal QA level assets have pinned package hashes',()=>{
 const checks=[
 ['SofiaCenter_VisualOnly.umap','42bf227e273322a7ed6c01fdcee8c8fbfb74c2250da9d1ff2ab84d78e7d260fc'],
 ['SofiaLozenets_VisualOnly.umap','1a70520b6028aa3d381579e5bfad17927ff8a5c9cd1b796dfed2d1075a2adf59'],
 ['SofiaMladost_VisualOnly.umap','bf63ad1a1f6f70189c0ceb0b0771b36b1777ab6e6fad432836f8e0471e55690a'],
 ['SofiaLyulin_VisualOnly.umap','f83e482fce4ccad96f460eb759ac96c34c0f7d003efdad502229350110f487ef'],
 ['SofiaFreeRoam_VisualOnly.umap','6bb89a60fcd57387b59c548a3d99322dff931dbe37640fc66884e52eaca9b1ab']
 ];
 for(const [name,hash] of checks){
  const b=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Content/QA',name));
  assert.equal(sha(b),hash);
  assert.equal(b.readUInt32LE(0),0x9E2A83C1);
  assert.ok(b.length>8000);
 }
});
test('five screenshot images and original Unreal 567-frame profile are SHA pinned',()=>{
 const images=[
 ['unreal-stage10-sofia-center-3x3.png','0949e834b3d7651df55a34ef303ec73eadae2592d84d3c6dff03ce536d836339'],
 ['unreal-stage10-sofia-center-closeup.png','a83157b0f5bbe533ed3ac250164f0c187f463fa36c76f63789a1307b7958f115'],
 ['unreal-stage10-sofia-lozenets.png','8373bbfb736c970aa03d1fcd85178a59bfd25d6b2c141526899bef4c7aba22a8'],
 ['unreal-stage10-sofia-mladost.png','f7b969aa2011d5048c23d32aea6cebbd3576ba17af316aa1cbddecbc815910bd'],
 ['unreal-stage10-sofia-lyulin.png','11f5ce723d833c072aeeb825c6715562e4f4eeb84d23af698ede1fb7ba07ad13']
 ];
 for(const [name,hash] of images){
  const png=fs.readFileSync(path.join(root,'docs/evidence',name));
  assert.equal(sha(png),hash);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),1280);
  assert.equal(png.readUInt32BE(20),720);
 }
 const gz=fs.readFileSync(path.join(root,'docs/evidence/unreal-stage10-sofia-center-profile-567frames.csv.gz'));
 assert.equal(sha(gz),'db0baf50093b836ae4a9d979632d12b6f010505d2468fa57908e407edfbee8e7');
 const csv=zlib.gunzipSync(gz).toString();
 assert.ok(csv.length>1000000);
 assert.match(csv.split(/\r?\n/)[0],/FrameTime/);
 assert.match(csv.split(/\r?\n/)[0],/GPUTime/);
});
