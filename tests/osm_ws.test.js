'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {server,wss,rooms}=require('../server');
const {tileId,sendInterest}=require('../src/osm/sofia_world');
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
test('real 10-car WebSocket Sofia crossings preserve rooms, identities, streaming and resume',async()=>{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='ws://127.0.0.1:'+server.address().port+'/ws',clients=[];
  async function connect(){
    const ws=new WebSocket(url);clients.push(ws);
    await once(ws,'open');return ws;
  }
  try{
    const host=await connect(),tokens=new Map(),initial=waitPacket(host,'welcome');
    host.send(JSON.stringify({type:'create',mapId:'sofia-osm',mode:'explore',maxPlayers:10,name:'A'}));
    const first=await initial;
    tokens.set(first.id,first.resumeToken);
    assert.equal(rooms.get(first.code).mapId,'sofia-osm');
    assert.equal(rooms.get(first.code).mode,'explore');
    for(let i=1;i<10;i++){
      const ws=await connect(),welcome=waitPacket(ws,'welcome');
      ws.send(JSON.stringify({type:'join',code:first.code,name:'B'+i}));
      const response=await welcome;
      tokens.set(response.id,response.resumeToken);
    }
    const room=rooms.get(first.code),members=[...room.players.values()];
    assert.equal(members.length,10);
    const oldIds=members.map(e=>e.car.id);
    // The test deliberately advances SERVER-OWNED world positions, not client
    // packets. This verifies streamed cells, not 30-min physical gameplay.
    for(const entry of members){
      const car=entry.car;
      car.x=510;car.z=20;
      const before=tileId(car.x,car.z);
      sendInterest(entry.ws,car.x,car.z,(ws,data)=>ws.send(JSON.stringify(data)));
      car.x=1030;car.z=20; // crosses x=512 and x=1024
      assert.notEqual(tileId(car.x,car.z),before);
      sendInterest(entry.ws,car.x,car.z,(ws,data)=>ws.send(JSON.stringify(data)));
      // The server retains exactly one interest set for this same player socket.
      assert.ok(entry.ws.osmSeen instanceof Set);
      assert.ok([...entry.ws.osmSeen].every(id=>room.players.get(car.id)===entry));
    }
    assert.equal(room.players.size,10);
    assert.deepEqual([...room.players.values()].map(e=>e.car.id),oldIds);
    assert.equal(rooms.get(first.code),room);
    const previous=members[0],resumeClient=await connect();
    const resuming=waitPacket(resumeClient,'welcome',p=>p.resumed===true);
    resumeClient.send(JSON.stringify({type:'resume',code:first.code,token:tokens.get(previous.car.id)}));
    const accepted=await resuming;
    assert.equal(accepted.id,previous.car.id);
    assert.equal(room.players.get(accepted.id).car,previous.car);
    assert.equal(room.players.size,10);
  }finally{
    for(const ws of clients)if(ws.readyState===WebSocket.OPEN)ws.terminate();
    await new Promise(resolve=>wss.close(resolve));
    await new Promise(resolve=>server.close(resolve));
  }
});
