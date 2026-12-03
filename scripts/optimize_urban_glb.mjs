import {readFile,realpath,stat,rename,rm} from 'node:fs/promises';
import {resolve,dirname,join,sep,basename} from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

// Local-only, opt-in content pipeline. The game's GLTFLoader does not include
// Draco or Meshopt decoders, so never introduce such compression extensions.
const root=resolve(import.meta.dirname,'..');
const base=join(root,'public','assets','urban');
function contained(file){
 const r=resolve(file);
 if(!r.startsWith(base+sep)||!r.endsWith('.glb'))throw Error('Use .glb files inside public/assets/urban only');
 return r;
}
export async function inspectOptimizedGlb(file,{maxBytes=2*1024*1024}={}){
 const b=await readFile(file);
 if(b.length<28||b.length>maxBytes)throw Error('GLB exceeds size budget');
 if(b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||
    b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a)
   throw Error('Invalid standalone GLB v2');
 const length=b.readUInt32LE(12);
 if(length<=0||length>b.length-20)throw Error('Invalid GLB JSON chunk');
 const json=JSON.parse(b.subarray(20,20+length).toString('utf8'));
 if(json.asset?.version?.split('.')[0]!=='2')throw Error('Unsupported glTF version');
 const extensions=json.extensionsRequired||[];
 if(extensions.some(n=>['KHR_draco_mesh_compression','EXT_meshopt_compression',
  'KHR_texture_basisu'].includes(n)))throw Error('Model requires unsupported runtime decoder');
 if((json.skins||[]).length||(json.animations||[]).length)
   throw Error('Urban model must be static');
 for(const resource of [...(json.buffers||[]),...(json.images||[])])
   if(typeof resource.uri==='string'&&!resource.uri.startsWith('data:'))
     throw Error('External model references are forbidden');
 let triangles=0;
 for(const mesh of json.meshes||[])for(const primitive of mesh.primitives||[]){
   if(primitive.mode!==undefined&&primitive.mode!==4)throw Error('Only triangle geometry allowed');
   const i=primitive.indices??primitive.attributes?.POSITION;
   const n=json.accessors?.[i]?.count;
   if(!Number.isInteger(n)||n<3)throw Error('Invalid model indices');
   triangles+=Math.floor(n/3);
 }
 if(triangles<1||triangles>12000)throw Error('Urban triangles exceed graphics budget');
 return {bytes:b.length,triangles,sha256:createHash('sha256').update(b).digest('hex')};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: npm run assets:optimize -- public/assets/urban/in.glb public/assets/urban/out.glb');
 const src=contained(input),dest=contained(output);
 if(src===dest)throw Error('Input and output must be different (never overwrite original)');
 if(await realpath(src)!==src)throw Error('Symlinked source is not allowed');
 if(await realpath(dirname(dest))!==base)throw Error('Output directory must be the canonical urban directory');
 try{await stat(dest);throw Error('Output exists; choose a different filename');}
 catch(error){if(error.code!=='ENOENT')throw error;}
 const original=await inspectOptimizedGlb(src,{maxBytes:16*1024*1024});
 const temp=join(base,'.dyrak-'+process.pid+'-'+Date.now()+'.glb');
 const cli=join(root,'node_modules','@gltf-transform','cli','bin','cli.js');
 try{
  const args=[cli,'optimize',src,temp,'--compress','false','--texture-compress','webp'];
  const status=await new Promise((ok,fail)=>{
   const child=spawn(process.execPath,args,{cwd:root,stdio:'inherit',env:{...process.env}});
   child.once('error',fail);child.once('close',code=>ok(code));
  });
  if(status!==0)throw Error('glTF Transform optimization failed');
  const optimized=await inspectOptimizedGlb(temp);
  await rename(temp,dest);
  console.log(JSON.stringify({input:basename(src),output:basename(dest),
   original,optimized,reductionPct:+(100*(1-optimized.bytes/original.bytes)).toFixed(2)},null,2));
  console.log('Review model visually and add a real CC0 author/origin manifest entry before distribution.');
 }finally{await rm(temp,{force:true});}
}
