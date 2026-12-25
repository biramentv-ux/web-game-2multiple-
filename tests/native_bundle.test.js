'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
test('Capacitor wraps first-party local HTML, not a remote server.url production bypass',()=>{
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'capacitor.config.json'),'utf8'));
  assert.equal(cfg.webDir,'mobile/www');
  assert.ok(!cfg.server?.url);
  const html=fs.readFileSync(path.join(root,'mobile','www','index.html'),'utf8');
  assert.doesNotMatch(html,/gta-collection|gta-arcade-engine/);
  for(const file of ['gta-collection.html','gta-collection.css','gta-collection.mjs','gta-arcade-engine.mjs'])
    assert.equal(fs.existsSync(path.join(root,'mobile','www',file)),false,file);
  assert.match(html,/window\.DYRAK_NATIVE_BUILD=true/);
  assert.match(html,/window\.DYRAK_SERVER_ORIGIN="https:\/\/dyrak-racing-multiplayer\.onrender\.com"/);
  assert.match(html,/src="\/game\.js(?:\?v=[^"]+)?"/);
  for(const addon of ['loaders/GLTFLoader.js','utils/BufferGeometryUtils.js']){
    const file=path.join(root,'mobile','www','vendor','addons',addon);
    assert.ok(fs.statSync(file).size>500,'missing glTF addon '+addon);
  }
  const post=fs.statSync(path.join(root,'mobile','www','vendor','postprocessing.module.js'));
  assert.ok(post.size>5000,'bundled native postprocessing module missing');
  const concept=fs.statSync(path.join(root,'mobile','www','assets','cars','CarConcept.glb'));
  assert.equal(concept.size,11778688,'verified CarConcept GLB not shipped in optional native garage');
  assert.ok(fs.existsSync(path.join(root,'mobile','www','assets','cars','carconcept-manifest.json')));
  const bvh=fs.statSync(path.join(root,'mobile','www','vendor','three-mesh-bvh.module.js'));
  assert.ok(bvh.size>1000,'bundled native raycaster module missing');
  for(const renderer of ['three.module.js','three.core.js']){
    const three=fs.statSync(path.join(root,'mobile','www','vendor',renderer));
    assert.ok(three.size>100000,renderer);
  }
  for(const file of ['career.js','polyfork.js','runtime.js','game.js','mobile.js','audio.js','settings.js']){
    assert.ok(fs.statSync(path.join(root,'mobile','www',file)).size>100,file);
  }
});
test('PWA only caches the network-first shell, never secrets or multiplayer API snapshots',()=>{
  const worker=fs.readFileSync(path.join(root,'public','sw.js'),'utf8');
  assert.match(worker,/cache\.addAll\(SHELL\)/);
  assert.match(worker,/three\.core\.js/);
  assert.match(worker,/startsWith\('\/api\/'\)/);
  assert.match(worker,/fetch\(req\)/);
  assert.doesNotMatch(worker,/sessionStorage|resumeToken|career_reward/);
});
