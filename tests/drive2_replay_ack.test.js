'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {once}=require('node:events');
const WebSocket=require('ws');

async function browserModule(pathname){
 const source=await fs.readFile(path.join(__dirname,'..','public',pathname),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('input replay uses bounded sanitized pending commands and strictly increasing authoritative ticks',async()=>{
 const {createLocalInputReplayer,replayKinematic}=await browserModule('drive2_replay.js');
 const replay=createLocalInputReplayer({maxPending:8,maxReplaySeconds:.35});
 assert.equal(replay.record({seq:1,input:{throttle:1,steer:.1}}),true);
 assert.equal(replay.record({seq:1,input:{throttle:1}}),false);
 assert.equal(replay.record({seq:2,input:{throttle:1,steer:Infinity}}),true);
 assert.equal(replay.record({seq:3,input:{throttle:.6,steer:-.2}}),true);
 assert.equal(replay.visual(),null);
 const pose={x:0,z:0,yaw:0,speed:5,y:.6};
 assert.equal(replay.acknowledge(pose,{inputAck:1,tick:60}),true);
 assert.equal(replay.ack,1);
 assert.equal(replay.pending,2);
 const corrected=replay.visual();
 assert.equal(corrected.replayed,2);
 assert.ok(corrected.z>0);
 assert.ok(corrected.speed>5);
 assert.equal(replay.acknowledge({x:9999,z:9999,yaw:3,speed:50},{inputAck:9999,tick:59}),false);
 assert.equal(replay.ack,1);
 assert.equal(replay.acknowledge({x:1,z:1,yaw:0,speed:4},{inputAck:2,tick:64}),true);
 assert.equal(replay.pending,1);
 for(let i=4;i<55;i++)replay.record({seq:i,input:{throttle:1}});
 assert.ok(replay.pending<=8);
 assert.ok(replay.visual().replayed<=7);
 assert.deepEqual(replayKinematic(pose,{reverse:true,throttle:0}),replayKinematic(pose,{reverse:true,throttle:0}));
 replay.clear();assert.equal(replay.pending,0);assert.equal(replay.visual(),null);
});
function waitPacket(ws,type,filter=()=>true,timeout=9000){
 return new Promise((resolve,reject)=>{
  const tm=setTimeout(()=>{done();reject(Error(type+' timeout'));},timeout);
  const onMessage=bytes=>{
   let p;try{p=JSON.parse(bytes.toString());}catch{return;}
   if(p.type===type&&filter(p)){done();resolve(p);}
  };
  function done(){clearTimeout(tm);ws.off('message',onMessage);}
  ws.on('message',onMessage);
 });
}
test('live WebSocket state snapshot carries private accepted input ack, never peer ack',async()=>{
 const {server,wss}=require('../server');
 const clients=[];
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const url='ws://127.0.0.1:'+server.address().port+'/ws';
 const connect=async()=>{
  const ws=new WebSocket(url);clients.push(ws);
  await once(ws,'open');return ws;
 };
 try{
  const a=await connect();
  const firstWait=waitPacket(a,'welcome');
  a.send(JSON.stringify({type:'create',mapId:'sofia-osm',mode:'explore',maxPlayers:2,name:'A'}));
  const welcome=await firstWait;
  const b=await connect();
  const secondWait=waitPacket(b,'welcome');
  b.send(JSON.stringify({type:'join',code:welcome.code,name:'B'}));
  await secondWait;
  // Set inputAck at the authority, never trust an echo from the client.
  a.send(JSON.stringify({type:'input',seq:7,input:{throttle:1,forceX:1e10}}));
  const own=await waitPacket(a,'state',packet=>packet.inputAck===7);
  const other=await waitPacket(b,'state',packet=>packet.inputAck!==7);
  assert.equal(own.inputAck,7);
  assert.notEqual(other.inputAck,7);
  assert.equal(own.cars.length,2);
  assert.equal(own.cars.some(c=>Object.hasOwn(c,'forceX')),false);
  assert.equal(own.cars.some(c=>Object.hasOwn(c,'inputAck')),false);
 }finally{
  for(const ws of clients)if(ws.readyState===WebSocket.OPEN)ws.terminate();
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
 }
});
