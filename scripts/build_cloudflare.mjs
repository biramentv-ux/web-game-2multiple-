import {cp,copyFile,mkdir,readdir,readFile,stat,writeFile,rm} from 'node:fs/promises';
import {resolve,join,dirname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {verifyGarageAssets} from './garage_svg.mjs';
import {verifyGarage3D} from './verify_garage_3d.mjs';
import './verify_graphics_meshopt.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateManifest:verifyVectorBadges}=require('./vector_badges.cjs');
const root=resolve(import.meta.dirname,'..'); const source=join(root,'public');const dist=join(root,'dist','cloudflare');
const vendor=[['three/build/three.module.js','vendor/three.module.js'],['three/build/three.core.js','vendor/three.core.js'],['three/examples/jsm/loaders/GLTFLoader.js','vendor/addons/loaders/GLTFLoader.js'],['three/examples/jsm/libs/meshopt_decoder.module.js','vendor/addons/libs/meshopt_decoder.module.js'],['three/examples/jsm/utils/BufferGeometryUtils.js','vendor/addons/utils/BufferGeometryUtils.js']];
await verifyGarageAssets();await verifyGarage3D();verifyVectorBadges();
if(dist!==join(root,'dist','cloudflare'))throw Error('Unsafe output');
await rm(dist,{recursive:true,force:true}); await mkdir(dist,{recursive:true});await cp(source,dist,{recursive:true});
for(const [a,b] of vendor){const dest=join(dist,b);await mkdir(dirname(dest),{recursive:true});await copyFile(join(root,'node_modules',a),dest);}
for(const file of ['vendor/postprocessing.module.js','vendor/three-mesh-bvh.module.js'])if((await stat(join(dist,file))).size<1024)throw Error('Missing vendor '+file);
const car=await readFile(join(dist,'assets','cars','CarConcept.glb')); if(car.length!==11778688||createHash('sha256').update(car).digest('hex')!=='c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b')throw Error('CarConcept provenance mismatch');
await copyFile(join(root,'deploy','cloudflare-headers'),join(dist,'_headers'));
let revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Missing exact Git SHA');
await writeFile(join(dist,'deployment-info.json'),JSON.stringify({app:'Dyrak Racing',type:'cloudflare-static-client',gitSha:revision,backend:'https://dyrak-racing-multiplayer.onrender.com'},null,2)+'\n');
async function scan(dir){let files=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())files.push(...await scan(p));else if(e.isFile())files.push(p);else throw Error('Refusing special file '+p);}return files;}
const files=await scan(dist);if(files.length>20000)throw Error('Free file count exceeded');for(const f of files){if((await stat(f)).size>25*1024*1024)throw Error('Free asset size exceeded '+f);const rel=relative(dist,f).split(sep).join('/');if(rel.includes('..'))throw Error('Unsafe path');}
console.log(`Cloudflare export ${files.length} files, ${revision}`);
