'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const load = () => import(pathToFileURL(path.resolve(__dirname, '../scripts/opengame_publish.mjs')));

test('auto-publication only permits explicitly selected visual files and Markdown docs', async () => {
  const {isAutoPublishable} = await load();
  for (const name of [
    'public/sofia_lighting.js', 'public/graphics5_weather.js', 'public/postfx.js',
    'public/road_microdetail.js', 'public/assets/textures/road.webp',
    'docs/OPENGAME_CODING_AGENT_BG.md'
  ]) assert.equal(isAutoPublishable(name), true, name);
  for (const name of [
    'public/game.js', 'public/runtime.js', 'public/sofia_radar.js',
    'public/drive2_network.js', 'public/city_world.js',
    'public/index.html', 'public/vendor/three.js',
    'public/new_fx.js', '.github/workflows/ci.yml',
    'scripts/opengame_agent.mjs', 'tests/opengame_agent.test.js',
    'src/vehicle_engine.js', 'docs/../../.github/workflows/ci.yml',
    'public/assets/textures/../game.js', 'docs/index.html'
  ]) assert.equal(isAutoPublishable(name), false, name);
});

test('existing OpenGame runner still requires explicit publication opt-in', async () => {
  const {buildPrompt} = await import(pathToFileURL(path.resolve(__dirname,'../scripts/opengame_agent.mjs')));
  const prompt = buildPrompt('Improve night scene');
  assert.match(prompt, /Never edit server.js/);
  assert.match(prompt, /OSM\/GPS coordinates/);
});
