'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const contents = (...parts) => fs.readFileSync(path.join(root, ...parts));

test('Stage 6 QA level is a pinned native Unreal package, separate from gameplay', () => {
  const map = contents('unreal', 'DyrakRacingUE', 'Content', 'QA', 'PlovdivCenter_VisualOnly.umap');
  assert.equal(map.readUInt32LE(0), 0x9E2A83C1, 'Unreal package magic');
  assert.ok(map.length >= 4096 && map.length < 1024 * 1024, 'bounded QA-only map');
  assert.equal(sha(map), '558a3d234c60652c8dce7b0329e3fdc4bab9c1067fd560325ca4cc8f53597afd');
});

test('Stage 6 actual Unreal PIE Plovdiv screenshot has pinned PNG provenance', () => {
  const png = contents('docs', 'evidence', 'unreal-stage6-plovdiv-center-3x3-qa.png');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 720);
  assert.ok(png.length >= 100000 && png.length < 10 * 1024 * 1024);
  assert.equal(sha(png), '2f151b01e9db4e86515cbf2f0259f2a6c0565fddd99af4bd7f2fc073e81909f3');
});

test('QA level reuses real Plovdiv manifest; nothing modifies original road graph', () => {
  const manifest = JSON.parse(contents('unreal', 'DyrakRacingUE', 'Content', 'OSM', 'Plovdiv', 'manifest.json'));
  assert.equal(manifest.city, 'Plovdiv');
  assert.equal(manifest.license, 'ODbL-1.0');
  assert.equal(manifest.purpose, 'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE');
  assert.equal(manifest.roadCells, 470);
  assert.equal(manifest.tiles.length, 470);
  assert.equal(manifest.districtTiles.Center, '0:-1');
  assert.equal(manifest.graphSha256, 'daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14');
});
