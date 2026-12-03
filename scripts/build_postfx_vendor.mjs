import {build} from 'esbuild';
import {copyFile,mkdir,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
// Pin the official zlib licensed library, keep the same Three.js module instance.
const root=resolve(import.meta.dirname,'..');
const output=join(root,'public','vendor','postprocessing.module.js');
await mkdir(join(root,'public','vendor'),{recursive:true});
await build({entryPoints:['postprocessing'],absWorkingDir:root,outfile:output,
 bundle:true,platform:'browser',format:'esm',target:['es2022'],
 external:['three'],minify:true,legalComments:'inline',logLevel:'warning'});
await copyFile(join(root,'node_modules','postprocessing','LICENSE.md'),
 join(root,'public','vendor','postprocessing-LICENSE.txt'));
const bytes=(await stat(output)).size;
if(bytes<5000||bytes>900000)throw Error('Unexpected Postprocessing bundle size '+bytes);
console.log('Pinned postfx browser module ready: '+bytes+' bytes');
