'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocket}=require('ws');
const {server,wss,rooms,expireDetached}=require('../server');
const {DISCONNECT_GRACE_MS,newResumeToken,validResumeToken,acceptInputSeq}=require('../src/network');

test('256-bit resume token validation and stale input rejection are strict',()=>{
  const a=newResumeToken(),b=newResumeToken();
  assert.match(a,/^[a-zA-Z0-9_-]{43}$/);
  assert.notEqual(a,b);
  assert.equal(validResumeToken(a,a),true);
  assert.equal(validResumeToken(a,b),false);
  assert.equal(validResumeToken(a.slice(0,16),a.slice(0,16)),false);
  assert.equal(validResumeToken(undefined,a),false);
  const ws={lastInputSeq:-1,lastInputAt:0};
  assert.equal(acceptInputSeq(ws,{seq:1},1000),true);
  assert.equal(acceptInputSeq(ws,{seq:1},1100),false);
  assert.equal(acceptInputSeq(ws,{seq:2},1010),false);
  assert.equal(acceptInputSeq(ws,{seq:2},1040),true);
  assert.equal(acceptInputSeq(ws,{seq:-1},1100),false);
  assert.equal(acceptInputSeq(ws,{seq:2.2},1200),false);
});
function waitFor(ws,type,predicate=()=>true){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();reject(new Error('Timeout for '+type));},7000);
    const message=bytes=>{
      let packet;try{packet=JSON.parse(bytes.toString());}catch{return;}
      if(packet.type===type&&predicate(packet)){cleanup();resolve(packet);}
    };
    const cleanup=()=>{clearTimeout(timer);ws.off('message',message)};
    ws.on('message',message);
  });
}
async function close(ws){
  if(ws.readyState===WebSocket.CLOSED)return;
  const done=once(ws,'close');
  if(ws.readyState===WebSocket.OPEN)ws.close();
  await done;
}
test('reconnect after live-room disconnect preserves vehicle, rotates token, rejects replay and expires grace',async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='ws://127.0.0.1:'+server.address().port+'/ws';
  const sockets=[];
  async function make(){
    const ws=new WebSocket(url);sockets.push(ws);
    await once(ws,'open');return ws;
  }
  try {
    const a=await make(),b=await make();
    const aw=waitFor(a,'welcome');
    a.send(JSON.stringify({type:'create',name:'HOST',maxPlayers:2}));
    const init=await aw;
    const code=init.code,originalId=init.id,oldToken=init.resumeToken;
    const bw=waitFor(b,'welcome');
    b.send(JSON.stringify({type:'join',code,name:'JOINER'}));
    await bw;
    assert.equal(rooms.get(code).players.size,2);
    const countdown=waitFor(b,'room',d=>d.status==='countdown');
    a.send(JSON.stringify({type:'start'}));await countdown;
    const entry=rooms.get(code).players.get(originalId);
    const originalCar=entry.car;

    // A mobile tab can open a fresh transport before the old one is detected
    // as disconnected. Refreshing then must not lose the saved driver.
    const reloaded=await make();
    const oldSocketClosed=once(a,'close');
    const forwarded=waitFor(reloaded,'welcome',d=>d.resumed===true);
    reloaded.send(JSON.stringify({type:'resume',code,token:oldToken}));
    const handoff=await forwarded;
    await oldSocketClosed;
    assert.equal(handoff.id,originalId);
    assert.notEqual(handoff.resumeToken,oldToken);
    assert.equal(rooms.get(code).players.get(originalId).car,originalCar);
    assert.equal(rooms.get(code).hostId,originalId);
    assert.equal(rooms.get(code).players.size,2);
    assert.equal(entry.detachedUntil,null);
    const disconnected=waitFor(b,'room',d=>d.players.some(p=>p.id===originalId&&!p.online));
    await close(reloaded);await disconnected;
    assert.equal(rooms.get(code).players.size,2);
    assert.equal(entry.ws,null);
    assert.ok(entry.detachedUntil>Date.now());

    const c=await make();
    const resumed=waitFor(c,'welcome',d=>d.resumed===true);
    c.send(JSON.stringify({type:'resume',code,token:handoff.resumeToken}));
    const joined=await resumed;
    assert.equal(joined.id,originalId);
    assert.notEqual(joined.resumeToken,handoff.resumeToken);
    assert.equal(rooms.get(code).players.get(originalId).car,originalCar);
    assert.equal(rooms.get(code).players.size,2);

    const pong=waitFor(c,'pong',d=>d.nonce===12);
    c.send(JSON.stringify({type:'ping',nonce:12}));
    assert.equal((await pong).nonce,12);

    const lost=waitFor(b,'room',d=>d.players.some(p=>p.id===originalId&&!p.online));
    await close(c);await lost;
    const d=await make();
    const invalid=waitFor(d,'resume_failed');
    d.send(JSON.stringify({type:'resume',code,token:oldToken}));
    await invalid;
    assert.equal(entry.ws,null);
    const valid=waitFor(d,'welcome',data=>data.resumed===true);
    d.send(JSON.stringify({type:'resume',code,token:joined.resumeToken}));
    assert.equal((await valid).id,originalId);
    assert.equal(rooms.get(code).players.size,2);

    // Resuming a client with a stale sequence does not alter the authoritative input.
    const car=rooms.get(code).players.get(originalId).car;
    d.send(JSON.stringify({type:'input',seq:5,input:{throttle:1}}));
    await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(car.input.throttle,1);
    d.send(JSON.stringify({type:'input',seq:5,input:{brake:1}}));
    await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(car.input.brake,0);

    await close(d);
    await close(b);
    // Client-side close event can precede the server's socket-close handler.
    // Wait until both seats are definitely detached before expiring grace.
    const end=Date.now()+1500;
    while(rooms.has(code) &&
      [...rooms.get(code).players.values()].some(e=>e.ws!==null) &&
      Date.now()<end)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(!rooms.has(code) ||
      [...rooms.get(code).players.values()].every(e=>e.ws===null),
      'server must observe all disconnections before expiration');
    expireDetached(Date.now()+DISCONNECT_GRACE_MS+2000);
    assert.equal(rooms.has(code),false);
  } finally {
    for(const ws of sockets)if(ws.readyState===WebSocket.OPEN)await close(ws);
    await new Promise(resolve=>wss.close(resolve));
    await new Promise(resolve=>server.close(resolve));
  }
});
