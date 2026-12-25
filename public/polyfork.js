import * as THREE from '/vendor/three.module.js';

/**
 * Dyrak Racing optional Polyfork GLB skins.
 * External mesh files are retrieved from Polyfork's own CDN on user opt-in.
 * This module does not include or redistribute Polyfork mesh data, source .mjs,
 * logos, trademark assets or premium files. Server physics remains unchanged.
 * Asset catalogue: https://github.com/lucas-martinic/polyfork-catalog
 * Terms: https://polyfork.dev/licensing (checked 2026-12-02).
 */
export const SKINS = Object.freeze([
  Object.freeze({id:'procedural',name:'DYRAK / стандартна 3D кола',asset:null}),
  Object.freeze({id:'dyrak-street-fox-3d',name:'DYRAK Street Fox 3D · Original',source:'dyrak3d',vehicle:'street-fox'}),
  Object.freeze({id:'dyrak-iron-v8-3d',name:'DYRAK Iron V8 3D · Original',source:'dyrak3d',vehicle:'iron-v8'}),
  Object.freeze({id:'dyrak-aero-r-3d',name:'DYRAK Aero R 3D · Original',source:'dyrak3d',vehicle:'aero-r'}),
  Object.freeze({id:'dyrak-vortex-gt',name:'DYRAK Vortex GT · Original',label:'Vortex GT',asset:null,source:'dyrak-procedural'}),
  Object.freeze({id:'dyrak-obsidian-rs',name:'DYRAK Obsidian RS · Original',label:'Obsidian RS',asset:null,source:'dyrak-procedural'}),
  Object.freeze({id:'hatchback-80s-e95554',name:'RETRO HATCHBACK',asset:'hatchback-80s-e95554'}),
  Object.freeze({id:'muscle-car-60s-524d46',name:'RETRO MUSCLE',asset:'muscle-car-60s-524d46'}),
  Object.freeze({id:'boxy-sedan-70s-7d55f7',name:'RETRO SEDAN',asset:'boxy-sedan-70s-7d55f7'}),
  Object.freeze({id:'khronos-concept-carmine',name:'Khronos Car Concept · Carmine Candy',asset:null,source:'khronos',variant:'carmine'}),
  Object.freeze({id:'khronos-concept-pearl',name:'Khronos Car Concept · Pearly Swirly',asset:null,source:'khronos',variant:'pearl'}),
  Object.freeze({id:'khronos-concept-graphite',name:'Khronos Car Concept · Torched Graphite',asset:null,source:'khronos',variant:'graphite'})
]);
const BY_ID=new Map(SKINS.map(item=>[item.id,item]));
export const MAX_GLB_BYTES=3*1024*1024;
export const MAX_TRIANGLES=25000;
export const MAX_NATIVE_TRIANGLES=60000; // first-party verified only; external model budget unchanged
const CDN='https://polyfork.dev/cdn/';
const GLB_MAGIC=0x46546c67;
const JSON_MAGIC=0x4e4f534a;
export function safeSkinId(id) { return BY_ID.has(id)?id:'procedural'; }
export function assetPageUrl(id){
  const skin=BY_ID.get(id);
  return skin?.source==='khronos'?'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept':
    skin?.asset?'https://polyfork.dev/asset/'+skin.asset:null;
}
export function assetGlbUrl(id){
  const skin=BY_ID.get(id);
  return skin?.asset?CDN+skin.asset+'.glb':null;
}

/** Check GLB framing, embedded-only resources and budget before GLTF parsing. */
export function inspectGlb(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>MAX_GLB_BYTES)
    throw new Error('GLB файлът е невалиден или твърде голям.');
  const view=new DataView(buffer);
  if(view.getUint32(0,true)!==GLB_MAGIC||view.getUint32(4,true)!==2||
     view.getUint32(8,true)!==buffer.byteLength||
     view.getUint32(16,true)!==JSON_MAGIC)throw new Error('Невалиден GLB 2.0 формат.');
  const len=view.getUint32(12,true);
  if(len<=0||len>buffer.byteLength-20)throw new Error('Невалиден GLB JSON сегмент.');
  let document;
  try {
    document=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,len)));
  }catch{throw new Error('Невалиден GLB JSON документ.');}
  if(document.asset?.version?.split('.')[0]!=='2')throw new Error('Неподдържан glTF формат.');
  for(const entry of [...(document.buffers||[]),...(document.images||[])])
    if(typeof entry.uri==='string' && !entry.uri.startsWith('data:'))
      throw new Error('Не се разрешават допълнителни външни GLB ресурси.');
  return document;
}
function normalizeMesh(scene,triangleLimit=MAX_TRIANGLES){
  // The car is visual-only. Normalize to the original 2.5 × 5 m collision envelope.
  const root=scene;
  let tris=0;
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const geo=obj.geometry;
    tris+=geo?.index?.count ? Math.ceil(geo.index.count/3)
      : Math.ceil((geo?.attributes?.position?.count||0)/3);
  });
  if(tris<1||tris>triangleLimit)throw new Error('Моделът е над графичния бюджет.');
  const content=new THREE.Group();
  content.add(root);
  let bbox=new THREE.Box3().setFromObject(content);
  let size=bbox.getSize(new THREE.Vector3());
  if(![size.x,size.y,size.z].every(Number.isFinite)||Math.max(size.x,size.y,size.z)<.01)
    throw new Error('Невалидни размери на 3D обекта.');
  if(size.x>size.z*1.3){root.rotation.y=Math.PI/2;bbox=new THREE.Box3().setFromObject(content);
    size=bbox.getSize(new THREE.Vector3());}
  const scale=Math.min(2.42/Math.max(.001,size.x),4.72/Math.max(.001,size.z),
    1.94/Math.max(.001,size.y),5);
  content.scale.setScalar(scale);
  bbox=new THREE.Box3().setFromObject(content);
  const center=bbox.getCenter(new THREE.Vector3());
  const floor=bbox.min.y;
  content.position.set(-center.x,.12-floor,-center.z);
  const wrapper=new THREE.Group();
  wrapper.add(content);
  wrapper.userData.polyfork=true;
  return wrapper;
}
async function loadAsset(id){
  const skin=BY_ID.get(id);
  if(skin?.source==='dyrak-procedural'){
    const quality=typeof document!=='undefined'?document.querySelector('#graphics')?.value:'auto';
    const mobile=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;
    if(skin.id==='dyrak-obsidian-rs'){
      const {createObsidianRS,obsidianDetail}=await import('/obsidian_rs.js');
      return normalizeMesh(createObsidianRS({quality,mobile}),obsidianDetail({quality,mobile}).maxTriangles);
    }
    const {createVortexGT,vortexDetail}=await import('/vortex_gt.js');
    return normalizeMesh(createVortexGT({quality,mobile}),vortexDetail({quality,mobile}).maxTriangles);
  }
  if(skin?.source==='dyrak3d'){
    const {loadNativeGarageCar}=await import('/garage_3d.js');
    const quality=typeof document!=='undefined'?document.querySelector('#graphics')?.value:'auto';
    const mobile=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;
    return normalizeMesh(await loadNativeGarageCar(skin.vehicle,{quality,mobile}),MAX_NATIVE_TRIANGLES);
  }
  if(skin?.source==='khronos'){
    const {loadKhronosConcept,MAX_CAR_TRIANGLES}=await import('/khronos_car.js');
    const quality=typeof document!=='undefined'?document.querySelector('#graphics')?.value:'auto';
    return normalizeMesh(await loadKhronosConcept(skin.variant,{quality}),MAX_CAR_TRIANGLES);
  }
  const url=assetGlbUrl(id);
  if(!url)throw new Error('Непознат Polyfork модел.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try {
    const response=await fetch(url,{signal:controller.signal,mode:'cors',credentials:'omit'});
    if(!response.ok)throw new Error('Polyfork CDN: HTTP '+response.status);
    const length=Number(response.headers.get('content-length'));
    if(length>MAX_GLB_BYTES)throw new Error('Прекалено голям 3D файл.');
    const buffer=await response.arrayBuffer();
    inspectGlb(buffer);
    const {GLTFLoader}=await import('/vendor/addons/loaders/GLTFLoader.js');
    const gltf=await new GLTFLoader().parseAsync(buffer,'');
    if(!gltf?.scene)throw new Error('Неуспешно зареден 3D модел.');
    return normalizeMesh(gltf.scene);
  }finally{clearTimeout(timer);}
}
export function createPolyforkSkins(onStatus=()=>{}){
  let selected='procedural',template=null,pending=0;
  function disposeProcedural(group){
    if(!group?.getObjectByName('DYRAK Vortex GT / original cosmetic')&&!group?.getObjectByName('DYRAK Obsidian RS / original cosmetic'))return;
    const geometries=new Set(),materials=new Set();
    group.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  }
  const attached=new Set();
  function detach(node){
    if(!node)return;
    const visual=node.userData.polyforkOverlay;
    if(visual){node.remove(visual);node.userData.polyforkOverlay=null;}
    for(const child of node.children)child.visible=true;
    node.userData.polyforkSelection='procedural';
    attached.delete(node);
  }
  async function select(id){
    const value=safeSkinId(id);
    selected=value;
    pending++;
    const token=pending;
    for(const node of [...attached])detach(node);
    disposeProcedural(template);template=null;
    if(value==='procedural'){
      onStatus('Оригинален DYRAK автомобил · без външни файлове.');
      return;
    }
    onStatus(BY_ID.get(value)?.source==='dyrak-procedural'?
      'Генериране на оригиналния '+BY_ID.get(value).label+' · локална геометрия…':
      BY_ID.get(value)?.source==='dyrak3d'?
      'Проверка на оригинален DYRAK 3D GLB и SHA-256…':
      BY_ID.get(value)?.source==='khronos'?
      'Проверка на Khronos CarConcept · около 10 MB, CC BY 4.0…':
      'Зареждане на външен 3D модел…');
    try {
      const loaded=await loadAsset(value);
      if(token!==pending){disposeProcedural(loaded);return;}
      template=loaded;
      onStatus(BY_ID.get(value)?.source==='dyrak-procedural'?
        BY_ID.get(value).label+' · оригинален локален 3D автомобил, само визуален стил.':
        BY_ID.get(value)?.source==='dyrak3d'?
        'Оригинален DYRAK 3D модел · локален GLB, SHA-256 проверен.':
        BY_ID.get(value)?.source==='khronos'?
        'CarConcept активен · © 2024 Darmstadt Graphics Group / Eric Chadwick · CC BY 4.0. Логата са марки на Khronos.':
        '3D моделът е активен само на това устройство.');
    }catch(error){
      if(token!==pending)return;
      template=null;selected='procedural';
      onStatus('Моделът е недостъпен или не премина проверката. Върнах стандартния DYRAK автомобил.');
      console.warn('Polyfork visual fallback',String(error?.message||error));
    }
  }
  function apply(node){
    if(!node || !template || selected==='procedural')return;
    if(node.userData.polyforkSelection===selected)return;
    detach(node);
    const overlay=template.clone(true); // only one local driver needs this skin
    if(['dyrak3d','dyrak-procedural'].includes(BY_ID.get(selected)?.source)){
      overlay.userData.dyrakWheelGroups=['WheelLeftFront','WheelRightFront','WheelLeftRear','WheelRightRear']
        .map(name=>overlay.getObjectByName(name)).filter(Boolean);
    }
    node.add(overlay);
    // Preserve the lightweight original vehicle contact AO under custom 3D skins.
    for(const child of node.children)
      child.visible=child===overlay||child.name==='Soft vehicle contact shadow';
    node.userData.polyforkOverlay=overlay;
    node.userData.polyforkSelection=selected;
    attached.add(node);
  }
  function animate(node,telemetry,dt){
    const wheels=node?.userData?.polyforkOverlay?.userData?.dyrakWheelGroups;
    if(!wheels?.length)return;
    const spin=(Number.isFinite(telemetry?.speed)?telemetry.speed:0)*Math.min(.06,Math.max(0,dt))/.495;
    const steer=Number.isFinite(telemetry?.wheelAngle)?telemetry.wheelAngle:0;
    for(const wheel of wheels){
      wheel.rotation.x-=spin;
      if(wheel.name.endsWith('Front'))wheel.rotation.y+=(steer-wheel.rotation.y)*Math.min(1,dt*12);
    }
  }
  return {select,apply,animate,detach,get selected(){return selected;}};
}
