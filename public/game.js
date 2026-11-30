import * as THREE from '/vendor/three.module.js';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const FALLBACK_TRACK = { id: 'neon-harbor', name: 'NEON HARBOR', subtitle: 'Нощно пристанище', biome: 'city',
  rx: 148, rz: 102, width: 30, warp: .08, warp2: .04, lobes: 3, phase: .4, laps: 2,
  sky: 0x0b1725, ground: 0x182832, road: 0x273440, accent: 0x00e5ff, buildings: 145 };
const mapCatalog = { [FALLBACK_TRACK.id]: FALLBACK_TRACK };
let TRACK = FALLBACK_TRACK, selectedMapId = FALLBACK_TRACK.id, renderedMapId = '';
let latestNPCs = [];
async function loadMaps() {
  const response = await fetch('/api/maps', { cache: 'no-store' });
  if (!response.ok) throw new Error('Maps API unavailable');
  const data = await response.json();
  if (!Array.isArray(data.maps) || data.maps.length < 4) throw new Error('Missing map configs');
  for (const item of data.maps) mapCatalog[item.id] = item;
}
function getMap(id) { return mapCatalog[id] || FALLBACK_TRACK; }
function playerOptions() {
  return { name: saveName(), paint: $('paint').value, tune: $('tune').value };
}
function selectMap(id) {
  if (!Object.hasOwn(mapCatalog, id) && !document.querySelector('[data-map="' + id + '"]')) return;
  selectedMapId = id;
  for (const button of document.querySelectorAll('[data-map]')) {
    const active = button.dataset.map === id;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (!room && renderer) environment(id);
}
for (const button of document.querySelectorAll('[data-map]')) {
  button.addEventListener('click', () => selectMap(button.dataset.map));
}
let socket, myId = null, room = null, latestCars = [], cameraMode = 0, tiltEnabled = false, tiltSteer = 0;
let lastFrame = performance.now(), toastTimer, joinedFromUrl = false, scene, camera, renderer, roadClock = 0;
const carMeshes = new Map();
const pressed = { left: false, right: false, throttle: false, brake: false, nitro: false, handbrake: false };

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 4500);
}
function send(data) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
}
function saveName() {
  const name = $('nickname').value.trim().slice(0, 18) || 'Racer';
  try { localStorage.setItem('dyrak-racing-nick', name); } catch {}
  return name;
}
function linkForRoom(code) { return location.origin + '/?room=' + encodeURIComponent(code); }
function setRoomCode(code) {
  $('room-code').textContent = code;
  $('hud-code').textContent = code;
  $('qr').src = '/api/qr?room=' + encodeURIComponent(code);
}
function showStage() {
  const active = !!room && ['countdown', 'racing', 'finished'].includes(room.status);
  $('lobby').classList.toggle('hidden', !!room);
  $('waiting').classList.toggle('hidden', !room || active);
  $('hud').classList.toggle('hidden', !active);
  $('controls').classList.toggle('hidden', !active || room.status === 'finished');
  $('countdown').classList.toggle('hidden', !room || room.status !== 'countdown');
  $('result').classList.toggle('hidden', !room || room.status !== 'finished');
  $('rematch').classList.toggle('hidden', !room || room.status !== 'finished' || room.hostId !== myId);
  if (!room) return;
  const map = getMap(room.mapId);
  const players = room.players || [];
  $('roster').replaceChildren();
  for (let slot = 0; slot < room.maxPlayers; slot++) {
    const player = players.find(p => p.slot === slot);
    const seat = document.createElement('div');
    seat.className = 'seat' + (!player ? ' unfilled' : '');
    const idx = document.createElement('span');
    idx.className = 'seat-index'; idx.textContent = String(slot + 1).padStart(2, '0');
    const data = document.createElement('div');
    const label = document.createElement('small'); label.textContent = 'ИГРАЧ ' + (slot + 1);
    const name = document.createElement('strong'); name.textContent = player ? player.name : 'Свободно място';
    data.append(label, name);
    const indicator = document.createElement('span'); indicator.textContent = player ? '●' : '○';
    seat.append(idx, data, indicator);
    $('roster').append(seat);
  }
  $('room-spec').textContent = map.name + ' · ' + players.length + '/' + room.maxPlayers +
    ' играчи · ' + map.laps + ' обиколки · ' + (room.mode === 'pursuit' ? 'POLICE CHASE' : 'CIRCUIT');
  $('waiting-message').textContent = players.length >= 2
    ? (room.hostId === myId
      ? 'Готови сте! Може да започнете или да поканите още хора.'
      : 'Свързани сте. Изчакване домакинът да стартира.')
    : 'Изчакване на още поне един играч...';
  $('start').disabled = players.length < 2 || room.hostId !== myId;
  $('start').textContent = room.hostId === myId ? 'СТАРТИРАЙ СЪСТЕЗАНИЕТО →' : 'ИЗЧАКВАНЕ НА ДОМАКИНА';
  $('race-map').textContent = 'DYRAK // ' + map.name;
  $('hud-mode').textContent = room.status === 'finished' ? 'FINISH' :
    room.status === 'countdown' ? 'GET READY' : (room.mode === 'pursuit' ? 'POLICE PURSUIT' : 'CIRCUIT RACE');
  $('opponent').textContent = players.length + ' / ' + room.maxPlayers + ' СЪСТЕЗАТЕЛИ';
  if (room.status === 'finished') {
    $('result').textContent = room.winnerId === myId ? '🏁 ПОБЕДА!' : '🏁 ФИНАЛ';
  }
}
function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(proto + '//' + location.host + '/ws');
  $('network').classList.remove('online');
  $('network').lastChild.textContent = ' СВЪРЗВАНЕ';
  socket.onopen = () => {
    $('network').classList.add('online');
    $('network').lastChild.textContent = ' ONLINE';
  };
  socket.onmessage = event => {
    let data;
    try { data = JSON.parse(event.data); } catch { return; }
    if (data.type === 'connected') {
      myId = data.id;
      const code = new URLSearchParams(location.search).get('room');
      if (!joinedFromUrl && /^[0-9]{6}$/.test(code || '')) {
        joinedFromUrl = true;
        $('code-input').value = code;
        send({ type: 'join', code, ...playerOptions() });
      }
    } else if (data.type === 'welcome') {
      myId = data.id;
      setRoomCode(data.code);
      history.replaceState(null, '', '?room=' + encodeURIComponent(data.code));
    } else if (data.type === 'room') {
      room = data;
      if (renderedMapId !== data.mapId) environment(data.mapId);
      showStage();
    } else if (data.type === 'state') {
      latestCars = data.cars || [];
      latestNPCs = data.npcs || [];
      refreshHud();
    } else if (data.type === 'error') {
      toast(data.message);
      if (!room) { $('lobby').classList.remove('hidden'); $('waiting').classList.add('hidden'); }
    }
  };
  socket.onclose = () => {
    room = null; latestCars = []; latestNPCs = []; myId = null;
    $('network').classList.remove('online');
    $('network').lastChild.textContent = ' OFFLINE';
    showStage();
    toast('Няма връзка със сървъра. Опитай отново.');
    setTimeout(connect, 2200);
  };
  socket.onerror = () => {};
}
function refreshHud() {
  const self = latestCars.find(p => p.id === myId);
  if (!self) return;
  $('speed').textContent = String(Math.round(Math.abs(self.speed) * 3.6)).padStart(3, '0');
  $('nitro-fill').style.width = self.nitro + '%';
  $('progress').textContent = self.checkpoint + ' / ' + (getMap(room?.mapId).laps * 4);
  $('damage').textContent = 'ЩЕТИ: ' + self.damage + '%';
  const position = latestCars.slice().sort((a, b) =>
    b.checkpoint - a.checkpoint || b.speed - a.speed).findIndex(p => p.id === myId) + 1;
  $('position').textContent = 'ПОЗИЦИЯ: ' + position + ' / ' + latestCars.length;
}
$('create').addEventListener('click', () => send({
  type: 'create', ...playerOptions(), mapId: selectedMapId,
  maxPlayers: Number($('capacity').value), mode: $('race-mode').value
}));
$('join').addEventListener('click', () => {
  const code = $('code-input').value.trim();
  if (!/^[0-9]{6}$/.test(code)) return toast('Въведи точно 6 цифри.');
  send({ type: 'join', code, ...playerOptions() });
});
$('code-input').addEventListener('keydown', e => { if (e.key === 'Enter') $('join').click(); });
$('start').addEventListener('click', () => send({ type: 'start' }));
$('rematch').addEventListener('click', () => send({ type: 'rematch' }));
$('copy').addEventListener('click', async () => {
  if (!room) return;
  try { await navigator.clipboard.writeText(linkForRoom(room.code)); toast('Линкът е копиран.'); }
  catch { toast(linkForRoom(room.code)); }
});
function leave() {
  send({ type: 'leave' });
  room = null; latestCars = []; latestNPCs = []; joinedFromUrl = true;
  history.replaceState(null, '', location.pathname);
  showStage();
}
$('leave').addEventListener('click', leave);
$('hud-menu').addEventListener('click', leave);
$('camera').addEventListener('click', () => { cameraMode = (cameraMode + 1) % 3; });
try { $('nickname').value = localStorage.getItem('dyrak-racing-nick') || 'Racer'; } catch {}
function updateTilt(event) {
  if (!tiltEnabled || !Number.isFinite(event.gamma)) return;
  tiltSteer = THREE.MathUtils.clamp(event.gamma / 34, -1, 1);
}
$('tilt').addEventListener('click', async () => {
  try {
    if (!tiltEnabled && typeof DeviceOrientationEvent !== 'undefined'
        && typeof DeviceOrientationEvent.requestPermission === 'function') {
      if (await DeviceOrientationEvent.requestPermission() !== 'granted') return toast('Достъпът до сензора е отказан.');
    }
    tiltEnabled = !tiltEnabled;
    tiltSteer = 0;
    $('tilt').setAttribute('aria-pressed', String(tiltEnabled));
    toast(tiltEnabled ? 'Накланяне за завиване: активно' : 'Накланяне: изключено');
  } catch { toast('Няма наличен сензор за наклон.'); }
});
window.addEventListener('deviceorientation', updateTilt);
for (const button of document.querySelectorAll('[data-control]')) {
  const key = button.dataset.control;
  const set = (value, event) => {
    if (event) event.preventDefault();
    if (key in pressed) pressed[key] = value;
    button.classList.toggle('active', value);
  };
  button.addEventListener('pointerdown', event => {
    button.setPointerCapture(event.pointerId);
    set(true, event);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, event => set(false, event));
}
const keyboard = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'throttle', KeyW: 'throttle', ArrowDown: 'brake', KeyS: 'brake', ShiftLeft: 'nitro', ShiftRight: 'nitro', Space: 'handbrake' };
const keyStates = new Set();
function keyboardChange(event, down) {
  if (!keyboard[event.code] || ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  event.preventDefault();
  if (down) keyStates.add(event.code); else keyStates.delete(event.code);
  for (const key of Object.keys(pressed)) {
    const keyboardActive = Object.entries(keyboard).some(([code, name]) => name === key && keyStates.has(code));
    pressed[key] = keyboardActive || document.querySelector('[data-control="' + key + '"].active') !== null;
  }
}
window.addEventListener('keydown', e => keyboardChange(e, true));
window.addEventListener('keyup', e => keyboardChange(e, false));
window.addEventListener('blur', () => {
  keyStates.clear();
  for (const key of Object.keys(pressed)) pressed[key] = false;
  document.querySelectorAll('[data-control]').forEach(el => el.classList.remove('active'));
});
setInterval(() => {
  if (!room) return;
  send({
    type: 'input',
    input: {
      throttle: pressed.throttle ? 1 : 0,
      brake: pressed.brake ? 1 : 0,
      steer: pressed.left ? -1 : pressed.right ? 1 : (tiltEnabled ? tiltSteer : 0),
      nitro: pressed.nitro,
      handbrake: pressed.handbrake
    }
  });
  if (room.status === 'countdown') {
    const sec = Math.max(0, Math.ceil((room.countdownUntil - Date.now()) / 1000));
    $('countdown').textContent = sec || 'GO!';
  }
  if (room.status === 'racing') {
    const t = Math.max(0, Math.floor((Date.now() - room.countdownUntil) / 1000));
    $('timer').textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }
}, 50);

function box(w, h, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
function ringGeometry(rx, rz, width) {
  const positions = [], indices = [], slices = 160;
  for (let i = 0; i <= slices; i++) {
    const angle = TAU * i / slices, cos = Math.cos(angle), sin = Math.sin(angle);
    positions.push(cos * (rx - width / 2), 0.05, sin * (rz - width / 2));
    positions.push(cos * (rx + width / 2), 0.05, sin * (rz + width / 2));
    if (i < slices) {
      const j = i * 2;
      indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function pathLine(offset, color, opacity = 1) {
  const pts = [];
  for (let i = 0; i <= 160; i++) {
    const a = TAU * i / 160;
    pts.push(new THREE.Vector3(Math.cos(a) * (TRACK.rx + offset), .12, Math.sin(a) * (TRACK.rz + offset)));
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  scene.add(line);
}
function pseudo(seed) { const value = Math.sin(seed * 127.1 + 48.7) * 43758.5453; return value - Math.floor(value); }
function environment() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1725);
  scene.fog = new THREE.FogExp2(0x0b1725, .00175);
  camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1100);
  renderer = new THREE.WebGLRenderer({ canvas: $('world'), antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.6;

  scene.add(new THREE.HemisphereLight(0x90b9ef, 0x111c2b, 2.0));
  const moon = new THREE.DirectionalLight(0xc7e2ff, 2);
  moon.position.set(80, 180, -120);
  scene.add(moon);
  scene.add(box(900, .12, 900, new THREE.MeshStandardMaterial({ color: 0x15242c, roughness: 1 }), 0, -.16, 0));
  const island = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ color: 0x1e3034, roughness: 1 }));
  island.rotation.x = -Math.PI / 2;
  island.scale.set(TRACK.rx - TRACK.width / 2, TRACK.rz - TRACK.width / 2, 1);
  island.position.y = 0.02;
  scene.add(island);
  const road = new THREE.Mesh(ringGeometry(TRACK.rx, TRACK.rz, TRACK.width), new THREE.MeshStandardMaterial({ color: 0x242e38, metalness: .05, roughness: .88, side: THREE.DoubleSide }));
  scene.add(road);
  pathLine(-TRACK.width / 2 + 1.3, 0xffd36e);
  pathLine(TRACK.width / 2 - 1.3, 0xffd36e);
  for (let i = 0; i < 110; i++) {
    const angle = TAU * i / 110;
    if (i % 3 === 0) continue;
    const next = angle + .025;
    const points = [
      new THREE.Vector3(Math.cos(angle) * TRACK.rx, .14, Math.sin(angle) * TRACK.rz),
      new THREE.Vector3(Math.cos(next) * TRACK.rx, .14, Math.sin(next) * TRACK.rz)
    ];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xc4d4d6, transparent: true, opacity: .8 })));
  }
  const buildingMaterials = [0x1b344b, 0x293b53, 0x23435c, 0x4c4350, 0x253644].map(color => new THREE.MeshStandardMaterial({ color, metalness: .2, roughness: .88 }));
  const windowMaterial = new THREE.MeshBasicMaterial({ color: 0xf0c981 });
  for (let i = 0; i < 185; i++) {
    const a = pseudo(i * 2 + 1) * TAU;
    const radius = i % 4 === 0 ? .25 + pseudo(i * 3) * .35 : 1.5 + pseudo(i * 5) * 1.8;
    const x = Math.cos(a) * TRACK.rx * radius, z = Math.sin(a) * TRACK.rz * radius;
    const height = 13 + pseudo(i * 17) * 75, width = 8 + pseudo(i * 13) * 20, depth = 7 + pseudo(i * 7) * 19;
    const b = box(width, height, depth, buildingMaterials[i % buildingMaterials.length], x, height / 2, z);
    scene.add(b);
    if (i % 3 === 0) {
      for (let floor = 4; floor < height - 3; floor += 6) {
        const window = box(width * .72, .7, .12, windowMaterial, x, floor, z + depth / 2 + .1);
        scene.add(window);
      }
    }
  }
  const checkpointMaterial = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, x = TRACK.rx * Math.cos(a), z = TRACK.rz * Math.sin(a);
    const gate = new THREE.Group();
    gate.position.set(x, 0, z);
    gate.rotation.y = -a;
    gate.add(box(.5, 8, .5, checkpointMaterial, -TRACK.width / 2 + 3, 4, 0));
    gate.add(box(.5, 8, .5, checkpointMaterial, TRACK.width / 2 - 3, 4, 0));
    gate.add(box(TRACK.width - 6, .5, .5, checkpointMaterial, 0, 8, 0));
    scene.add(gate);
  }
  for (let i = 0; i < 18; i++) {
    const a = TAU * i / 18;
    const x = Math.cos(a) * (TRACK.rx + TRACK.width / 2 + 7), z = Math.sin(a) * (TRACK.rz + TRACK.width / 2 + 7);
    scene.add(box(.5, 9, .5, new THREE.MeshStandardMaterial({ color: 0x5b6b74 }), x, 4.5, z));
    scene.add(box(1.5, .5, 1.5, new THREE.MeshBasicMaterial({ color: 0xffd88a }), x, 9, z));
  }
  resize();
  window.addEventListener('resize', resize);
}
function resize() {
  if (!renderer) return;
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function buildCar(color) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: .55, roughness: .25 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x101d30, metalness: .6, roughness: .1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x060c11, roughness: .8 });
  const head = new THREE.MeshBasicMaterial({ color: 0xe4f5ff });
  const tail = new THREE.MeshBasicMaterial({ color: 0xff3c51 });
  car.add(box(2.6, .55, 5, paint, 0, .65, 0));
  car.add(box(2.25, .65, 2.2, glass, 0, 1.24, -.25));
  car.add(box(2.5, .15, 1.6, paint, 0, .99, 1.45));
  car.add(box(2.7, .15, .6, dark, 0, 1.0, -2.25));
  car.add(box(2.6, .16, .3, paint, 0, 1.22, -2.25));
  for (const side of [-1, 1]) {
    for (const z of [-1.55, 1.6]) car.add(box(.48, .7, 1, dark, side * 1.3, .43, z));
    car.add(box(.68, .16, .14, head, side * .85, .76, 2.52));
    car.add(box(.75, .13, .12, tail, side * .85, .78, -2.52));
  }
  scene.add(car);
  return car;
}
function renderCars(dt) {
  const visible = new Set();
  for (const car of latestCars) {
    visible.add(car.id);
    let node = carMeshes.get(car.id);
    if (!node) {
      node = buildCar(car.color);
      carMeshes.set(car.id, node);
      node.position.set(car.x, 0, car.z);
      node.rotation.y = car.yaw;
    }
    const blend = Math.min(1, dt * 11);
    node.position.x += (car.x - node.position.x) * blend;
    node.position.z += (car.z - node.position.z) * blend;
    const deltaAngle = Math.atan2(Math.sin(car.yaw - node.rotation.y), Math.cos(car.yaw - node.rotation.y));
    node.rotation.y += deltaAngle * blend;
  }
  for (const [id, node] of carMeshes) if (!visible.has(id)) { scene.remove(node); carMeshes.delete(id); }
}
function frame(time) {
  const dt = Math.min(.06, (time - lastFrame) / 1000 || .016);
  lastFrame = time;
  roadClock += dt;
  renderCars(dt);
  const self = carMeshes.get(myId);
  const desired = new THREE.Vector3();
  const focus = new THREE.Vector3();
  if (self && room && ['racing', 'countdown', 'finished'].includes(room.status)) {
    const yaw = self.rotation.y;
    const far = cameraMode === 2 ? 3 : cameraMode === 1 ? 22 : 15;
    const up = cameraMode === 2 ? 2.5 : cameraMode === 1 ? 12 : 7;
    desired.set(self.position.x - Math.sin(yaw) * far, up, self.position.z - Math.cos(yaw) * far);
    focus.set(self.position.x + Math.sin(yaw) * 9, 1.35, self.position.z + Math.cos(yaw) * 9);
  } else {
    desired.set(Math.cos(roadClock * .12) * 235, 95, Math.sin(roadClock * .12) * 165);
    focus.set(0, 10, 0);
  }
  camera.position.lerp(desired, Math.min(1, dt * 3.8));
  camera.lookAt(focus);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
try {
  loadMaps().then(() => {
    environment(selectedMapId);
    requestAnimationFrame(frame);
    connect();
  }).catch(err => {
    console.error(err);
    environment(selectedMapId);
    requestAnimationFrame(frame);
    connect();
    toast('Не успях да заредя картите. Проверете сървъра.');
  });
} catch (err) {
  console.error(err);
  toast('Устройството не поддържа WebGL или 3D визуализацията е блокирана.');
}
