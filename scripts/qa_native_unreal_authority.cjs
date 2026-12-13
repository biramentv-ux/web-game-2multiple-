#!/usr/bin/env node
'use strict';
// Real UE5.9 <-> EXISTING server.js authoritative WebSocket, 10 clients.
// Loopback-only listen, temporary, no external traffic or secrets in logs.
// Requires explicitly passed UnrealEditor.exe and .uproject paths.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');
const root=path.resolve(__dirname,'..');
const server=require('../server.js');
const {rooms}=server;
let clients=[],unreal=null,events=[],gotAuthority=false,roomCode=null;
const sleep=t=>new Promise(r=>setTimeout(r,t));
const deadline=Date.now()+100000;
function fail(reason){throw new Error(reason)}
const recording=(line)=>{
 if(/DYRAK_AUTHORITY_|Dyrak Stage12|Fatal error|Assertion failed|LogInit:.*Error/.test(line)){
  const s=line.slice(-1600);
  // Never emit any welcome/resumeToken payload or credentials.
  if(!/resumeToken|Authorization|password|Bearer/i.test(s))events.push(s);
 }
};
function connect(port){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws',{perMessageDeflate:false});
  const timer=setTimeout(()=>reject(new Error('WS connect timeout')),12000);
  ws.once('open',()=>{clearTimeout(timer);clients.push(ws);resolve(ws)});
  ws.once('error',reject);
 });
}
function send(ws,packet){if(ws.readyState===1)ws.send(JSON.stringify(packet));}
function onceJSON(ws,type,limit=12000){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.off('message',onMessage);reject(new Error('Expected '+type+' timed out'))},limit);
  const onMessage=bytes=>{
   let m;try{m=JSON.parse(String(bytes))}catch{return}
   if(m.type===type){clearTimeout(timer);ws.off('message',onMessage);resolve(m)}
  };ws.on('message',onMessage);
 });
}
async function main(){
 assert.ok(process.argv[2]&&fs.existsSync(process.argv[2]),'UnrealEditor executable required');
 assert.ok(process.argv[3]&&fs.existsSync(process.argv[3]),'Exact Stage12 project required');
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',resolve);
 });
 const port=server.address().port;
 assert.ok(port>=1024);
 const host=await connect(port);
 let welcome=onceJSON(host,'welcome');
 send(host,{type:'create',mapId:'sofia-osm',mode:'explore',
   maxPlayers:10,districtId:'Center',name:'NativeBridgeTestHost'});
 roomCode=(await welcome).code;
 assert.match(roomCode,/^[0-9]{6}$/);
 const other=[];
 for(let i=0;i<8;i++){
  const bot=await connect(port);
  const w=onceJSON(bot,'welcome');
  send(bot,{type:'join',code:roomCode,name:'Bot'+(i+1)});
  const reply=await w;
  assert.equal(reply.code,roomCode);
  other.push(bot);
 }
 assert.equal(rooms.get(roomCode).players.size,9,'Host + eight bots joined');
 let sentStart=false,hostSnapshots=0,hostAck=-1,maxPlayers=0,lastHostTick=-1;
 let spoofRejection=true,hostSent=0,botsSent=Array(8).fill(0);
 host.on('message',bytes=>{
  let msg;try{msg=JSON.parse(String(bytes))}catch{return}
  if(msg.type==='room'&&msg.players?.length===10&&!sentStart){
   sentStart=true;
   send(host,{type:'start'});
  }
  if(msg.type==='state'&&msg.mapId==='sofia-osm'&&msg.status==='racing'){
   hostSnapshots++;
   maxPlayers=Math.max(maxPlayers,msg.cars?.length||0);
   if(Number.isInteger(msg.serverTick)){
    if(msg.serverTick<=lastHostTick)spoofRejection=false;
    lastHostTick=msg.serverTick;
   }
   if(Number.isInteger(msg.inputAck))hostAck=Math.max(hostAck,msg.inputAck);
   for(const c of msg.cars||[]){
    if(Math.abs(c.x)>50000||Math.abs(c.z)>50000)spoofRejection=false;
   }
  }
 });
 const interval=setInterval(()=>{
  if(!sentStart)return;
  hostSent++;
  // malicious pose keys MUST be ignored by the existing authoritative server
  send(host,{type:'input',seq:hostSent,
    input:{throttle:.2,brake:0,steer:0,reverse:false,x:999999,z:-999999},
    x:888888,yaw:3.14});
  other.forEach((bot,i)=>{
   botsSent[i]++;
   send(bot,{type:'input',seq:botsSent[i],input:{
     throttle:.19,brake:0,steer:0,reverse:false,handbrake:false}});
  });
 },85);
 const args=[
  process.argv[3],'/Game/QA/SofiaAuthorityBridge_VisualOnly',
  '-game','-nullrhi','-unattended','-NoSound','-nosplash','-nop4',
  '-dyrak-authority-qa',
  '-DyrakWSQAPort='+port,'-DyrakWSQARoom='+roomCode,
  '-log','-stdout'
 ];
 const editorOutput=[];
 unreal=spawn(process.argv[2],args,{cwd:path.dirname(process.argv[3]),
  windowsHide:true,stdio:['ignore','pipe','pipe']});
 unreal.stdout.setEncoding('utf8');
 unreal.stderr.setEncoding('utf8');
 let buf='';
 unreal.stdout.on('data',chunk=>{
  buf+=chunk;
  let idx;while((idx=buf.indexOf('\n'))>=0){
   const line=buf.slice(0,idx).trim();buf=buf.slice(idx+1);
   recording(line);editorOutput.push(line);
   if(editorOutput.length>2000)editorOutput.shift();
  }
 });
 unreal.stderr.on('data',chunk=>{if(/Fatal error|Assertion failed/.test(chunk))events.push(String(chunk).slice(-600))});
 let exitCode;
 try {
  exitCode=await Promise.race([
   new Promise((resolve,reject)=>{unreal.once('error',reject);unreal.once('exit',code=>resolve(code))}),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error('Native authority QA timeout')),90000))
  ]);
 }finally {clearInterval(interval);}
 const nativePass=events.some(x=>x.includes('DYRAK_AUTHORITY_NATIVE_WS_PASS'));
 const nativeWelcome=events.some(x=>x.includes('DYRAK_AUTHORITY_WELCOME_VERIFIED'));
 const nativeSnapshot=events.some(x=>x.includes('DYRAK_AUTHORITY_NATIVE_SNAPSHOT'));
 const proof={
  mode:'actual_UrealEditor_nullrhi_real_server_ws_loopback',
  server:'existing_unmodified_server_js',
  event:'native_UE_to_Node_server_authority',
  nativeWelcome,nativeSnapshot,nativePass,
  ueProcessExit:exitCode,roomStarted:sentStart,hostSnapshots,
  hostLastInputAck:hostAck,hostLastTick:lastHostTick,
  maxPlayers,serverRejectedSpoofedPose:spoofRejection,
  activeBotInputs:botsSent.every(v=>v>4),
  nativeOutputMarkers:events.filter(x=>
    /DYRAK_AUTHORITY_NATIVE_WS_(PASS|FAIL)|DYRAK_AUTHORITY_WELCOME_VERIFIED|DYRAK_AUTHORITY_NATIVE_SNAPSHOT/.test(x)).slice(-8)
 };
 const output=path.join(root,'docs/evidence/stage12-native-authority-live-10client-qa.json');
 fs.mkdirSync(path.dirname(output),{recursive:true});
 fs.writeFileSync(output,JSON.stringify(proof,null,2)+'\n');
 console.log(JSON.stringify(proof,null,2));
 assert.equal(exitCode,0);
 assert.equal(nativeWelcome,true);
 assert.equal(nativeSnapshot,true);
 assert.equal(nativePass,true);
 assert.equal(sentStart,true);
 assert.ok(hostSnapshots>=15,'Host 15Hz snapshots must arrive');
 assert.ok(hostAck>=2,'Host inputAck validated');
 assert.equal(maxPlayers,10);
 assert.equal(spoofRejection,true);
 assert.equal(proof.activeBotInputs,true);
 console.log('DYRAK_STAGE12_REAL_AUTHORITY_10_CLIENT_QA_PASS');
}
main().catch(e=>{process.exitCode=1;console.error('STAGE12_Network_QA_FAILED',e.message)})
.finally(async()=>{
 // Cleanup ONLY this short-lived ephemeral host/bots and QA game.
 for(const ws of clients)try{ws.terminate()}catch{}
 if(unreal&&unreal.exitCode===null){
  try{unreal.kill()}catch{}
 }
 try{await new Promise(r=>server.close(r))}catch{}
 // Original Unreal Editor sessions are never touched.
});
