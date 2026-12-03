'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {server,wss,rooms}=require('../server');
function waitPacket(ws,type,filter=()=>true){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.off('message',onMessage);reject(Error(type+' timeout'));},11000);
  function onMessage(buffer){
   let packet;try{packet=JSON.parse(buffer.toString());}catch{return;}
   if(packet.type!==type||!filter(packet))return;
   clearTimeout(timer);ws.off('message',onMessage);resolve(packet);
  }
  ws.on('message',onMessage);
 });
}
test('real Sofia solo free roam starts without second phone and accepts live driving controls',async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws');
 try{
  await once(ws,'open');
  const welcome=waitPacket(ws,'welcome');
  ws.send(JSON.stringify({type:'create',mapId:'sofia-osm',mode:'explore',
   maxPlayers:10,name:'Solo-mobile-QA'}));
  const created=await welcome;
  const room=rooms.get(created.code);
  assert.ok(room);
  assert.equal(room.players.size,1);
  assert.equal(room.mapId,'sofia-osm');
  assert.equal(room.mode,'explore');
  const starting=waitPacket(ws,'room',data=>data.status==='countdown');
  ws.send(JSON.stringify({type:'start'}));
  const started=await starting;
  assert.equal(started.mapId,'sofia-osm');
  assert.equal(started.players.length,1);
  const stateBefore=room.players.get(created.id).car;
  assert.ok(stateBefore);
  ws.send(JSON.stringify({type:'input',seq:1,
   input:{steer:.6,throttle:1,brake:0,nitro:false,handbrake:false,focus:false}}));
  await new Promise(resolve=>setTimeout(resolve,200));
  assert.equal(room.players.get(created.id).car.input.throttle,1);
  assert.equal(room.players.get(created.id).car.input.steer,.6);
  ws.send(JSON.stringify({type:'input',seq:2,input:{steer:-.5,reverse:true,throttle:0,brake:0}}));
  await new Promise(resolve=>setTimeout(resolve,130));
  assert.equal(room.players.get(created.id).car.input.reverse,true);
  assert.equal(room.players.get(created.id).car.input.throttle,0);
  assert.equal(room.players.get(created.id).car.input.steer,-.5);
 }finally{
  ws.close();await new Promise(r=>setTimeout(r,25));
  for(const client of wss.clients)client.terminate();
  await new Promise(r=>wss.close(r));
  await new Promise(r=>server.close(r));
 }
});
