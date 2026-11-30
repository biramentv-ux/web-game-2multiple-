'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const QRCode = require('qrcode');
const { makePlayer, resetPlayer, safeName, safeInput, stepPlayer, updateCheckpoint, publicPlayer } = require('./src/race');

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 2000;
const ROOM_TTL_MS = 90 * 60 * 1000;
const publicDir = path.join(__dirname, 'public');
const rooms = new Map();
const buckets = new Map();
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}
function broadcast(room, payload) {
  for (const player of room.players.values()) send(player.ws, payload);
}
function roomPublic(room) {
  return {
    type: 'room', code: room.code, status: room.status,
    hostId: room.hostId, countdownUntil: room.countdownUntil,
    winnerId: room.winnerId,
    players: Array.from(room.players.values(), entry => ({ id: entry.car.id, name: entry.car.name, slot: entry.car.slot }))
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
function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(data));
}
function serveFile(req, res) {
  const requestPath = new URL(req.url, 'http://localhost').pathname;
  const file = requestPath === '/vendor/three.module.js'
    ? path.join(__dirname, 'node_modules', 'three', 'build', 'three.module.js')
    : path.resolve(publicDir, '.' + (requestPath === '/' ? '/index.html' : decodeURIComponent(requestPath)));
  if (file !== path.join(__dirname, 'node_modules', 'three', 'build', 'three.module.js')
      && file !== publicDir && !file.startsWith(publicDir + path.sep)) return json(res, 403, { error: 'Forbidden' });
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return json(res, 404, { error: 'Not found' });
    res.writeHead(200, {
      'content-type': (MIME[path.extname(file)] || 'application/octet-stream') + (['.html', '.css', '.js', '.svg', '.json'].includes(path.extname(file)) ? '; charset=utf-8' : ''),
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' });
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch { return json(res, 400, { error: 'Bad URL' }); }
  if (url.pathname === '/api/health') return json(res, 200, { ok: true, rooms: rooms.size });
  if (url.pathname === '/api/qr') {
    const code = url.searchParams.get('room');
    if (!/^[0-9]{6}$/.test(code || '') || !rooms.has(code)) return json(res, 404, { error: 'Session not found' });
    try {
      const target = clientOrigin(req) + '/?room=' + code;
      const svg = await QRCode.toString(target, { type: 'svg', margin: 1, width: 240, color: { dark: '#092134', light: '#FFFFFFFF' } });
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(svg);
    } catch {
      return json(res, 500, { error: 'QR code unavailable' });
    }
  }
  try { serveFile(req, res); }
  catch { json(res, 400, { error: 'Bad path' }); }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048, perMessageDeflate: false });

function leave(ws) {
  if (!ws.room) return;
  const room = ws.room;
  ws.room = null;
  room.players.delete(ws.id);
  if (!room.players.size) { rooms.delete(room.code); return; }
  if (room.hostId === ws.id) room.hostId = room.players.keys().next().value;
  room.status = 'waiting';
  room.countdownUntil = null;
  room.winnerId = null;
  broadcast(room, roomPublic(room));
}

wss.on('connection', (ws, req) => {
  ws.id = crypto.randomBytes(12).toString('hex');
  ws.ip = (req.socket.remoteAddress || 'unknown').slice(0, 64);
  ws.room = null;
  ws.lastPong = Date.now();
  ws.on('pong', () => { ws.lastPong = Date.now(); });
  send(ws, { type: 'connected', id: ws.id });

  ws.on('message', raw => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return send(ws, { type: 'error', message: 'Invalid JSON' }); }
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'input') {
      if (ws.room) {
        const me = ws.room.players.get(ws.id);
        if (me) me.car.input = safeInput(data.input);
      }
      return;
    }
    if (data.type === 'leave') { leave(ws); return; }
    if (data.type === 'create') {
      if (!allowedAttempt(ws.ip)) return send(ws, { type: 'error', message: 'Твърде много опити. Опитай по-късно.' });
      if (rooms.size >= MAX_ROOMS) return send(ws, { type: 'error', message: 'Няма свободни сесии.' });
      leave(ws);
      const code = nextCode();
      const room = { code, hostId: ws.id, players: new Map(), status: 'waiting', countdownUntil: null, winnerId: null, lastActive: Date.now() };
      rooms.set(code, room);
      const car = makePlayer(ws.id, safeName(data.name), 0);
      room.players.set(ws.id, { ws, car });
      ws.room = room;
      send(ws, { type: 'welcome', id: ws.id, code, slot: 0 });
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'join') {
      if (!allowedAttempt(ws.ip)) return send(ws, { type: 'error', message: 'Твърде много опити. Опитай по-късно.' });
      const code = String(data.code || '');
      if (!/^[0-9]{6}$/.test(code) || !rooms.has(code)) return send(ws, { type: 'error', message: 'Не е намерена сесия с този код.' });
      const room = rooms.get(code);
      if (ws.room === room) return;
      if (room.players.size >= 2) return send(ws, { type: 'error', message: 'Сесията вече има двама играчи.' });
      leave(ws);
      const occupied = new Set(Array.from(room.players.values(), x => x.car.slot));
      const slot = occupied.has(0) ? 1 : 0;
      room.players.set(ws.id, { ws, car: makePlayer(ws.id, safeName(data.name), slot) });
      room.lastActive = Date.now();
      ws.room = room;
      send(ws, { type: 'welcome', id: ws.id, code, slot });
      broadcast(room, roomPublic(room));
      return;
    }
    if (data.type === 'start' && ws.room) {
      const room = ws.room;
      if (room.hostId !== ws.id) return send(ws, { type: 'error', message: 'Само домакинът стартира състезанието.' });
      if (room.players.size !== 2) return send(ws, { type: 'error', message: 'Нужни са двама играчи.' });
      if (room.status === 'countdown' || room.status === 'racing') return;
      for (const entry of room.players.values()) resetPlayer(entry.car);
      room.status = 'countdown';
      room.winnerId = null;
      room.countdownUntil = Date.now() + 3500;
      broadcast(room, roomPublic(room));
    }
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => leave(ws));
});

let lastTick = process.hrtime.bigint();
let tick = 0;
const timer = setInterval(() => {
  const nowClock = process.hrtime.bigint();
  const dt = Math.max(0, Math.min(0.07, Number(nowClock - lastTick) / 1e9));
  lastTick = nowClock;
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.lastActive > ROOM_TTL_MS) {
      broadcast(room, { type: 'error', message: 'Сесията изтече.' });
      for (const entry of room.players.values()) { entry.ws.room = null; entry.ws.close(1000, 'Session expired'); }
      rooms.delete(room.code);
      continue;
    }
    if (room.status === 'countdown' && now >= room.countdownUntil) {
      room.status = 'racing';
      broadcast(room, roomPublic(room));
    }
    if (room.status === 'waiting' || room.status === 'racing') {
      for (const entry of room.players.values()) {
        const p = entry.car;
        stepPlayer(p, dt);
        if (room.status === 'racing' && updateCheckpoint(p)) {
          p.finishedAt = now;
          room.winnerId = p.id;
          room.status = 'finished';
          broadcast(room, roomPublic(room));
          break;
        }
      }
    }
    if (tick % 2 === 0) {
      broadcast(room, { type: 'state', at: now, status: room.status, cars: Array.from(room.players.values(), entry => publicPlayer(entry.car)) });
    }
  }
  tick++;
}, 33);
timer.unref();

const watchdog = setInterval(() => {
  const now = Date.now();
  for (const client of wss.clients) {
    if (now - client.lastPong > 60000) client.terminate();
    else if (client.readyState === WebSocket.OPEN) client.ping();
  }
  for (const [ip, bucket] of buckets) if (bucket.until < now) buckets.delete(ip);
}, 20000);
watchdog.unref();

if (require.main === module) server.listen(PORT, '0.0.0.0', () => {
  console.log('Dyrak Racing listening on port ' + PORT);
});
module.exports = { server, wss, rooms };
