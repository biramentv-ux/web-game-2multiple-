'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = path.resolve(__dirname, '..');
const tileDir = path.join(root,'unreal','DyrakRacingUE','Content','OSM','Plovdiv','Tiles');
const cpp = fs.readFileSync(path.join(root,'unreal','DyrakRacingUE','Source','DyrakRacingUE','DyrakPlovdivVisuals.cpp'),'utf8');
const actor = fs.readFileSync(path.join(root,'unreal','DyrakRacingUE','Source','DyrakRacingUE','DyrakVerifiedTileActor.cpp'),'utf8');
const pbr = fs.readFileSync(path.join(root,'unreal','tools','create_plovdiv_streetscape_pbr.py'),'utf8');

function getTile(x,z) {
  const part=n=>n<0?'n'+(-n):'p'+n;
  return JSON.parse(fs.readFileSync(path.join(tileDir,'tile_'+part(x)+'_'+part(z)+'.json')));
}
const cells = [[0,-1],[-1,-1],[1,-1],[0,0],[0,-2],[-1,-2],[1,-2],[-1,0],[1,0]];

test('true Plovdiv Center 3x3 cells carry original pinned source and valid streetscape', () => {
  let totalBuildings=0,totalTrees=0,totalLamps=0,owners=0;
  const ids=new Set();
  for (const [x,z] of cells) {
    const tile=getTile(x,z);
    assert.equal(tile.city,'Plovdiv');
    assert.equal(tile.realOsm,true);
    assert.equal(tile.provenance.license,'ODbL-1.0');
    assert.equal(tile.provenance.auditedGraphSha256,'daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14');
    const {buildings,trees,lamps}=tile.streetscape;
    assert.ok(buildings.length <= 650 && trees.length<=200 && lamps.length<=120);
    totalBuildings += buildings.length;totalTrees+=trees.length;totalLamps+=lamps.length;
    for (const building of buildings) {
      assert.ok(building.outline.length >= 3 && building.outline.length <= 129);
      assert.ok(building.height >= 2.5 && building.height <= 120);
      assert.ok(['levels-estimate','visual-estimate','osm-height-tag'].includes(building.heightSource));
      for(const point of building.outline) {
        assert.equal(point.length,2);
        assert.ok(point.every(Number.isFinite));
      }
      const [px,pz]=building.outline[0];
      if(Math.floor(px/512)===x && Math.floor(pz/512)===z) {
        assert.equal(ids.has(building.id),false,'a building may only have one render owner');
        ids.add(building.id);
        ++owners;
      }
    }
  }
  assert.ok(totalBuildings>300);
  assert.ok(totalTrees>0 && totalLamps>0);
  assert.ok(owners>200);
});

test('native streetscape is visual-only and adds no authoritative gameplay surface', () => {
  assert.match(actor, /if \(RequiredCity == TEXT\("Plovdiv"\) &&/); // also support audited Sofia QA tiles
  assert.match(actor, /DyrakPlovdivVisuals::Build/);
  assert.match(actor, /SetCollisionEnabled\(ECollisionEnabled::NoCollision\)/);
  assert.match(cpp, /CreateMeshSection_LinearColor\(/);
  assert.match(cpp, /Tangents, false\)/);
  assert.match(cpp, /Triangulate\(Outline,RoofTriangles\)/);
  assert.match(cpp, /Source != TEXT\("visual-estimate"\)/);
  assert.match(cpp, /FMath::FloorToInt\(Outline\[0\]\.X\/CellM\)/);
  assert.doesNotMatch(cpp, /SetSimulatePhysics|SetCollisionEnabled\(ECollisionEnabled::QueryAndPhysics\)/);
  assert.doesNotMatch(cpp, /HTTP|WebSocket|SetActorEnableCollision\(true\)/);
});

test('six deterministic original PBR material names match native actor', () => {
  for (const name of ['M_CityFacade','M_CityRoof','M_CityLeaves','M_CityTrunk','M_CityMetal','M_CityGlow']) {
    assert.ok(pbr.includes('"'+name+'"'));
    const legacy = cpp.includes('/Game/Materials/'+name+'.'+name);
    const cc0Override = (name==='M_CityFacade' && cpp.includes('/Game/Materials/M_PhotoPlaster.M_PhotoPlaster')) ||
      (name==='M_CityRoof' && cpp.includes('/Game/Materials/M_PhotoRoofTiles.M_PhotoRoofTiles'));
    assert.ok(legacy || cc0Override,'Stage 8 changes only facade/roof material selection');
  }
  assert.match(pbr,/Refusing overwrite/);
  assert.match(pbr,/MP_EMISSIVE_COLOR/);
  assert.doesNotMatch(pbr,/https?:\/\//);
});

const read=(...parts)=>fs.readFileSync(path.join(root,...parts));

test('six native PBR materials are saved loadable Unreal assets', () => {
  for (const name of ['M_CityFacade','M_CityRoof','M_CityLeaves','M_CityTrunk','M_CityMetal','M_CityGlow']) {
    const file=read('unreal','DyrakRacingUE','Content','Materials',name+'.uasset');
    assert.equal(file.readUInt32LE(0),0x9E2A83C1,'Unreal package magic for '+name);
    assert.ok(file.length>=4096 && file.length<1000000,'bounded material '+name);
  }
});

test('Stage 7 images and profiling evidence have pinned hashes', () => {
  const crypto=require('node:crypto'),zlib=require('node:zlib');
  const hash=(b)=>crypto.createHash('sha256').update(b).digest('hex');
  for(const [name,sha] of [
    ['unreal-stage7-plovdiv-3x3.png','eb991bc75c100320ad26d9317fef9ee59550f5fafe945618d38739c1b567c421'],
    ['unreal-stage7-plovdiv-streetview.png','3ee6f7c22463d56b0dedcae4f2f91a637d8ecd3f817e2367f7aa5a9dbfddfea6']]) {
    const png=read('docs','evidence',name);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),1280);
    assert.equal(png.readUInt32BE(20),720);
    assert.equal(hash(png),sha);
  }
  const gz=read('docs','evidence','unreal-stage7-plovdiv-profile-2339frames.csv.gz');
  assert.equal(hash(gz),'67039c92ebf9729782fc98a51fbde99aa2f9a98c45402f3cae11125a9bf7556a');
  const txt=zlib.gunzipSync(gz).toString('utf8');
  assert.match(txt.split(/\r?\n/)[0],/FrameTime/);
  assert.match(txt.split(/\r?\n/)[0],/GPUTime/);
  assert.ok(txt.length>4000000,'recorded real profiling samples');
});
