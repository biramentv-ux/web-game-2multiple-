import {build} from 'esbuild';
import {copyFile,mkdir,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
// Bundle the MIT library locally; no CDN and no extra Three.js instance.
// 'three' remains external, satisfied by the game's existing import map.
const root=resolve(import.meta.dirname,'..');
const output=join(root,'public','vendor','three-mesh-bvh.module.js');
await mkdir(join(root,'public','vendor'),{recursive:true});
await build({
 entryPoints:['three-mesh-bvh'],
 absWorkingDir:root,
 outfile:output,
 bundle:true,
 platform:'browser',
 format:'esm',
 target:['es2022'],
 external:['three'],
 minify:true,
 legalComments:'inline',
 sourcemap:false,
 logLevel:'warning'
});
// MIT license must accompany the local redistributable bundle.
await copyFile(join(root,'node_modules','three-mesh-bvh','LICENSE'),
  join(root,'public','vendor','three-mesh-bvh-LICENSE.txt'));
const bytes=(await stat(output)).size;
if(bytes<1000||bytes>550000)throw Error('Unexpected three-mesh-bvh bundle size: '+bytes);
console.log('Pinned local BVH vendor ready: '+bytes+' bytes');
