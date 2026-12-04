/* Optional Meshopt loader for verified FIRST-PARTY original cars.
 * Experimental opt-in only. Fallback to strict uncompressed source on any
 * network, SHA, manifest, structural or decoder error; no remote URI/skins.
 */
const IDs=['street-fox','iron-v8','aero-r'];
const LODS=['high','ultra'];
const SHA=/^[a-f0-9]{64}$/;
let catalogPromise;
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
 .map(x=>x.toString(16).padStart(2,'0')).join('');
export function inspectOptimizedManifest(data,{id,lod,sourceSha}={}){
 if(!IDs.includes(id)||!LODS.includes(lod)||!SHA.test(sourceSha||'')||
    data?.schemaVersion!==1||data.compression!=='EXT_meshopt_compression'||
    data.productionDefault!==false||data.assets?.length!==6)
  throw Error('Invalid original Meshopt manifest');
 const seen=new Set();
 for(const a of data.assets){
  const key=a.id+'-'+a.lod;
  if(!IDs.includes(a.id)||!LODS.includes(a.lod)||seen.has(key)||
     a.src!=='assets/vehicles3d-meshopt/'+key+'.meshopt.glb'||
     !Number.isInteger(a.bytes)||a.bytes<100||a.bytes>12*1024*1024||
     !SHA.test(a.sha256)||!SHA.test(a.uncompressedSha256))
    throw Error('Unapproved compressed 3D resource');
  seen.add(key);
 }
 const entry=data.assets.find(a=>a.id===id&&a.lod===lod);
 if(!entry||entry.uncompressedSha256!==sourceSha)
  throw Error('Optimized 3D source provenance differs');
 return Object.freeze({...entry});
}
export function inspectMeshoptCarGlb(buffer,{id,lod}={}){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<100||
    buffer.byteLength>12*1024*1024||!IDs.includes(id)||!LODS.includes(lod))
  throw Error('Invalid compressed car');
 const view=new DataView(buffer);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==buffer.byteLength||
    view.getUint32(16,true)!==0x4e4f534a)throw Error('Invalid compressed GLB');
 const size=view.getUint32(12,true);
 if(size<50||size%4||size>buffer.byteLength-28)
  throw Error('Invalid compressed GLB JSON');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,size)));
 if(doc.asset?.version!=='2.0'||
    doc.extensionsRequired?.length!==1||
    doc.extensionsRequired[0]!=='EXT_meshopt_compression'||
    doc.extensionsUsed?.some(x=>x!=='EXT_meshopt_compression')||
    doc.animations?.length||doc.skins?.length||doc.cameras?.length||
    !Array.isArray(doc.nodes)||doc.nodes.length>850||
    doc.images?.length!==4||doc.textures?.length!==4||
    doc.buffers?.some(x=>x.uri)||doc.images?.some(x=>x.uri||x.mimeType!=='image/png')||
    !Array.isArray(doc.bufferViews))
  throw Error('Forbidden resource in original compressed model');
 const names=new Set(doc.nodes.map(x=>x.name));
 if(!['SculptedMonocoque','WheelLeftFront','WheelRightRear','SteeringWheel','DigitalCluster']
   .every(x=>names.has(x)))throw Error('Incomplete compressed car');
 for(const bv of doc.bufferViews){
  const e=bv.extensions?.EXT_meshopt_compression;
  if(!e)continue;
  if(e.buffer!==0||!Number.isInteger(e.byteOffset)||e.byteOffset<0||
     !Number.isInteger(e.byteLength)||e.byteLength<1||e.byteLength>buffer.byteLength||
     !Number.isInteger(e.count)||e.count>100000||
     !['ATTRIBUTES','TRIANGLES','INDICES'].includes(e.mode)||
     !['NONE','OCTAHEDRAL','QUATERNION','EXPONENTIAL'].includes(e.filter||'NONE'))
    throw Error('Invalid Meshopt extension range');
  const end=20+size+8+e.byteOffset+e.byteLength;
  if(end>buffer.byteLength)throw Error('Out of bounds compressed data');
 }
 return doc;
}
async function catalog(){
 if(!catalogPromise)catalogPromise=(async()=>{
  const response=await fetch(new URL('assets/vehicles3d-meshopt/manifest.json',
   document.baseURI),{cache:'force-cache',credentials:'omit'});
  if(!response.ok)throw Error('Optimized manifest unavailable');
  return response.json();
 })().catch(e=>{catalogPromise=null;throw e;});
 return catalogPromise;
}
export async function loadOptionalMeshoptCar(id,lod,sourceSha){
 const entry=inspectOptimizedManifest(await catalog(),{id,lod,sourceSha});
 const url=new URL(entry.src,document.baseURI);
 url.searchParams.set('v',entry.sha256.slice(0,12));
 const response=await fetch(url,{cache:'force-cache',credentials:'omit',
  signal:AbortSignal.timeout(12000)});
 if(!response.ok||Number(response.headers.get('content-length'))>entry.bytes)
  throw Error('Compressed asset missing or oversized');
 const buffer=await response.arrayBuffer();
 if(buffer.byteLength!==entry.bytes||await digest(buffer)!==entry.sha256)
  throw Error('Compressed asset SHA-256 mismatch');
 inspectMeshoptCarGlb(buffer,{id,lod});
 const [{GLTFLoader},{MeshoptDecoder}]=await Promise.all([
  import('/vendor/addons/loaders/GLTFLoader.js'),
  import('/vendor/addons/libs/meshopt_decoder.module.js')
 ]);
 await MeshoptDecoder.ready;
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 const model=await loader.parseAsync(buffer,'');
 if(!model.scene)throw Error('Missing Meshopt decoded glTF scene');
 model.scene.userData.dyrakVehicle=id;
 model.scene.userData.dyrakLod=lod;
 model.scene.userData.meshoptVerified=true;
 return model.scene;
}
