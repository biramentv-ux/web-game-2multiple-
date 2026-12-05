'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');

const load = () => import(pathToFileURL(path.resolve(__dirname, '../scripts/opengame_agent.mjs')));

test('agent allows only render/UI or documentation changes', async () => {
  const { isAllowedChange } = await load();
  for (const file of ['public/sofia_lighting.js', 'public/graphics5_weather.js',
    'public/new_fx.js', 'docs/OPENGAME_CODING_AGENT_BG.md']) {
    assert.equal(isAllowedChange(file), true, file);
  }
  for (const file of ['server.js', 'src/osm/physics6dof.js', 'data/osm/sofia/shards/manifest.json',
    'src/network.js', 'tests/graphics_compatibility_contract.test.js', 'scripts/import_osm_pbf.cjs',
    '.github/workflows/ci.yml', 'package.json', 'public/game.js', 'public/osm_world.js',
    'public/drive2_network.js', 'public/graphics4_policy.js', 'public/vendor/test.js',
    'public/../src/vehicle_engine.js', '../public/new_fx.js', '/tmp/agent.js', '.env']) {
    assert.equal(isAllowedChange(file), false, file);
  }
});

test('renames check both old and new paths, including spaces', async () => {
  const { parseGitStatus } = await load();
  const result = parseGitStatus(' M public/fx with space.js\0?? docs/new.md\0R  src/network.js\0public/fx.js\0');
  assert.deepEqual(result, ['public/fx with space.js', 'docs/new.md', 'src/network.js', 'public/fx.js']);
});

test('agent prompt encodes rendering-only invariants', async () => {
  const { buildPrompt, OPENGAME_SHA } = await load();
  const prompt = buildPrompt('Add procedural fog');
  assert.match(prompt, /Low\/Medium\/High\/Ultra/);
  assert.match(prompt, /OSM\/GPS coordinates/);
  assert.match(prompt, /authoritative snapshots/);
  assert.match(prompt, /TASK: Add procedural fog/);
  assert.match(OPENGAME_SHA, /^[a-f0-9]{40}$/);
});

test('agent invokes a supported OpenGame approval mode', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../scripts/opengame_agent.mjs'), 'utf8');
  assert.match(source, /'--approval-mode', 'auto-edit'/);
  assert.doesNotMatch(source, /'--approval-mode', 'auto_edit'/);
});
