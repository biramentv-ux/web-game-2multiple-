import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdir, copyFile } from 'node:fs/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'public', 'vendor');
await mkdir(vendor, { recursive: true });
await build({
  entryPoints: [join(root, 'public', 'playcanvas_preview_app.mjs')],
  outfile: join(vendor, 'playcanvas-preview.js'),
  platform: 'browser', format: 'esm', bundle: true,
  minify: true, target: ['es2022'], legalComments: 'inline',
  logLevel: 'warning'
});
// MIT requires inclusion of copyright and license in redistributed copies.
await copyFile(join(root, 'node_modules', 'playcanvas', 'LICENSE'),
  join(vendor, 'PLAYCANVAS_LICENSE.txt'));
console.log('PlayCanvas preview and attribution bundled for local and Pages builds.');
