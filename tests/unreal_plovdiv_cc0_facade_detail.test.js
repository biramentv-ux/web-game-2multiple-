'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),test=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),ue=path.join(root,'unreal','DyrakRacingUE');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=(...parts)=>fs.readFileSync(path.join(root,...parts));
const cpp=read('unreal','DyrakRacingUE','Source','DyrakRacingUE','DyrakPlovdivVisuals.cpp').toString('utf8');
test('Poly Haven 9 CC0 files pinned by provenance, 1k JPG no unverified photos',()=>{
 const dir=path.join(root,'unreal','SourceAssets','CC0');
 const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
 assert.equal(m.license,'CC0-1.0');
 assert.equal(m.source,'Poly Haven');
 assert.equal(m.files.length,9);
 assert.deepEqual(new Set(m.files.map(f=>f.asset)),new Set(['beige_wall_001','brick_wall_001','roof_tiles']));
 for(const f of m.files){
  const b=fs.readFileSync(path.join(dir,f.file));
  assert.equal(sha(b),f.sha256);
  assert.equal(b.length,f.bytes);
  assert.equal(b.subarray(0,2).toString('hex'),'ffd8');
  assert.match(f.sourceUrl,/^https:\/\/dl\.polyhaven\.org\/file\/ph-assets\/Textures\//);
 }
});
test('photo surface and windows are strictly optional visual-only and LOD bounded',()=>{
 assert.match(cpp,/DetailWindowsOnWall\(/);
 assert.match(cpp,/CellX==0 && CellZ==-1/);
 assert.match(cpp,/MaxWindows=2800/);
 assert.match(cpp,/M_PhotoPlaster/);
 assert.match(cpp,/M_PhotoBrick/);
 assert.match(cpp,/M_PhotoRoofTiles/);
 assert.match(cpp,/M_WindowGlassPreview/);
 assert.match(cpp,/M_WindowTrimPreview/);
 assert.match(cpp,/FMath::FloorToInt\(Outline\[0\]\.X\/CellM\)/);
 assert.match(cpp,/Tangents, false/);
 assert.doesNotMatch(cpp,/SetSimulatePhysics|QueryAndPhysics|SetActorEnableCollision\(true\)/);
});
test('source imports are reproducible and do not overwrite existing assets',()=>{
 const importSource=read('unreal','tools','build_plovdiv_cc0_materials.py').toString();
 assert.match(importSource,/MaterialExpressionTextureSample/);
 assert.match(importSource,/TC_NORMALMAP/);
 assert.match(importSource,/Refusing to overwrite/);
 assert.match(importSource,/MP_ROUGHNESS/);
 assert.match(importSource,/MP_NORMAL/);
 const fetcher=read('unreal','tools','fetch_plovdiv_cc0.cjs').toString();
 assert.match(fetcher,/manifest\.files\.length!==9/);
 assert.doesNotMatch(fetcher,/Authorization|Basic [A-Za-z]/);
});
test('all native texture materials are actual nonempty Unreal assets',()=>{
 for(const t of ['M_PhotoPlaster','M_PhotoBrick','M_PhotoRoofTiles','M_WindowGlassPreview','M_WindowTrimPreview']){
  const b=fs.readFileSync(path.join(ue,'Content','Materials',t+'.uasset'));
  assert.equal(b.readUInt32LE(0),0x9E2A83C1);
  assert.ok(b.length>4000);
 }
 const entries=fs.readdirSync(path.join(ue,'Content','Textures','CC0')).filter(x=>x.endsWith('.uasset'));
 assert.equal(entries.length,9);
});

test('real Stage 8 UE PIE screenshots and 2554-frame profiler are pinned',()=>{
 const zlib=require('node:zlib');
 const screenshots=[
 ['unreal-stage8-plovdiv-cc0-streetview.png','4104cb80e7fd16b36726b51caedfbe9dbeac86503bd0a49e9c43c91c82322a25'],
 ['unreal-stage8-plovdiv-facade-closeup.png','71cffab67819c39b05e49711713b32f60600c0112f60b220b745b8daabb29456']
 ];
 for(const [name,sha256] of screenshots){
  const b=read('docs','evidence',name);
  assert.equal(sha(b),sha256);
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16),1280);
  assert.equal(b.readUInt32BE(20),720);
 }
 const gz=read('docs','evidence','unreal-stage8-plovdiv-profile-2554frames.csv.gz');
 assert.equal(sha(gz),'d124012aa433298516b54717e1136da2bb5f6810eaa2202878db6f570fc532d9');
 const csv=zlib.gunzipSync(gz).toString('utf8');
 assert.match(csv.split(/\r?\n/)[0],/FrameTime/);
 assert.match(csv.split(/\r?\n/)[0],/GPUTime/);
 assert.ok(csv.length>4000000);
});
