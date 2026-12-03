import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';

// Only the original source-pinned Khronos CC BY 4.0 asset may be transformed.
// Derived asset keeps attribution, variant mapping, and independent SHA proof.
const root=resolve(import.meta.dirname,'..');
const base=join(root,'public','assets','cars');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function inspectLod(){
 const manifest=JSON.parse(await readFile(join(base,'carconcept-manifest.json'),'utf8'));
 const original=await readFile(join(base,'CarConcept.glb'));
 const bytes=await readFile(join(base,'CarConcept_LOD1.glb'));
 const lod=manifest.lod;
 if(!lod||manifest.license!=='CC-BY-4.0'||manifest.trademarkNotice!==true||
    manifest.author!=='Eric Chadwick'||sha(original)!==manifest.sha256||
    lod.license!==manifest.license||lod.author!==manifest.author||
    lod.sourceSha256!==manifest.sha256||
    lod.generator!=='@gltf-transform/cli@4.5.0 simplify --ratio 0.45 --error 0.001'||
    lod.path!=='/assets/cars/CarConcept_LOD1.glb'||
    lod.bytes!==bytes.length||sha(bytes)!==lod.sha256)
  throw Error('CarConcept LOD provenance, license, source or digest mismatch');
 if(bytes.length<28||bytes.length>original.length||
    bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)
  throw Error('CarConcept LOD not a smaller self-contained GLB 2.0');
 const length=bytes.readUInt32LE(12);
 if(length<2||length>bytes.length-20)throw Error('Invalid LOD JSON chunk');
 const json=JSON.parse(bytes.subarray(20,20+length).toString('utf8'));
 const required=json.extensionsRequired||[];
 if(required.some(s=>['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(s)))
  throw Error('LOD needs a missing browser decoder');
 if((json.skins||[]).length||(json.animations||[]).length)
  throw Error('LOD cannot have rigs/animations');
 for(const item of [...json.buffers||[],...json.images||[]])
  if(item.uri&&!item.uri.startsWith('data:'))throw Error('LOD has external resources');
 let tris=0;
 const mapped=new Set();
 for(const mesh of json.meshes||[])for(const primitive of mesh.primitives||[]){
  if(primitive.mode!==undefined&&primitive.mode!==4)throw Error('Nontriangle LOD geometry');
  const index=primitive.indices??primitive.attributes?.POSITION;
  const count=json.accessors?.[index]?.count;
  if(!Number.isInteger(count)||count<3)throw Error('Invalid LOD indices');
  tris+=Math.floor(count/3);
  for(const entry of primitive.extensions?.KHR_materials_variants?.mappings||[])
   for(const i of entry.variants||[])mapped.add(i);
 }
 const names=(json.extensions?.KHR_materials_variants?.variants||[]).map(x=>x.name);
 const expected=['Carmine Candy','Pearly Swirly','Torched Graphite'];
 if(expected.some(name=>!names.includes(name)||!mapped.has(names.indexOf(name)))||
    tris!==lod.triangles||tris>=manifest.triangles)
  throw Error('LOD triangle reduction or 3 original variants failed');
 return {originalBytes:original.length,lodBytes:bytes.length,
  originalTriangles:manifest.triangles,lodTriangles:tris,
  bytesSavedPct:+(100*(1-bytes.length/original.length)).toFixed(2),
  trianglesSavedPct:+(100*(1-tris/manifest.triangles)).toFixed(2),
  variants:names,sha256:sha(bytes),licenses:[manifest.license,lod.license]};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 try{console.log(JSON.stringify(await inspectLod(),null,2));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
