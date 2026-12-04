import { cp, copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import {verifyGarageAssets} from './garage_svg.mjs';
import {verifyGarage3D} from './verify_garage_3d.mjs';
import './verify_graphics_meshopt.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateManifest:verifyVectorBadges}=require('./vector_badges.cjs');

// This script packages FIRST-PARTY web assets into a local native WebView.
// Native WSS/API calls continue over HTTPS to the existing Render backend.
// No Capacitor server.url: remote code is not the native app entrypoint.
const root=resolve(import.meta.dirname,'..');
const source=join(root,'public');
const output=join(root,'mobile','www');
const server=(process.env.DYRAK_PUBLIC_ORIGIN || 'https://dyrak-racing-multiplayer.onrender.com')
  .replace(/\/$/,'');
if(!/^https:\/\/[a-z0-9.-]+(?::443)?$/i.test(server))
  throw new Error('DYRAK_PUBLIC_ORIGIN must be an HTTPS origin without path or credentials');
await verifyGarageAssets();
await verifyGarage3D();
 verifyVectorBadges(); // independently verify optional Baidu vector emblems
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
// postinstall builds a self-contained BVH ESM bundle with 'three' external.
// A native package must never silently omit an imported vendor resource.
const bvhVendor=join(source,'vendor','three-mesh-bvh.module.js');
if((await stat(bvhVendor)).size<1000)throw Error('Missing local BVH vendor bundle');
if((await stat(join(source,'vendor','postprocessing.module.js'))).size<5000)
 throw Error('Missing bundled Postprocessing shader module');
await cp(source,output,{recursive:true,force:true});
await mkdir(join(output,'vendor'),{recursive:true});
for(const renderer of ['three.module.js','three.core.js']){
  await copyFile(join(root,'node_modules','three','build',renderer),
    join(output,'vendor',renderer));
}
// The optional Polyfork visual layer must use the exact same Three.js version
// in both browser and Capacitor packages; keep addons first-party / local.
for(const addon of ['loaders/GLTFLoader.js','utils/BufferGeometryUtils.js',
 'libs/meshopt_decoder.module.js']){
  const target=join(output,'vendor','addons',addon);
  await mkdir(join(target,'..'),{recursive:true});
  await copyFile(join(root,'node_modules','three','examples','jsm',addon),target);
}
const htmlPath=join(output,'index.html');
const html=await readFile(htmlPath,'utf8');
if(!html.includes('<head>'))throw new Error('Native app HTML has no <head>');
const replacement=`<head><script>window.DYRAK_SERVER_ORIGIN=${JSON.stringify(server)};window.DYRAK_NATIVE_BUILD=true;</script>`;
await writeFile(htmlPath,html.replace('<head>',replacement));
console.log('Native web bundle ready: '+output+' | backend: '+server);
