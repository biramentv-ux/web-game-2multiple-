// Production GLB gate: first-party original geometry, bounded internal PBR maps, SHA-256.
// No data URI, external network requests, texture extensions, scripts or textures from unknown sources.
import {readFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {VEHICLE_IDS,verifyGarageAssets} from './garage_svg.mjs';
const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const DEFAULT=join(ROOT,'public','assets','vehicles3d');
const GARAGE=join(ROOT,'public','assets','garage');
const sha=x=>createHash('sha256').update(x).digest('hex');
const MODES=['low','high','ultra'];
const LIMIT_BYTES=Object.freeze({low:2*1024*1024,high:5*1024*1024,ultra:12*1024*1024});
const LIMIT_TRIANGLES=Object.freeze({low:5000,high:35000,ultra:90000});
const PNG_HEADER=Buffer.from([137,80,78,71,13,10,26,10]);
export function inspectGarageGLB(bytes,{id,lod}){
 if(!VEHICLE_IDS.includes(id)||!MODES.includes(lod))throw Error('Unknown vehicle or LOD');
 if(!Buffer.isBuffer(bytes)||bytes.length<32||bytes.length>LIMIT_BYTES[lod])
  throw Error('GLB byte budget exceeded');
 const magic=bytes.readUInt32LE(0),version=bytes.readUInt32LE(4),length=bytes.readUInt32LE(8);
 if(magic!==0x46546c67||version!==2||length!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)
  throw Error('Invalid GLB header');
 const jsonLength=bytes.readUInt32LE(12);
 if(jsonLength<=0||jsonLength>bytes.length-28||jsonLength%4)throw Error('Invalid GLB JSON chunk');
 let doc;
 try{doc=JSON.parse(bytes.subarray(20,20+jsonLength).toString('utf8'));}
 catch{throw Error('Invalid glTF JSON');}
 if(doc.asset?.version!=='2.0'||doc.extensionsUsed?.length||doc.extensionsRequired?.length)
  throw Error('Unsupported or extended GLB');
 if(doc.skins?.length||doc.animations?.length||doc.cameras?.length||doc.materials?.length>40)
  throw Error('Forbidden embedded GLB resource');
 if(!Array.isArray(doc.buffers)||doc.buffers.length!==1||doc.buffers[0].uri||
   !Array.isArray(doc.nodes)||!Array.isArray(doc.meshes)||doc.nodes.length>(lod==='ultra'?850:lod==='high'?450:160))
  throw Error('Invalid embedded-only scene');
 const names=new Set(doc.nodes.map(n=>n.name));
 if(!names.has('DYRAK_'+id.toUpperCase().replaceAll('-','_')+'_'+lod)||
    !['WheelLeftFront','WheelRightFront','WheelLeftRear','WheelRightRear','SculptedMonocoque']
      .every(x=>names.has(x)))throw Error('Missing native car geometry/wheels');
 const interior=['SeatCushionLeft','SeatCushionRight','Dashboard','SteeringWheel','DigitalCluster'];
 if(lod!=='low'&&!interior.every(x=>names.has(x)))throw Error('High LOD cockpit missing');
 if(lod==='low'&&interior.some(x=>names.has(x)))throw Error('Low LOD includes heavy cockpit');
 // All PBR textures must be actual PNGs embedded in the sole GLB BIN chunk.
 const expected=lod==='low'?2:4;
 if(!Array.isArray(doc.images)||doc.images.length!==expected||
    !Array.isArray(doc.textures)||doc.textures.length!==expected||
    doc.samplers?.length>4)throw Error('Unexpected GLB embedded PBR texture count');
 const binHeader=20+jsonLength;
 if(binHeader+8>bytes.length||bytes.readUInt32LE(binHeader+4)!==0x004e4942)
  throw Error('Missing GLB binary chunk');
 const binLength=bytes.readUInt32LE(binHeader),start=binHeader+8;
 if(start+binLength>bytes.length||doc.buffers[0].byteLength>binLength)
  throw Error('Invalid GLB binary chunk bounds');
 for(const [index,img] of doc.images.entries()){
  if(img.uri||img.mimeType!=='image/png'||!Number.isInteger(img.bufferView))
   throw Error('External or non-PNG PBR resource forbidden');
  const view=doc.bufferViews?.[img.bufferView];
  if(!view||view.buffer!==0||!Number.isInteger(view.byteLength)||view.byteLength<36||
      view.byteLength>450000||!Number.isInteger(view.byteOffset??0)||
      (view.byteOffset??0)+view.byteLength>binLength)
   throw Error('Embedded texture bufferView exceeds budget');
  const begin=start+(view.byteOffset??0);
  const png=bytes.subarray(begin,begin+view.byteLength);
  const resolutionByName=Object.freeze({
    paintAlbedo:lod==='ultra'?2048:lod==='high'?1024:128,
    metallicRoughness:lod==='ultra'?2048:lod==='high'?1024:128,
    paintNormal:lod==='ultra'?1024:512,
    carbonWeave:lod==='ultra'?1024:512
  });
  const imageName='DYRAK_'+id+'_'+lod+'_';
  const suffix=typeof img.name==='string'&&img.name.startsWith(imageName)?
    img.name.slice(imageName.length):'';
  const expectedSize=resolutionByName[suffix];
  if(!expectedSize||!png.subarray(0,8).equals(PNG_HEADER)||png.toString('ascii',12,16)!=='IHDR'||
     png.readUInt32BE(8)!==13||png[24]!==8||png[25]!==6||
     png.readUInt32BE(16)!==expectedSize||png.readUInt32BE(20)!==expectedSize)
   throw Error('Invalid or over-budget embedded PNG image '+index);
 }
 for(const tex of doc.textures){
  if(!Number.isInteger(tex.source)||tex.source<0||tex.source>=expected||
     (tex.sampler!=null&&(!Number.isInteger(tex.sampler)||tex.sampler>=doc.samplers.length)))
   throw Error('GLB texture references unknown source');
 }
 const glass=doc.materials?.find(m=>m.name==='DYRAK_LaminatedGlass');
 if(!glass||glass.pbrMetallicRoughness==null)
  throw Error('Missing authored laminated glass material');
 const paint=doc.materials?.find(m=>m.name==='DYRAK_Studio_Paint');
 if(!paint?.pbrMetallicRoughness?.baseColorTexture||
    !paint?.pbrMetallicRoughness?.metallicRoughnessTexture||
    (lod!=='low'&&!paint.normalTexture))
  throw Error('PBR paint map bundle not bound to car material');
 if(lod!=='low'&&!doc.materials.some(m=>m.alphaMode==='BLEND'))
  throw Error('High LOD must expose transparent cockpit glazing');
 let triangles=0;
 for(const mesh of doc.meshes)for(const primitive of mesh.primitives||[]){
   if((primitive.mode??4)!==4||primitive.attributes?.POSITION==null)
     throw Error('Expected triangles only');
   const idx=doc.accessors?.[primitive.indices],pos=doc.accessors?.[primitive.attributes.POSITION];
   const count=idx?idx.count:pos?.count;
   if(!Number.isInteger(count)||count<=0||count%3)throw Error('Triangle accessor invalid');
   triangles+=count/3;
 }
 if(triangles<250||triangles>LIMIT_TRIANGLES[lod])
  throw Error('Triangle count out of budget');
 return {triangles,materials:doc.materials?.length||0,nodes:doc.nodes.length,textures:expected};
}
export async function verifyGarage3D({directory=DEFAULT,garage=GARAGE}={}){
 await verifyGarageAssets({dir:garage});
 const svg=JSON.parse(await readFile(join(garage,'manifest.json'),'utf8'));
 const manifest=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
 if(manifest.version!==1||manifest.format!=='glb'||!manifest.vehicles||
   Object.keys(manifest.vehicles).length!==VEHICLE_IDS.length)
   throw Error('Invalid 3D garage manifest');
 const files=new Set(['manifest.json']);
 for(const id of VEHICLE_IDS){
  const entry=manifest.vehicles[id];
  if(entry?.svg_sha256!==svg.vehicles[id].sha256||
     Object.keys(entry.lods||{}).sort().join(',')!=='high,low,ultra')
    throw Error('Car source SVG or LOD catalogue mismatch: '+id);
  for(const lod of MODES){
   const info=entry.lods[lod],name=id+'-'+lod+'.glb',src='assets/vehicles3d/'+name;
   if(info?.src!==src||!/^[a-f0-9]{64}$/.test(info.sha256)||
      !Number.isInteger(info.bytes)||info.bytes<100||info.bytes>LIMIT_BYTES[lod]||
      info.textures!==(lod==='low'?2:4)||
      info.textureResolution!==(lod==='ultra'?2048:lod==='high'?1024:128)||
      info.normalResolution!==(lod==='ultra'?1024:lod==='high'?512:0)||
      info.interior!==(lod!=='low')||
      info.detailVersion!==(lod==='ultra'?3:lod==='high'?2:1))
    throw Error('Unexpected PBR GLB manifest entry');
   const bytes=await readFile(join(directory,name));
   const observed=inspectGarageGLB(bytes,{id,lod});
   if(bytes.length!==info.bytes||sha(bytes)!==info.sha256||
      observed.triangles!==info.triangles||observed.textures!==info.textures)
    throw Error('Car GLB size/hash/triangles/textures mismatch: '+id+' '+lod);
   files.add(name);
  }
  if(!(entry.lods.ultra.triangles>entry.lods.high.triangles &&
       entry.lods.high.triangles>entry.lods.low.triangles))
    throw Error('Car LODs are not differentiated');
 }
 const actual=(await readdir(directory)).filter(x=>x.endsWith('.glb')||x==='manifest.json').sort();
 if(actual.join('|')!==[...files].sort().join('|'))
  throw Error('Unknown file in garage 3D assets');
 return {vehicles:VEHICLE_IDS.length,lods:VEHICLE_IDS.length*3};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 verifyGarage3D().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
