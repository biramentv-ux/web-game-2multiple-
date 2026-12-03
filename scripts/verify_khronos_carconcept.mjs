import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {createHash} from 'node:crypto';

// Copyright 2024 Darmstadt Graphics Group GmbH, Eric Chadwick; CC BY 4.0.
// Trademark logos in the source retain their own rights.
const root=resolve(import.meta.dirname,'..');
const file=join(root,'public','assets','cars','CarConcept.glb');
const manifestFile=join(root,'public','assets','cars','carconcept-manifest.json');
const upstreamSha='391795d5e3f7daa5519ec2e077e8def16bcecdd7';
const size=10267996;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const gitBlob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');

export async function inspect({writeManifest=false,required=false}={}){
 let bytes;
 try{bytes=await readFile(file);}
 catch(error){
  if(error.code==='ENOENT'&&!required)return {installed:false};
  throw error;
 }
 if(bytes.length!==size||gitBlob(bytes)!==upstreamSha)
  throw new Error('Unapproved CarConcept release: source Git blob/size mismatch');
 if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)
  throw new Error('Invalid GLB 2.0 framing');
 const len=bytes.readUInt32LE(12);
 if(len<2||len>bytes.length-20)throw new Error('Invalid glTF JSON length');
 const json=JSON.parse(bytes.subarray(20,20+len).toString('utf8'));
 if(json.asset?.version?.split('.')[0]!=='2')throw new Error('Unsupported asset version');
 if((json.extensionsRequired||[]).some(e=>
   ['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(e)))
  throw new Error('CarConcept requires unsupported runtime decoder');
 for(const entry of [...(json.buffers||[]),...(json.images||[])])
  if(typeof entry.uri==='string'&&!entry.uri.startsWith('data:'))
   throw new Error('CarConcept contains remote assets');
 let triangles=0;
 for(const mesh of json.meshes||[])for(const primitive of mesh.primitives||[]){
  if(primitive.mode!==undefined&&primitive.mode!==4)throw new Error('Unsupported primitive');
  const i=primitive.indices??primitive.attributes?.POSITION;
  const n=json.accessors?.[i]?.count;
  if(!Number.isInteger(n)||n<3)throw new Error('Invalid primitive indices');
  triangles+=Math.floor(n/3);
 }
 if(triangles<1||triangles>300000)throw new Error('CarConcept exceeds 300K triangles');
 const variants=(json.extensions?.KHR_materials_variants?.variants||[]).map(x=>x.name);
 const expected=['Carmine Candy','Pearly Swirly','Torched Graphite'];
 if(expected.some(n=>!variants.includes(n)))throw new Error('Missing advertised CarConcept variants: '+JSON.stringify(variants));
 const manifest={
  id:'khronos-carconcept',path:'/assets/cars/CarConcept.glb',
  bytes:bytes.length,sha256:sha(bytes),sourceGitBlob:upstreamSha,
  upstreamCommit:'e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea',
  source:'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept',
  author:'Eric Chadwick',copyright:'© 2024 Darmstadt Graphics Group GmbH',
  license:'CC-BY-4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  trademarkNotice:true,
  logos:'Khronos and 3D Commerce marks are trademarks of their respective owners; no endorsement',
  triangles,variants
 };
 if(writeManifest){
  await mkdir(dirname(manifestFile),{recursive:true});
  await writeFile(manifestFile,JSON.stringify(manifest,null,2)+'\n');
 }else{
  const actual=JSON.parse(await readFile(manifestFile,'utf8'));
  if(actual.sha256!==manifest.sha256||actual.sourceGitBlob!==upstreamSha||
     actual.bytes!==size||actual.triangles!==triangles||
     actual.license!=='CC-BY-4.0'||actual.trademarkNotice!==true)
   throw new Error('CarConcept provenance manifest failed validation');
 }
 return {installed:true,bytes:size,sha256:manifest.sha256,triangles,variants};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 try{
  console.log(JSON.stringify(await inspect({
   writeManifest:process.argv.includes('--write-manifest'),
   required:process.argv.includes('--required')}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
