'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {server,wss,rooms}=require('../server');
const {MAPS,nearestRoadPoint,worldForMap}=require('../src/maps');
async function listen(ws,type,fn=()=>true){
 return new Promise((resolve,reject)=>{
  const t=setTimeout(()=>{done();reject(Error(type+' timeout'));},14000);
  function received(bytes){
   let p;try{p=JSON.parse(bytes.toString());}catch{return;}
   if(p.type===type&&fn(p)){done();resolve(p);}
  }
  function done(){clearTimeout(t);ws.off('message',received);}
  ws.on('message',received);
 });
}
test('real WSS rooms honor verified Komatevo/Lozenets districts for both players, reset and config',async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port,sockets=[];
 try{
  const catalog=await fetch(base+'/api/maps',{headers:{Origin:'https://biramentv-ux.github.io'}});
  assert.equal(catalog.status,200);
  assert.equal(catalog.headers.get('access-control-allow-origin'),'https://biramentv-ux.github.io');
  const data=await catalog.json();
  assert.ok(data.maps.find(m=>m.id==='plovdiv-osm')?.districts.includes('Komatevo'));
  assert.ok(data.maps.find(m=>m.id==='sofia-osm')?.districts.includes('Lozenets'));
  const api=await fetch(base+'/api/osm/plovdiv');
  assert.equal(api.status,200);
  assert.ok((await api.json()).cityFeatures.signals>0);
  const host=new WebSocket(base.replace('http:','ws:')+'/ws');sockets.push(host);
  await once(host,'open');
  const created=listen(host,'welcome'),roomNotice=listen(host,'room',v=>v.districtId==='Komatevo');
  const tileNotice=listen(host,'osm_tile',v=>v.city==='Plovdiv'&&v.urbanFeatures);
  host.send(JSON.stringify({type:'create',mapId:'plovdiv-osm',mode:'explore',
   districtId:'Komatevo',name:'PLOVDIV-KOMATEVO',maxPlayers:2}));
  const welcome=await created,room=rooms.get(welcome.code);
  assert.match(welcome.code,/^\d{6}$/);
  assert.equal(room.districtId,'Komatevo');
  assert.equal((await roomNotice).districtId,'Komatevo');
  assert.ok((await tileNotice).urbanFeatures.signals?.length>=0);
  const anchor=worldForMap('plovdiv-osm').currentWorld().graph.nodes[
   worldForMap('plovdiv-osm').currentWorld().audit.districtAnchors.Komatevo.nodeId];
  const hostPos=room.players.get(room.hostId).car;
  assert.ok(nearestRoadPoint('plovdiv-osm',hostPos.x,hostPos.z).distance<.15);
  assert.ok(Math.hypot(anchor[0]-hostPos.x,anchor[1]-hostPos.z)<800);
  const guest=new WebSocket(base.replace('http:','ws:')+'/ws');sockets.push(guest);
  await once(guest,'open');
  const joined=listen(guest,'welcome');
  guest.send(JSON.stringify({type:'join',code:welcome.code,name:'KOMATEVO-GUEST'}));
  assert.equal((await joined).code,welcome.code);
  assert.equal(room.players.size,2);
  assert.ok([...room.players.values()].every(e=>e.car.districtId==='Komatevo'));
  const second=listen(host,'room',v=>v.districtId==='Lozenets');
  host.send(JSON.stringify({type:'configure',mapId:'sofia-osm',districtId:'Lozenets',
   mode:'explore',maxPlayers:2}));
  assert.equal((await second).districtId,'Lozenets');
  assert.equal(room.mapId,'sofia-osm');
  assert.equal(room.districtId,'Lozenets');
  assert.ok([...room.players.values()].every(e=>e.car.districtId==='Lozenets'));
  assert.ok([...room.players.values()].every(e=>
   nearestRoadPoint('sofia-osm',e.car.x,e.car.z).distance<.15));
 }finally{
  for(const ws of sockets)if(ws.readyState===WebSocket.OPEN)ws.terminate();
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
 }
});
