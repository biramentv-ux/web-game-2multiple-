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
  assert.match(html,/window\.DYRAK_NATIVE_BUILD=true/);
  assert.match(html,/window\.DYRAK_SERVER_ORIGIN="https:\/\/dyrak-racing-multiplayer\.onrender\.com"/);
  assert.match(html,/src="\/game\.js"/);
  for(const addon of ['loaders/GLTFLoader.js','utils/BufferGeometryUtils.js']){
    const file=path.join(root,'mobile','www','vendor','addons',addon);
    assert.ok(fs.statSync(file).size>500,'missing glTF addon '+addon);
  }
  const three=fs.statSync(path.join(root,'mobile','www','vendor','three.module.js'));
  assert.ok(three.size>100000);
  const core=fs.statSync(path.join(root,'mobile','www','vendor','three.core.js'));
  assert.ok(core.size>100000,'Three.js core must be bundled with module');
  for(const file of ['career.js','polyfork.js','plovdiv_world.js','runtime.js','game.js','mobile.js','audio.js','settings.js']){
    assert.ok(fs.statSync(path.join(root,'mobile','www',file)).size>100,file);
  }
});
test('PWA only caches the network-first shell, never secrets or multiplayer API snapshots',()=>{
  const worker=fs.readFileSync(path.join(root,'public','sw.js'),'utf8');
  assert.match(worker,/cache\.addAll\(SHELL\)/);
  assert.match(worker,/startsWith\('\/api\/'\)/);
  assert.match(worker,/fetch\(req\)/);
  assert.doesNotMatch(worker,/sessionStorage|resumeToken|career_reward/);
});
