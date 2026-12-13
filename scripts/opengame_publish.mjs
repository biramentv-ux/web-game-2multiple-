#!/usr/bin/env node
/** Publish an already validated OpenGame worktree as an isolated PR.
 * This never edits main, deploys, restarts an engine, or bypasses GitHub CI.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, realpathSync, rmdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowedChange, parseGitStatus } from './opengame_agent.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = 'biramentv-ux/web-game-2multiple-';
const VISUAL_JS = /^public\/(?:graphics(?:4_shadows|4_meshopt|5_cars|5_weather|6_webgpu|_pacing|_qa_report)?|postfx|postfx_policy|celestial_sky|road_microdetail|sofia_(?:lighting|materials|facade_pbr|roof_shapes|building_colors|city_assets|spatial_reflections)|garage_(?:3d|3d_preview|reflections)|vehicle_city_reflections|car_lod_policy|vector_garage)\.js$/;
const ASSET = /^public\/(?:assets\/(?:textures|environment|images)\/|textures\/|images\/)[a-zA-Z0-9_./-]+\.(?:png|webp|jpg|jpeg|svg)$/;
const DOC = /^docs\/[a-zA-Z0-9_./-]+\.md$/;

export function isAutoPublishable(name) {
  return isAllowedChange(name) && !name.split('/').includes('..') &&
    (VISUAL_JS.test(name) || ASSET.test(name) || DOC.test(name));
}

function git(args, cwd = REPO) {
  return execFileSync('git', args, { cwd, encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
}
function hasSymlinkComponent(root, relative) {
  let current = root;
  for (const piece of relative.split('/')) {
    current = path.join(current, piece);
    if (lstatSync(current).isSymbolicLink()) return true;
  }
  return false;
}
function checkedRun(program, args, cwd) {
  const result = spawnSync(program, args, {cwd, stdio:'inherit', windowsHide:true});
  if (result.error || result.status !== 0) throw new Error(program + ' failed (' + (result.status ?? result.error?.code) + ')');
}
function parseArgs(argv) {
  if (argv.length !== 4 || argv[0] !== '--worktree' || argv[2] !== '--branch') {
    throw new Error('Usage: opengame_publish.mjs --worktree PATH --branch agent/opengame-ID');
  }
  const worktree = path.resolve(argv[1]);
  const branch = argv[3];
  if (!/^agent\/opengame-[0-9]{14}-[0-9]+$/.test(branch)) throw new Error('Invalid OpenGame branch');
  return {worktree, branch};
}
function run(argv) {
  const {worktree, branch} = parseArgs(argv);
  const localCommon = realpathSync(path.resolve(REPO, git(['rev-parse','--git-common-dir'])));
  const worktreeCommon = realpathSync(path.resolve(worktree, git(['rev-parse','--git-common-dir'], worktree)));
  if (localCommon !== worktreeCommon || path.resolve(git(['rev-parse','--show-toplevel'],worktree)) !== worktree) {
    throw new Error('Worktree must belong to this repository');
  }
  if (git(['branch','--show-current'],worktree) !== branch) throw new Error('Unexpected Git branch');
  const remote = git(['remote','get-url','origin']);
  if (!/github\.com[:/]biramentv-ux\/web-game-2multiple-(?:\.git)?$/i.test(remote)) {
    throw new Error('Refusing to publish to an unexpected remote');
  }
  if (spawnSync('gh',['auth','status','--hostname','github.com'],{stdio:'ignore',windowsHide:true}).status !== 0) {
    throw new Error('GitHub CLI (gh) must be installed and authenticated on the computer');
  }
  const lock = path.join(localCommon, 'opengame-publish.lock');
  mkdirSync(lock);
  try {
    checkedRun('git',['fetch','--no-tags','origin','main'],worktree);
    if (git(['rev-parse','HEAD'],worktree) !== git(['rev-parse','refs/remotes/origin/main'],worktree)) {
      throw new Error('main changed during agent generation; keep worktree for manual rebase and re-test');
    }
    const raw = execFileSync('git',['status','--porcelain=v1','-z','--untracked-files=all'], {
      cwd:worktree,encoding:'utf8'
    });
    const files = parseGitStatus(raw);
    if (!files.length) { console.log('No visual changes; skipping publication.'); return; }
    if (files.length > 40) throw new Error('Too many files for guarded auto-publication');
    for (const record of raw.split('\0')) {
      if (record && record.length > 3 && record[2] === ' ' && /[RCDU]/.test(record.slice(0,2))) {
        throw new Error('Rename, deletion, copy or conflict requires manual review');
      }
    }
    for (const file of files) {
      if (!isAutoPublishable(file) || hasSymlinkComponent(worktree,file)) {
        throw new Error('Not safe for automatic publication: ' + file);
      }
      const info = statSync(path.join(worktree,file));
      if (!info.isFile() || info.size > 2 * 1024 * 1024) {
        throw new Error('Unsupported or oversized asset: ' + file);
      }
    }
    checkedRun('git',['add','--',...files],worktree);
    checkedRun('git',['diff','--cached','--check'],worktree);
    const staged = execFileSync('git',['diff','--cached','--name-only','-z'],{cwd:worktree,encoding:'utf8'}).split('\0').filter(Boolean);
    if (!staged.length || staged.length !== files.length || staged.some(name=>!files.includes(name))) {
      throw new Error('Staged files differ from validated changes');
    }
    for (const file of staged.filter(name => name.endsWith('.js'))) {
      const result = spawnSync(process.execPath,['--input-type=module','--check'],{
        cwd:worktree,input: execFileSync('git',['show',':'+file],{cwd:worktree}),
        encoding:'utf8',stdio:['pipe','pipe','pipe']
      });
      if (result.status !== 0) throw new Error('JavaScript syntax failure: ' + file);
    }
    checkedRun('git',['-c','user.name=OpenGame Publisher','-c','user.email=opengame-publisher@users.noreply.github.com',
      'commit','-m','OpenGame: guarded visual-only improvements'],worktree);
    checkedRun('git',['push','--set-upstream','origin',branch],worktree);
    checkedRun('gh',['pr','create','--repo',REPOSITORY,'--head',branch,'--base','main',
      '--title','OpenGame: CI-guarded visual improvements',
      '--body','Automated visual-only proposal. GitHub CI must pass before guarded merge. No changes to OSM/GPS, physics, input, WS multiplayer or engine lifecycle are permitted.'],worktree);
    console.log('Submitted guarded OpenGame PR. GitHub CI controls whether it can merge.');
  } finally {
    rmdirSync(lock);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error('OpenGame publisher: ' + error.message); process.exitCode = 1; }
}
