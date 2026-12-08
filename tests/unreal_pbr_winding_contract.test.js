'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const actor = fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakVerifiedTileActor.cpp'), 'utf8');
const generator = fs.readFileSync(path.join(root,
  'unreal/tools/create_preview_pbr.py'), 'utf8');

test('only one oriented triangle is emitted per visual surface face', () => {
  const match = actor.match(/void EmitTriangle\([\s\S]*?\n\}/);
  assert.ok(match, 'unified mesh emitter must exist');
  const indices = match[0].match(/Indices\.Append\(\{[^}]+\}\);/g) || [];
  assert.deepEqual(indices, ['Indices.Append({ Base, Base + 2, Base + 1 });']);
  assert.doesNotMatch(match[0], /Base\s*,\s*Base\s*\+\s*1\s*,\s*Base\s*\+\s*2/);
  assert.match(actor, /ECollisionEnabled::NoCollision/);
  assert.doesNotMatch(actor, /FHttpModule|WebSocket|SaveStringToFile/);
});

test('one material per surface; unmodified server-sourced OSM vertices', () => {
  assert.match(actor, /RenderSection\(VisualMesh,\s*0,\s*TerrainVertices,\s*TerrainIndices,/);
  assert.match(actor, /RenderSection\(VisualMesh,\s*1,\s*RoadVertices,\s*RoadIndices,/);
  assert.match(actor, /\/Game\/Materials\/M_Terrain\.M_Terrain/);
  assert.match(actor, /\/Game\/Materials\/M_Asphalt\.M_Asphalt/);
  assert.match(actor, /LoadObject<UMaterialInterface>/);
  assert.match(actor, /Point\.X \/ 400\.0, Point\.Y \/ 400\.0/);
  assert.match(actor, /Height \* MetersToCentimeters/);
});

test('editor material authoring has color, roughness, metallic and specular', () => {
  assert.match(generator, /MATERIALS\s*=\s*\(/);
  assert.match(generator, /\("M_Terrain"/);
  assert.match(generator, /\("M_Asphalt"/);
  for (const prop of ['MP_BASE_COLOR','MP_ROUGHNESS','MP_METALLIC','MP_SPECULAR']) {
    assert.ok(generator.includes(prop), 'missing physically based input '+prop);
  }
  assert.match(generator, /"two_sided", False/);
  assert.match(generator, /does_asset_exist/);
  assert.match(generator, /raise FileExistsError/);
  assert.match(generator, /recompile_material\(mat\)/);
  assert.match(generator, /save_loaded_asset\(mat\)/);
});

test('material worktree remains independent of live game authoritative state', () => {
  const policy = JSON.parse(fs.readFileSync(path.join(root, 'unreal/engine-policy.json')));
  assert.equal(policy.liveGameRenderer, 'Three.js');
  assert.equal(policy.allowReplacingWebClientWithoutParity, false);
  assert.equal(policy.unrealProductionReady, false);
});

test('real Unreal 5.9 PBR .uasset materials are saved for both mesh sections', () => {
  const materials = path.join(root,'unreal/DyrakRacingUE/Content/Materials');
  for (const name of ['M_Terrain','M_Asphalt']) {
    const bytes=fs.readFileSync(path.join(materials,name+'.uasset'));
    assert.ok(bytes.length>1000,'expected native Unreal material '+name);
    assert.equal(bytes.readUInt32LE(0),0x9E2A83C1,'Unreal package magic '+name);
  }
});

test('pinned CC BY 4.0 CarConcept LOD imported as native Unreal assets', () => {
  const bundle = path.join(root,'unreal/DyrakRacingUE/Content/Vehicles/CarConcept');
  const assetDir = path.join(bundle,'CarConcept_LOD1');
  const count = folder => fs.readdirSync(path.join(assetDir,folder))
    .filter(x=>x.endsWith('.uasset')).length;
  assert.equal(count('StaticMeshes'),97);
  assert.equal(count('Materials'),29);
  assert.equal(count('Textures'),14);
  const attribution=fs.readFileSync(path.join(bundle,'ATTRIBUTION.txt'),'utf8');
  assert.match(attribution,/CC BY 4\.0/);
  assert.match(attribution,/Eric Chadwick/);
  assert.match(attribution,/Darmstadt Graphics Group/);
  const m=JSON.parse(fs.readFileSync(path.join(root,'public/assets/cars/carconcept-manifest.json'),'utf8'));
  assert.equal(m.license,'CC-BY-4.0');
  assert.match(attribution,new RegExp(m.lod.sha256));
});

test('real QA screenshot was captured from Unreal PIE and stored in source evidence', () => {
  const png=fs.readFileSync(path.join(root,'docs/evidence/unreal-stage2-pbr-qa.png'));
  assert.ok(png.length>100000 && png.length<1500000);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),1013);
  assert.equal(png.readUInt32BE(20),550);
});
