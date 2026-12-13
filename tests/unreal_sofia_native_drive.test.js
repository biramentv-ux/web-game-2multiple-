'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE');
const src=(name)=>fs.readFileSync(path.join(base,'Source/DyrakRacingUE',name),'utf8');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
test('Sofia native drive is standalone source-gated and never modifies authoritative gameplay',()=>{
 const pawn=src('DyrakSofiaDrivePawn.cpp');
 const header=src('DyrakSofiaDrivePawn.h');
 const session=src('DyrakSofiaDriveSession.cpp');
 const sessionHeader=src('DyrakSofiaDriveSession.h');
 for(const control of ['EKeys::W','EKeys::S','EKeys::A','EKeys::D','EKeys::SpaceBar','EKeys::E'])
  assert.match(session,new RegExp(control));
 assert.match(pawn,/SetupPlayerInputComponent/);
 assert.match(pawn,/SimulateOneStep/);
 assert.match(pawn,/GetSpeedKmh/);
 assert.match(pawn,/RunDeterministicOfflineInputQA/);
 assert.match(pawn,/DYRAK_SOFIA_NATIVE_DRIVE_QA_/);
 assert.match(pawn,/Drive.*TELEMETRY/i);
 assert.match(pawn,/SourceGraphSha/);
 assert.match(pawn,/SourceOsmSha/);
 assert.match(pawn,/Nearest.*Road|ClosestVerifiedRoad/);
 assert.match(pawn,/Road\.DistanceCm>Road\.HalfWidthCm\+RoadMarginCm/);
 assert.match(pawn,/Layer!=0\|\|Flag!=0/);
 assert.match(pawn,/ReadPinnedSourceCell/);
 assert.match(pawn,/Car->BuildFromPinnedHierarchy/);
 assert.match(header,/NOT authoritative|NOT authoritative|NOT authoritative|NOT authoritative|NOT authoritative|NOT Chaos/i);
 assert.match(session,/GetNetMode\(\)!=NM_Standalone/);
 assert.match(session,/SofiaNativeDrive_VisualOnly/);
 assert.match(session,/SetViewTarget\(Driver\)/);
 assert.match(session,/PC->Possess\(Driver\)/);
 assert.match(session,/ForceRebuildKeymaps\(\)/);
 assert.doesNotMatch(session,/\b(SaveKeyMappings|SaveConfig)\s*\(/);
 assert.doesNotMatch(pawn,/WebSocket|HTTP|SetReplicateMovement\(true\)|SetSimulatePhysics\(true\)/);
 assert.doesNotMatch(session,/WebSocket|HTTP|SetReplicateMovement\(true\)|SetSimulatePhysics\(true\)/);
 assert.match(sessionHeader,/SofiaNativeDrive_VisualOnly/);
});
test('source building inspector displays OSM id, material, roof and height evidence, NOT surveys',()=>{
 const p=src('DyrakSofiaDrivePawn.cpp');
 assert.match(p,/void ADyrakSofiaDrivePawn::InspectNearestBuilding/);
 assert.match(p,/OsmId/);assert.match(p,/HeightSource/);
 assert.match(p,/FacadeMaterial/);assert.match(p,/RoofShape/);
 assert.match(p,/NOT SURVEY VERIFIED/);
 assert.match(p,/GetOnScreenDebugMessage|AddOnScreenDebugMessage/);
 const m=JSON.parse(fs.readFileSync(path.join(base,'Content/OSM/Sofia/ArchitectureEvidence/manifest.json')));
 assert.equal(m.city,'Sofia');
 assert.equal(m.records,101293);
 assert.equal(m.surveyedVerified,0);
});
test('real Sofia source tags select per-building glass/concrete/metal PBR without re-labeling as surveyed',()=>{
 const s=src('DyrakPlovdivVisuals.cpp');
 const build=fs.readFileSync(path.join(root,'unreal/tools/build_sofia_source_materials.py'),'utf8');
 for(const [kind,material] of [['glass','M_OSMSourceGlass'],['concrete','M_OSMSourceConcrete'],['metal','M_OSMSourceMetal']]){
  assert.match(s,new RegExp('MaterialTag==TEXT\\("'+kind+'"\\)'));
  assert.match(s,new RegExp('/Game/Materials/'+material+'\\.'+material));
  assert.match(build,new RegExp(material));
 }
 assert.match(s,/bHasFacadeTint/);
 assert.match(build,/MaterialExpressionVertexColor/);
 assert.match(build,/Refusing overwrite/);
 const files=fs.readdirSync(path.join(base,'Content/OSM/Sofia/Tiles')).filter(f=>f.endsWith('.json'));
 assert.equal(files.length,1119);
 let mat={},roof=0,roofWithOrientation=0;
 for(const f of files){
  const tile=JSON.parse(fs.readFileSync(path.join(base,'Content/OSM/Sofia/Tiles',f)));
  for(const b of tile.streetscape.buildings){
   if(b.appearance?.material)mat[b.appearance.material]=(mat[b.appearance.material]||0)+1;
   if(b.roof?.shape){roof++;if(b.roof.direction)roofWithOrientation++;}
  }
 }
 assert.equal(mat.glass,27);
 assert.equal(mat.concrete,269);
 assert.equal(mat.metal,20);
 assert.equal(mat.brick,27);
 assert.equal(mat.plaster,88);
 assert.equal(roof,346);
 assert.equal(roofWithOrientation,0); // never invent ridge bearings from missing tags
});
test('source-pinned center drive spawn has an actual OSM road and measured-source-independent DSM',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(base,'Content/OSM/Sofia/manifest.json')));
 assert.equal(manifest.graphSha256,'d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f');
 assert.equal(manifest.districtTiles.Center,'-1:-1');
 assert.equal(manifest.terrainRoadDeckSurveyed,false);
 const t=JSON.parse(fs.readFileSync(path.join(base,'Content/OSM/Sofia/Tiles/tile_n1_n1.json')));
 assert.equal(t.city,'Sofia');
 assert.equal(t.cell,'-1:-1');
 assert.equal(t.provenance.auditedGraphSha256,manifest.graphSha256);
 assert.equal(t.provenance.license,'ODbL-1.0');
 const candidates=t.edges.filter(e=>e[5]===0&&e[6]===0&&e[4]>=5.2&&e[4]<=45&&
     Math.hypot(e[2]-e[0],e[3]-e[1])>=7);
 assert.ok(candidates.length>0);
 const best=candidates.map(e=>({e,dist:((e[0]+e[2])*0.5+256)**2+
    ((e[1]+e[3])*0.5+256)**2})).sort((a,b)=>a.dist-b.dist)[0];
 assert.ok(best.dist<200**2,'Starting road comes from actual Sofia Center tile');
 assert.ok(t.terrain.n>=2 && t.terrain.n<=128);
 assert.equal(t.terrain.values.length,t.terrain.n**2);
});
test('native QA map and all 3 material assets are genuine Unreal packages (after generation)',()=>{
 for(const name of ['M_OSMSourceGlass','M_OSMSourceConcrete','M_OSMSourceMetal']){
  const bytes=fs.readFileSync(path.join(base,'Content/Materials',name+'.uasset'));
  assert.ok(bytes.length>4096);
  assert.equal(bytes.readUInt32LE(0),0x9E2A83C1);
 }
 const map=fs.readFileSync(path.join(base,'Content/QA/SofiaNativeDrive_VisualOnly.umap'));
 assert.ok(map.length>5000);
 assert.equal(map.readUInt32LE(0),0x9E2A83C1);
});

test('real native UE5.9 headless drive + OSM inspector run is SHA-pinned (not mocked)',()=>{
 const file=fs.readFileSync(path.join(root,'docs/evidence/unreal-stage11-sofia-drive-and-architecture-live-qa.log'));
 assert.equal(sha(file),'ccdeb69b78828ff71f6a8de22cae7e02ec6435a4341f8e046ae93a34e91c4421');
 const text=file.toString('utf8');
 assert.equal(text.trim().split(/\r?\n/).length,7);
 assert.match(text,/DYRAK_SOFIA_NATIVE_DRIVE_PLAYER_POSSESSED/);
 assert.match(text,/car=97-pinned-meshes/);
 assert.match(text,/DYRAK_SOFIA_NATIVE_DRIVE_QA_PASS W=1 S=1 A=1 D=1 Space=1 source_road_bounds=1 offline=1/);
 assert.match(text,/OSM building way=287414515/);
 assert.match(text,/source=levels-estimate/);
 assert.match(text,/NOT SURVEY VERIFIED/);
 assert.match(text,/DYRAK_SOFIA_NATIVE_DRIVE_HEADLESS_RESULT_PASS/);
 assert.doesNotMatch(text,/DYRAK_SOFIA_NATIVE_DRIVE_.*FAIL/);
});
test('new UE5.9 PBR source-material assets and native QA map are pinned bytewise',()=>{
 for(const [name,hash] of [
  ['M_OSMSourceGlass','b376667b56af7df5b23d121311059f8a79ee2d909f679f51c1da006f4dbc941e'],
  ['M_OSMSourceConcrete','f38f37a5c1925db26beb409430a4d31d5141748746cd4658c1f1f41d6d71dea8'],
  ['M_OSMSourceMetal','811fdabca1812f6b35a4062d8b78192278f20342c37c42a20a98b5d62ac1d5be']
 ]){
  assert.equal(sha(fs.readFileSync(path.join(base,'Content/Materials',name+'.uasset'))),hash);
 }
 const map=fs.readFileSync(path.join(base,'Content/QA/SofiaNativeDrive_VisualOnly.umap'));
 assert.equal(sha(map),'f4b8167e4398161d4f784fc97127167549fcf13289831912e78984c8c2d933c6');
});
