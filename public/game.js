import * as THREE from '/vendor/three.module.js';
import { buildDetailedCar, buildLiteCar, animateCarModel, makeRoadMaterial, drawRadar } from '/graphics.js';
import {carDetailPolicy} from '/car_lod_policy.js';
import {graphicsStagePolicy,vehicleFourTierLod,graphicCostTelemetry} from '/graphics4_policy.js';
import {attachPremiumCarAppearance,updatePremiumCarAppearance} from '/graphics5_cars.js';
import {attachWeatherVisual,updateWeatherVisual} from '/graphics5_weather.js';
import { buildCityWorld, chooseGraphicsQuality } from '/city_world.js';
import {attachOsmScene,acceptOsmTile,forgetOsmTiles,radarRoadSegments,updateOsmStreetLife,updateOsmLighting,nearbyOsmLampSites,osmCameraObstructionDistance,releaseOsmBvh} from '/osm_world.js';
import {drawSofiaRadar} from '/sofia_radar.js';
import { createCareerUI } from '/career.js';
import { apiUrl, wsUrl, shareUrl, roomQrUrl, isNativeBuild } from '/runtime.js';
import { createNetworkMeter, readGamepad, extrapolateCar, createAdaptiveQuality } from '/mobile.js';
import {createRemoteSnapshotBuffer,reconcileVisualPosition} from '/drive2_network.js';
import {createLocalInputReplayer} from '/drive2_replay.js';
import { createTouchControls,mergeDrivingInput } from '/touch_controls.js';
import {createFramePacing} from '/graphics_pacing.js';
import {createGraphicsQaRecorder} from '/graphics_qa_report.js';
import { createKeyboardControls,ACTION_LABELS,displayCode } from '/keyboard_controls.js';
import { createRacingAudio } from '/audio.js';
import { createSettings } from '/settings.js';
import { createAtmosphere, readAtmosphere, progressedHour } from '/atmosphere.js';
import { createPolyforkSkins } from '/polyfork.js';
import { createGarage3DPreview } from '/garage_3d_preview.js';
import {initializeVectorGarage} from '/vector_garage.js';
import {qualityParameters,applyRendererQuality,setupSunShadow,updateSunShadow,createHorizonReflection} from '/sofia_materials.js';
import {lightingState} from '/sofia_lighting.js';
import {createSpatialReflectionProbe} from '/sofia_spatial_reflections.js';
import {updateNativeCarCityReflections} from '/vehicle_city_reflections.js';
import {createAdaptivePostfx} from '/postfx.js';
import {tuneStableShadow} from '/graphics4_shadows.js';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const FALLBACK_TRACK = { id: 'neon-harbor', name: 'NEON HARBOR', subtitle: 'Нощно пристанище', biome: 'city',
  rx: 148, rz: 102, width: 30, warp: .08, warp2: .04, lobes: 3, phase: .4, laps: 2,
  sky: 0x0b1725, ground: 0x182832, road: 0x273440, accent: 0x00e5ff, buildings: 145 };
const mapCatalog = { [FALLBACK_TRACK.id]: FALLBACK_TRACK };
function showSofiaAttribution(visible){
  let container=document.getElementById('sofia-attribution');
  if(!container){
    container=document.createElement('div');container.id='sofia-attribution';
    container.style.cssText='position:fixed;bottom:9px;left:8px;z-index:100;color:#fff;background:#121924db;padding:6px;border-radius:4px;font:11px system-ui;max-width:330px;pointer-events:auto';
    const osm=document.createElement('a');osm.href='https://www.openstreetmap.org/copyright';
    osm.target='_blank';osm.rel='noopener noreferrer';osm.textContent='© OpenStreetMap contributors (ODbL)';osm.style.color='#99d9ff';
    const cop=document.createElement('a');cop.href='https://registry.opendata.aws/copernicus-dem/';
    cop.target='_blank';cop.rel='noopener noreferrer';cop.textContent='Copernicus DEM GLO-30';cop.style.color='#99d9ff';
    container.append(osm,document.createTextNode(' | '),cop,
      document.createTextNode(' · © DLR / Airbus, EU / ESA · OSM очертания на сгради/дървета; височините без OSM данни са приблизителни; мостовете без измервания са блокирани'));
    document.body.append(container);
  }
  container.hidden=!visible;
}
let cityGraph = null;
let TRACK = FALLBACK_TRACK, selectedMapId = FALLBACK_TRACK.id, renderedMapId = '';
let latestNPCs = [];
let atmosphereFx=null,latestAtmosphere=readAtmosphere({}),lastAtmosphereAt=performance.now();
function lobbyAtmosphere(){
  return {weather:$('weather').value,timeOfDay:$('time-of-day').value,
    cycle:$('day-cycle').checked};
}
function previewAtmosphere(){
  if(room)return;
  latestAtmosphere=readAtmosphere(lobbyAtmosphere());
  lastAtmosphereAt=performance.now();
}
for(const id of ['weather','time-of-day','day-cycle']){
  $(id).addEventListener('change',previewAtmosphere);
}
async function loadMaps() {
  const response = await fetch(apiUrl('/api/maps'), { cache: 'no-store' });
  if (!response.ok) throw new Error('Maps API unavailable');
  const data = await response.json();
  if (!Array.isArray(data.maps) || data.maps.length < 4) throw new Error('Missing map configs');
  for (const item of data.maps) mapCatalog[item.id] = item;
  const sofiaButton=document.querySelector('[data-map="sofia-osm"]');
  if(sofiaButton)sofiaButton.hidden=!data.maps.some(m=>m.id==='sofia-osm');
  const plovdivButton=document.querySelector('[data-map="plovdiv-osm"]');
  if(plovdivButton)plovdivButton.hidden=!data.maps.some(m=>m.id==='plovdiv-osm');
  // The actual imported streets, not the stylized placeholder circuit, are
  // the default for new unjoined visitors who requested Sofia.
  if(sofiaButton&&!sofiaButton.hidden&&!room)selectMap('sofia-osm');
  else updateCityDistrictPicker(selectedMapId);
  if (data.cityGraph && data.cityGraph.mapId === 'metro-core') cityGraph = data.cityGraph;
}
function getMap(id) { return mapCatalog[id] || FALLBACK_TRACK; }
function playerOptions() {
  return { name: saveName(), paint: $('paint').value, tune: $('tune').value,
    ...careerUI.loadout() };
}
const districtLabels={Center:'Център',Lozenets:'Лозенец',Mladost:'Младост',Lyulin:'Люлин',
 Trakia:'Тракия',Karshiyaka:'Кършияка',Komatevo:'Коматево'};
function updateCityDistrictPicker(id){
 const all=mapCatalog[id]?.districts||[];
 const picker=$('district-picker'),selector=$('district-choice');
 picker.hidden=!all.length;
 if(!all.length)return;
 const old=selector.value;
 selector.replaceChildren(...all.map(name=>{
  const option=document.createElement('option');option.value=name;
  option.textContent=districtLabels[name]||name;return option;
 }));
 selector.value=all.includes(old)?old:'Center';
}
function selectMap(id) {
  if (!Object.hasOwn(mapCatalog, id) && !document.querySelector('[data-map="' + id + '"]')) return;
  selectedMapId = id;
  updateCityDistrictPicker(id);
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
$('graphics').addEventListener('change', () => {
  try { localStorage.setItem('dyrak-graphics-profile', $('graphics').value); } catch {}
  if (renderer) { renderedMapId = ''; environment(room?.mapId || selectedMapId); }
});
try {
  const profile = localStorage.getItem('dyrak-graphics-profile');
  if (['auto', 'low', 'medium', 'high', 'ultra'].includes(profile)) $('graphics').value = profile;
} catch {}

let socket, myId = null, room = null, latestCars = [], cameraMode = 0, tiltEnabled = false, tiltSteer = 0;
let lastFrame = performance.now(), toastTimer, joinedFromUrl = false, scene, camera, renderer, roadClock = 0;
let sunLight=null,visualProfile=null,spatialProbe=null,lastProbeAttemptAt=-100;
const postfx=createAdaptivePostfx();
let lastCameraObstacleAt=-100,cachedCameraObstacleDistance=null;
const carMeshes = new Map();
// Explicit visual opt-in: never download CDN assets merely by opening the game.
const polyforkSkins=createPolyforkSkins(message=>{
  $('polyfork-status').textContent=message;
});
$('polyfork-skin').addEventListener('change',()=>{
  const desired=$('polyfork-skin').value;
  void polyforkSkins.select(desired).then(()=>{
    if($('polyfork-skin').value===desired)
      $('polyfork-skin').value=polyforkSkins.selected;
  });
});
// Hardware QWERTY input is owned by createKeyboardControls (focus-safe).
const careerUI = createCareerUI({
  onChange: loadout => { if (room?.status === 'waiting') send({type:'garage',...loadout}); }
});
createGarage3DPreview();
const audio=createRacingAudio();
const settings=createSettings($);
// Purely local garage emblem; does not change player physics or network state.
void initializeVectorGarage({select:$('vector-badge'),preview:$('vector-badge-preview'),
 status:$('vector-badge-status'),hud:$('vector-badge-hud')});
const netMeter=createNetworkMeter();
let inputSequence=0,pingNonce=0,reconnectAttempts=0,lastSnapshotAt=0,framesCount=0,framesElapsed=0;
let snapshotHistory=[];
const remotePhysicsSnapshots=createRemoteSnapshotBuffer({delayMs:110,maxSamples:12});
const localInputReplay=createLocalInputReplayer({maxPending:20,maxReplaySeconds:.35});
let radarTick=0,lastBusted=false,lastSofiaLightAt=-100,lastSofiaReflectionMode='';
let lastNativeReflectionAt=-100;
let streetLightPool=[];
const pacing=createFramePacing({maxSamples:180,targetFps:matchMedia('(pointer:coarse)').matches?30:60});
const graphicsQa=createGraphicsQaRecorder({maxSeconds:300});
$('download-perf').addEventListener('click',()=>{
  const data=graphicsQa.report();
  if(!data.elapsedSamplesSeconds){toast('Няма измерени кадри. Стартирай играта и опитай отново.');return;}
  const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;
  link.download='dyrak-racing-graphics-qa.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  toast('Локалният графичен отчет е готов. Няма качени данни към сървър.');
});
let lastFrameP95=null;
const adaptive=createAdaptiveQuality({
  onLower: () => {
    if(renderer && $('graphics').value==='auto') {
      renderer.setPixelRatio(Math.max(.65,renderer.getPixelRatio()-.2));
      toast('Графиката е оптимизирана за производителност.');
    }
  }
});
const SESSION_KEY='dyrak-session-recovery-v1';
function savedSession() {
  try{
    const data=JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return data && /^[0-9]{6}$/.test(data.code) &&
      typeof data.token==='string' && data.token.length===43 ? data : null;
  }catch{return null;}
}
function clearSession(){try{sessionStorage.removeItem(SESSION_KEY);}catch{}}
function storeSession(code,token){
  if(typeof token==='string'&&token.length===43)
    try{sessionStorage.setItem(SESSION_KEY,JSON.stringify({code,token}));}catch{}
}
function connectionStatus(text) {
  $('connection-overlay').textContent=text;
  $('connection-overlay').classList.remove('hidden');
}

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
function linkForRoom(code) { return shareUrl(code); }
function setRoomCode(code) {
  $('room-code').textContent = code;
  $('hud-code').textContent = code;
  $('qr').src = roomQrUrl(code);
}
function showStage() {
  const active = !!room && ['countdown', 'racing', 'finished'].includes(room.status);
  $('lobby').classList.toggle('hidden', !!room);
  $('waiting').classList.toggle('hidden', !room || active);
  $('hud').classList.toggle('hidden', !active);
  $('controls').classList.toggle('hidden', !active || room.status === 'finished');
  $('desktop-hints').classList.toggle('hidden',!active||room.status==='finished');
  if(!active&&typeof keyboardInput!=='undefined')keyboardInput.clear();
  $('countdown').classList.toggle('hidden', !room || room.status !== 'countdown');
  $('result').classList.toggle('hidden', !room || room.status !== 'finished');
  $('rematch').classList.toggle('hidden', !room || room.status !== 'finished' || room.hostId !== myId);
  $('pursuit-banner').classList.toggle('hidden', !room || !active || room.mode !== 'pursuit');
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
  const modeLabel = {
    circuit:'CIRCUIT',sprint:'SPRINT','time-attack':'TIME ATTACK',
    drag:'500M DRAG',pursuit:'POLICE PURSUIT',explore:'FREE ROAM'
  };
  $('room-spec').textContent = map.name+' · '+players.length+'/'+room.maxPlayers+
    ' играчи · '+(room.districtId?'📍 '+(districtLabels[room.districtId]||room.districtId)+' · ':'')+
    (room.mode==='explore'?'СВОБОДНО ШОФИРАНЕ':
      room.mode==='drag'?'500 МЕТРА':(room.laps||map.laps)+' ОБИКОЛКИ')+
    ' · '+(modeLabel[room.mode]||'CIRCUIT');
  const hostControls=room.hostId===myId&&room.status==='waiting';
  $('room-atmosphere').classList.toggle('locked',!hostControls);
  $('room-weather').value=room.atmosphere?.weather||'clear';
  $('room-time').value=room.atmosphere?.timeOfDay||'dusk';
  $('room-cycle').checked=room.atmosphere?.cycle===true;
  for(const id of ['room-weather','room-time','room-cycle','apply-atmosphere'])
    $(id).disabled=!hostControls;
  const soloDrive=room.mode==='explore'&&players.length>=1;
  $('waiting-message').textContent = soloDrive
    ? 'Свободно шофиране: стартирай сам или покани приятели.'
    : players.length >= 2
    ? (room.hostId === myId
      ? 'Готови сте! Може да започнете или да поканите още хора.'
      : 'Свързани сте. Изчакване домакинът да стартира.')
    : 'Изчакване на още поне един играч...';
  $('start').disabled = (players.length < 2&&!soloDrive) || room.hostId !== myId;
  $('start').textContent = room.hostId === myId ? (soloDrive?'🚗 ЗАПОЧНИ ШОФИРАНЕТО →':'СТАРТИРАЙ СЪСТЕЗАНИЕТО →') : 'ИЗЧАКВАНЕ НА ДОМАКИНА';
  $('race-map').textContent = 'DYRAK // ' + map.name;
  $('hud-mode').textContent=room.status==='finished'?'FINISH':
    room.status==='countdown'?'GET READY':(modeLabel[room.mode]||'CIRCUIT RACE');
  $('opponent').textContent = players.length + ' / ' + room.maxPlayers + ' СЪСТЕЗАТЕЛИ';
  $('race-results').classList.toggle('hidden',room.status!=='finished');
  if(room.status==='finished') {
    $('race-results').replaceChildren();
    for(const result of (room.results||[])) {
      const row=document.createElement('div');
      row.textContent=result.rank+'. '+result.name+' · '+
        (result.busted?'ЗАЛОВЕН':result.timeMs!==null&&result.timeMs!==undefined
          ? (result.timeMs/1000).toFixed(1)+' s':'БЕЗ ФИНАЛ');
      $('race-results').append(row);
    }
    const self = latestCars.find(car => car.id === myId);
    $('result').textContent = room.winnerId === myId ? '🏁 ПОБЕДА!' :
      self?.busted ? '🚨 ЗАЛОВЕН!' : room.winnerId === null ? '🏁 КРАЙ НА ПРЕСЛЕДВАНЕТО' : '🏁 ФИНАЛ';
  }
}
function connect() {
  if(socket && (socket.readyState===WebSocket.CONNECTING||socket.readyState===WebSocket.OPEN))return;
  const activeSocket=new WebSocket(wsUrl('/ws'));
  socket=activeSocket;
  $('network').classList.remove('online');
  $('network').lastChild.textContent=' '+settings.t('connecting');
  activeSocket.onopen=()=> {
    $('network').classList.add('online');
    $('network').lastChild.textContent=' '+settings.t('connected');
  };
  activeSocket.onmessage=event=>{
    let data;
    try { data=JSON.parse(event.data); }catch{return;}
    if(data.type==='connected'){
      myId=data.id;
      const urlCode=new URLSearchParams(location.search).get('room');
      const prior=savedSession();
      if(prior && (!urlCode || prior.code===urlCode)){
        send({type:'resume',code:prior.code,token:prior.token});
      }else if(!joinedFromUrl && /^[0-9]{6}$/.test(urlCode||'')){
        joinedFromUrl=true;
        $('code-input').value=urlCode;
        send({type:'join',code:urlCode,...playerOptions()});
      }
    }else if(data.type==='welcome'){
      myId=data.id;
      reconnectAttempts=0;
      storeSession(data.code,data.resumeToken);
      $('connection-overlay').classList.add('hidden');
      setRoomCode(data.code);
      history.replaceState(null,'','?room='+encodeURIComponent(data.code));
      localInputReplay.clear();
      if(data.resumed)toast(settings.t('resumed'));
    }else if(data.type==='room'){
      room=data;
      latestAtmosphere=readAtmosphere(data.atmosphere);
      lastAtmosphereAt=performance.now();
      if(renderedMapId!==data.mapId){
        remotePhysicsSnapshots.clear();
        localInputReplay.clear();
        environment(data.mapId);
      }
      showStage();
    }else if(data.type==='osm_tile'){
      acceptOsmTile(data);
    }else if(data.type==='osm_interest'){
      forgetOsmTiles(data.removed);
    }else if(data.type==='osm_manifest'){
      console.info('OSM tiles:',data.source?.attribution,data.verticalStatus);
    }else if(data.type==='state'){
      if(data.atmosphere){
        latestAtmosphere=readAtmosphere(data.atmosphere);
        lastAtmosphereAt=performance.now();
      }
      latestCars=data.cars||[];
      latestNPCs=data.npcs||[];
      lastSnapshotAt=performance.now();
      remotePhysicsSnapshots.push(latestCars,lastSnapshotAt);
      const own=latestCars.find(car=>car.id===myId);
      if(own&&String(own.physics).startsWith('drive2-'))
        localInputReplay.acknowledge(own,{inputAck:data.inputAck, tick:data.serverTick});
      refreshHud();
    }else if(data.type==='career_reward'){
      const earned=careerUI.reward(data);
      if(earned!==false)toast('🏆 КАРИЕРА: +'+earned+' CR');
    }else if(data.type==='pong'){
      const sent=pingTimes.get(data.nonce);
      if(sent!==undefined){
        pingTimes.delete(data.nonce);
        const measured=netMeter.sample(performance.now()-sent);
        $('ping-value').textContent='PING '+measured.ping+' ms';
        $('jitter-value').textContent='JITTER '+measured.jitter+' ms';
      }
    }else if(data.type==='resume_failed'){
      clearSession();
      room=null;latestCars=[];latestNPCs=[];myId=null;
      remotePhysicsSnapshots.clear();localInputReplay.clear();showStage();
      toast(settings.t('failed')+' '+(data.message||''));
      const code=new URLSearchParams(location.search).get('room');
      if(!joinedFromUrl && /^[0-9]{6}$/.test(code||'')){
        joinedFromUrl=true;
        send({type:'join',code,...playerOptions()});
      }
      $('connection-overlay').classList.add('hidden');
    }else if(data.type==='error'){
      toast(data.message);
      if(!room){$('lobby').classList.remove('hidden');$('waiting').classList.add('hidden');}
    }
  };
  activeSocket.onclose=()=>{
    if(socket!==activeSocket)return;  // avoid stale socket clobbering new connection
    socket=null;
    $('network').classList.remove('online');
    $('network').lastChild.textContent=' '+settings.t('offline');
    const reconnecting=Boolean(room||savedSession());
    if(reconnecting)connectionStatus(settings.t('reconnect'));
    const delay=Math.min(8000,750*2**Math.min(reconnectAttempts++,4));
    setTimeout(connect,delay);
  };
  activeSocket.onerror=()=>{};
}
const pingTimes=new Map();
setInterval(()=>{
  if(!socket||socket.readyState!==WebSocket.OPEN)return;
  const nonce=++pingNonce;
  pingTimes.set(nonce,performance.now());
  for(const id of pingTimes.keys())if(id<nonce-4)pingTimes.delete(id);
  send({type:'ping',nonce});
},2500);
function refreshHud() {
  const self = latestCars.find(p => p.id === myId);
  if (!self) return;
  $('speed').textContent = String(Math.round(Math.abs(self.speed) * 3.6)).padStart(3, '0');
  $('nitro-fill').style.width = self.nitro + '%';
  const goal=room?.mode==='drag'?'500 М':room?.mode==='explore'?'CITY':
    self.checkpoint+' / '+(4*(room?.laps||getMap(room?.mapId).laps));
  $('progress').textContent=room?.mode==='drag'?Math.round(self.distanceM||0)+' / '+goal:goal;
  const objectives={
    circuit:'2 обиколки',sprint:'1 обиколка','time-attack':'1 обиколка · 180 сек',
    drag:'500 метра',pursuit:'Измъкни се от полицията',explore:'Свободно шофиране'
  };
  $('race-objective').textContent='ЦЕЛ: '+(objectives[room?.mode]||'СЪСТЕЗАНИЕ');
  const weatherName={clear:'☀️ ЯСНО',rain:'🌧️ ДЪЖД',fog:'🌫️ МЪГЛА',snow:'❄️ СНЯГ'};
  const timeName={dawn:'ИЗГРЕВ',day:'ДЕН',dusk:'ЗАЛЕЗ',night:'НОЩ'};
  $('weather-hud').textContent=
    (weatherName[latestAtmosphere.weather]||'☀️ ЯСНО')+' · '+
    (latestAtmosphere.cycle?'🔄 ДИНАМИЧНО':timeName[latestAtmosphere.timeOfDay]);
  const policeLabel={clear:'СПОКОЙНО',chase:'ПРЕСЛЕДВАНЕ',
    search:'ИЗДИРВАНЕ',escaped:'ИЗМЪКВАНЕ',busted:'ЗАЛОВЕН'};
  $('pursuit-state').textContent='ПОЛИЦИЯ: '+(policeLabel[self.pursuitState]||'СПОКОЙНО');
  $('damage').textContent = 'ЩЕТИ: ' + self.damage + '%';
  const wheels = self.wheels || {};
  const contactCount = Object.values(wheels).filter(w => w && w.contact).length;
  const tuning = { balanced: 'LSD', grip: 'LSD', speed: 'OPEN', drift: 'LOCKED' };
  $('tire-telemetry').textContent =
    'ГУМИ: ' + contactCount + '/4 · ' + (tuning[self.tune] || 'LSD');
  $('gear').textContent = self.gear===-1?'R':self.gear||1;
  $('rpm').textContent = (self.rpm || 950) + ' RPM';
  $('heat').textContent = Number(self.heat || 0).toFixed(1);
  $('heat-fill').style.width = Math.min(100, (self.heat || 0) * 20) + '%';
  $('focus-value').textContent = (self.focus ?? 100) + '%';
  $('focus-fill').style.width = (self.focus ?? 100) + '%';
  if (self.busted && !lastBusted && room?.status === 'racing') toast('Полицията те залови. Изчакай финала.');
  lastBusted = !!self.busted;
  audio.update(self,settings.volume);
  const position = latestCars.slice().sort((a, b) =>
    b.checkpoint - a.checkpoint || b.speed - a.speed).findIndex(p => p.id === myId) + 1;
  $('position').textContent = 'ПОЗИЦИЯ: ' + position + ' / ' + latestCars.length;
}
$('create').addEventListener('click', () => send({
  type: 'create', ...playerOptions(), atmosphere:lobbyAtmosphere(), mapId: selectedMapId,
  districtId:mapCatalog[selectedMapId]?.districts?.includes($('district-choice').value)?
    $('district-choice').value:undefined,
  maxPlayers: Number($('capacity').value), mode: $('race-mode').value
}));
$('join').addEventListener('click', () => {
  const code = $('code-input').value.trim();
  if (!/^[0-9]{6}$/.test(code)) return toast('Въведи точно 6 цифри.');
  send({ type: 'join', code, ...playerOptions() });
});
$('code-input').addEventListener('keydown', e => { if (e.key === 'Enter') $('join').click(); });
$('start').addEventListener('click', () => send({ type: 'start' }));
$('apply-atmosphere').addEventListener('click',()=>{
  if(!room || room.hostId!==myId || room.status!=='waiting')return;
  send({type:'atmosphere',atmosphere:{
    weather:$('room-weather').value,timeOfDay:$('room-time').value,
    cycle:$('room-cycle').checked
  }});
});
$('rematch').addEventListener('click', () => send({ type: 'rematch' }));
$('copy').addEventListener('click', async () => {
  if (!room) return;
  try { await navigator.clipboard.writeText(linkForRoom(room.code)); toast('Линкът е копиран.'); }
  catch { toast(linkForRoom(room.code)); }
});
function leave() {
  clearSession();
  send({ type: 'leave' });
  room = null; latestCars = []; latestNPCs = []; lastBusted = false; joinedFromUrl = true;
  localInputReplay.clear();remotePhysicsSnapshots.clear();
  history.replaceState(null, '', location.pathname);
  showStage();
}
$('leave').addEventListener('click', leave);
$('hud-menu').addEventListener('click', leave);
$('camera').addEventListener('click', () => { cameraMode = (cameraMode + 1) % 3; });
$('audio').addEventListener('click', async()=>{
  try{
    const enabled=await audio.toggle();
    $('audio').setAttribute('aria-pressed',String(enabled));
    $('audio').textContent=enabled?'🔊 SOUND':'🔈 SOUND';
  }catch{toast('Това устройство не поддържа Web Audio.');}
});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden')audio.suspend();
  else audio.resume();
});
if('serviceWorker' in navigator && !isNativeBuild && location.protocol==='https:'){
  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js')
    .catch(err=>console.warn('PWA shell cache unavailable',err)));
}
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
const touchControls=createTouchControls({wheel:$('steer-wheel'),
  buttons:[...document.querySelectorAll('[data-control]')]});
$('steer-wheel').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();
  const button=document.querySelector('[data-control="'+(event.key==='ArrowLeft'?'left':'right')+'"]');
  button?.focus();
});
const keyboardPanel=$('keyboard-panel');
function openKeyboardPanel(open=keyboardPanel.classList.contains('hidden')){
 keyboardPanel.classList.toggle('hidden',!open);
 keyboardInput.clear();
 touchControls.reset();
 if(open){renderKeyboardRows();$('keyboard-close').focus();}
}
let keyStorage=null;
try{keyStorage=window.localStorage;}catch{}
const keyboardInput=createKeyboardControls({
 target:window,storage:keyStorage,
 blocked:()=>!keyboardPanel.classList.contains('hidden'),
 onHelp:()=>openKeyboardPanel(),
 onCamera:()=>{
  if(room&&['racing','countdown','finished'].includes(room.status))
   cameraMode=(cameraMode+1)%3;
 }
});
function renderKeyboardRows(){
 const bindings=keyboardInput.bindingsCopy(),host=$('keyboard-bindings');
 host.replaceChildren();
 for(const [action,label] of Object.entries(ACTION_LABELS)){
  const row=document.createElement('div');row.className='keyboard-row';
  const name=document.createElement('span');name.textContent=label;
  const key=document.createElement('button');key.type='button';
  key.dataset.keyBinding=action;
  key.textContent=keyboardInput.capture===action?'НАТИСНИ КЛАВИШ…':displayCode(bindings[action]);
  if(keyboardInput.capture===action)key.classList.add('listening');
  key.setAttribute('aria-label','Промени клавиша за '+label);
  key.addEventListener('click',()=>keyboardInput.captureBinding(action));
  row.append(name,key);host.append(row);
 }
}
keyboardInput.listen(renderKeyboardRows);
$('keyboard-settings-toggle').addEventListener('click',()=>openKeyboardPanel(true));
$('keyboard-close').addEventListener('click',()=>openKeyboardPanel(false));
$('keyboard-done').addEventListener('click',()=>openKeyboardPanel(false));
$('keyboard-reset').addEventListener('click',()=>keyboardInput.resetBindings());
window.addEventListener('blur',()=>{keyboardInput.clear();touchControls.reset();});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden'){keyboardInput.clear();touchControls.reset();}
});
setInterval(() => {
  if (!room || !socket || socket.readyState!==WebSocket.OPEN) return;
  const pad=readGamepad();
  $('gamepad-status').textContent=pad?'GAMEPAD: ON':'GAMEPAD: --';
  const input=mergeDrivingInput({
    keys:keyboardInput.read(),touch:touchControls.read(),pad,tiltEnabled,tiltSteer
  });
  const seq=++inputSequence;
  send({type:'input',seq,input});
  localInputReplay.record({seq,input,at:performance.now()});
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
function trackPoint(angle) {
  const k = 1 + TRACK.warp * Math.sin(TRACK.lobes * angle + TRACK.phase)
    + TRACK.warp2 * Math.cos(2 * angle - TRACK.phase);
  return { x: TRACK.rx * Math.cos(angle) * k, z: TRACK.rz * Math.sin(angle) * k };
}
function trackDirection(angle) {
  const p = trackPoint(angle - .001), n = trackPoint(angle + .001);
  const dx = n.x - p.x, dz = n.z - p.z, mag = Math.hypot(dx, dz) || 1;
  return { x: dx / mag, z: dz / mag, yaw: Math.atan2(dx, dz) };
}
function offsetPoint(angle, sideways = 0) {
  const p = trackPoint(angle), t = trackDirection(angle);
  return { x: p.x + t.z * sideways, z: p.z - t.x * sideways };
}
function ringGeometry(width) {
  const positions = [], indices = [], uvs = [], slices = 224;
  for (let i = 0; i <= slices; i++) {
    const angle = TAU * i / slices;
    const inner = offsetPoint(angle, -width / 2), outer = offsetPoint(angle, width / 2);
    positions.push(inner.x, .08, inner.z, outer.x, .08, outer.z);
    uvs.push(i / slices, 0, i / slices, 1);
    if (i < slices) {
      const j = i * 2;
      indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}
function pathLine(offset, color, opacity = 1) {
  const pts = [];
  for (let i = 0; i <= 224; i++) {
    const p = offsetPoint(TAU * i / 224, offset);
    pts.push(new THREE.Vector3(p.x, .13, p.z));
  }
  const material = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), material));
}
function pseudo(seed) { const v = Math.sin(seed * 127.1 + 48.7) * 43758.5453; return v - Math.floor(v); }
function addTerrainFeature(i, angle, radius) {
  const center = trackPoint(angle);
  const x = center.x * radius, z = center.z * radius;
  const v = pseudo(i * 9 + 4), height = 10 + pseudo(i * 17) * 70;
  if (TRACK.biome === 'mountain') {
    const height = 11 + v * 30;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.2 + pseudo(i * 7) * 5, height, 5),
      new THREE.MeshStandardMaterial({ color: i % 4 ? 0x1b4742 : 0x8fa9b0, roughness: 1 })
    );
    cone.position.set(x, height / 2, z);
    scene.add(cone);
    return;
  }
  if (TRACK.biome === 'desert') {
    const height = 8 + v * 22, width = 5 + pseudo(i * 13) * 18;
    const rock = new THREE.Mesh(
      new THREE.CylinderGeometry(width * .35, width * .6, height, 5),
      new THREE.MeshStandardMaterial({ color: i % 2 ? 0x996049 : 0xc18259, roughness: 1, flatShading: true })
    );
    rock.position.set(x, height / 2, z);
    rock.rotation.y = pseudo(i * 6) * TAU;
    scene.add(rock);
    return;
  }
  const industrial = TRACK.biome === 'industrial';
  const buildingColors = industrial
    ? [0x404b55, 0x645157, 0x384557, 0x5d6463]
    : [0x1b344b, 0x293b53, 0x23435c, 0x4c4350, 0x253644];
  const h = industrial ? height * .55 : height;
  const w = 8 + pseudo(i * 13) * 19, d = 9 + pseudo(i * 7) * 19;
  const material = new THREE.MeshStandardMaterial({ color: buildingColors[i % buildingColors.length], metalness: .2, roughness: .85 });
  scene.add(box(w, h, d, material, x, h / 2, z));
  if (industrial && i % 4 === 0) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, h * .9, 8),
      new THREE.MeshStandardMaterial({ color: 0x9f7a72, roughness: .9 })
    );
    pipe.position.set(x + w / 3, h * 1.2, z - d / 3);
    scene.add(pipe);
    scene.add(box(2.8, .7, 2.8, new THREE.MeshBasicMaterial({ color: 0xff5368 }),
      x + w / 3, h * 1.66, z - d / 3));
  }
  if (!industrial && i % 4 === 0) {
    const windows = new THREE.MeshBasicMaterial({ color: 0xffd99b });
    for (let floor = 4; floor < h - 3; floor += 7) {
      scene.add(box(w * .62, .65, .13, windows, x, floor, z + d / 2 + .1));
    }
  }
}
function clearOldScene() {
  postfx.dispose();
  atmosphereFx?.dispose();atmosphereFx=null;
  releaseOsmBvh();
  spatialProbe?.dispose();spatialProbe=null;
  if (!scene) return;
  for(const node of carMeshes.values())polyforkSkins.detach(node);
  scene.traverse(object => {
    if (object.geometry&&!object.userData?.sharedUrbanAsset) object.geometry.dispose();
    if (object.material&&!object.userData?.sharedUrbanAsset) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material.map&&!material.map.userData?.sharedSofiaTexture) material.map.dispose();
        material.dispose();
      }
    }
  });
  carMeshes.clear();
}
function environment(mapId = 'neon-harbor') {
  const nextTrack = getMap(mapId);
  if (scene && renderedMapId === nextTrack.id) return;
  clearOldScene();
  TRACK = nextTrack;
  renderedMapId = TRACK.id;
  lastSofiaLightAt=-100;lastSofiaReflectionMode='';streetLightPool=[];lastProbeAttemptAt=-100;
  lastCameraObstacleAt=-100;cachedCameraObstacleDistance=null;
  document.body.classList.remove('biome-desert', 'biome-mountain', 'biome-industrial', 'biome-metro');
  document.body.classList.add('biome-' + TRACK.biome);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(TRACK.sky);
  scene.fog = new THREE.FogExp2(TRACK.sky, TRACK.biome === 'desert' ? .0014 : .0018);
  showSofiaAttribution(false);
  if (!camera) camera = new THREE.PerspectiveCamera(65, 1, .1, 1400);
  const isTouch=matchMedia('(pointer:coarse)').matches;
  visualProfile=qualityParameters($('graphics').value,{
    mobile:isTouch,dpr:window.devicePixelRatio||1,
    memory:navigator.deviceMemory||4
  });
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas: $('world'), antialias: !isTouch, powerPreference: 'high-performance' });
    window.addEventListener('resize', resize);
  }
  applyRendererQuality(renderer,visualProfile);
  // Lazily initialize actual postprocessing only for capable desktop GPUs.
  // All other profiles keep the original single-pass WebGL renderer.
  void postfx.attach({renderer,scene,camera,quality:visualProfile.quality,
    mobile:isTouch});
  if(visualProfile.quality==='high'||visualProfile.quality==='ultra'){
    scene.environment=createHorizonReflection();
    scene.environmentIntensity=.62;
  }
  const hemi=new THREE.HemisphereLight(0xa2c4e9, TRACK.ground, TRACK.biome === 'desert' ? 2.4 : 1.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(TRACK.biome === 'desert' ? 0xffd7a5 : 0xc7e2ff, 1.9);
  sun.position.set(-130, 180, 80);
  scene.add(sun);scene.add(sun.target);
  sunLight=sun;
  setupSunShadow(renderer,sun,visualProfile);
  tuneStableShadow({sun,renderer,quality:visualProfile.quality,mobile:isTouch});
  atmosphereFx=createAtmosphere(scene,hemi,sun,visualProfile.quality,{realCity:!!TRACK.realWorld,mobile:isTouch});
  if(TRACK.realWorld){
    showSofiaAttribution(true);
    scene.fog=new THREE.FogExp2(TRACK.sky,.00025);
    // Only measured DSM cells become ground in the real-world preview.
    attachOsmScene(scene,{quality:visualProfile.quality,
      city:TRACK.id==='plovdiv-osm'?'plovdiv':'sofia'});
    // Capture scene-aware reflections only on capable desktop profiles.
    spatialProbe=createSpatialReflectionProbe({quality:visualProfile.quality,mobile:isTouch});
    // Limited real-OSM streetlamp lights. No lights on unmapped lamp positions.
    if(!isTouch&&['high','ultra'].includes(visualProfile.quality)){
      const count=visualProfile.quality==='ultra'?5:3;
      for(let i=0;i<count;i++){
        const lamp=new THREE.PointLight(0xffdca0,0,34,2);
        lamp.castShadow=false;lamp.visible=false;
        lamp.name='Dynamic illumination at OSM street_lamp node';
        scene.add(lamp);streetLightPool.push(lamp);
      }
    }
    camera.position.set(210,125,180);
    resize();return;
  }
  scene.add(box(1400, .12, 1400,
    new THREE.MeshStandardMaterial({ color: TRACK.ground, roughness: 1 }), 0, -.16, 0));
  scene.add(new THREE.Mesh(ringGeometry(TRACK.width), makeRoadMaterial(TRACK)));
  pathLine(-TRACK.width / 2 + 1.3, TRACK.accent, .9);
  pathLine(TRACK.width / 2 - 1.3, TRACK.accent, .9);
  for (let i = 0; i < 165; i++) {
    if (i % 3 === 0) continue;
    const a = TAU * i / 165, b = a + .017;
    const p = trackPoint(a), q = trackPoint(b);
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(p.x, .14, p.z), new THREE.Vector3(q.x, .14, q.z)
      ]),
      new THREE.LineBasicMaterial({ color: 0xe5ebef, transparent: true, opacity: .78 })
    ));
  }
  if (TRACK.id === 'metro-core') {
    buildCityWorld(scene, cityGraph, chooseGraphicsQuality($('graphics').value));
  }
  for (let i = 0; i < TRACK.buildings; i++) {
    const a = pseudo(i * 2 + 1) * TAU;
    const radius = i % 5 === 0 ? .12 + pseudo(i * 3) * .42 : 1.55 + pseudo(i * 5) * 1.2;
    addTerrainFeature(i, a, radius);
  }
  const gateMaterial = new THREE.MeshBasicMaterial({ color: TRACK.accent });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, center = trackPoint(a), tangent = trackDirection(a);
    const gate = new THREE.Group();
    gate.position.set(center.x, 0, center.z);
    gate.rotation.y = tangent.yaw;
    gate.add(box(.5, 8, .5, gateMaterial, -TRACK.width / 2 + 2.4, 4, 0));
    gate.add(box(.5, 8, .5, gateMaterial, TRACK.width / 2 - 2.4, 4, 0));
    gate.add(box(TRACK.width - 4.8, .45, .45, gateMaterial, 0, 8, 0));
    scene.add(gate);
  }
  for (let i = 0; i < 22; i++) {
    const a = TAU * i / 22, p = offsetPoint(a, TRACK.width / 2 + 7);
    scene.add(box(.38, 8, .38, new THREE.MeshStandardMaterial({ color: 0x617481 }), p.x, 4, p.z));
    scene.add(box(1.8, .35, 1.8, new THREE.MeshBasicMaterial({ color: TRACK.accent }), p.x, 8.2, p.z));
  }
  camera.position.set(210, 125, 180);
  resize();
}
function resize() {
  if (!renderer) return;
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  postfx.resize(w,h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function installHeadlights(model){
 if(!visualProfile?.nightLights||model.userData?.headlights)return;
 const lights=[];
 for(const side of [-1,1]){
  const spot=new THREE.SpotLight(0xffedc4,0,45,Math.PI/8,.66,1.25);
  spot.position.set(side*.87,1.02,2.48);
  const target=new THREE.Object3D();
  target.position.set(side*.73,.43,19);
  model.add(target);spot.target=target;model.add(spot);
  lights.push(spot);
 }
 model.userData.headlights=lights;
}
function buildCar(color,kind,detail='full') {
  const car=detail==='lite'?buildLiteCar(color,kind||'traffic'):
    buildDetailedCar(color,kind||'player');
  car.userData.lod=detail;
  if(visualProfile?.shadows&&detail==='full')
    car.traverse(obj=>{if(obj.isMesh)obj.castShadow=true;});
  scene.add(car);
  return car;
}
function releaseCarGraphics(node){
  polyforkSkins.detach(node);
  node.traverse(obj=>{
    if(obj.geometry)obj.geometry.dispose();
    if(obj.material){
      for(const m of Array.isArray(obj.material)?obj.material:[obj.material])m.dispose();
    }
  });
  scene.remove(node);
}
function renderCars(dt) {
  const visible = new Set();
  for (const car of latestCars.concat(latestNPCs)) {
    visible.add(car.id);
    let node = carMeshes.get(car.id);
    const tier=vehicleFourTierLod({
      mobile:matchMedia('(pointer:coarse)').matches,
      quality:visualProfile?.quality||'medium',
      distance:camera?camera.position.distanceTo(new THREE.Vector3(car.x,car.y||0,car.z)):0,
      localPlayer:car.id===myId,
      previous:node?.userData?.graphicsTier??3,
      p95:lastFrameP95
    });
    const detail=carDetailPolicy({
      mobile:matchMedia('(pointer:coarse)').matches,
      quality:visualProfile?.quality||'medium',
      distance:camera?camera.position.distanceTo(new THREE.Vector3(car.x,car.y||0,car.z)):0,
      localPlayer:car.id===myId,
      previous:node?.userData?.lod||'full'
    });
    const desired=car.kind==='roadblock'||car.id===myId?'full':
      ['high','ultra'].includes(visualProfile?.quality)?tier>=2?'full':'lite':detail;
    if(node&&node.userData.lod!==desired){
      releaseCarGraphics(node);
      carMeshes.delete(car.id);
      node=null;
    }
    if (!node) {
      node = buildCar(car.color, car.kind,desired);
      carMeshes.set(car.id, node);
      if(car.id===myId)installHeadlights(node);
      if(desired==='full'&&!['roadblock','police'].includes(car.kind)&&
          ['high','ultra'].includes(visualProfile?.quality)){
        attachPremiumCarAppearance(node,{quality:visualProfile.quality,
          mobile:matchMedia('(pointer:coarse)').matches,
          localPlayer:car.id===myId,tier});
        if(car.id===myId)attachWeatherVisual(node,{quality:visualProfile.quality,
          mobile:matchMedia('(pointer:coarse)').matches});
      }
      node.position.set(car.x, Number.isFinite(car.y)?car.y:0, car.z);
      node.rotation.y = car.yaw;
    }
    const blend = Math.min(1, dt * 11);
    const remote=car.id!==myId&&!car.kind?
      remotePhysicsSnapshots.sample(car.id,performance.now()):null;
    const local=car.id===myId&&String(car.physics).startsWith('drive2-')?
      localInputReplay.visual():null;
    const prediction=local||remote||extrapolateCar(car,performance.now()-lastSnapshotAt);
    const corrected=reconcileVisualPosition(node.position,prediction,{dt,maxBlend:11});
    node.position.x=corrected.x;
    node.position.z=corrected.z;
    const renderY=Number.isFinite(remote?.y)?remote.y:car.y;
    if(Number.isFinite(renderY))node.position.y+=(renderY-node.position.y)*blend;
    const desiredYaw=remote?.yaw??car.yaw;
    const deltaAngle = Math.atan2(Math.sin(desiredYaw - node.rotation.y), Math.cos(desiredYaw - node.rotation.y));
    node.rotation.y += deltaAngle * blend;
    node.userData.graphicsTier=tier;
    // Four actual presentation levels: 0 silhouette (no rim meshes),
    // 1 lite complete, 2 original full, 3 original full + premium.
    if(desired==='lite')for(const wheel of node.userData.wheels||[])
      if(wheel.rim)wheel.rim.visible=tier>=1;
    if(desired==='full'&&!['roadblock','police'].includes(car.kind)&&
       ['high','ultra'].includes(visualProfile?.quality)&&
       !node.userData.premiumVisual&&tier>=3)
      attachPremiumCarAppearance(node,{quality:visualProfile.quality,
        mobile:matchMedia('(pointer:coarse)').matches,tier,
        localPlayer:car.id===myId});
    updatePremiumCarAppearance(node,car,{quality:visualProfile?.quality,
      mobile:matchMedia('(pointer:coarse)').matches,tier});
    if(car.id===myId)updateWeatherVisual(node,car,{quality:visualProfile?.quality,
      mobile:matchMedia('(pointer:coarse)').matches,
      weather:latestAtmosphere.weather,p95:lastFrameP95,time:roadClock});
    animateCarModel(node, car, dt, roadClock);
    // Only the local player's graphics change; authoritative server state,
    // vehicle dimensions and other clients remain untouched.
    if(car.id===myId){
      polyforkSkins.apply(node);
      polyforkSkins.animate(node,car,dt);
    }
  }
  for (const [id,node] of carMeshes) if(!visible.has(id)){
    releaseCarGraphics(node);
    carMeshes.delete(id);
  }
}
function frame(time) {
  const actualMs=Math.max(0,time-lastFrame);
  const dt=Math.min(.06,actualMs/1000||.016);
  lastFrame = time;
  roadClock += dt;
  if(atmosphereFx){
    const hour=progressedHour(latestAtmosphere,performance.now()-lastAtmosphereAt);
    atmosphereFx.update({...latestAtmosphere,hour},dt,camera);
  }
  pacing.record(actualMs);
  framesCount++;framesElapsed+=actualMs/1000;
  if(framesElapsed>=1){
    const statistics=pacing.snapshot();
    const cost=graphicCostTelemetry(renderer,statistics,
      graphicsStagePolicy({quality:visualProfile?.quality,
        mobile:matchMedia('(pointer:coarse)').matches,p95:statistics.p95,
        drawCalls:renderer?.info?.render?.calls}));
    if(location.hostname==='127.0.0.1')window.__dyrakGraphicsCost=cost;
    graphicsQa.sample({pacing:statistics,rendererInfo:renderer?.info?.render,
      rendererMemory:renderer?.info?.memory,
      pixelRatio:renderer?.getPixelRatio()||1,
      quality:visualProfile?.quality||'auto',map:TRACK.id,
      opponentCount:latestCars.length+latestNPCs.length});
    lastFrameP95=statistics.p95;
    const fps=Math.round(framesCount/framesElapsed);
    $('fps-value').textContent='FPS '+fps+
      (matchMedia('(pointer:fine)').matches&&statistics.p95!==null?
      ' · P95 '+statistics.p95.toFixed(1)+'ms':'');
    $('fps-value').title=statistics.targetFps+' FPS target: frame P95 budget '+(1000/statistics.targetFps).toFixed(1)+'ms; not a certified device benchmark';
    if(location.hostname==='127.0.0.1')window.__dyrakPerformance=statistics;
    framesCount=0;framesElapsed=0;
  }
  adaptive.frame(dt,time);
  renderCars(dt);
  if (++radarTick % 4 === 0) {
    const selfCar=latestCars.find(c=>c.id===myId);
    if(TRACK.realWorld&&selfCar)
      drawSofiaRadar($('radar'),latestCars.concat(latestNPCs),myId,
        radarRoadSegments(selfCar.x,selfCar.z),TRACK.id==='plovdiv-osm'?'Plovdiv':'Sofia');
    else drawRadar($('radar'), TRACK, latestCars, latestNPCs, myId, cityGraph);
  }
  const self = carMeshes.get(myId);
  const desired = new THREE.Vector3();
  const focus = new THREE.Vector3();
  if (self && room && ['racing', 'countdown', 'finished'].includes(room.status)) {
    const yaw = self.rotation.y;
    // Shorter road-following camera in real Sofia: prevent a 15m chase camera
    // from drifting behind dense, correctly positioned OSM buildings.
    const realCity=TRACK.realWorld===true;
    const far = cameraMode === 2 ? 3 : cameraMode === 1 ? 22 : realCity?8.5:15;
    const up = cameraMode === 2 ? 2.5 : cameraMode === 1 ? 12 : realCity?4.8:7;
    desired.set(self.position.x - Math.sin(yaw) * far, self.position.y+up, self.position.z - Math.cos(yaw) * far);
    const ahead=realCity?5:9;
    focus.set(self.position.x + Math.sin(yaw) * ahead, self.position.y+1.45, self.position.z + Math.cos(yaw) * ahead);
    const stats = latestCars.find(car => car.id === myId);
    if (stats) {
      const blur = Math.min(1, Math.abs(stats.speed || 0) / 70);
      camera.fov += (65 + blur * 9 - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
      const shake = (stats.impact || 0) / 800;
      desired.x += (Math.random() - .5) * shake;
      desired.y += (Math.random() - .5) * shake;
    }
  } else {
    desired.set(Math.cos(roadClock * .12) * 235, 95, Math.sin(roadClock * .12) * 165);
    focus.set(0, 10, 0);
  }
  // Optional desktop-only BVH raycast against actual OSM facade geometry.
  // This is a camera visual correction, never a server collision or fake road.
  if(TRACK.realWorld&&self&&cameraMode!==2&&
    ['high','ultra'].includes(visualProfile?.quality)&&
    !matchMedia('(pointer:coarse)').matches){
    if(roadClock-lastCameraObstacleAt>.09){
      lastCameraObstacleAt=roadClock;
      cachedCameraObstacleDistance=osmCameraObstructionDistance(focus,desired);
    }
    if(Number.isFinite(cachedCameraObstacleDistance)){
      const offset=desired.clone().sub(focus),distance=offset.length();
      if(distance>1.8)desired.copy(focus).addScaledVector(offset,
        Math.min(1,cachedCameraObstacleDistance/distance));
    }
  }else cachedCameraObstacleDistance=null;
  // Follow fast vehicles and recover from late authoritative snapshots.
  // Avoid a long camera trail that makes the player car tiny in the distance.
  const cameraGap=camera.position.distanceTo(desired);
  if(cameraGap>48)camera.position.copy(desired);
  else camera.position.lerp(desired,Math.min(1,dt*(cameraGap>18?15:cameraGap>9?9:5.5)));
  camera.lookAt(focus);
  if(sunLight&&self)updateSunShadow(sunLight,self);
  if(TRACK.realWorld&&self)updateOsmStreetLife(self.position,roadClock,lastFrameP95);
  if(TRACK.realWorld&&roadClock-lastSofiaLightAt>.45){
    const hour=progressedHour(latestAtmosphere,performance.now()-lastAtmosphereAt);
    const lighting=lightingState(hour,latestAtmosphere.weather,visualProfile.quality);
    updateOsmLighting(hour,latestAtmosphere.weather);
    if(streetLightPool.length){
      const sites=self?nearbyOsmLampSites(self.position,{max:streetLightPool.length,radius:90}):[];
      for(let i=0;i<streetLightPool.length;i++){
        const lamp=streetLightPool[i],site=sites[i];
        lamp.visible=!!site&&lighting.night>.1;
        if(site){
          lamp.position.set(site.x,site.y,site.z);
          lamp.intensity=lighting.night*(visualProfile.quality==='ultra'?23:17);
        }
      }
    }
    lastSofiaLightAt=roadClock;
    if(scene.environment&&['high','ultra'].includes(visualProfile.quality)){
      if(lastSofiaReflectionMode!==lighting.reflectionMode){
        scene.environment=createHorizonReflection(lighting.reflectionMode);
        spatialProbe?.invalidate?.();
        lastSofiaReflectionMode=lighting.reflectionMode;
      }
      scene.environmentIntensity=lighting.environmentIntensity;
    }
    if(location.hostname==='127.0.0.1'){
      window.__dyrakLightingQA={weather:latestAtmosphere.weather,hour,
        wet:lighting.wet,night:lighting.night,reflectionMode:lighting.reflectionMode,
        dynamicLampsActive:streetLightPool.filter(x=>x.visible).length,
        dynamicLampPositions:streetLightPool.filter(x=>x.visible).map(x=>x.position.toArray())};
    }
  }
  if(self?.userData?.headlights){
    const hour=progressedHour(latestAtmosphere,performance.now()-lastAtmosphereAt);
    const night=hour<6.5||hour>19.5?1:hour<7.5||hour>18?0.48:0;
    for(const light of self.userData.headlights)light.intensity=night*28;
  }
  if(TRACK.realWorld&&self&&spatialProbe?.enabled&&
    roadClock-lastProbeAttemptAt>.55){
    lastProbeAttemptAt=roadClock;
    const gate=pacing.snapshot();
    const fallback=createHorizonReflection(lastSofiaReflectionMode||'day');
    const updated=spatialProbe.update({renderer,scene,position:self.position,
      nowSeconds:roadClock,baselineTexture:fallback,p95:gate.p95,exclude:[self]});
    if(!updated)spatialProbe.restore(scene,fallback);
    if(location.hostname==='127.0.0.1')window.__dyrakReflectionQA=spatialProbe.stats();
  }
  // Existing local OSM cube probe drives original DYRAK body/roof metallic PBR,
  // with horizon-only fallback and frame-budget gate. Never capture twice.
  if(TRACK.realWorld&&self&&roadClock-lastNativeReflectionAt>.65){
    lastNativeReflectionAt=roadClock;
    const hour=progressedHour(latestAtmosphere,performance.now()-lastAtmosphereAt);
    const lighting=lightingState(hour,latestAtmosphere.weather,visualProfile.quality);
    const probe=spatialProbe?.stats?.();
    const result=updateNativeCarCityReflections(self,{
      quality:visualProfile.quality,mobile:matchMedia('(pointer:coarse)').matches,wet:lighting.wet,night:lighting.night,
      probeActive:probe?.active===true,p95:pacing.snapshot().p95
    });
    if(location.hostname==='127.0.0.1')window.__dyrakNativeCarPbrQA=result;
  }
  atmosphereFx?.syncCamera(camera);
  if(location.hostname==='127.0.0.1')window.__dyrakCelestialQA=atmosphereFx?.celestialStats();
  postfx.render(dt,lastFrameP95,{
    hour:progressedHour(latestAtmosphere,performance.now()-lastAtmosphereAt),
    weather:latestAtmosphere.weather
  });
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
