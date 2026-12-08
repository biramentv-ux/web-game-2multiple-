'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const proj = path.join(root, 'unreal/DyrakRacingUE');
const tilePath = path.join(proj, 'Content/OSM/sofia_verified_center_tile.json');

test('Unreal target is an isolated native C++ preview, not production Web UI', () => {
  const project = JSON.parse(fs.readFileSync(path.join(proj, 'DyrakRacingUE.uproject'),'utf8'));
  assert.equal(project.EngineAssociation,'5.9');
  assert.equal(project.Modules[0].Name,'DyrakRacingUE');
  assert.equal(project.Plugins[0].Name,'ProceduralMeshComponent');
  const cfg = fs.readFileSync(path.join(proj, 'Config/DefaultEngine.ini'),'utf8');
  assert.match(cfg,/r.DynamicGlobalIlluminationMethod=1/);
  assert.match(cfg,/r.ReflectionMethod=1/);
  assert.match(cfg,/r.Nanite.ProjectEnabled=True/);
});

test('exported native visual tile matches original QA-approved authoritative tile', () => {
  const output = JSON.parse(fs.readFileSync(tilePath,'utf8'));
  const worldApi = require('../src/osm/sofia_world');
  const world = worldApi.currentWorld();
  const spawn = world.spawnPoints[0];
  const cell = worldApi.tileAround(spawn.x,spawn.z,0,world)[0];
  const original = worldApi.tilePayload(cell,world);
  assert.equal(output.purpose, 'read-only-visual-QA-NOT-authoritative');
  assert.equal(output.realOsm,true);
  assert.equal(output.city,'Sofia');
  assert.equal(output.cell,cell);
  assert.deepEqual(output.edges, original.edges);
  assert.deepEqual(output.terrain, original.terrain);
  assert.deepEqual(output.origin, original.origin);
  assert.equal(output.provenance.license,'ODbL-1.0');
  assert.equal(output.provenance.auditedGraphSha256,world.audit.graphSha256);
  assert.equal(output.provenance.roadSourceSha256,world.graph.source.sourceSha256);
  assert.ok(output.edges.every(e => Array.isArray(e) && e.length>=8));
});

test('native QA actor cannot write game inputs, enable physics or open network sockets', () => {
  const src = fs.readFileSync(path.join(proj,'Source/DyrakRacingUE/DyrakVerifiedTileActor.cpp'),'utf8');
  assert.match(src,/ECollisionEnabled::NoCollision/);
  assert.match(src,/OnConstruction/);
  assert.match(src,/sofia_verified_center_tile.json/);
  assert.doesNotMatch(src,/WebSocket|HttpClient|FHttpModule|GetPlayerInput|SetActorEnableCollision\(true/);
  assert.doesNotMatch(src,/SaveFile|SaveStringToFile|FFileHelper::Save/);
});

test('Unreal pilot does not modify existing Three.js/PlayCanvas game sources', () => {
  const policy = JSON.parse(fs.readFileSync(path.join(root,'unreal/engine-policy.json'),'utf8'));
  assert.equal(policy.primaryDevelopmentEngine,'Unreal Engine 5.9 Preview 2');
  assert.equal(policy.liveGameRenderer,'Three.js');
  assert.equal(policy.unrealProductionReady,false);
  assert.equal(policy.allowReplacingWebClientWithoutParity,false);
});

test('Unreal editor importer requires the original license and exact CarConcept LOD SHA', () => {
  const crypto = require('node:crypto');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/cars/carconcept-manifest.json'),'utf8'));
  const asset = fs.readFileSync(path.join(root,'public/assets/cars/CarConcept_LOD1.glb'));
  assert.equal(crypto.createHash('sha256').update(asset).digest('hex'),manifest.lod.sha256);
  assert.equal(asset.length,manifest.lod.bytes);
  const importer = fs.readFileSync(path.join(root,'unreal/tools/import_carconcept_unreal.py'),'utf8');
  assert.match(importer,/manifest.get\("lod"/);
  assert.match(importer,/hashlib.sha256/);
  assert.match(importer,/CC-BY-4.0/);
  assert.match(importer,/replace_existing", False/);
});
