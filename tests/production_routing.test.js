'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {once}=require('node:events');
const raw=fs.readFileSync(require('node:path').join(__dirname,'..','public','runtime.js'),'utf8');
let moduleN=0;
async function loadClient(host,{configured=''}={}){
  global.window={DYRAK_SERVER_ORIGIN:configured};
  global.location={hostname:host,origin:'https://'+host};
  const source=raw+'\n// test case '+(++moduleN);
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('Vercel Dyrak Racing site connects HTTP/WSS to same Render multiplayer backend',async()=>{
  for(const host of ['web-game-2multiple.vercel.app',
    'web-game-2multiple-msxq3d9ee-biramentv-uxs-projects.vercel.app']){
    const client=await loadClient(host);
    assert.equal(client.apiUrl('/api/maps'),'https://dyrak-racing-multiplayer.onrender.com/api/maps');
    assert.equal(client.wsUrl('/ws'),'wss://dyrak-racing-multiplayer.onrender.com/ws');
    assert.match(client.shareUrl('123456'),/^https:\/\/dyrak-racing-multiplayer\.onrender\.com\/\?room=123456$/);
  }
  const render=await loadClient('dyrak-racing-multiplayer.onrender.com');
  assert.equal(render.wsUrl('/ws'),'wss://dyrak-racing-multiplayer.onrender.com/ws');
  const unrelated=await loadClient('unrelated-project.vercel.app');
  assert.equal(unrelated.wsUrl('/ws'),'wss://unrelated-project.vercel.app/ws');
  const native=await loadClient('localhost',{configured:'https://dyrak-racing-multiplayer.onrender.com'});
  assert.equal(native.wsUrl('/ws'),'wss://dyrak-racing-multiplayer.onrender.com/ws');
});
test('read-only HTTP CORS accepts only Dyrak project preview and known native origins',async()=>{
  const {server,wss}=require('../server');
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  try{
    for(const origin of ['https://web-game-2multiple.vercel.app',
      'https://web-game-2multiple-msxq3d9ee-biramentv-uxs-projects.vercel.app',
      'capacitor://localhost']){
      const response=await fetch(base+'/api/maps',{headers:{Origin:origin}});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('access-control-allow-origin'),origin);
    }
    for(const origin of ['https://unrelated-project.vercel.app',
      'https://evil-web-game-2multiple.vercel.app','http://web-game-2multiple.vercel.app']){
      const response=await fetch(base+'/api/maps',{headers:{Origin:origin}});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('access-control-allow-origin'),null);
    }
  }finally{
    await new Promise(resolve=>wss.close(resolve));
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.();});
  }
});
