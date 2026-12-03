'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const {sanitizeSvg}=require('../scripts/svg_safety.cjs');
const {validateManifest,importBadge}=require('../scripts/vector_badges.cjs');
const normal='<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs><linearGradient id="t"><stop offset="0%" stop-color="#00ffff"/><stop offset="100%" stop-color="#ffffff"/></linearGradient></defs><path d="M1 2 L3 4 Z" style="fill:url(#t);stroke:#123456;stroke-width:3"/></svg>';
function reject(xml,why){
 assert.throws(()=>sanitizeSvg(xml),undefined,why);
}
test('Unlimited-SVG output is canonical, multi-layer and hash-stable',()=>{
 const first=sanitizeSvg(normal);
 assert.ok(first.nodes>=5);
 assert.equal(first.viewBox,'0 0 128 128');
 assert.match(first.svg,/fill="url\(#t\)"/);
 assert.doesNotMatch(first.svg,/\bstyle=/);
 assert.equal(sanitizeSvg(first.svg).svg,first.svg);
 assert.ok(first.bytes<4096);
});
test('untrusted AI SVG sanitization fails closed for active content, cross-origin and oversized payload',()=>{
 const rootSvg=body=>'<svg width="200" height="200">'+body+'</svg>';
 for(const body of [
  '<script>alert(1)</script>', '<foreignObject><p>HTML</p></foreignObject>',
  '<image href="https://evil.invalid/tracker" width="20" height="20"/>',
  '<path d="M1 2" onload="alert(1)"/>',
  '<path d="M1 2" fill="url(https://evil.invalid/a.svg)"/>',
  '<style>@import url(https://evil.invalid)</style>',
  '<a href="javascript:alert(1)"><path d="M1 2"/></a>',
  '<rect width="100" height="100" style="fill:url(https://evil.invalid)"/>',
  '<rect width="100" height="100" id="dup"/><path id="dup" d="M1 2"/>',
  '<path d="M1 2" fill="url(#does-not-exist)"/>',
  '<path d="M1 2" transform="translate(javascript:1)"/>',
  '<svg width="10" height="10"></svg>'
 ])reject(rootSvg(body),body);
 reject('<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>'+
  rootSvg('<text>&xxe;</text>'),'XXE');
 reject('<?xml-stylesheet href="https://bad.invalid"?>'+rootSvg('<path d="M1 2"/>'),'PI');
 reject(rootSvg('<path d="'+('A'.repeat(1024*1024))+'"/>'),'too big');
 reject('<svg width="9999999" height="12"><circle r="2"/></svg>','huge viewBox');
});
test('verified vector manifest contains only on-origin SVG with checksum and source rights label',()=>{
 const m=validateManifest();
 assert.ok(m.assets.some(x=>x.id==='racing-crest'));
 assert.ok(m.assets.every(x=>x.source==='original-art'||x.source==='baidu-unlimited-svg'));
 assert.ok(m.assets.every(x=>x.credit&&x.sha256.length===64));
 assert.throws(()=>importBadge({file:'doesnotexist',id:'evil',
  label:'Bad badge',credit:'unknown',rightsConfirmed:false}),/rights/);
 assert.throws(()=>importBadge({file:'doesnotexist',id:'../oops',
  label:'Bad badge',credit:'unknown',rightsConfirmed:true}),/kebab-case/);
});
test('local GUI only accepts allowlisted IDs, never remote URLs or arbitrary badge manifest fields',async()=>{
 const source=await fs.readFile(path.join(root,'public','vector_garage.js'),'utf8');
 const url='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const {validBadgeEntry,initializeVectorGarage}=await import(url);
 const entry=validateManifest().assets[0];
 assert.equal(validBadgeEntry(entry),true);
 assert.equal(validBadgeEntry({...entry,path:'https://evil.invalid/x.svg'}),false);
 assert.equal(validBadgeEntry({...entry,id:'../inject'}),false);
 assert.equal(validBadgeEntry({...entry,sha256:'garbage'}),false);
 const old={fetch:globalThis.fetch,Option:globalThis.Option};
 const priorLocalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const requests=[],store=new Map(),select={value:'none',
   children:[],replaceChildren(...args){this.children=args},
   append(x){this.children.push(x)},
   addEventListener(event,cb){this.onChange=cb}};
 const preview={hidden:true,alt:'',src:'',
   removeAttribute(key){if(key==='src')this.src=''}};
 const status={textContent:''};
 const hud={hidden:true,alt:'',src:'',removeAttribute(key){if(key==='src')this.src=''}};
 try{
  globalThis.Option=class Option{constructor(label,id){this.label=label;this.value=id;}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),
   removeItem:k=>store.delete(k)}});
  globalThis.fetch=async input=>{
   const url=String(input);requests.push(url);
   if(url.includes('manifest.json')){
    return {ok:true,json:async()=>({version:1,assets:[entry]})};
   }
   if(url.endsWith('/racing-crest.svg')){
    const buf=await fs.readFile(path.join(root,'public/assets/vector-badges/racing-crest.svg'));
    return {ok:true,arrayBuffer:async()=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)};
   }
   throw Error('Unsupported request: '+url);
  };
  const garage=await initializeVectorGarage({select,preview,status,hud,
   baseUrl:'https://biramentv-ux.github.io/web-game-2multiple-/vector_garage.js'});
  assert.equal(garage.ok,true);
  assert.equal(garage.count,1);
  select.value='racing-crest';select.onChange();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(preview.hidden,false);
  assert.equal(hud.hidden,false);
  assert.equal(hud.src,preview.src);
  assert.ok(preview.src.startsWith('blob:'));
  assert.equal(store.get('dyrak-vector-badge'),'racing-crest');
  assert.equal(requests.length,2);
  assert.ok(requests.every(x=>x.startsWith('https://biramentv-ux.github.io/web-game-2multiple-/assets/vector-badges/')));
  garage.dispose();
 }finally{
  Object.assign(globalThis,old);
  if(priorLocalStorage)Object.defineProperty(globalThis,'localStorage',priorLocalStorage);
  else delete globalThis.localStorage;
 }
});
test('Baidu model loader requires explicit remote-code approval and never runs in CI or live server',async()=>{
 const p=spawnSync(process.execPath,[path.join(root,'scripts/run_unlimited_svg.cjs')],
  {encoding:'utf8',timeout:3000});
 assert.equal(p.status,1);
 assert.match(p.stderr,/approve-remote-code/);
 const source=await fs.readFile(path.join(root,'server.js'),'utf8');
 const html=await fs.readFile(path.join(root,'public','index.html'),'utf8');
 assert.doesNotMatch(source,/run_unlimited_svg|trust_remote_code/);
 assert.doesNotMatch(html,/infer_hf|trust_remote_code/);
 assert.match(html,/id="vector-badge"/);
});
test('GitHub Pages and native packaging verify approved svg assets, never bundle weights',async()=>{
 const pages=await fs.readFile(path.join(root,'scripts/build_github_pages.mjs'),'utf8');
 const native=await fs.readFile(path.join(root,'scripts/build_native.mjs'),'utf8');
 const sw=await fs.readFile(path.join(root,'public','sw.js'),'utf8');
 assert.match(pages,/verifyVectorBadges\(\)/);
 assert.match(native,/verifyVectorBadges\(\)/);
 assert.match(sw,/\/vector_garage\.js/);
 assert.match(sw,/\/assets\/vector-badges\/manifest\.json/);
 const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
 assert.match(pkg.scripts.check,/npm run svg:verify/);
 assert.doesNotMatch(JSON.stringify(pkg.dependencies),/transformers|torch|vllm/);
});
