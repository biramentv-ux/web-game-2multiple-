// Strict static GLB gate: no remote dependencies, hash pinned, small geometry budgets.
import {readFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {VEHICLE_IDS,verifyGarageAssets} from './garage_svg.mjs';
const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const DEFAULT=join(ROOT,'public','assets','vehicles3d');
const GARAGE=join(ROOT,'public','assets','garage');
const sha=x=>createHash('sha256').update(x).digest('hex');
const MODES=['low','high'];
export function inspectGarageGLB(bytes,{id,lod}){
 if(!Buffer.isBuffer(bytes)||bytes.length<32||bytes.length>2*1024*1024)throw Error('GLB byte budget exceeded');
 const magic=bytes.readUInt32LE(0),version=bytes.readUInt32LE(4),length=bytes.readUInt32LE(8);
 if(magic!==0x46546c67||version!==2||length!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)
  throw Error('Invalid GLB header');
 const jsonLength=bytes.readUInt32LE(12);
 if(jsonLength<=0||jsonLength>bytes.length-28||jsonLength%4)throw Error('Invalid GLB JSON chunk');
 let doc;
 try{doc=JSON.parse(bytes.subarray(20,20+jsonLength).toString('utf8'));}catch{throw Error('Invalid glTF JSON');}
 if(doc.asset?.version!=='2.0'||doc.extensionsUsed?.length||doc.extensionsRequired?.length)
  throw Error('Unsupported or extended GLB');
 if(doc.images?.length||doc.textures?.length||doc.skins?.length||doc.animations?.length||
   doc.cameras?.length||doc.materials?.length>20)
  throw Error('Forbidden embedded GLB resource');
 if(!Array.isArray(doc.buffers)||doc.buffers.length!==1||doc.buffers[0].uri||
   !Array.isArray(doc.nodes)||!Array.isArray(doc.meshes)||doc.nodes.length>160)
  throw Error('Invalid embedded-only scene');
 const names=new Set(doc.nodes.map(n=>n.name));
 if(!names.has('DYRAK_'+id.toUpperCase().replaceAll('-','_')+'_'+lod)||
    !['WheelLeftFront','WheelRightFront','WheelLeftRear','WheelRightRear','SculptedMonocoque']
      .every(x=>names.has(x)))throw Error('Missing native car geometry/wheels');
 let triangles=0;
 for(const mesh of doc.meshes)for(const primitive of mesh.primitives||[]){
   if((primitive.mode??4)!==4||primitive.attributes?.POSITION==null)
     throw Error('Expected triangles only');
   const idx=doc.accessors?.[primitive.indices];
   const pos=doc.accessors?.[primitive.attributes.POSITION];
   const count=idx?idx.count:pos?.count;
   if(!Number.isInteger(count)||count<=0||count%3)throw Error('Triangle accessor invalid');
   triangles+=count/3;
 }
 if(triangles<250||triangles>(lod==='high'?18000:5000))throw Error('Triangle count out of budget');
 return {triangles,materials:doc.materials?.length||0,nodes:doc.nodes.length};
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
     Object.keys(entry.lods||{}).sort().join(',')!=='high,low')
    throw Error('Car source SVG or LOD catalogue mismatch: '+id);
  for(const lod of MODES){
   const info=entry.lods[lod],name=id+'-'+lod+'.glb',src='assets/vehicles3d/'+name;
   if(info?.src!==src||!/^[a-f0-9]{64}$/.test(info.sha256)||
      !Number.isInteger(info.bytes)||info.bytes<100||info.bytes>2*1024*1024)
    throw Error('Unexpected car GLB manifest entry');
   const bytes=await readFile(join(directory,name));
   const observed=inspectGarageGLB(bytes,{id,lod});
   if(bytes.length!==info.bytes||sha(bytes)!==info.sha256||
      observed.triangles!==info.triangles)
    throw Error('Car GLB size/hash/triangles mismatch: '+id+' '+lod);
   files.add(name);
  }
  if(!(entry.lods.high.triangles>entry.lods.low.triangles))
    throw Error('Car LODs are not differentiated');
 }
 const actual=(await readdir(directory)).filter(x=>x.endsWith('.glb')||x==='manifest.json').sort();
 if(actual.join('|')!==[...files].sort().join('|'))
  throw Error('Unknown file in garage 3D assets');
 return {vehicles:VEHICLE_IDS.length,lods:VEHICLE_IDS.length*2};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 verifyGarage3D().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1;});
