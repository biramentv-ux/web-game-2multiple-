'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','tracely-agent-gate.yml'),'utf8');
const readme=fs.readFileSync(path.join(root,'docs','TRACELY_AI_QA_BG.md'),'utf8');

test('Tracely agent gate is disabled by default and isolated from game production',()=>{
  assert.match(workflow,/vars\.TRACELY_AGENT_GATE_ENABLED == 'true'/);
  assert.match(workflow,/branches:\s*\n\s*- feature\/dyrak-racing-polyfork-preview/);
  assert.match(workflow,/github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.doesNotMatch(workflow,/\bbranches:\s*\[main\]/);
  assert.doesNotMatch(workflow,/\bpush:/);
  assert.doesNotMatch(workflow,/\bdeploy:/);
});

test('Tracely plugin integration pins upstream code and SDK for controlled CI execution',()=>{
  assert.match(workflow,/jwuthri-cloud\/Tracely-ai\/\.github\/actions\/tracely-gate@[a-f0-9]{40}/);
  assert.doesNotMatch(workflow,/tracely-gate@(main|master|latest)/);
  assert.match(workflow,/sdk-spec:\s*tracelyai-sdk==0\.0\.1/);
  assert.match(workflow,/mode:\s*simulate/);
  assert.match(workflow,/agent:\s*\$\{\{ vars\.TRACELY_AGENT_ID \}\}/);
  assert.match(workflow,/timeout-minutes:\s*20/);
});

test('Enabled agent gate fails closed without endpoint, key and agent; no trace secrets are hardcoded',()=>{
  assert.match(workflow,/TRACELY_API:\s*\$\{\{ secrets\.TRACELY_API \}\}/);
  assert.match(workflow,/TRACELY_KEY:\s*\$\{\{ secrets\.TRACELY_KEY \}\}/);
  assert.match(workflow,/TRACELY_AGENT:\s*\$\{\{ vars\.TRACELY_AGENT_ID \}\}/);
  assert.match(workflow,/exit 1/);
  assert.match(workflow,/\^https:\/\//);
  assert.doesNotMatch(workflow,/tracely_dev_key|sk-proj-|Authorization: Bearer/);
  assert.match(readme,/НЕ активен/);
  assert.match(readme,/не изпраща извън проекта gameplay/);
});

test('Tracely agent QA is explicitly distinguished from player tracking and multiplayer acceptance',()=>{
  assert.match(readme,/не 3D енджин/);
  assert.match(readme,/10 WebSocket клиента/);
  assert.match(readme,/Няма съществуващ Tracely account/);
  assert.doesNotMatch(workflow,/\/api\/health|\/ws|sessionStorage|document\.cookie/);
});
