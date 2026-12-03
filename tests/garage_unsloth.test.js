'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

test('Unsloth Studio runner is recognized without exposing its API secret',async()=>{
 const {parseStudioRunner}=await import('../scripts/generate_garage_unsloth.mjs');
 const command='C:/Users/User/.unsloth/llama.cpp/build/bin/Release/llama-server.exe -m C:/models/car.gguf --port 56776 --parallel 4 --api-key-file C:/Users/User/.unsloth/studio/auth/llama_api_key_123abc';
 assert.deepEqual(parseStudioRunner(command),{
  port:56776,keyfile:'C:/Users/User/.unsloth/studio/auth/llama_api_key_123abc'
 });
 assert.throws(()=>parseStudioRunner(command.replace('56776','1')),/TCP port/);
 assert.throws(()=>parseStudioRunner(command.replace('llama_api_key_123abc','otherfile')),/API key/);
 assert.throws(()=>parseStudioRunner(command.replace('/.unsloth/llama.cpp','/other_app/llama.cpp')),/Not an Unsloth/);
});
test('Unsloth SVG prompts have bounded illustration shape instructions and no external assets',async()=>{
 const {promptFor}=await import('../scripts/generate_garage_unsloth.mjs');
 for(const id of ['street-fox','iron-v8','aero-r']){
  const prompt=promptFor(id);
  assert.match(prompt,/17 self-closing shapes/);
  assert.match(prompt,/end with <\/svg>/);
  assert.match(prompt,/No CSS/);
  assert.match(prompt,/No real car brands/);
  assert.ok(prompt.length<2000);
 }
 assert.throws(()=>promptFor('../secrets'),/Unknown vehicle/);
});
