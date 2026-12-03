import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

// Build-time gate. The production browser receives no developer filesystem APIs.
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const publicRoot=join(base,'public');
const source=await readFile(join(publicRoot,'sofia_urban_policy.js'));
const policy=await import('data:text/javascript;base64,'+source.toString('base64'));
const manifest=JSON.parse(await readFile(join(publicRoot,'assets/urban/manifest.json'),'utf8'));
const assets=policy.validateUrbanManifest(manifest);
const GLB_MAGIC=0x46546c67,JSON_CHUNK=0x4e4f534a;
for(const item of assets){
 const file=resolve(publicRoot,'.'+item.src);
 const bytes=await readFile(file);
 if(bytes.length<20||bytes.length>policy.URBAN_MAX_GLB_BYTES)
   throw new Error(item.id+': GLB exceeds 2 MiB limit or is too small');
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(data.getUint32(0,true)!==GLB_MAGIC||data.getUint32(4,true)!==2||
    data.getUint32(8,true)!==bytes.length||
    data.getUint32(16,true)!==JSON_CHUNK)
   throw new Error(item.id+': invalid binary glTF 2.0 framing');
 const n=data.getUint32(12,true);
 if(n<2||n>bytes.length-20)throw new Error(item.id+': invalid GLB JSON length');
 const json=JSON.parse(bytes.subarray(20,20+n).toString('utf8'));
 if(String(json.asset?.version||'').split('.')[0]!=='2')
   throw new Error(item.id+': unsupported glTF asset version');
 if(json.skins?.length||json.animations?.length)
   throw new Error(item.id+': animated/skinned assets are not supported');
 for(const resource of [...(json.buffers||[]),...(json.images||[])])
   if(typeof resource.uri==='string'&&!resource.uri.startsWith('data:'))
     throw new Error(item.id+': external glTF references are forbidden');
 let tris=0;
 for(const mesh of json.meshes||[])for(const primitive of mesh.primitives||[]){
   if(primitive.mode!==undefined&&primitive.mode!==4)
     throw new Error(item.id+': only triangle primitives are supported');
   const idx=primitive.indices;
   const attr=primitive.attributes?.POSITION;
   const accessor=json.accessors?.[idx??attr];
   if(!Number.isInteger(accessor?.count)||accessor.count<3)
     throw new Error(item.id+': invalid mesh accessor');
   tris+=Math.floor(accessor.count/3);
 }
 if(tris<1||tris>policy.URBAN_MAX_TRIANGLES)
   throw new Error(item.id+': triangles exceed model budget');
 const hash=createHash('sha256').update(bytes).digest('hex');
 console.log(item.id+': CC0 '+item.author+' | '+bytes.length+' bytes | '+tris+
   ' triangles | sha256='+hash);
}
console.log('Urban GLB pack validated: '+assets.length+' optional models');
