'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {server,wss,rooms}=require('../server');
const {MAPS,worldForMap,spawnPosition}=require('../src/maps');
const {stepPlayer,makePlayer,safeInput,publicPlayer}=require('../src/race');

function packet(ws,type,filter=()=>true){
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{done();reject(Error(type+' Plovdiv timeout'));},14000);
  const listener=bytes=>{
   let msg;try{msg=JSON.parse(bytes.toString());}catch{return;}
   if(msg.type===type&&filter(msg)){done();resolve(msg);}
  };
  function done(){clearTimeout(timeout);ws.off('message',listener);}
  ws.on('message',listener);
 });
}
test('real Plovdiv OSM/DEM: 6DoF driving stays in Plovdiv coordinates with tire state',()=>{
 const map=MAPS['plovdiv-osm'];
 assert.ok(map?.realWorld,'City only exposed after independent imported data exists');
 const world=worldForMap(map.id),loaded=world.currentWorld();
 assert.equal(loaded.graph.city,'Plovdiv');
 assert.equal(loaded.graph.edges.length,61210);
 const tile=world.tilePayload(world.tileId(loaded.spawnPoints[0].x,loaded.spawnPoints[0].z));
 assert.equal(tile.type,'osm_tile');
 assert.equal(tile.city,'Plovdiv');
 assert.equal(tile.realOsm,true);
 assert.ok(tile.edges.length>0);
 const p=makePlayer('plovdiv-real','Plovdiv',0,'plovdiv-osm');
 const start=spawnPosition('plovdiv-osm',0);
 assert.ok(Math.hypot(start.x-p.x,start.z-p.z)<1);
 p.input=safeInput({throttle:.75,steer:.07});
 for(let i=0;i<60;i++)stepPlayer(p,1/60,map,{weather:'clear'});
 const state=publicPlayer(p);
 assert.equal(state.physics,'server-6dof-preview');
 assert.ok(Number.isFinite(state.x)&&Number.isFinite(state.z));
 assert.ok(Number.isFinite(state.y));
 assert.ok(Object.values(state.wheels).every(w=>w.temperatureC>=22&&w.wearPct>=0));
});
test('GitHub Pages CORS and real Plovdiv WS session / streamed tile',async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const sockets=[];
 try{
  const catalog=await fetch(base+'/api/maps',{headers:{Origin:'https://biramentv-ux.github.io'}});
  assert.equal(catalog.status,200);
  assert.equal(catalog.headers.get('access-control-allow-origin'),'https://biramentv-ux.github.io');
  const list=(await catalog.json()).maps;
  assert.ok(list.some(m=>m.id==='plovdiv-osm'));
  const resp=await fetch(base+'/api/osm/plovdiv');
  assert.equal(resp.status,200);
  const meta=await resp.json();
  assert.equal(meta.city,'Plovdiv');assert.equal(meta.roads,61210);

  const host=new WebSocket(base.replace('http:','ws:')+'/ws');sockets.push(host);
  await once(host,'open');
  const created=packet(host,'welcome');
  const manifest=packet(host,'osm_manifest',m=>m.city==='Plovdiv');
  const tile=packet(host,'osm_tile',m=>m.city==='Plovdiv');
  host.send(JSON.stringify({type:'create',name:'PLOVDIV-1',mapId:'plovdiv-osm',
   maxPlayers:2,mode:'explore'}));
  const welcome=await created;
  assert.match(welcome.code,/^\d{6}$/);
  assert.equal(rooms.get(welcome.code).mapId,'plovdiv-osm');
  assert.equal((await manifest).city,'Plovdiv');
  assert.equal((await tile).realOsm,true);

  const guest=new WebSocket(base.replace('http:','ws:')+'/ws');sockets.push(guest);
  await once(guest,'open');
  const joined=packet(guest,'welcome');
  guest.send(JSON.stringify({type:'join',code:welcome.code,name:'PLOVDIV-2'}));
  assert.equal((await joined).code,welcome.code);
  assert.equal(rooms.get(welcome.code).players.size,2);
  assert.equal(rooms.get(welcome.code).mapId,'plovdiv-osm');
 }finally{
  for(const ws of sockets)if(ws.readyState===WebSocket.OPEN)ws.terminate();
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
 }
});
