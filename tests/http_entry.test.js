'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { Server } = require('node:http');
const test = require('node:test');
const entry = require('../server');

test('default entry exports the same HTTP server used for browser bootstrap and local multiplayer', async () => {
  assert.ok(entry instanceof Server);
  assert.equal(entry.server, entry);
  assert.equal(entry.listening, false, 'import must not bind a fixed port');
  entry.listen(0, '127.0.0.1');
  await once(entry, 'listening');
  const origin = 'http://127.0.0.1:' + entry.address().port;
  try {
    const home = await fetch(origin + '/');
    assert.equal(home.status, 200);
    const homeHtml=await home.text();
    assert.doesNotMatch(homeHtml,/gta-collection|gta-arcade-engine/);
    for (const resource of ['gta-collection.html','gta-collection.css','gta-collection.mjs','gta-arcade-engine.mjs']) {
      assert.equal((await fetch(origin+'/'+resource)).status,404,resource);
    }
    assert.match(homeHtml, /src="\/game\.js(?:\?v=[^"]+)?"/);
    const health = await fetch(origin + '/api/health');
    assert.equal(health.status, 200);
    const state=await health.json();
    assert.equal(state.ok,true);assert.equal(state.rooms,0);
    assert.equal(state.rapierAudit.enabled,false);
    assert.equal(state.rapierAudit.simulationChanged,false);
    const module = await fetch(origin + '/vendor/three.module.js');
    assert.equal(module.status, 200);
    assert.match(await module.text(), /from '\.\/three\.core\.js'/);
    const post=await fetch(origin + '/vendor/postprocessing.module.js');
    assert.equal(post.status,200);
    assert.match(post.headers.get('content-type'),/javascript/);
    assert.ok((await post.text()).length>5000);
    const bvh=await fetch(origin + '/vendor/three-mesh-bvh.module.js');
    assert.equal(bvh.status,200);
    assert.match(bvh.headers.get('content-type'),/javascript/);
    assert.ok((await bvh.text()).length>1000);
    const model=await fetch(origin + '/assets/cars/CarConcept.glb',{method:'HEAD'});
    assert.equal(model.status,200);
    assert.equal(model.headers.get('content-type'),'model/gltf-binary');
    assert.equal(Number(model.headers.get('content-length')),11778688);
    const source=await fetch(origin + '/assets/cars/carconcept-manifest.json');
    assert.equal(source.status,200);
    assert.equal((await source.json()).license,'CC-BY-4.0');
    const core = await fetch(origin + '/vendor/three.core.js');
    assert.equal(core.status, 200);
    assert.match(core.headers.get('content-type'), /javascript/);
    assert.match(await core.text(), /export \{/);
  } finally {
    await new Promise(resolve => entry.close(resolve));
  }
});
