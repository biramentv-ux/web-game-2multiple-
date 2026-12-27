const test=require('node:test');const assert=require('node:assert/strict');
test('Cloudflare static assets and same-origin Render tunnel are bounded',async()=>{
 const {default:worker}=await import('../deploy/cloudflare-worker.mjs');const original=global.fetch;const requests=[];
 const fakeResponse=new Response('upstream',{status:200});const env={ASSETS:{fetch:async r=>{requests.push(['asset',new URL(r.url).pathname]);return new Response('asset')}}};
 try{global.fetch=async (r,opts)=>{requests.push(['upstream',r.url,r.method,r.headers.get('authorization'),r.headers.get('cookie'),r.headers.get('upgrade'),opts.redirect]);return fakeResponse};
 const api=await worker.fetch(new Request('https://racing.example/api/maps?x=1',{headers:{authorization:'Bearer test',cookie:'fake=1'}}),env);assert.equal(api,fakeResponse);assert.deepEqual(requests.pop(),['upstream','https://dyrak-racing-multiplayer.onrender.com/api/maps?x=1','GET',null,null,null,'manual']);
 const ws=await worker.fetch(new Request('https://racing.example/ws',{headers:{Upgrade:'websocket'}}),env);assert.equal(ws,fakeResponse);assert.equal(requests.pop()[5],'websocket');
 assert.equal((await worker.fetch(new Request('https://racing.example/ws'),env)).status,426);assert.equal((await worker.fetch(new Request('https://racing.example/api/maps',{method:'POST'}),env)).status,405);assert.equal((await worker.fetch(new Request('https://racing.example/api/unlisted'),env)).status,404);assert.equal(requests.length,0);
 await worker.fetch(new Request('https://racing.example/?room=123456'),env);assert.deepEqual(requests.pop(),['asset','/index.html']);await worker.fetch(new Request('https://racing.example/immersive3d.html'),env);assert.deepEqual(requests.pop(),['asset','/immersive3d.html']);
 }finally{global.fetch=original;}
});
