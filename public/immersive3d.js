import {apiUrl} from '/runtime.js';
import {CITIES,cameraState} from '/immersive3d_presets.js';

const $=id=>document.getElementById(id);
let settings=null,active=null,scriptReady=null;
const MAPS_JS_URL='https://maps.googleapis.com/maps/api/js';
const VALID_KEY=/^AIza[0-9A-Za-z_-]{30,180}$/;

function show(message,kind='info'){
 $('viewer-status').textContent=message;
 $('viewer-status').dataset.state=kind;
}
function selectedPreset(){
 const city=$('viewer-city').value;
 const district=$('viewer-district').value;
 return {city,district,camera:cameraState(city,district)};
}
function populateDistricts(){
 const city=$('viewer-city').value,info=CITIES[city]||CITIES.sofia;
 const old=$('viewer-district').value;
 $('viewer-district').replaceChildren(...Object.entries(info.districts).map(([code,p])=>{
  const option=document.createElement('option');
  option.value=code;option.textContent=p.name;
  return option;
 }));
 $('viewer-district').value=Object.hasOwn(info.districts,old)?old:info.center;
 relocate();
}
function relocate(){
 if(!active)return;
 const {camera}=selectedPreset();
 // Camera movements are made inside the official Google Maps renderer.
 // The driving game's OSM graph/terrain never receives Google data.
 active.setAttribute('center',camera.center);
 active.setAttribute('range',String(camera.range));
 active.setAttribute('tilt',String(camera.tilt));
 active.setAttribute('heading',String(camera.heading));
}
function changeMode(){
 if(active)active.setAttribute('mode',$('viewer-mode').value);
}
async function script(){
 if(scriptReady)return scriptReady;
 const key=settings?.browserKey;
 if(!settings?.enabled||!VALID_KEY.test(key||''))
  throw Error('Google 3D Maps is not configured for this application');
 // Browser key must be restricted in Google Cloud to Maps JavaScript API and
 // approved HTTP referrers. It is intentionally not an internal secret.
 const url=new URL(MAPS_JS_URL);
 url.searchParams.set('key',key);
 url.searchParams.set('v','beta');
 url.searchParams.set('libraries','maps3d');
 url.searchParams.set('loading','async');
 url.searchParams.set('language','bg');
 scriptReady=new Promise((resolve,reject)=>{
  const element=document.createElement('script');
  element.async=true;
  element.referrerPolicy='strict-origin-when-cross-origin';
  element.addEventListener('load',resolve,{once:true});
  element.addEventListener('error',()=>reject(Error('Google Maps JS load failed')),{once:true});
  element.src=url.href;
  document.head.append(element);
 });
 try{
  await scriptReady;
  if(!window.google?.maps?.importLibrary)throw Error('Maps API unavailable');
  await window.google.maps.importLibrary('maps3d');
  await customElements.whenDefined('gmp-map-3d');
 }catch(error){scriptReady=null;throw error;}
}
async function start(){
 if(active||!settings?.enabled)return;
 $('viewer-start').disabled=true;
 show('Зареждане на официалния Google Maps 3D преглед…');
 try{
  await script();
  const map=document.createElement('gmp-map-3d');
  map.className='google-3d-map';
  map.setAttribute('aria-label','Фотореалистичен 3D изглед на града от Google Maps');
  map.setAttribute('mode',$('viewer-mode').value);
  const {camera}=selectedPreset();
  map.setAttribute('center',camera.center);
  map.setAttribute('range',String(camera.range));
  map.setAttribute('tilt',String(camera.tilt));
  map.setAttribute('heading',String(camera.heading));
  // Do not hide, overlay or alter Google's built-in logo or legal credits.
  $('viewer-host').replaceChildren(map);
  active=map;
  $('viewer-stop').disabled=false;
  show('3D изгледът е стартиран. Детайлността зависи от покритието на Google.','success');
 }catch{
  show('Google Maps 3D не може да се зареди. Провери API, ограниченията на ключа, таксуването и покритието.','error');
  $('viewer-start').disabled=false;
 }
}
function stop(){
 if(active){active.remove();active=null;}
 $('viewer-stop').disabled=true;
 $('viewer-start').disabled=!settings?.enabled;
 show('3D визуализацията е спряна. Ново отваряне може да бъде таксувано.','info');
}
async function setup(){
 const params=new URLSearchParams(location.search);
 const city=params.get('city');
 if(Object.hasOwn(CITIES,city))$('viewer-city').value=city;
 populateDistricts();
 const district=params.get('district');
 if(Object.hasOwn(CITIES[$('viewer-city').value].districts,district||'')){
  $('viewer-district').value=district;
 }
 $('viewer-city').addEventListener('change',populateDistricts);
 $('viewer-district').addEventListener('change',relocate);
 $('viewer-mode').addEventListener('change',changeMode);
 $('viewer-start').addEventListener('click',()=>void start());
 $('viewer-stop').addEventListener('click',stop);
 window.addEventListener('pagehide',()=>{if(active)active.remove();active=null;});
 show('Проверка на достъпа. Никакви платени 3D данни не се зареждат автоматично.');
 try{
  const response=await fetch(apiUrl('/api/immersive3d/config'),{
   cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)
  });
  if(!response.ok)throw Error('Config unavailable');
  const data=await response.json();
  settings=data?.provider==='google-maps-javascript-3d'&&data?.rawGoogleTilesEnabled===false?data:null;
  if(!settings)throw Error('Unexpected config');
  if(settings.enabled){
   $('viewer-start').disabled=false;
   show('3D режимът е достъпен. Зарежда се само след натискане на бутона.','success');
  }else{
   $('viewer-start').disabled=true;
   show(settings.reason||'3D режимът още не е конфигуриран. OSM играта остава достъпна.','info');
  }
 }catch{
  show('Няма връзка с конфигурацията за 3D Maps. Стандартната игра остава достъпна.','error');
 }
}
void setup();
