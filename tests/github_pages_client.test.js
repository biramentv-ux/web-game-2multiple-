'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {once}=require('node:events');
const WebSocket=require('ws');
const root=path.join(__dirname,'..');

async function loadRuntime(url,backend){
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 try{
  globalThis.location=new URL(url);
  globalThis.window=backend?{DYRAK_SERVER_ORIGIN:backend}:{};
  const source=await fs.readFile(path.join(root,'public','runtime.js'),'utf8');
  return await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+
    '#'+Math.random().toString(16).slice(2));
 }finally{
  globalThis.location=oldLocation;globalThis.window=oldWindow;
 }
}
test('real Pages origin uses Render WSS/HTTPS, QR stays on Pages, no arbitrary backend query',async()=>{
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 try{
  globalThis.location=new URL('https://biramentv-ux.github.io/web-game-2multiple-/?room=123456&backend=https://evil.invalid');
  globalThis.window={};
  const text=await fs.readFile(path.join(root,'public','runtime.js'),'utf8');
  const rt=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
  assert.equal(rt.isGitHubPages,true);
  assert.equal(rt.apiUrl('/api/maps'),'https://dyrak-racing-multiplayer.onrender.com/api/maps');
  assert.equal(rt.wsUrl('/ws'),'wss://dyrak-racing-multiplayer.onrender.com/ws');
  assert.equal(rt.shareUrl('000123'),'https://biramentv-ux.github.io/web-game-2multiple-/?room=000123');
  assert.equal(rt.roomQrUrl('000123'),
    'https://dyrak-racing-multiplayer.onrender.com/api/qr?room=000123&frontend=github-pages');
 }finally{globalThis.location=oldLocation;globalThis.window=oldWindow;}
});
test('Pages host validation is exact; preview on unrelated gh.io or subpath cannot steal Render transport',async()=>{
 const rt=await loadRuntime('https://evil.github.io/web-game-2multiple-/?room=123456');
 assert.equal(rt.isGitHubPages,false);
 assert.equal(rt.apiUrl('/api/maps'),'https://evil.github.io/api/maps');
 assert.equal(rt.roomQrUrl('123456'),'https://evil.github.io/api/qr?room=123456');
 const rt2=await loadRuntime('https://biramentv-ux.github.io/some-other-project/');
 assert.equal(rt2.isGitHubPages,false);
 assert.equal(rt2.wsUrl(),'wss://biramentv-ux.github.io/ws');
});
test('Pages export rebases JS imports, HTML links, PWA shell, source-pinned GLB and vendors',async()=>{
 const {buildPages,PAGES_BASE}=await import('../scripts/build_github_pages.mjs');
 const out=path.join(root,'dist','github-pages-test');
 try{
  await buildPages({output:out});
  const html=await fs.readFile(path.join(out,'index.html'),'utf8');
  assert.match(html,/src="\/web-game-2multiple-\/game\.js\?v=/);
  assert.match(html,/href="\/web-game-2multiple-\/styles\.css\?v=/);
  assert.match(html,/"three":"\/web-game-2multiple-\/vendor\/three\.module\.js"/);
  assert.doesNotMatch(html,/href="\/(?:web-game-2multiple-\/)?gta-collection\.html"/);
  assert.match(html,/id="district-choice"/);
  const cityFeatures=await fs.readFile(path.join(out,'city_osm_features.js'),'utf8');
  assert.match(cityFeatures,/from '\/web-game-2multiple-\/vendor\/three\.module\.js'/);
  assert.doesNotMatch(cityFeatures,/from '\/vendor\/three\.module\.js'/);
  const game=await fs.readFile(path.join(out,'game.js'),'utf8');
  assert.match(game,/from '\/web-game-2multiple-\/runtime\.js'/);
  assert.match(game,/register\('\/web-game-2multiple-\/sw\.js'\)/);
  assert.doesNotMatch(game,/from '\/vendor\/three\.module\.js'/);
  const fx=await fs.readFile(path.join(out,'postfx.js'),'utf8');
  assert.match(fx,/import\('\/web-game-2multiple-\/vendor\/postprocessing\.module\.js'\)/);
  assert.match(fx,/FXAAEffect/);
  const sky=await fs.readFile(path.join(out,'celestial_sky.js'),'utf8');
  const skyApi=await fs.readFile(path.join(out,'atmosphere.js'),'utf8');
  const roadMicro=await fs.readFile(path.join(out,'road_microdetail.js'),'utf8');
  const roadPbr=await fs.readFile(path.join(out,'sofia_materials.js'),'utf8');
  assert.match(sky,/from '\/web-game-2multiple-\/vendor\/three\.module\.js'/);
  assert.match(skyApi,/from '\/web-game-2multiple-\/celestial_sky\.js'/);
  assert.match(roadMicro,/from '\/web-game-2multiple-\/vendor\/three\.module\.js'/);
  assert.match(roadPbr,/from '\/web-game-2multiple-\/road_microdetail\.js'/);
  const sw=await fs.readFile(path.join(out,'sw.js'),'utf8');
  assert.match(sw,/\/web-game-2multiple-\/vendor\/three\.module\.js/);
  assert.doesNotMatch(sw,/gta-collection|gta-arcade-engine/);
  await assert.rejects(fs.stat(path.join(out,'gta-collection.html')),{code:'ENOENT'});
  const pwa=JSON.parse(await fs.readFile(path.join(out,'manifest.webmanifest'),'utf8'));
  assert.equal(pwa.scope,PAGES_BASE);assert.equal(pwa.start_url,PAGES_BASE);
  assert.equal(pwa.id,PAGES_BASE);
  assert.equal(pwa.icons[0].src,PAGES_BASE+'icon.svg');
  const garage=JSON.parse(await fs.readFile(path.join(out,'assets','garage','manifest.json'),'utf8'));
  for(const id of ['street-fox','iron-v8','aero-r']){
   assert.equal(garage.vehicles[id].src,'assets/garage/'+id+'.svg');
   const art=await fs.readFile(path.join(out,'assets','garage',id+'.svg'),'utf8');
   assert.match(art,/^<svg /);
  }
  assert.match(await fs.readFile(path.join(out,'career.js'),'utf8'),
    /from '\/web-game-2multiple-\/garage_art\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_art.js'),'utf8'),
    /assets\/garage\/manifest\.json/);
  const optimized=JSON.parse(await fs.readFile(
   path.join(out,'assets','vehicles3d-meshopt','manifest.json'),'utf8'));
  assert.equal(optimized.assets.length,6);
  assert.equal(optimized.productionDefault,false);
  for(const entry of optimized.assets)
   assert.equal((await fs.stat(path.join(out,entry.src))).size,entry.bytes);
  const optional=await fs.readFile(path.join(out,'graphics4_meshopt.js'),'utf8');
  assert.match(optional,/import\('\/web-game-2multiple-\/vendor\/addons\/libs\/meshopt_decoder\.module\.js'\)/);
  assert.match(optional,/loadOptionalMeshoptCar/);
  const decoder=await fs.readFile(path.join(out,'vendor','addons','libs','meshopt_decoder.module.js'),'utf8');
  assert.match(decoder,/MeshoptDecoder/);
  const rendererStages=await fs.readFile(path.join(out,'game.js'),'utf8');
  assert.match(rendererStages,/from '\/web-game-2multiple-\/graphics4_policy\.js'/);
  assert.match(rendererStages,/from '\/web-game-2multiple-\/graphics5_cars\.js'/);
  assert.match(rendererStages,/from '\/web-game-2multiple-\/graphics5_weather\.js'/);
  const native3d=JSON.parse(await fs.readFile(path.join(out,'assets','vehicles3d','manifest.json'),'utf8'));
  for(const id of ['street-fox','iron-v8','aero-r'])for(const lod of ['low','high','ultra']){
   const entry=native3d.vehicles[id].lods[lod];
   assert.equal(entry.src,'assets/vehicles3d/'+id+'-'+lod+'.glb');
   assert.equal((await fs.stat(path.join(out,'assets','vehicles3d',id+'-'+lod+'.glb'))).size,entry.bytes);
  }
  assert.match(await fs.readFile(path.join(out,'game.js'),'utf8'),
    /from '\/web-game-2multiple-\/garage_3d_preview\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_3d.js'),'utf8'),
    /'assets\/vehicles3d\/manifest\.json'/);
  assert.match(await fs.readFile(path.join(out,'garage_3d_preview.js'),'utf8'),
    /from '\/web-game-2multiple-\/garage_3d\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_3d_preview.js'),'utf8'),
    /from '\/web-game-2multiple-\/garage_reflections\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_3d_preview.js'),'utf8'),
    /import\('\/web-game-2multiple-\/vortex_gt\.js'\)/);
  assert.match(await fs.readFile(path.join(out,'vortex_gt.js'),'utf8'),
    /from '\/web-game-2multiple-\/vendor\/three\.module\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_3d_preview.js'),'utf8'),
    /import\('\/web-game-2multiple-\/obsidian_rs\.js'\)/);
  assert.match(await fs.readFile(path.join(out,'polyfork.js'),'utf8'),
    /import\('\/web-game-2multiple-\/obsidian_rs\.js'\)/);
  assert.match(await fs.readFile(path.join(out,'obsidian_rs.js'),'utf8'),
    /from '\/web-game-2multiple-\/vendor\/three\.module\.js'/);
  assert.match(await fs.readFile(path.join(out,'garage_reflections.js'),'utf8'),
    /SpotLight/);
  assert.match(await fs.readFile(path.join(out,'garage_reflections.js'),'utf8'),
    /setMode\(/);
  assert.match(await fs.readFile(path.join(out,'garage_3d_preview.js'),'utf8'),
    /id="garage-light-mode"|nightButton/);
  assert.match(await fs.readFile(path.join(out,'index.html'),'utf8'),
    /id="garage-light-mode"/);
  assert.match(await fs.readFile(path.join(out,'game.js'),'utf8'),
    /from '\/web-game-2multiple-\/vehicle_city_reflections\.js'/);
  assert.match(await fs.readFile(path.join(out,'game.js'),'utf8'),
    /from '\/web-game-2multiple-\/drive2_replay\.js'/);
  assert.match(await fs.readFile(path.join(out,'drive2_replay.js'),'utf8'),
    /createLocalInputReplayer/);
  assert.match(await fs.readFile(path.join(out,'vehicle_city_reflections.js'),'utf8'),
    /sofia-live-osm/);
  assert.match(sw,/\/web-game-2multiple-\/garage_reflections\.js/);
  assert.match(sw,/\/web-game-2multiple-\/vehicle_city_reflections\.js/);
  assert.match(sw,/\/web-game-2multiple-\/celestial_sky\.js/);
  assert.match(sw,/\/web-game-2multiple-\/road_microdetail\.js/);
  const concept=JSON.parse(await fs.readFile(path.join(out,'assets','cars','carconcept-manifest.json'),'utf8'));
  assert.equal(concept.path,PAGES_BASE+'assets/cars/CarConcept.glb');
  assert.equal(concept.sha256,'c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b');
  assert.equal((await fs.stat(path.join(out,'assets','cars','CarConcept.glb'))).size,11778688);
  assert.match(await fs.readFile(path.join(out,'khronos_car.js'),'utf8'),
    /manifest\.path!==PROJECT_BASE\+'assets\/cars\/CarConcept\.glb'/);
  for(const name of ['three.module.js','three.core.js','postprocessing.module.js','three-mesh-bvh.module.js'])
   assert.ok((await fs.stat(path.join(out,'vendor',name))).size>1000,name);
  assert.ok((await fs.stat(path.join(out,'vendor','addons','loaders','GLTFLoader.js'))).size>1000);
  assert.ok((await fs.stat(path.join(out,'.nojekyll'))).isFile());
  const back=await fs.readFile(path.join(root,'public','index.html'),'utf8');
  assert.match(back,/src="\/game\.js\?v=/,'original Render/native frontend unchanged');
 }finally{await fs.rm(out,{recursive:true,force:true});}
});
test('backend CORS allows exact Pages origin and QR encodes stable frontend, never arbitrary destination',async()=>{
 const {server,wss}=require('../server');
 const QRCode=require('qrcode');
 const oldQR=QRCode.toString;
 const origin='https://biramentv-ux.github.io';
 const banned='https://evil.github.io';
 let encoded=null;
 const clients=[];
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 function welcome(ws){
  return new Promise((ok,fail)=>{
   const timer=setTimeout(()=>fail(Error('WebSocket welcome timeout')),8000);
   const onMsg=raw=>{let msg;try{msg=JSON.parse(raw.toString());}catch{return;}
    if(msg.type==='welcome'){clearTimeout(timer);ws.off('message',onMsg);ok(msg);}
   };
   ws.on('message',onMsg);
  });
 }
 try{
  const http=await fetch(base+'/api/maps',{headers:{Origin:origin}});
  assert.equal(http.status,200);
  assert.equal(http.headers.get('access-control-allow-origin'),origin);
  const blocked=await fetch(base+'/api/maps',{headers:{Origin:banned}});
  assert.equal(blocked.headers.get('access-control-allow-origin'),null);
  const preflight=await fetch(base+'/api/maps',{method:'OPTIONS',headers:{Origin:origin}});
  assert.equal(preflight.status,204);
  const denied=await fetch(base+'/api/maps',{method:'OPTIONS',headers:{Origin:banned}});
  assert.equal(denied.status,403);
  const ws=new WebSocket(base.replace('http:','ws:')+'/ws',{headers:{Origin:origin}});
  clients.push(ws);
  await once(ws,'open');
  const ready=welcome(ws);
  ws.send(JSON.stringify({type:'create',mapId:'neon-harbor',mode:'explore',maxPlayers:2,name:'Pages QA'}));
  const packet=await ready;assert.match(packet.code,/^\d{6}$/);
  QRCode.toString=async target=>{encoded=target;return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';};
  const qr=await fetch(base+'/api/qr?room='+packet.code+'&frontend=github-pages&target=https://evil.invalid',{
   headers:{Origin:origin}
  });
  assert.equal(qr.status,200);
  assert.equal(qr.headers.get('access-control-allow-origin'),origin);
  assert.equal(encoded,'https://biramentv-ux.github.io/web-game-2multiple-/?room='+packet.code);
 }finally{
  QRCode.toString=oldQR;
  for(const ws of clients)if(ws.readyState===WebSocket.OPEN)ws.terminate();
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
 }
});
