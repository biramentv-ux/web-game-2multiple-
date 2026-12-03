/* Original 3D garage car GLBs, stored on the same origin. Loads only signed-by-hash
 * immutable assets that survived build-time checking. Zero AI inference in browser. */
const IDS=Object.freeze(['street-fox','iron-v8','aero-r']);
const validId=id=>IDS.includes(id);
let manifestCache;
const rootRelative=path=>new URL(path,document.baseURI);
const sha256=async arraybuffer=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',arraybuffer))]
  .map(x=>x.toString(16).padStart(2,'0')).join('');
export function choose3DQuality({mobile=false,quality='auto'}={}){
 return mobile||quality==='low'||quality==='medium'||quality==='auto'?'low':'high';
}
export function checkGarage3DManifest(data){
 if(data?.version!==1||data.format!=='glb'||!data.vehicles||
    Object.keys(data.vehicles).length!==IDS.length)throw Error('Непълен локален 3D каталог.');
 const safe={};
 for(const id of IDS){
  const entry=data.vehicles[id];
  if(!/^[a-f0-9]{64}$/.test(entry?.svg_sha256||'')||
     !entry.lods||Object.keys(entry.lods).sort().join(',')!=='high,low')
    throw Error('Невалидна 3D конфигурация за '+id);
  safe[id]={};
  for(const lod of ['low','high']){
   const info=entry.lods[lod];
   if(info?.src!=='assets/vehicles3d/'+id+'-'+lod+'.glb'||
      !Number.isInteger(info.bytes)||info.bytes<100||info.bytes>2*1024*1024||
      !Number.isInteger(info.triangles)||info.triangles<250||info.triangles>(lod==='high'?18000:5000)||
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
export function inspectGarageGLB(arraybuffer,{id,lod}){
 if(!(arraybuffer instanceof ArrayBuffer)||arraybuffer.byteLength<32||arraybuffer.byteLength>2*1024*1024)
  throw Error('Невалиден размер на 3D файл.');
 const view=new DataView(arraybuffer);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==arraybuffer.byteLength||view.getUint32(16,true)!==0x4e4f534a)
   throw Error('Невалиден GLB 2.0.');
 const length=view.getUint32(12,true);
 if(length<=0||length>arraybuffer.byteLength-28||length%4)
   throw Error('Повреден GLB JSON сегмент.');
 let doc;
 try{doc=JSON.parse(new TextDecoder().decode(new Uint8Array(arraybuffer,20,length)));}
 catch{throw Error('Повреден GLB документ.');}
 if(doc.asset?.version!=='2.0'||doc.extensionsUsed?.length||doc.extensionsRequired?.length||
    doc.images?.length||doc.textures?.length||doc.animations?.length||doc.skins?.length||
    doc.cameras?.length||doc.materials?.length>20||
    doc.buffers?.length!==1||doc.buffers[0].uri||
    !Array.isArray(doc.nodes)||doc.nodes.length>160)
   throw Error('Непозволени външни ресурси или разширения.');
 const names=new Set(doc.nodes.map(n=>n.name));
 if(!names.has('DYRAK_'+id.toUpperCase().replaceAll('-','_')+'_'+lod)||
    !['SculptedMonocoque','WheelLeftFront','WheelLeftRear','WheelRightFront','WheelRightRear']
      .every(x=>names.has(x)))throw Error('Непълен 3D автомобил.');
 return doc;
}
export async function loadNativeGarageCar(id,{quality='auto',mobile=false}={}){
 if(!validId(id))throw Error('Непознат DYRAK автомобил.');
 const lod=choose3DQuality({quality,mobile});
 const entry=(await catalog())[id][lod];
 const url=rootRelative(entry.src);
 url.searchParams.set('v',entry.sha256.slice(0,12)); // immutable versioned URL, never stale across releases
 const response=await fetch(url,{
  cache:'force-cache',credentials:'omit',signal:AbortSignal.timeout(12000)
 });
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
