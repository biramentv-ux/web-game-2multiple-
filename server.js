'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const SOFIA=require('./src/osm/sofia_world');
const RAPIER_SHADOW=require('./src/osm/rapier_shadow');
const {previewConfig}=require('./src/immersive3d_config');
const RAPIER_AUDIT_ON=process.env.DYRAK_RAPIER_CONTACT_AUDIT==='1';
if(RAPIER_AUDIT_ON)void RAPIER_SHADOW.init().catch(error=>
  console.error('Rapier shadow audit unavailable:',error.message));
const TERRAIN=require('./src/osm/terrain');
const QRCode = require('qrcode');
const {
  makePlayer, resetPlayer, safeName, safeInput, stepPlayer, updateCheckpoint,
  publicPlayer, createNPCs, stepNPCs, separateCars
} = require('./src/race');
const {
  MAPS, TUNINGS, PAINTS, CITY_GRAPH, DEFAULT_MAP_ID, MIN_PLAYERS, MAX_PLAYERS,
  resolveMap, safeMapId, safeCapacity, safeTune, safePaint, safeMode, worldForMap, safeDistrictId
} = require('./src/maps');

const { VEHICLES, PARTS, PRICES, careerReward, safeLoadout } = require('./src/garage');
const { MODES, modeInfo, advanceRace, resultOrder, checkpointGoal } = require('./src/race_modes');
const { WEATHER, DAY_TIMES, safeAtmosphere, publicAtmosphere } = require('./src/atmosphere');
const { DISCONNECT_GRACE_MS, newResumeToken, validResumeToken, acceptInputSeq } = require('./src/network');

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 1500;
const ROOM_TTL_MS = 90 * 60 * 1000;
const publicDir = path.join(__dirname, 'public');
const rooms = new Map();
const buckets = new Map();
const MOBILE_WEBVIEW_ORIGINS=new Set([
  'capacitor://localhost','http://localhost','https://localhost'
]);
function corsHeader(req){
  const origin=req.headers.origin;
  if(MOBILE_WEBVIEW_ORIGINS.has(origin))return origin;
  // Exact origin only: this one project's static GitHub Pages frontend.
  if(origin==='https://biramentv-ux.github.io')return origin;
  // Public read-only APIs may be served to the website's Vercel frontend.
  // Scope CORS to this specific project, not every *.vercel.app deployment.
  try{
    const parsed=new URL(origin);
    if(parsed.protocol==='https:'&&/^web-game-2multiple(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(parsed.hostname)&&
      parsed.origin===origin)return origin;
  }catch{}
  return null;
}
const MIME = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.mjs': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary'
};

function send(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}
function broadcast(room, payload) {
  for (const player of room.players.values()) send(player.ws, payload);
}
function roomPublic(room) {
  return {
    type: 'room', code: room.code, status: room.status,
    hostId: room.hostId, mapId: room.mapId, districtId:room.districtId,
    maxPlayers: room.maxPlayers, mode: room.mode,
    laps: modeInfo(room.mode).laps ?? resolveMap(room.mapId).laps,
    countdownUntil: room.countdownUntil, raceStartAt: room.raceStartAt,
    winnerId: room.winnerId, results: room.results || [],
    atmosphere: publicAtmosphere(room),
    players: Array.from(room.players.values(), entry => ({
      id: entry.car.id, name: entry.car.name, slot: entry.car.slot,
      color: entry.car.color, paint: entry.car.paint, tune: entry.car.tune,
      vehicle: entry.car.vehicle, upgrades: entry.car.upgrades,
      online: entry.ws?.readyState === WebSocket.OPEN
    }))
  };
}
function allowedAttempt(ip) {
  const now = Date.now();
  const old = buckets.get(ip);
  const v = !old || old.until < now ? { count: 0, until: now + 60000 } : old;
  v.count++;
  buckets.set(ip, v);
  return v.count <= 45;
}
function nextCode() {
  for (let i = 0; i < 80; i++) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (!rooms.has(code)) return code;
  }
  throw new Error('No room capacity');
}
function clientOrigin(req) {
  if (process.env.PUBLIC_ORIGIN) return process.env.PUBLIC_ORIGIN.replace(/\/$/, '');
  const rawHost = req.headers.host || '';
  if (!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(rawHost)) throw new Error('Invalid Host');
  return (req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https://' : 'http://') + rawHost;
}
function json(res, status, data, req = null) {
  const nativeOrigin=req&&corsHeader(req);
  res.writeHead(status, {
    ...(nativeOrigin ? {'access-control-allow-origin':nativeOrigin,'vary':'Origin'} : {}),
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}
function serveFile(req, res) {
  const requestPath = new URL(req.url, 'http://localhost').pathname;
  // Serve only the renderer and its allowlisted imports from pinned Three.js.
  const allowedVendor = {
    '/vendor/three.module.js': path.join(__dirname, 'node_modules','three','build','three.module.js'),
    '/vendor/three.core.js': path.join(__dirname, 'node_modules','three','build','three.core.js'),
    '/vendor/addons/loaders/GLTFLoader.js': path.join(__dirname,'node_modules','three','examples','jsm','loaders','GLTFLoader.js'),
    '/vendor/addons/libs/meshopt_decoder.module.js': path.join(__dirname,'node_modules','three','examples','jsm','libs','meshopt_decoder.module.js'),
    '/vendor/addons/utils/BufferGeometryUtils.js': path.join(__dirname,'node_modules','three','examples','jsm','utils','BufferGeometryUtils.js')
  };
  const vendorPath = allowedVendor[requestPath];
  const file = vendorPath || path.resolve(publicDir, '.' + (requestPath === '/' ? '/index.html' : decodeURIComponent(requestPath)));
  if (!vendorPath && file !== publicDir && !file.startsWith(publicDir + path.sep)) {
    return json(res, 403, { error: 'Forbidden' });
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return json(res, 404, { error: 'Not found' });
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': (MIME[ext] || 'application/octet-stream') +
        (['.html', '.css', '.js', '.svg', '.json', '.webmanifest'].includes(ext) ? '; charset=utf-8' : ''),
      'cache-control': ['.html','.css','.js','.mjs'].includes(ext)
        ? 'no-cache, must-revalidate' : 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'content-length': stat.size,
      'cross-origin-resource-policy': 'same-origin'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  if(req.method==='OPTIONS' && req.url.startsWith('/api/')) {
    const nativeOrigin=corsHeader(req);
    res.writeHead(nativeOrigin?204:403,{
      ...(nativeOrigin?{'access-control-allow-origin':nativeOrigin}:{}),
      'access-control-allow-methods':'GET, HEAD, OPTIONS',
      'access-control-allow-headers':'content-type',
      'vary':'Origin'
    });return res.end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' });
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch { return json(res, 400, { error: 'Bad URL' }); }
  if (url.pathname === '/api/health') return json(res, 200, { ok: true, rooms: rooms.size,
    rapierAudit:RAPIER_SHADOW.report() }, req);
  if (url.pathname === '/api/immersive3d/config')
    return json(res,200,previewConfig(),req);
  if (url.pathname === '/api/atmosphere') return json(res,200,{
    weather:Object.values(WEATHER),times:Object.keys(DAY_TIMES),
    sync:'authoritative-server',render:'original-threejs-compatible'
  },req);
  if (url.pathname === '/api/garage') return json(res, 200, {
    vehicles: Object.values(VEHICLES), parts: PARTS, upgradePrices: PRICES,
    modes: Object.values(MODES), storage: 'local-browser-demo'
  },req);
  if (url.pathname === '/api/maps') return json(res, 200, {
    defaultMapId: DEFAULT_MAP_ID, minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS,
    maps: Object.values(MAPS), tunings: Object.values(TUNINGS), paints: PAINTS,
    cityGraph: CITY_GRAPH
  },req);
  if(url.pathname==='/api/osm/sofia'){
    const world=SOFIA.currentWorld();
    return json(res,world?200:404,world?{available:true,...SOFIA.meta(world),audit:world.audit}:{available:false},req);
  }
  if(url.pathname==='/api/osm/plovdiv'){
    const source=worldForMap('plovdiv-osm');
    const world=source?.currentWorld()||null;
    return json(res,world?200:404,world?{available:true,...source.meta(world),audit:world.audit}:{available:false},req);
  }
  if(url.pathname==='/api/osm/sofia/terrain'){
    const terrain=TERRAIN.currentTerrain();
    return json(res,terrain?200:404,terrain?TERRAIN.report(terrain):{available:false},req);
  }
  if (url.pathname === '/api/qr') {
    const code = url.searchParams.get('room');
    if (!/^[0-9]{6}$/.test(code || '') || !rooms.has(code)) return json(res, 404, { error: 'Session not found' });
    try {
      const target = (url.searchParams.get('frontend')==='github-pages'
        ? 'https://biramentv-ux.github.io/web-game-2multiple-/'
        : clientOrigin(req) + '/') + '?room=' + code;
      const svg = await QRCode.toString(target, {
        type: 'svg', margin: 1, width: 240, color: { dark: '#092134', light: '#FFFFFFFF' }
      });
      res.writeHead(200, {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        ...(corsHeader(req)?{'access-control-allow-origin':corsHeader(req),'vary':'Origin'}:{})
      });
      return res.end(req.method === 'HEAD' ? '' : svg);
    } catch {
      return json(res, 500, { error: 'QR code unavailable' });
    }
  }
  try { serveFile(req, res); }
  catch { json(res, 400, { error: 'Bad path' }); }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048, perMessageDeflate: false });
wss.on('headers',()=>{}); // network protocol stays WebSocket, never HTTP polling
function assignSlot(room) {
  const used = new Set(Array.from(room.players.values(), entry => entry.car.slot));
  for (let i = 0; i < room.maxPlayers; i++) if (!used.has(i)) return i;
  return -1;
}
function removeEntry(room, playerId) {
  room.players.delete(playerId);
  if (!room.players.size) { RAPIER_SHADOW.release(room);rooms.delete(room.code); return; }
  if (room.hostId === playerId) room.hostId=room.players.keys().next().value;
  if (room.players.size < MIN_PLAYERS && room.mode!=='explore' && room.status !== 'waiting') {
    room.status='waiting'; room.countdownUntil=null; room.winnerId=null;
    room.npcs=[]; room.raceStartAt=null;
  }
  broadcast(room,roomPublic(room));
}
function leave(ws, voluntary=true) {
  if(!ws.room)return;
  const room=ws.room, entry=room.players.get(ws.id);
  ws.room=null;
  // Never let a delayed old-socket close evict a successfully resumed socket.
  if(!entry || entry.ws!==ws)return;
  entry.car.input=safeInput();
  if(!voluntary){
    entry.ws=null;
    entry.detachedUntil=Date.now()+DISCONNECT_GRACE_MS;
    broadcast(room,roomPublic(room));
    return;
  }
  removeEntry(room,ws.id);
}
function expireDetached(now=Date.now()) {
  for(const room of [...rooms.values()]){
    for(const [id,entry] of [...room.players]){
      if(entry.ws===null && Number.isFinite(entry.detachedUntil) && entry.detachedUntil<=now) {
        removeEntry(room,id);
        if(!rooms.has(room.code))break;
      }
    }
  }
}
function welcome(ws,room,entry,resumed=false){
  send(ws,{type:'welcome',id:entry.car.id,code:room.code,slot:entry.car.slot,
    resumeToken:entry.resumeToken,resumed});
  const city=worldForMap(room.mapId);
  if(city)city.sendInterest(ws,entry.car.x,entry.car.z,send);
}
wss.on('connection', (ws, req) => {
  ws.id = crypto.randomBytes(12).toString('hex');
  ws.ip = (req.socket.remoteAddress || 'unknown').slice(0, 64);
  ws.room = null;
  ws.lastPong = Date.now();
  ws.lastInputAt = 0;
  ws.lastInputSeq = -1;
  ws.lastNetworkProbe = 0;
  ws.on('pong', () => { ws.lastPong = Date.now(); });
  send(ws, { type: 'connected', id: ws.id });

  ws.on('message', raw => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return send(ws, { type: 'error', message: 'Invalid JSON' }); }
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'ping') {
      const now=Date.now();
      if(now-ws.lastNetworkProbe>=250){
        ws.lastNetworkProbe=now;
        send(ws,{type:'pong',nonce:Number.isSafeInteger(data.nonce)?data.nonce:null,serverAt:now});
      }
      return;
    }
    if (data.type === 'input') {
      const now=Date.now();
      if(!ws.room || !acceptInputSeq(ws,data,now))return;
      const me=ws.room.players.get(ws.id);
      if(me?.ws===ws){
        me.car.input=safeInput(data.input);
        me.car.inputAck=data.seq; // last accepted input only, never input-supplied pose
        ws.room.lastActive=now;
      }
      return;
    }
    if (data.type === 'resume') {
      if(!allowedAttempt(ws.ip))return send(ws,{type:'resume_failed',message:'Твърде много опити.'});
      const code=typeof data.code==='string'?data.code:'';
      const room=rooms.get(code);
      const now=Date.now();
      const match=room&&[...room.players.values()].find(entry=>
        entry.ws!==ws && (entry.ws!==null || entry.detachedUntil>now) &&
        validResumeToken(entry.resumeToken,data.token));
      if(!match)return send(ws,{type:'resume_failed',message:'Възстановяването изтече или токенът е невалиден.'});
      leave(ws);
      // The old transport may still look alive after a mobile network switch.
      // Keep exactly one authoritative socket and never carry old controls over.
      const previous=match.ws;
      if(previous)previous.room=null;
      match.car.input=safeInput();
      match.car.inputAck=-1; // reset input history on rotated session
      ws.id=match.car.id;
      ws.room=room;
      ws.lastInputSeq=-1;
      ws.lastInputAt=0;
      match.ws=ws;
      match.detachedUntil=null;
      match.resumeToken=newResumeToken(); // single-use token rotation
      if(previous)previous.terminate();
      room.lastActive=now;
      welcome(ws,room,match,true);
      broadcast(room,roomPublic(room));
      send(ws,{type:'state',at:Date.now(),status:room.status,mapId:room.mapId,
        atmosphere:publicAtmosphere(room),
        cars:[...room.players.values()].map(e=>publicPlayer(e.car)),
        npcs:room.npcs.map(n=>({id:n.id,kind:n.kind,x:n.x,z:n.z,y:n.y,yaw:n.yaw,speed:n.speed,color:n.color}))});
      return;
    }
    if (data.type === 'leave') { leave(ws); return; }
    if (data.type === 'create') {
      if (!allowedAttempt(ws.ip)) return send(ws, { type: 'error', message: 'Твърде много опити. Опитай по-късно.' });
      if (rooms.size >= MAX_ROOMS) return send(ws, { type: 'error', message: 'Няма свободни сесии.' });
      leave(ws);
      const code = nextCode(), mapId = safeMapId(data.mapId), maxPlayers = safeCapacity(data.maxPlayers);
      const mode = resolveMap(mapId).realWorld===true?'explore':safeMode(data.mode);
      const districtId=safeDistrictId(mapId,data.districtId);
      const room = {
        code, hostId: ws.id, mapId, districtId, maxPlayers, mode, players: new Map(), npcs: [],
        status: 'waiting', countdownUntil: null, winnerId: null,
        results: [], raceNumber: 0, raceStartAt: null,
        atmosphere:safeAtmosphere(data.atmosphere),atmosphereSetAt:Date.now(),
        lastActive:Date.now()
      };
      rooms.set(code, room);
      const entry={ws,resumeToken:newResumeToken(),detachedUntil:null,
        car:makePlayer(ws.id,safeName(data.name),0,mapId,data.paint,data.tune,data.vehicle,data.upgrades,districtId)};
      room.players.set(ws.id,entry);
      ws.room=room;
      welcome(ws,room,entry);
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'join') {
      if (!allowedAttempt(ws.ip)) return send(ws, { type: 'error', message: 'Твърде много опити. Опитай по-късно.' });
      const code = String(data.code || '');
      if (!/^[0-9]{6}$/.test(code) || !rooms.has(code)) return send(ws, { type: 'error', message: 'Не е намерена сесия с този код.' });
      const room = rooms.get(code);
      if (ws.room === room) return;
      if (room.status !== 'waiting') return send(ws, { type: 'error', message: 'Състезанието вече е започнало.' });
      if (room.players.size >= room.maxPlayers) return send(ws, { type: 'error', message: 'Стаята е пълна.' });
      const slot = assignSlot(room);
      if (slot === -1) return send(ws, { type: 'error', message: 'Няма свободни места.' });
      leave(ws);
      const entry={ws,resumeToken:newResumeToken(),detachedUntil:null,
        car:makePlayer(ws.id,safeName(data.name),slot,room.mapId,data.paint,data.tune,data.vehicle,data.upgrades,room.districtId)};
      room.players.set(ws.id,entry);
      ws.room=room;
      room.lastActive=Date.now();
      welcome(ws,room,entry);
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'garage' && ws.room) {
      const room = ws.room;
      if (room.status !== 'waiting') return send(ws,{type:'error',message:'Гаражът се настройва преди старта.'});
      const entry = room.players.get(ws.id);
      if (!entry) return;
      const loadout = safeLoadout(data.vehicle,data.upgrades);
      entry.car.vehicle=loadout.vehicle;
      entry.car.upgrades=loadout.upgrades;
      broadcast(room,roomPublic(room));
      return;
    }
    if (data.type === 'configure' && ws.room) {
      const room = ws.room;
      if (room.hostId !== ws.id || room.status !== 'waiting') {
        return send(ws, { type: 'error', message: 'Само домакинът променя настройките преди старта.' });
      }
      const capacity = safeCapacity(data.maxPlayers);
      if (capacity < room.players.size || Array.from(room.players.values()).some(v => v.car.slot >= capacity)) {
        return send(ws, { type: 'error', message: 'Новият лимит е по-малък от заетите места.' });
      }
      const previousMap=room.mapId;
      room.maxPlayers = capacity; room.mapId = safeMapId(data.mapId);
      room.districtId=safeDistrictId(room.mapId,data.districtId);
      room.mode = resolveMap(room.mapId).realWorld===true?'explore':safeMode(data.mode);
      if(previousMap!==room.mapId)for(const player of room.players.values()){
        if(player.ws){player.ws.osmManifestSent=false;player.ws.osmSeen=new Set();}
      }
      if(data.atmosphere){
        room.atmosphere=safeAtmosphere(data.atmosphere);
        room.atmosphereSetAt=Date.now();
      }
      for (const entry of room.players.values()) resetPlayer(entry.car, room.mapId,room.districtId);
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'atmosphere' && ws.room) {
      const room=ws.room;
      if(room.hostId!==ws.id || room.status!=='waiting')
        return send(ws,{type:'error',message:'Само домакинът може да променя условията преди старта.'});
      room.atmosphere=safeAtmosphere(data.atmosphere);
      room.atmosphereSetAt=Date.now();
      room.lastActive=Date.now();
      broadcast(room,roomPublic(room));
      return;
    }
    if (data.type === 'start' && ws.room) {
      const room = ws.room;
      if (room.hostId !== ws.id) return send(ws, { type: 'error', message: 'Само домакинът стартира състезанието.' });
      if (room.players.size < MIN_PLAYERS && room.mode!=='explore') return send(ws, { type: 'error', message: 'Нужни са поне двама играчи.' });
      if (room.status !== 'waiting') return;
      for (const entry of room.players.values()) resetPlayer(entry.car, room.mapId,room.districtId);
      room.npcs = createNPCs(room.mapId, room.mode,room.districtId);
      room.status = 'countdown';
      room.winnerId = null; room.results=[]; room.raceNumber++;
      room.raceStartAt=null;
      room.countdownUntil = Date.now() + 4000;
      room.lastActive = Date.now();
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'rematch' && ws.room) {
      const room = ws.room;
      if (room.hostId !== ws.id || room.status !== 'finished') return;
      room.status = 'waiting'; room.countdownUntil = null; room.winnerId = null;
      room.raceStartAt=null; room.results=[]; room.npcs = [];
      for (const entry of room.players.values()) resetPlayer(entry.car, room.mapId,room.districtId);
      broadcast(room, roomPublic(room));
    }
  });
  ws.on('close', () => leave(ws,false));
  ws.on('error', () => leave(ws,false));
});

// Fixed-step authoritative simulation: 60 Hz physics, 15 Hz state snapshots.
const STEP_SECONDS = 1 / 60;
const SNAPSHOT_INTERVAL = 4;
let lastTick = process.hrtime.bigint();
let lag = 0;
let tick = 0;

function finishRoom(room, now) {
  if(room.status==='finished')return;
  const ranked=resultOrder(Array.from(room.players.values(),entry=>entry.car),room.mode);
  room.winnerId=ranked.find(p=>p.finishedAt!==null&&!p.busted)?.id||null;
  room.results=ranked.map((p,i)=>({
    id:p.id,name:p.name,rank:i+1,finished:p.finishedAt!==null,
    busted:!!p.busted,timeMs:p.raceTimeMs,score:Math.round(p.pursuitScore||0)
  }));
  room.status='finished';
  for(const entry of room.players.values()){
    const p=entry.car;
    const credits=careerReward(room.mode,p.id===room.winnerId,!!p.busted);
    send(entry.ws,{type:'career_reward',rewardId:room.code+':'+room.raceNumber+':'+p.id,
      credits,xp:credits?Math.max(30,Math.round(credits/3)):0,
      won:p.id===room.winnerId,mode:room.mode});
  }
  broadcast(room,roomPublic(room));
}
function simulateRoom(room, dt, now) {
  if (room.status !== 'racing') return;
  const map=resolveMap(room.mapId);
  const players=Array.from(room.players.values(),entry=>entry.car);
  for(const p of players){
    if(p.finishedAt!==null||p.busted)continue;
    stepPlayer(p,dt,map,room.atmosphere);
    advanceRace(p,map,room.mode,dt,now,room.raceStartAt);
  }
  separateCars(players);
  stepNPCs(room.npcs,dt,map,players);
  // Every 12 authoritative ticks (5 Hz), optional sensor-only WASM shadow QA.
  // NEVER applies physics impulses or changes multiplayer coordinates.
  if(RAPIER_AUDIT_ON && tick%12===0)
    RAPIER_SHADOW.sample(room,players);
  if(room.mode==='pursuit'){
    const escaped=players.find(p=>p.escaped&&!p.busted);
    if(escaped){
      escaped.finishedAt=now;
      escaped.raceTimeMs=Math.max(0,now-(room.raceStartAt||now));
      finishRoom(room,now);
      return;
    }
  }
  if(players.every(p=>p.busted)){
    finishRoom(room,now);
    return;
  }
  if(room.mode==='time-attack'){
    const elapsed=now-(room.raceStartAt||now);
    if(players.every(p=>p.finishedAt!==null||p.busted)||elapsed>=180000)
      finishRoom(room,now);
  } else if(players.some(p=>p.finishedAt!==null)) {
    finishRoom(room,now);
  }
}

const timer = setInterval(() => {
  const current = process.hrtime.bigint();
  lag += Math.max(0, Math.min(.1, Number(current - lastTick) / 1e9));
  lastTick = current;
  const now = Date.now();

  for (const room of rooms.values()) {
    if (now - room.lastActive > ROOM_TTL_MS) {
      broadcast(room, { type: 'error', message: 'Сесията изтече.' });
      for (const entry of room.players.values()) {
        entry.ws.room = null;
        entry.ws.close(1000, 'Session expired');
      }
      RAPIER_SHADOW.release(room);
      rooms.delete(room.code);
      continue;
    }
    if (room.status === 'countdown' && now >= room.countdownUntil) {
      room.status = 'racing'; room.raceStartAt=now;
      broadcast(room, roomPublic(room));
    }
  }
  let steps = 0;
  while (lag >= STEP_SECONDS && steps < 5) {
    for (const room of rooms.values()) simulateRoom(room, STEP_SECONDS, now);
    lag -= STEP_SECONDS;
    steps++;
    tick++;
    if (tick % SNAPSHOT_INTERVAL === 0) {
      for (const room of rooms.values()) {
        const city=worldForMap(room.mapId);
        if(city)for(const entry of room.players.values())
          city.sendInterest(entry.ws,entry.car.x,entry.car.z,send);
        const state={
          type: 'state', at: now, serverTick: tick, status: room.status, mapId: room.mapId,
          atmosphere: publicAtmosphere(room,now),
          cars: Array.from(room.players.values(), entry => publicPlayer(entry.car)),
          npcs: room.npcs.map(npc => ({
            id: npc.id, kind: npc.kind, x: npc.x, z: npc.z,
            y: npc.y, yaw: npc.yaw, speed: npc.speed, color: npc.color
          }))
        };
        // Input acknowledgements are player-specific. Never broadcast one
        // player's accepted input sequence to the other nine clients.
        for(const entry of room.players.values()){
          if(entry.ws?.readyState===WebSocket.OPEN)
            send(entry.ws,{...state,inputAck:Number.isSafeInteger(entry.car.inputAck)?
              entry.car.inputAck:-1});
        }
      }
    }
  }
  // Avoid spiral-of-death under load; host is the authority even with dropped frames.
  if (steps === 5) lag = Math.min(lag, STEP_SECONDS);
}, 1000 / 60);
timer.unref();

const watchdog = setInterval(() => {
  const now = Date.now();
  for (const client of wss.clients) {
    if (now - client.lastPong > 60000) client.terminate();
    else if (client.readyState === WebSocket.OPEN) client.ping();
  }
  for (const [ip, bucket] of buckets) if (bucket.until < now) buckets.delete(ip);
  expireDetached(now);
}, 20000);
watchdog.unref();

if (require.main === module) server.listen(PORT, '0.0.0.0', () => {
  console.log('Dyrak Racing listening on port ' + PORT);
});
// Cloud Node adapters expect a request function or an actual HTTP server
// as the CommonJS default. Keep the existing named properties for tests.
module.exports = Object.assign(server, { server, wss, rooms, roomPublic, assignSlot, simulateRoom, finishRoom, expireDetached });
