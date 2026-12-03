/* Khronos glTF-Sample-Assets CarConcept. Optional, click-to-load, source-pinned.
 * Attribution: © 2024 Darmstadt Graphics Group GmbH, Eric Chadwick,
 * CC BY 4.0. Khronos/3D Commerce marks are separate trademarks.
 * This module does not claim endorsement by Khronos.
 */
import * as THREE from '/vendor/three.module.js';

export const CAR_ID='khronos-carconcept';
export const MAX_CAR_BYTES=12*1024*1024;
export const MAX_CAR_TRIANGLES=300000;
export const VARIANTS=Object.freeze({
  carmine:'Carmine Candy',
  pearl:'Pearly Swirly',
  graphite:'Torched Graphite'
});
const MANIFEST_URL='/assets/cars/carconcept-manifest.json';
const imported=new Map();
const PROJECT_BASE=typeof location!=='undefined'&&location.protocol==='https:'&&
 location.hostname==='biramentv-ux.github.io'&&
 location.pathname.startsWith('/web-game-2multiple/')?'/web-game-2multiple-/':'/';
export function chooseCarConceptDetail({mobile=(typeof matchMedia==='function'&&
  matchMedia('(pointer:coarse)').matches),quality='auto'}={}){
 return mobile||quality==='low'||quality==='medium'?'lod1':'full';
}

const digestHex=async buffer=>{
  if(!globalThis.crypto?.subtle)throw new Error('Без сигурен SHA-256 WebCrypto контекст.');
  const digest=await crypto.subtle.digest('SHA-256',buffer);
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
};

export function verifyCarManifest(manifest){
  if(!manifest || manifest.id!==CAR_ID || manifest.license!=='CC-BY-4.0' ||
    manifest.sourceGitBlob!=='c0f38c989a78cc4ba63253b5338705e0afb0142f' ||
    manifest.path!==PROJECT_BASE+'assets/cars/CarConcept.glb' ||
    manifest.bytes!==11778688 ||
    !/^[0-9a-f]{64}$/.test(manifest.sha256||'') ||
    manifest.author!=='Eric Chadwick' ||
    manifest.licenseUrl!=='https://creativecommons.org/licenses/by/4.0/' ||
    manifest.trademarkNotice!==true)
    throw new Error('CarConcept: липсва проверен източник или лиценз.');
  if(manifest.lod!==undefined){
    const lod=manifest.lod;
    if(lod.path!==PROJECT_BASE+'assets/cars/CarConcept_LOD1.glb'||
      lod.bytes!==8114752||
      lod.sha256!=='05cefa873c9ae55caffc8f114e472508eece5341dea00fd1788948c1eff67f81'||
      lod.triangles!==108676||lod.sourceSha256!==manifest.sha256||
      lod.author!=='Eric Chadwick'||lod.license!=='CC-BY-4.0')
      throw Error('CarConcept: LOD източникът не е проверен.');
  }
  return manifest;
}

export function inspectCarConcept(buffer,manifest,detail='full'){
  verifyCarManifest(manifest);
  const asset=detail==='lod1'?manifest.lod:manifest;
  if(!asset||!['lod1','full'].includes(detail))throw Error('Непознат CarConcept LOD.');
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==asset.bytes ||
    buffer.byteLength>MAX_CAR_BYTES||buffer.byteLength<28)
    throw new Error('CarConcept: неправилен размер на GLB.');
  const dv=new DataView(buffer);
  if(dv.getUint32(0,true)!==0x46546c67 || dv.getUint32(4,true)!==2 ||
    dv.getUint32(8,true)!==buffer.byteLength || dv.getUint32(16,true)!==0x4e4f534a)
    throw new Error('CarConcept: невалиден GLB 2.0.');
  const length=dv.getUint32(12,true);
  if(length<=0||length>buffer.byteLength-20)throw new Error('CarConcept: повреден JSON сегмент.');
  let document;
  try {document=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));}
  catch{throw new Error('CarConcept: повреден glTF документ.');}
  if(document.asset?.version?.split('.')[0]!=='2')throw new Error('CarConcept: неподдържан glTF.');
  const unsupported=['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'];
  if((document.extensionsRequired||[]).some(e=>unsupported.includes(e)))
    throw new Error('CarConcept: изисква неподдържан декодер.');
  if((document.skins||[]).length)throw new Error('CarConcept: skinned rig не е разрешен.');
  for(const image of [...(document.buffers||[]),...(document.images||[])])
    if(typeof image.uri==='string'&&!image.uri.startsWith('data:'))
      throw new Error('CarConcept: външни GLB ресурси не са разрешени.');
  let triangles=0;
  for(const mesh of document.meshes||[])for(const primitive of mesh.primitives||[]){
    if(primitive.mode!==undefined&&primitive.mode!==4)
      throw new Error('CarConcept: нужна е триъгълна геометрия.');
    const n=document.accessors?.[primitive.indices??primitive.attributes?.POSITION]?.count;
    if(!Number.isInteger(n)||n<3)throw new Error('CarConcept: невалидна мрежа.');
    triangles+=Math.floor(n/3);
  }
  if(triangles<1||triangles>MAX_CAR_TRIANGLES||
    (detail==='lod1'&&triangles!==asset.triangles))
    throw new Error('CarConcept: прекалено голям графичен бюджет.');
  return {document,triangles};
}

async function retrieve(detail='full',timeout=24000){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
  try{
    const response=await fetch(MANIFEST_URL,{signal:ctrl.signal,credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw new Error('CarConcept: липсва провереният каталог.');
    const manifest=verifyCarManifest(await response.json());
    const asset=detail==='lod1'?manifest.lod:manifest;
    if(!asset)throw Error('CarConcept LOD not available');
    const model=await fetch(asset.path,{signal:ctrl.signal,credentials:'same-origin',cache:'force-cache'});
    if(!model.ok)throw new Error('CarConcept: моделът не е инсталиран.');
    const length=Number(model.headers.get('content-length'));
    if(Number.isFinite(length)&&length>MAX_CAR_BYTES)
      throw new Error('CarConcept: файлът надхвърля допустимия размер.');
    const buffer=await model.arrayBuffer();
    const inspected=inspectCarConcept(buffer,manifest,detail);
    if(await digestHex(buffer)!==asset.sha256)
      throw new Error('CarConcept: SHA-256 проверката не успя.');
    const {GLTFLoader}=await import('/vendor/addons/loaders/GLTFLoader.js');
    const gltf=await new GLTFLoader().parseAsync(buffer,'');
    if(!gltf?.scene)throw new Error('CarConcept: неуспешен glTF импорт.');
    gltf.scene.updateMatrixWorld(true);
    return {scene:gltf.scene,parser:gltf.parser,document:inspected.document};
  }finally{clearTimeout(timer);}
}
function source(detail='full'){
  // One verified binary fetch per detail level, three paint variants share buffers.
  if(!imported.has(detail))
    imported.set(detail,retrieve(detail).catch(error=>{imported.delete(detail);throw error;}));
  return imported.get(detail);
}

function resolveMaterialVariant(parser,document,object,variantIndex){
  const association=parser.associations?.get(object);
  const mesh=document.meshes?.[association?.meshes];
  const primitive=mesh?.primitives?.[association?.primitives];
  const mappings=primitive?.extensions?.KHR_materials_variants?.mappings||[];
  const mapping=mappings.find(m=>(m.variants||[]).includes(variantIndex));
  return Number.isInteger(mapping?.material)?mapping.material:null;
}

export async function loadKhronosConcept(variant='carmine',options={}){
  if(!Object.hasOwn(VARIANTS,variant))throw new Error('Непозната цветова версия на CarConcept.');
  const detail=chooseCarConceptDetail(options);
  const {scene,parser,document}=await source(detail);
  const names=document.extensions?.KHR_materials_variants?.variants||[];
  const target=names.findIndex(v=>v.name===VARIANTS[variant]);
  if(variant!=='carmine'&&target<0)
    throw new Error('CarConcept: липсва избраният материален вариант.');
  const original=[],clones=[];
  scene.traverse(node=>original.push(node));
  const result=scene.clone(true);
  result.traverse(node=>clones.push(node));
  if(original.length!==clones.length)throw new Error('CarConcept: несъвместима йерархия.');
  const mutations=[];
  if(target>=0){
    for(let i=0;i<original.length;i++){
      if(!original[i].isMesh)continue;
      const materialIndex=resolveMaterialVariant(parser,document,original[i],target);
      if(materialIndex!==null)mutations.push([clones[i],await parser.getDependency('material',materialIndex)]);
    }
  }
  for(const [mesh,material] of mutations)mesh.material=material;
  result.userData.khronosCarConcept=true;
  result.userData.khronosDetail=detail;
  result.userData.khronosVariant=variant;
  return result;
}
