'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocket}=require('ws');
const {
  WEATHER,DAY_TIMES,CYCLE_DURATION_MS,safeAtmosphere,skyHour,
  publicAtmosphere,tireWeatherModifiers
}=require('../src/atmosphere');
const {stepPlayer,makePlayer}=require('../src/race');
const {MAPS}=require('../src/maps');
const {server,wss,rooms}=require('../server');

function waitFor(ws,type,predicate=()=>true){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.off('message',onMessage);reject(new Error('Timeout waiting for '+type))},7000);
    function onMessage(buffer){
      let data;try{data=JSON.parse(buffer.toString());}catch{return;}
      if(data.type===type&&predicate(data)){
        clearTimeout(timer);ws.off('message',onMessage);resolve(data);
      }
    }
    ws.on('message',onMessage);
  });
}
function send(ws,data){ws.send(JSON.stringify(data));}
async function close(ws){
  if(ws.readyState===WebSocket.CLOSED)return;
  const done=once(ws,'close');
  if(ws.readyState===WebSocket.OPEN)ws.close();
  await done;
}
test('weather presets and time of day are strictly validated and deterministic',()=>{
  assert.deepEqual(Object.keys(WEATHER),['clear','rain','fog','snow']);
  assert.deepEqual(Object.keys(DAY_TIMES),['dawn','day','dusk','night']);
  assert.deepEqual(safeAtmosphere({weather:'snow',timeOfDay:'dawn',cycle:true}),
    {weather:'snow',timeOfDay:'dawn',cycle:true});
  assert.deepEqual(safeAtmosphere({weather:'hack',timeOfDay:5,cycle:1}),
    {weather:'clear',timeOfDay:'dusk',cycle:false});
  assert.equal(skyHour({timeOfDay:'day'},1000,1100),DAY_TIMES.day);
  const x={weather:'rain',timeOfDay:'dawn',cycle:true};
  assert.equal(skyHour(x,2000,2000),DAY_TIMES.dawn);
  assert.ok(Math.abs(skyHour(x,2000,2000+CYCLE_DURATION_MS/2)-
    ((DAY_TIMES.dawn+12)%24))<1e-8);
  assert.equal(publicAtmosphere({atmosphere:x,atmosphereSetAt:1000},1000).weather,'rain');
  assert.equal(tireWeatherModifiers('invalid').grip,1);
  assert.ok(tireWeatherModifiers('rain').grip<tireWeatherModifiers('clear').grip);
  assert.ok(tireWeatherModifiers('snow').grip<tireWeatherModifiers('rain').grip);
  assert.equal(tireWeatherModifiers('fog').grip,1);
});
test('shared wet surface physically reduces traction; all conditions retain finite car states',()=>{
  const map=MAPS['neon-harbor'];
  function simulate(weather){
    const p=makePlayer('physics','Physics',0,map.id);
    p.input={throttle:1,brake:0,steer:.22,nitro:false,handbrake:false,focus:false};
    for(let i=0;i<80;i++)stepPlayer(p,1/60,map,{weather});
    return p;
  }
  const dry=simulate('clear'),rain=simulate('rain'),snow=simulate('snow');
  assert.ok(dry.speed>rain.speed,'rain lowers driven traction');
  assert.ok(rain.speed>snow.speed,'snow lowers driven traction further');
  for(const p of [dry,rain,snow]){
    assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.speed));
    assert.ok(p.damage>=0&&p.damage<=100);
  }
});
test('real two-player WebSocket lobby synchronizes weather; only host may edit, frozen after start',async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const wssUrl=origin.replace('http:','ws:')+'/ws';
  const sockets=[];
  try{
    const weatherRes=await fetch(origin+'/api/atmosphere');
    assert.equal(weatherRes.status,200);
    const catalog=await weatherRes.json();
    assert.equal(catalog.weather.length,4);
    assert.deepEqual(catalog.times,['dawn','day','dusk','night']);
    const host=new WebSocket(wssUrl),guest=new WebSocket(wssUrl);
    sockets.push(host,guest);
    await Promise.all(sockets.map(x=>once(x,'open')));
    const welcome=waitFor(host,'welcome');
    send(host,{type:'create',name:'Host',maxPlayers:2,mapId:'metro-core',
      atmosphere:{weather:'rain',timeOfDay:'night',cycle:true}});
    const created=await welcome;
    const room=rooms.get(created.code);
    assert.equal(room.atmosphere.weather,'rain');
    const joined=waitFor(guest,'welcome');
    send(guest,{type:'join',code:created.code,name:'Guest'});
    await joined;
    const incoming=waitFor(guest,'room',x=>x.atmosphere?.weather==='rain'&&x.players.length===2);
    // Initial room broadcasts may arrive before the waitFor listener. Request host change.
    const rejected=waitFor(guest,'error');
    send(guest,{type:'atmosphere',atmosphere:{weather:'clear'}});
    assert.match((await rejected).message,/домакинът/);
    const updated=waitFor(guest,'room',x=>x.atmosphere?.weather==='snow');
    send(host,{type:'atmosphere',atmosphere:{weather:'snow',timeOfDay:'dawn',cycle:false}});
    const roomUpdated=await updated;
    assert.equal(roomUpdated.atmosphere.hour,DAY_TIMES.dawn);
    assert.equal(roomUpdated.atmosphere.weather,'snow');
    assert.equal(room.atmosphere.weather,'snow');
    const countdown=waitFor(guest,'room',x=>x.status==='countdown');
    send(host,{type:'start'});
    await countdown;
    const afterStart=waitFor(host,'error');
    send(host,{type:'atmosphere',atmosphere:{weather:'clear'}});
    assert.match((await afterStart).message,/преди старта/);
    assert.equal(room.atmosphere.weather,'snow');
  }finally{
    for(const ws of sockets)await close(ws);
    await new Promise(resolve=>wss.close(resolve));
    await new Promise(resolve=>server.close(resolve));
  }
});
test('client weather reading and accelerated hour preserve determinism without Three.js runtime',async()=>{
  const fs=require('node:fs');
  const src=fs.readFileSync(require('node:path').join(__dirname,'..','public','atmosphere.js'),'utf8');
  const stripped=src.replace(/^import .*?;\s*/,'');
  const m=await import('data:text/javascript;base64,'+Buffer.from(stripped).toString('base64'));
  assert.equal(m.readAtmosphere({weather:'snow',timeOfDay:'night'}).hour,23);
  assert.equal(m.readAtmosphere({weather:'x',hour:NaN}).weather,'clear');
  const state={weather:'rain',timeOfDay:'dusk',cycle:true,hour:18.4};
  assert.ok(Math.abs(m.progressedHour(state,CYCLE_DURATION_MS/4)-.4)<1e-8);
  assert.equal(m.progressedHour({...state,cycle:false},100000),18.4);
});
