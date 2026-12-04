/* Offline Meshopt variants of original, checksum-pinned DYRAK cars.
 * Experimental download-ready assets only; uncompressed first-party GLBs
 * remain the production fallback until browser decoder QA is complete.
 * Never modifies the trusted source manifest or default GLB parser.
 */
import {NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression} from '@gltf-transform/extensions';
import {meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..');
const base=join(root,'public','assets','vehicles3d');
const out=join(root,'public','assets','vehicles3d-meshopt');
const sha=x=>createHash('sha256').update(x).digest('hex');
const original=JSON.parse(await readFile(join(base,'manifest.json'),'utf8'));
await MeshoptEncoder.ready;await MeshoptDecoder.ready;
await mkdir(out,{recursive:true});
const io=new NodeIO()
 .registerExtensions([EXTMeshoptCompression])
 .registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const result={schemaVersion:1,compression:'EXT_meshopt_compression',
  productionDefault:false,
  note:'Optional, first-party GLBs with meshopt geometry compression; embedded source PNG PBR textures remain unchanged.',
  assets:[]};
for(const id of ['street-fox','iron-v8','aero-r'])for(const lod of ['high','ultra']){
 const entry=original.vehicles[id].lods[lod];
 const bytes=await readFile(join(base,id+'-'+lod+'.glb'));
 if(bytes.length!==entry.bytes||sha(bytes)!==entry.sha256)
  throw Error('Original car checksum mismatch: '+id+' '+lod);
 const doc=await io.readBinary(new Uint8Array(bytes));
 await doc.transform(meshopt({encoder:MeshoptEncoder,level:'high'}));
 const compressed=Buffer.from(await io.writeBinary(doc));
 if(!compressed.length||compressed.length>12*1024*1024)
  throw Error('Compressed GLB outside expected budget');
 const filename=id+'-'+lod+'.meshopt.glb';
 await writeFile(join(out,filename),compressed);
 result.assets.push({id,lod,src:'assets/vehicles3d-meshopt/'+filename,
   bytes:compressed.length,sha256:sha(compressed),
   uncompressedSha256:entry.sha256,
   geometryExtension:'EXT_meshopt_compression'});
 console.log(id,lod,bytes.length,'→',compressed.length,'bytes');
}
await writeFile(join(out,'manifest.json'),JSON.stringify(result,null,2)+'\n');
console.log('Meshopt original variants generated:',result.assets.length);
