/* Independent integrity and decode gate for optional original Meshopt GLBs.
 * Decoder verification happens offline. Production uncompressed fallback
 * remains the authoritative source until browser loader is separately gated.
 */
import {NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..');
const base=join(root,'public','assets','vehicles3d');
const out=join(root,'public','assets','vehicles3d-meshopt');
const sha=x=>createHash('sha256').update(x).digest('hex');
const source=JSON.parse(await readFile(join(base,'manifest.json'),'utf8'));
const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
if(manifest.schemaVersion!==1||manifest.compression!=='EXT_meshopt_compression'||
 manifest.productionDefault!==false||manifest.assets?.length!==6)
 throw Error('Wrong optimized asset catalog');
await MeshoptDecoder.ready;
const io=new NodeIO()
 .registerExtensions([EXTMeshoptCompression])
 .registerDependencies({'meshopt.decoder':MeshoptDecoder});
for(const item of manifest.assets){
 if(!['street-fox','iron-v8','aero-r'].includes(item.id)||
    !['high','ultra'].includes(item.lod)||
    item.src!=='assets/vehicles3d-meshopt/'+item.id+'-'+item.lod+'.meshopt.glb')
  throw Error('Unsafe Meshopt variant name');
 const original=source.vehicles[item.id].lods[item.lod];
 if(original.sha256!==item.uncompressedSha256)throw Error('Stale source asset');
 const bytes=await readFile(join(out,item.id+'-'+item.lod+'.meshopt.glb'));
 if(bytes.length!==item.bytes||sha(bytes)!==item.sha256||bytes.length>12*1024*1024)
  throw Error('Unverified optimized GLB');
 if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length)throw Error('Not glTF 2.0');
 const jsonLength=bytes.readUInt32LE(12);
 const json=JSON.parse(bytes.subarray(20,20+jsonLength).toString('utf8'));
 if(!json.extensionsRequired?.includes('EXT_meshopt_compression')||
   json.extensionsRequired.some(x=>x!=='EXT_meshopt_compression')||
   (json.images||[]).some(x=>x.uri)||json.buffers?.some(x=>x.uri))
  throw Error('Unapproved compressed extension or external resource');
 const doc=await io.readBinary(new Uint8Array(bytes));
 const names=new Set(doc.getRoot().listNodes().map(x=>x.getName()));
 for(const required of ['SculptedMonocoque','WheelLeftFront','WheelRightRear',
  'SteeringWheel','DigitalCluster'])
  if(!names.has(required))throw Error('Missing decoded original part '+required);
 if(doc.getRoot().listTextures().length!==4)throw Error('PBR map count changed');
 if(doc.getRoot().listMeshes().length<30)throw Error('Decoded mesh topology too small');
 console.log('verified meshopt',item.id,item.lod,bytes.length,'bytes');
}
console.log('Verified 6/6 optional original Meshopt GLBs');
