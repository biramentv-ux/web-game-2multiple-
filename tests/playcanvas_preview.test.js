'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFile(path.join(root, file), 'utf8');

test('PlayCanvas preview is isolated and does not alter authoritative gameplay', async () => {
  const app = await read('public/playcanvas_preview_app.mjs');
  const html = await read('public/playcanvas_preview.html');
  assert.match(app, /from 'playcanvas'/);
  assert.match(app, /DEVICETYPE_WEBGPU/);
  assert.match(app, /'render'/);
  assert.match(app, /QUALITY = Object.freeze/);
  assert.match(app, /device\.maxPixelRatio/);
  assert.doesNotMatch(app, /new WebSocket|fetch\(|\/api\/|\/ws|geolocation|navigator\.geolocation/i);
  assert.doesNotMatch(app, /\b(import|require)\b[^\n]*\b(race|physics|collisions|network|osm_world|keyboard_controls|touch_controls)\b/);
  assert.match(html, /Синтетична сцена|синтетична сцена/);
  assert.match(html, /id="pc-quality"/);
  assert.match(html, /id="pc-motion"/);
  assert.match(html, /id="pc-status"/);
  assert.match(html, /\.\/vendor\/playcanvas-preview\.js/);
  assert.match(html, /href="\.\/"/);
  assert.match(await read('public/index.html'), /href="\/playcanvas_preview\.html"/);
});

test('Engine version is pinned and PlayCanvas preview bundle is created reproducibly', async () => {
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(pkg.dependencies.playcanvas, '2.24.3');
  assert.match(pkg.scripts.postinstall, /build_playcanvas_preview\.mjs/);
  const bundle = await fs.stat(path.join(root, 'public/vendor/playcanvas-preview.js'));
  assert.ok(bundle.size > 20000, 'expected a locally built graphics engine, not a CDN stub');
  const html = await read('public/playcanvas_preview.html');
  assert.doesNotMatch(html, /cdn\.|maps\.googleapis\.com/);
});

test('PlayCanvas preview is in Pages artifact under scoped relative paths', async () => {
  const { buildPages, PAGES_BASE } = await import('../scripts/build_github_pages.mjs');
  const output = path.join(root, 'dist', 'playcanvas-pages-test');
  try {
    await buildPages({ output });
    const html = await fs.readFile(path.join(output, 'playcanvas_preview.html'), 'utf8');
    assert.match(html, /src="\.\/vendor\/playcanvas-preview\.js"/);
    assert.ok(html.includes('href="./"'));
    const index = await fs.readFile(path.join(output, 'index.html'), 'utf8');
    assert.match(index, new RegExp('href="' + PAGES_BASE + 'playcanvas_preview\\.html"'));
    const outputBundle = await fs.stat(path.join(output, 'vendor/playcanvas-preview.js'));
    assert.ok(outputBundle.size > 20000);
    const license = await fs.readFile(path.join(output, 'vendor/PLAYCANVAS_LICENSE.txt'), 'utf8');
    assert.match(license, /Copyright \(c\) 2011-2026 PlayCanvas Ltd/);
    assert.equal(PAGES_BASE, '/web-game-2multiple-/');
  } finally { await fs.rm(output, { recursive: true, force: true }); }
});
