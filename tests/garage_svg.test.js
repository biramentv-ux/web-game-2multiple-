'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const root=path.join(__dirname,'..');
const svg='<svg height="360" viewBox="0 0 840 360" width="840" xmlns="http://www.w3.org/2000/svg"><rect fill="#112233" height="360" width="840" x="0" y="0"/></svg>';

test('reviewed car artwork is canonical, has verified SHA-256 and exact static paths',async()=>{
 const {verifyGarageAssets}=await import('../scripts/garage_svg.mjs');
 assert.deepEqual(await verifyGarageAssets(),{vehicles:3});
});
test('SVG sanitizer canonicalizes safe primitives, is deterministic and has a hard complexity limit',async()=>{
 const {sanitizeSvg}=await import('../scripts/garage_svg.mjs');
 const canonical=sanitizeSvg(svg);
 assert.equal(sanitizeSvg(canonical),canonical);
 assert.match(canonical,/^<svg height="360" viewBox=/);
 const tooLarge=svg.replace('/></svg>','/>'+('<circle cx="20" cy="20" fill="#ffffff" r="2"/>').repeat(400)+'</svg>');
 assert.throws(()=>sanitizeSvg(tooLarge),/complexity budget/);
});
test('SVG sanitizer blocks code, external resources, CSS, XML entities and embedded media',async()=>{
 const {sanitizeSvg}=await import('../scripts/garage_svg.mjs');
 const evils=[
  svg.replace('<rect','<script>alert(1)</script><rect'),
  svg.replace('<rect','<foreignObject><p>oops</p></foreignObject><rect'),
  svg.replace('<rect','<image href="https://invalid.example/a.svg"/><rect'),
  svg.replace('fill="#112233"','fill="url(https://evil.invalid)"'),
  svg.replace('fill="#112233"','fill="#112233" onload="alert(1)"'),
  svg.replace('fill="#112233"','fill="#112233" style="background:url(//evil.invalid)"'),
  svg.replace('<rect','<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><rect'),
  svg.replace('#112233','&#x23;112233'),
  svg.replace('<rect','<?xml version="1.0"?><rect'),
  svg.replace('<rect','<!-- comment --><rect'),
  svg.replace('<rect','<a href="javascript:alert(1)"><rect'),
  svg.replace('xmlns="http://www.w3.org/2000/svg"','xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'),
  svg.replace('</svg>','<svg height="1" width="1" viewBox="0 0 1 1" xmlns="http://www.w3.org/2000/svg"/></svg>'),
  svg.replace('x="0"','x="0" x="1"'),
  svg.replace('<rect','<style>*{display:none}</style><rect')
 ];
 for(const [i,payload] of evils.entries())
  assert.throws(()=>sanitizeSvg(payload),/Rejected SVG/, 'payload '+i);
});
test('local generated SVG is only published after sanitizing and hashing',async()=>{
 const {publishGarageSvg,verifyGarageAssets,sha256,sanitizeSvg}=await import('../scripts/garage_svg.mjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dyrak-garage-'));
 try{
  const vehicles={};
  for(const id of ['street-fox','iron-v8','aero-r']){
   const raw=await fs.readFile(path.join(root,'public','assets','garage',id+'.svg'),'utf8');
   await fs.writeFile(path.join(dir,id+'.svg'),raw);
   vehicles[id]={src:'assets/garage/'+id+'.svg',sha256:sha256(raw)};
  }
  await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify({version:1,vehicles}));
  const updated=await publishGarageSvg({vehicle:'street-fox',source:svg,dir});
  assert.equal(updated.sha256,sha256(sanitizeSvg(svg)));
  assert.deepEqual(await verifyGarageAssets({dir}),{vehicles:3});
  const old=await fs.readFile(path.join(dir,'street-fox.svg'),'utf8');
  await assert.rejects(publishGarageSvg({vehicle:'street-fox',source:svg.replace('<rect','<script/> <rect'),dir}),/Rejected SVG/);
  assert.equal(await fs.readFile(path.join(dir,'street-fox.svg'),'utf8'),old);
  await fs.appendFile(path.join(dir,'iron-v8.svg'),' ');
  await assert.rejects(verifyGarageAssets({dir}),/canonical\/hash/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('local generator refuses remote or credential-bearing endpoints before HTTP requests',async()=>{
 const {generateWithLocalModel}=await import('../scripts/garage_svg.mjs');
 for(const endpoint of ['https://evil.invalid/v1/chat/completions','http://evil.invalid/v1/chat/completions',
   'http://user:pass@127.0.0.1:8080/v1/chat/completions','http://127.0.0.1:8080/evil']){
  await assert.rejects(generateWithLocalModel({vehicle:'street-fox',model:'local',endpoint}),/loopback/);
 }
});
test('Pages relative artwork links and garage UI remain wired without embedded SVG',async()=>{
 const html=await fs.readFile(path.join(root,'public','index.html'),'utf8');
 const client=await fs.readFile(path.join(root,'public','garage_art.js'),'utf8');
 const career=await fs.readFile(path.join(root,'public','career.js'),'utf8');
 const build=await fs.readFile(path.join(root,'scripts','build_github_pages.mjs'),'utf8');
 const native=await fs.readFile(path.join(root,'scripts','build_native.mjs'),'utf8');
 assert.match(html,/id="garage-art"/);assert.match(html,/id="hud-car-art"/);
 assert.match(client,/new URL\('assets\/garage\/manifest\.json',document\.baseURI\)/);
 assert.match(client,/item\.src!=='assets\/garage\/'\+id\+'\.svg'/);
 assert.match(career,/showGarageArtwork\(\$\('garage-art'\),selected\(\)\)/);
 assert.match(career,/showGarageArtwork\(\$\('hud-car-art'\),state\.current\)/);
 assert.match(build,/await verifyGarageAssets\(\)/);
 assert.match(native,/await verifyGarageAssets\(\)/);
});
