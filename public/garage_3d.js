/* First-party GLBs: exact same-origin source paths, SHA256, embedded PNG PBR.
 * No AI inference in the browser, no external textures, no arbitrary URLs. */
const IDS=Object.freeze(['street-fox','iron-v8','aero-r']);
const validId=id=>IDS.includes(id);
let manifestCache;
const rootRelative=path=>new URL(path,document.baseURI);
const sha256=async arraybuffer=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',arraybuffer))]
  .map(x=>x.toString(16).padStart(2,'0')).join('');
export function choose3DQuality({mobile=false,quality='auto'}={}){
 return mobile||quality==='low'||quality==='medium'||quality==='auto'?'low':
   quality==='ultra'?'ultra':'high';
}
export function checkGarage3DManifest(data){
 if(data?.version!==1||data.format!=='glb'||!data.vehicles||
    Object.keys(data.vehicles).length!==IDS.length)
  throw Error('Непълен локален 3D каталог.');
 const safe={};
 for(const id of IDS){
  const entry=data.vehicles[id];
  if(!/^[a-f0-9]{64}$/.test(entry?.svg_sha256||'')||
     !entry.lods||Object.keys(entry.lods).sort().join(',')!=='high,low,ultra')
    throw Error('Невалидна 3D конфигурация за '+id);
  safe[id]={};
  for(const lod of ['low','high','ultra']){
   const info=entry.lods[lod];
   if(info?.src!=='assets/vehicles3d/'+id+'-'+lod+'.glb'||
      !Number.isInteger(info.bytes)||info.bytes<100||info.bytes>(lod==='ultra'?12:lod==='high'?5:2)*1024*1024||
      !Number.isInteger(info.triangles)||info.triangles<250||
      info.triangles>(lod==='ultra'?90000:lod==='high'?35000:5000)||
      info.textures!==(lod==='low'?2:4)||
      info.textureResolution!==(lod==='ultra'?2048:lod==='high'?1024:128)||
      info.normalResolution!==(lod==='ultra'?1024:lod==='high'?512:0)||
      info.detailVersion!==(lod==='ultra'?3:lod==='high'?2:1)||
      info.interior!==(lod!=='low')||
      !/^[a-f0-9]{64}$/.test(info.sha256))
     throw Error('Невалиден GLB манифест: '+id+' '+lod);
   safe[id][lod]=Object.freeze({...info});
  }
 }
 return Object.freeze(safe);
}
async function catalog(){
 if(!manifestCache)manifestCache=(async()=>{
  const url=rootRelative('assets/vehicles3d/manifest.json');
  const response=await fetch(url,{cache:'no-store',credentials:'omit'});
  if(!response.ok)throw Error('GLB каталогът не е достъпен.');
  return checkGarage3DManifest(await response.json());
 })().catch(error=>{manifestCache=null;throw error;});
 return manifestCache;
}
const isPng=bytes=>bytes.length>33 &&
  [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b) &&
  bytes[12]===73&&bytes[13]===72&&bytes[14]===68&&bytes[15]===82;
export function inspectGarageGLB(arraybuffer,{id,lod}){
 if(!validId(id)||!['low','high','ultra'].includes(lod))throw Error('Непознат автомобил или LOD.');
 if(!(arraybuffer instanceof ArrayBuffer)||arraybuffer.byteLength<32||arraybuffer.byteLength>(lod==='ultra'?12:lod==='high'?5:2)*1024*1024)
  throw Error('Невалиден размер на 3D файл.');
 const view=new DataView(arraybuffer),size=arraybuffer.byteLength;
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==size||view.getUint32(16,true)!==0x4e4f534a)
   throw Error('Невалиден GLB 2.0.');
 const length=view.getUint32(12,true);
 if(length<=0||length>size-28||length%4)throw Error('Повреден GLB JSON сегмент.');
 let doc;
 try{doc=JSON.parse(new TextDecoder().decode(new Uint8Array(arraybuffer,20,length)));}
 catch{throw Error('Повреден GLB документ.');}
 if(doc.asset?.version!=='2.0'||doc.extensionsUsed?.length||doc.extensionsRequired?.length||
    doc.animations?.length||doc.skins?.length||doc.cameras?.length||
    doc.materials?.length>40||doc.buffers?.length!==1||doc.buffers[0].uri||
    !Array.isArray(doc.nodes)||doc.nodes.length>(lod==='ultra'?850:lod==='high'?450:160))
   throw Error('Непозволени външни ресурси или разширения.');
 const names=new Set(doc.nodes.map(n=>n.name));
 if(!names.has('DYRAK_'+id.toUpperCase().replaceAll('-','_')+'_'+lod)||
    !['SculptedMonocoque','WheelLeftFront','WheelLeftRear','WheelRightFront','WheelRightRear']
      .every(x=>names.has(x)))throw Error('Непълен 3D автомобил.');
 const cockpit=['SeatCushionLeft','SeatCushionRight','Dashboard','SteeringWheel','DigitalCluster'];
 if(lod!=='low'&&!cockpit.every(x=>names.has(x)))throw Error('Липсва интериор.');
 if(lod==='low'&&cockpit.some(x=>names.has(x)))throw Error('Прекалено тежък мобилен модел.');
 const imageCount=lod==='low'?2:4;
 if(doc.images?.length!==imageCount||doc.textures?.length!==imageCount||
    doc.samplers?.length>4)throw Error('Неправилен брой PBR текстури.');
 const binAt=20+length;
 if(binAt+8>size||view.getUint32(binAt+4,true)!==0x004e4942)
  throw Error('GLB няма вътрешни PBR данни.');
 const binLength=view.getUint32(binAt,true),binOffset=binAt+8;
 if(binOffset+binLength>size||doc.buffers[0].byteLength>binLength)
  throw Error('Повреден GLB бинарен сегмент.');
 const dims=lod==='ultra'?2048:lod==='high'?1024:128;
 for(const im of doc.images){
  if(im.uri||im.mimeType!=='image/png'||!Number.isInteger(im.bufferView))
   throw Error('Външни или непознати PBR изображения не са разрешени.');
  const bv=doc.bufferViews?.[im.bufferView];
  if(!bv||bv.buffer!==0||!Number.isInteger(bv.byteLength)||
     bv.byteLength<36||bv.byteLength>1500000||
     !Number.isInteger(bv.byteOffset??0)||
     (bv.byteOffset??0)+bv.byteLength>binLength)
   throw Error('Невалидни граници на вградена PNG текстура.');
  const offset=binOffset+(bv.byteOffset??0);
  const bytes=new Uint8Array(arraybuffer,offset,bv.byteLength);
  const source='DYRAK_'+id+'_'+lod+'_';
  const suffix=typeof im.name==='string'&&im.name.startsWith(source)?
    im.name.slice(source.length):'';
  const expectedSize=suffix==='paintAlbedo'||suffix==='metallicRoughness'?dims:
    suffix==='paintNormal'||suffix==='carbonWeave'?
    (lod==='ultra'?1024:lod==='high'?512:0):0;
  if(!expectedSize||!isPng(bytes)||view.getUint32(offset+8,false)!==13||
     view.getUint32(offset+16,false)!==expectedSize||
     view.getUint32(offset+20,false)!==expectedSize||bytes[24]!==8||bytes[25]!==6)
   throw Error('Необезопасена или прекалено голяма PBR текстура.');
 }
 for(const tex of doc.textures){
  if(!Number.isInteger(tex.source)||tex.source<0||tex.source>=imageCount||
     (tex.sampler!=null&&(!Number.isInteger(tex.sampler)||tex.sampler>=doc.samplers.length)))
   throw Error('Непозната PBR текстура.');
 }
 const paint=doc.materials?.find(m=>m.name==='DYRAK_Studio_Paint');
 if(!paint?.pbrMetallicRoughness?.baseColorTexture||
    !paint?.pbrMetallicRoughness?.metallicRoughnessTexture||
    (lod!=='low'&&!paint.normalTexture))
  throw Error('Липсват свързани PBR карти за боята.');
 return doc;
}
export async function loadNativeGarageCar(id,{quality='auto',mobile=false,preferMeshopt=false}={}){
 if(!validId(id))throw Error('Непознат DYRAK автомобил.');
 const lod=choose3DQuality({quality,mobile});
 const entry=(await catalog())[id][lod];
 if(preferMeshopt&&!mobile&&lod!=='low'){
  try{
   const {loadOptionalMeshoptCar}=await import('/graphics4_meshopt.js');
   return await loadOptionalMeshoptCar(id,lod,entry.sha256);
  }catch(error){
   // Fail closed to the established verified PNG source GLB, never a CDN.
   console.warn('DYRAK Meshopt unavailable, using verified GLB:',
     String(error?.message||error));
  }
 }
 const url=rootRelative(entry.src);
 url.searchParams.set('v',entry.sha256.slice(0,12));
 const response=await fetch(url,{cache:'force-cache',credentials:'omit',
   signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Неуспешно зареден локален 3D автомобил.');
 const size=Number(response.headers.get('content-length'));
 if(size>entry.bytes)throw Error('Размерът на модела е променен.');
 const buffer=await response.arrayBuffer();
 if(buffer.byteLength!==entry.bytes||await sha256(buffer)!==entry.sha256)
  throw Error('SHA-256 проверката на 3D модела не успя.');
 inspectGarageGLB(buffer,{id,lod});
 const {GLTFLoader}=await import('/vendor/addons/loaders/GLTFLoader.js');
 const parsed=await new GLTFLoader().parseAsync(buffer,'');
 if(!parsed?.scene)throw Error('GLTFLoader не успя да създаде 3D сцената.');
 parsed.scene.userData.dyrakVehicle=id;
 parsed.scene.userData.dyrakLod=lod;
 return parsed.scene;
}
