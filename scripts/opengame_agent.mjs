#!/usr/bin/env node
/** Optional OpenGame coding agent runner for Dyrak Racing.
 * No agent code runs in the shipped web game or in CI.
 */
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const REPO = path.resolve(path.dirname(SCRIPT), '..');
export const OPENGAME_SHA = 'c9bea37786af524bf3bbe802f2b67d23816fa5c0';

const ALLOWED = /^(?:public|docs)\//i;
const BLOCKED = [
  /^public\/(?:game|runtime|network|settings|sw|osm_world|drive2_network|drive2_replay|city_world|touch_controls|keyboard_controls|graphics4_policy|sofia_streetscape|city_osm_features)\.js$/i,
  /^public\/vendor\//i,
];

export function isAllowedChange(value) {
  if (typeof value !== 'string' || !value || value.includes('\0')) return false;
  const normalized = value.replace(/\\/g, '/');
  if (normalized !== path.posix.normalize(normalized) || normalized.startsWith('/') || normalized.split('/').includes('..')) return false;
  return ALLOWED.test(normalized) && !BLOCKED.some((re) => re.test(normalized));
}

export function parseGitStatus(text) {
  const records = text.split('\0');
  const paths = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (!record) continue;
    if (record.length < 4 || record[2] !== ' ') throw new Error('Invalid git status record');
    paths.push(record.slice(3));
    if (/[RC]/.test(record.slice(0, 2))) {
      if (!records[i + 1]) throw new Error('Incomplete git rename/copy record');
      paths.push(records[++i]);
    }
  }
  return [...new Set(paths)];
}

export function buildPrompt(task) {
  return [
    'You are an optional coding agent for the EXISTING Dyrak Racing project. Do not scaffold or replace the game.',
    'Read README.md, docs/GRAPHICS_COMPATIBILITY_CONTRACT_BG.md and AGENTS.md before modifying files.',
    'Work ONLY in public/ render/UI files or docs/. Do not modify game.js, runtime.js, city_world.js,',
    'graphics4_policy.js, osm_world.js, drive2_network.js, drive2_replay.js, input controls, or any vendor files.',
    'Never edit server.js, src/, data/, tests/, scripts/, package files, workflows, game physics,',
    'OSM/GPS coordinates, road topology, collisions, multiplayer serialization or authoritative snapshots.',
    'Use existing project engine and modules; avoid new dependencies and remote assets.',
    'Preserve keyboard W/S/A/D/Space and touch controls. Low/Medium/High/Ultra affect visuals only.',
    'Do not run shell commands, make network calls, deploy, publish or commit; a human will review a branch.',
    'Make a minimal change in allowed files. Explain changed paths and limitations.',
    '',
    'TASK: ' + task.trim(),
  ].join('\n');
}

function git(args, cwd = REPO, options = {}) {
  const output = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options });
  return args.includes('-z') ? output : output.trim();
}

function hasSymlinkComponent(worktree, relative) {
  const pieces = relative.replace(/\\/g, '/').split('/');
  let current = worktree;
  for (const piece of pieces) {
    current = path.join(current, piece);
    try { if (lstatSync(current).isSymbolicLink()) return true; }
    catch (error) { if (error.code === 'ENOENT') break; throw error; }
  }
  return false;
}

function minimalEnv() {
  const names = [
    'PATH', 'Path', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'COMSPEC',
    'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL',
    'GAME_TEMPLATES_DIR', 'GAME_DOCS_DIR', 'OPENGAME_REASONING_API_KEY',
    'OPENGAME_REASONING_BASE_URL', 'OPENGAME_REASONING_MODEL',
  ];
  return Object.fromEntries(names.filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]));
}

function usage() {
  console.log('Usage: node scripts/opengame_agent.mjs --task "Visual-only improvement" [--execute]');
  console.log('       node scripts/opengame_agent.mjs --task-file ./task.txt [--execute]');
  console.log('Defaults to preview. --execute requires pinned OpenGame at OPENGAME_ROOT.');
}

function run(argv) {
  if (argv.includes('--help') || argv.includes('-h')) return usage();
  const flags = new Set(['--execute', '--publish', '--task', '--task-file']);
  for (const arg of argv) {
    if (arg.startsWith('--') && !flags.has(arg)) throw new Error('Unknown option: ' + arg);
  }
  const getFlag = (name) => {
    const index = argv.indexOf(name);
    return index === -1 ? null : argv[index + 1];
  };
  const inline = getFlag('--task');
  const taskFile = getFlag('--task-file');
  if (Boolean(inline) === Boolean(taskFile) || inline?.startsWith('--') || taskFile?.startsWith('--')) {
    throw new Error('Supply exactly one --task or --task-file');
  }
  const task = taskFile ? readFileSync(path.resolve(taskFile), 'utf8') : inline;
  if (!task || !task.trim()) throw new Error('Task must not be empty');
  if (path.resolve(git(['rev-parse', '--show-toplevel'])) !== REPO) throw new Error('Run from a Git clone of the project');
  const publish = argv.includes('--publish') || process.env.OPENGAME_AUTO_PUBLISH === '1';
  if (publish && !argv.includes('--execute')) throw new Error('--publish requires --execute');
  const prompt = buildPrompt(task);
  if (!argv.includes('--execute')) {
    console.log('PREVIEW ONLY. Pinned upstream SHA: ' + OPENGAME_SHA + '\n' + prompt);
    console.log('\nUse --execute to run in a separate disposable Git worktree.');
    return;
  }

  const opengameRoot = path.resolve(process.env.OPENGAME_ROOT || path.join(REPO, '..', 'OpenGame'));
  if (!existsSync(path.join(opengameRoot, 'scripts', 'start.js'))) {
    throw new Error('OpenGame source not found; set OPENGAME_ROOT and run npm install && npm run build there');
  }
  const actual = git(['rev-parse', 'HEAD'], opengameRoot);
  if (actual !== OPENGAME_SHA) throw new Error('Unpinned OpenGame version ' + actual + '; expected ' + OPENGAME_SHA);

  let baseRef = 'HEAD';
  if (publish) {
    const auth = spawnSync('gh', ['auth','status','--hostname','github.com'], {stdio:'ignore', windowsHide:true});
    if (auth.error || auth.status !== 0) throw new Error('Install and authenticate GitHub CLI (gh) before --publish');
    git(['fetch','--no-tags','origin','main']);
    baseRef = 'refs/remotes/origin/main';
  }
  const parent = mkdtempSync(path.join(os.tmpdir(), 'dyrak-opengame-'));
  const worktree = path.join(parent, 'worktree');
  const branch = 'agent/opengame-' + new Date().toISOString().replace(/[-:.TZ]/g, '') + '-' + process.pid;
  git(['worktree', 'add', '-b', branch, worktree, baseRef]);
  console.log('Isolated agent branch: ' + branch + '\nWorktree: ' + worktree);
  const result = spawnSync(process.execPath, [path.join(opengameRoot, 'scripts', 'start.js'),
    '--prompt', prompt, '--approval-mode', 'auto-edit'], {
    cwd: worktree, env: minimalEnv(), stdio: 'inherit', maxBuffer: 8 * 1024 * 1024,
  });
  const changed = parseGitStatus(git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], worktree));
  const rejected = changed.filter((name) => !isAllowedChange(name) || hasSymlinkComponent(worktree, name));
  console.log('\nChanged paths: ' + (changed.length ? changed.join(', ') : '(none)'));
  if (rejected.length) {
    console.error('BLOCKED: protected or unsafe paths changed: ' + rejected.join(', '));
    console.error('Review and discard unauthorized changes. No commit/push/merge was made.');
    process.exitCode = 2;
  }
  if (result.error || result.status !== 0) {
    console.error('OpenGame failed: ' + (result.error?.message || result.signal || result.status));
    process.exitCode = 1;
  }
  if (!rejected.length && !process.exitCode) {
    try { git(['diff', '--check'], worktree); }
    catch (error) { console.error('Diff validation failed: ' + error.message); process.exitCode = 2; }
  }
  if (publish && !process.exitCode && changed.length) {
    const released = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'opengame_publish.mjs'),
      '--worktree', worktree, '--branch', branch], {cwd:REPO, stdio:'inherit', windowsHide:true});
    if (released.error || released.status !== 0) {
      console.error('Publication failed; isolated worktree preserved for review.');
      process.exitCode = 1;
    }
  } else {
    console.log('All changes remain UNCOMMITTED in the isolated worktree.');
    console.log('Review the diff, run full npm run check && npm test, then manually open a PR.');
  }
  console.log('Worktree: ' + worktree);
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error('OpenGame integration: ' + error.message); process.exitCode = 1; }
}
