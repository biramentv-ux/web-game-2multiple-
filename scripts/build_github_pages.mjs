import {cp,copyFile,mkdir,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {resolve,join,dirname,relative,sep} from 'node:path';
import {verifyGarageAssets} from './garage_svg.mjs';
import {verifyGarage3D} from './verify_garage_3d.mjs';
import './verify_graphics_meshopt.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateManifest:verifyVectorBadges}=require('./vector_badges.cjs');

// First-party static export only. Multiplayer state, 6-DoF physics, rooms,
// geodata and WebSocket services remain on the existing Render backend.
const root=resolve(import.meta.dirname,'..');
const source=join(root,'public');
export const PAGES_BASE='/web-game-2multiple-/';
export const TARGET_ORIGIN='https://biramentv-ux.github.io';
const app=join(root,'dist','github-pages');
const codeTypes=new Set(['.js','.mjs','.html','.css']);
const vendorFiles=[
 ['three/build/three.module.js','vendor/three.module.js'],
 ['three/build/three.core.js','vendor/three.core.js'],
 ['three/examples/jsm/loaders/GLTFLoader.js','vendor/addons/loaders/GLTFLoader.js'],
 ['three/examples/jsm/libs/meshopt_decoder.module.js','vendor/addons/libs/meshopt_decoder.module.js'],
 ['three/examples/jsm/utils/BufferGeometryUtils.js','vendor/addons/utils/BufferGeometryUtils.js']
];
const pathSuffix=(name)=>name.slice(name.lastIndexOf('.')).toLowerCase();
async function listFiles(base,dir=base){
 const found=[];
 for(const item of await readdir(dir,{withFileTypes:true})){
  const file=join(dir,item.name);
  if(item.isDirectory())found.push(...await listFiles(base,file));
  else if(item.isFile())found.push(relative(base,file).split(sep).join('/'));
  else throw Error('Refusing symlink/special file in static Pages output: '+file);
 }
 return found;
}
export function rewriteSource(sourceText,fileNames,{base=PAGES_BASE,kind='js'}={}){
 if(!/^\/[a-z0-9-]+\/$/.test(base))throw Error('Unsafe GitHub Pages base');
 const known=new Set(fileNames);
 // Rewrite quoted root-absolute URLs only when a local asset exists.
 // Do not touch '/api/...', '/ws', remote origins or developer comments with
 // unrelated paths. The original source/native bundles remain untouched.
 const re=/(["'`])\/([a-zA-Z0-9][a-zA-Z0-9._/-]*)(\?[^"'`\s<>]*)?\1/g;
 let out=sourceText.replace(re,(whole,quote,path,query='')=>{
  if(!known.has(path)&&!([...known].some(file=>file.startsWith(path)&&path.endsWith('/'))))
   return whole;
  return quote+base+path+query+quote;
 });
 if(kind==='html'){
  out=out.replaceAll('href="/"','href="'+base+'"');
 } else if(kind==='js'&&sourceText.includes('const SHELL=[')){
  out=out.replace("  '/',","  '"+base+"',");
 }
 return out;
}
export async function buildPages({output=app}={}){
 if(process.env.GITHUB_REPOSITORY&&process.env.GITHUB_REPOSITORY!=='biramentv-ux/web-game-2multiple-')
  throw Error('Pages export is restricted to the Dyrak Racing repository');
 if(resolve(output)===resolve(source))throw Error('Refusing to overwrite source assets');
 // AI SVGs must pass the same pre-publish gate as local previews.
 await verifyGarageAssets();
await verifyGarage3D();
 verifyVectorBadges(); // independently verify optional Baidu vector emblems
 await rm(output,{recursive:true,force:true});
 await mkdir(output,{recursive:true});
 await cp(source,output,{recursive:true,force:true});
 // Node serves these vendor paths through server.js. Static Pages cannot, so
 // use exact pinned local npm package resources.
 for(const [from,to] of vendorFiles){
  const dst=join(output,to);
  await mkdir(dirname(dst),{recursive:true});
  await copyFile(join(root,'node_modules',from),dst);
 }
 for(const file of ['vendor/postprocessing.module.js','vendor/three-mesh-bvh.module.js']){
  if((await stat(join(output,file))).size<1024)
   throw Error('Missing built first-party vendor module: '+file);
 }
 const files=await listFiles(output);
 const manifest=JSON.parse(await readFile(join(output,'assets','cars','carconcept-manifest.json'),'utf8'));
 if(manifest.bytes!==11778688||
    manifest.sha256!=='c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b')
  throw Error('CarConcept asset provenance does not match verified 3D source');
 if((await stat(join(output,'assets','cars','CarConcept.glb'))).size!==manifest.bytes)
  throw Error('CarConcept binary missing from GitHub Pages package');
 for(const file of files){
  if(!codeTypes.has(pathSuffix(file)))continue;
  const target=join(output,file);
  let content=await readFile(target,'utf8');
  content=rewriteSource(content,files,{kind:file.endsWith('.html')?'html':'js'});
  await writeFile(target,content);
 }
 // The path is scoped to the project, not the account-wide github.io root.
 const appManifest=join(output,'manifest.webmanifest');
 const config=JSON.parse(await readFile(appManifest,'utf8'));
 config.id=PAGES_BASE;
 config.scope=PAGES_BASE;
 config.start_url=PAGES_BASE;
 for(const icon of config.icons||[]){
  if(icon.src.startsWith('/'))icon.src=PAGES_BASE+icon.src.slice(1);
 }
 await writeFile(appManifest,JSON.stringify(config,null,2)+'\n');
 // The app validates both source hash and path before loading Khronos GLB.
 // The Pages runtime receives the identically scoped path in source AND JSON.
 manifest.path=PAGES_BASE+manifest.path.replace(/^\//,'');
 if(manifest.lod){
   const lod=join(output,'assets','cars','CarConcept_LOD1.glb');
   const original=await readFile(lod);
   const hash=(await import('node:crypto')).createHash('sha256').update(original).digest('hex');
   if(original.length!==manifest.lod.bytes||hash!==manifest.lod.sha256)
     throw Error('CarConcept LOD bytes/hash mismatch in static Pages artifact');
   manifest.lod.path=PAGES_BASE+manifest.lod.path.replace(/^\//,'');
 }
 await writeFile(join(output,'assets','cars','carconcept-manifest.json'),
  JSON.stringify(manifest,null,2)+'\n');
 // Future optional urban assets may be added with project-scoped paths.
 const cityManifest=join(output,'assets','urban','manifest.json');
 const city=JSON.parse(await readFile(cityManifest,'utf8'));
 for(const item of city.assets||[]){
  if(item.src?.startsWith('/'))item.src=PAGES_BASE+item.src.slice(1);
 }
 await writeFile(cityManifest,JSON.stringify(city,null,2)+'\n');
 await writeFile(join(output,'.nojekyll'),'');
 const revision=process.env.GITHUB_SHA||'local-build';
 await writeFile(join(output,'deployment-info.json'),JSON.stringify({
  app:'Dyrak Racing',type:'static-pages-client',version:1,
  gitSha:revision,pagesBase:PAGES_BASE,backend:'https://dyrak-racing-multiplayer.onrender.com'
 },null,2)+'\n');
 return {output,files:files.length,base:PAGES_BASE,carConceptBytes:manifest.bytes};
}

if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 try{
  console.log(JSON.stringify(await buildPages(),null,2));
 }catch(e){console.error(e.stack||e.message);process.exitCode=1;}
}
