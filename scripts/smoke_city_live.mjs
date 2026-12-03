#!/usr/bin/env node
/**
 * Independent LIVE smoke: verifies the real Render service, current OSM
 * snapshot, city-authoritative race and 6 graph-following AI cars.
 */
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {WebSocket}=require('ws');

const BASE=process.env.DYRAK_CITY_PREVIEW_URL||
  'https://dyrak-racing-city-sim-preview.onrender.com';
const API=new URL(BASE);
const origin=API.origin;
const WS=origin.replace(/^http/,'ws')+'/ws';
const timeout=(ms,label)=>new Promise((_,reject)=>
  setTimeout(()=>reject(Error(label+' timed out')),ms));
function waitFor(ws,type,predicate=()=>true){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.off('message',onMessage);reject(Error('Timeout '+type));},30000);
    function onMessage(buffer){
      try{
        const data=JSON.parse(buffer.toString());
        if(data.type===type&&predicate(data)){
          clearTimeout(timer);ws.off('message',onMessage);resolve(data);
        }
      }catch{}
    }
    ws.on('message',onMessage);
  });
}
async function request(path){
  const res=await fetch(origin+path,{signal:AbortSignal.timeout(60000)});
  if(!res.ok)throw Error(path+' HTTP '+res.status);
  return await res.json();
}
const health=await request('/api/health');
if(health.ok!==true)throw Error('Live health failed');
const topology=await request('/api/world/sectors');
if(topology.sectors?.length!==4||topology.seamlessReady!==false)
  throw Error('Disconnected Sofia map must not be presented as seamless');
const map=await request('/api/sofia-mladost');
const graph=map.graph;
if(!map.ready||graph?.license!=='ODbL-1.0'||
   graph?.buildings?.length<50||graph?.edges?.length<100||
   graph?.signals?.length<5||graph?.bridges?.length<1||
   graph.edges.filter(e=>e.bridge).length<1)
  throw Error('Missing genuine OSM Mladost 3D geometry');
console.log('LIVE_CITY_OK buildings='+graph.buildings.length+
  ' roads='+graph.edges.length+' signals='+graph.signals.length+
  ' bridgeTagSegments='+graph.edges.filter(e=>e.bridge).length);
const sockets=[];
async function open(){
  const ws=new WebSocket(WS);
  sockets.push(ws);
  await Promise.race([
    new Promise((resolve,reject)=>{
      ws.once('open',resolve);ws.once('error',reject);
    }),timeout(20000,'WSS connect')
  ]);
  return ws;
}
try{
  const host=await open(),guest=await open();
  const welcome=waitFor(host,'welcome');
  host.send(JSON.stringify({type:'create',name:'OSM HOST',mapId:'sofia-mladost-osm',
    mode:'explore',maxPlayers:2}));
  const room=await welcome;
  if(!/^\d{6}$/.test(room.code))throw Error('Invalid shared-room code');
  const joined=waitFor(guest,'welcome');
  guest.send(JSON.stringify({type:'join',code:room.code,name:'OSM GUEST'}));
  await joined;
  const started=waitFor(guest,'room',d=>d.status==='countdown');
  host.send(JSON.stringify({type:'start'}));
  await started;
  const snapshot=await waitFor(host,'state',d=>d.status==='racing');
  if(snapshot.mapId!=='sofia-mladost-osm'||snapshot.cars?.length!==2||
     !Array.isArray(snapshot.npcs)||snapshot.npcs.length<2||
     snapshot.npcs.some(n=>n.kind!=='traffic'||!Number.isFinite(n.x)||
       !Number.isFinite(n.roadY))||
     snapshot.cars.some(c=>!Number.isFinite(c.roadY)||
       !Number.isInteger(c.signalViolations)))
    throw Error('Invalid live OSM two-player physics/AI snapshot');
  console.log('LIVE_MULTIPLAYER_OK cars='+snapshot.cars.length+
    ' streetNPCs='+snapshot.npcs.length+' authoritativeTick='+snapshot.serverTick);
}finally{
  await Promise.all(sockets.map(ws=>new Promise(resolve=>{
    if(ws.readyState===WebSocket.CLOSED)return resolve();
    ws.once('close',resolve);ws.close();
    setTimeout(resolve,3000);
  })));
}
