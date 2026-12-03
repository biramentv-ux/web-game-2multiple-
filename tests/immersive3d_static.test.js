'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const ROOT=path.join(__dirname,'..');
async function text(file){return fs.readFile(path.join(ROOT,file),'utf8');}
test('regional city presets match original OSM sources but never alter world topologies',async()=>{
 const content=await text('public/immersive3d_presets.js');
 const m=await import('data:text/javascript;base64,'+
  Buffer.from(content).toString('base64'));
 const source=require('../src/osm/city_profiles').PROFILES;
 for(const id of ['sofia','plovdiv']){
  for(const [district,point]of Object.entries(source[id].districts)){
   const v=m.preset(id,district);
   assert.equal(v.lat,point[0]);assert.equal(v.lng,point[1]);
  }
 }
 assert.equal(m.preset('evil','oops').lat,source.sofia.districts.Center[0]);
 assert.equal(m.cameraState('plovdiv','Komatevo').center.split(',')[0],
  String(source.plovdiv.districts.Komatevo[0]));
});
test('3D preview page has independent Google attribution and user-visible paid opt-in',async()=>{
 const html=await text('public/immersive3d.html'),js=await text('public/immersive3d.js');
 const app=await text('public/index.html'),sw=await text('public/sw.js');
 assert.match(app,/href="\/immersive3d\.html"/);
 assert.match(html,/id="viewer-start"[^>]+disabled/);
 assert.match(html,/id="viewer-city"/);
 assert.match(html,/id="viewer-district"/);
 assert.match(html,/условията на Google Maps/);
 assert.match(html,/политиката за поверителност/);
 assert.match(js,/\/api\/immersive3d\/config/);
 assert.match(js,/maps\.googleapis\.com\/maps\/api\/js/);
 assert.match(js,/addEventListener\('click'/);
 assert.match(js,/google\.maps\.importLibrary\('maps3d'\)/);
 assert.match(js,/pagehide/);
 assert.doesNotMatch(html,/maps\.googleapis\.com\/maps\/api\/js\?/);
 assert.doesNotMatch(sw,/maps\.googleapis\.com|tile\.googleapis\.com/);
 assert.doesNotMatch(await text('public/game.js'),/api\/immersive3d\/config/);
 assert.match(sw,/immersive3d\.js/);
});
test('GitHub Pages contains project-scoped standalone viewer assets, not Google imagery or keys',async()=>{
 const {buildPages,PAGES_BASE}=await import('../scripts/build_github_pages.mjs');
 const out=path.join(ROOT,'dist','github-pages-immersive3d-test');
 try{
  await buildPages({output:out});
  const html=await fs.readFile(path.join(out,'immersive3d.html'),'utf8');
  assert.match(html,new RegExp('href="'+PAGES_BASE+'immersive3d.css"'));
  assert.match(html,new RegExp('src="'+PAGES_BASE+'immersive3d.js"'));
  assert.match(html,new RegExp('href="'+PAGES_BASE+'"'));
  const viewer=await fs.readFile(path.join(out,'immersive3d.js'),'utf8');
  assert.ok(viewer.includes("from '"+PAGES_BASE+"runtime.js'"));
  assert.ok(viewer.includes("from '"+PAGES_BASE+"immersive3d_presets.js'"));
  assert.doesNotMatch(viewer,/AIza[0-9A-Za-z_-]{30,}/);
  const index=await fs.readFile(path.join(out,'index.html'),'utf8');
  assert.match(index,new RegExp('href="'+PAGES_BASE+'immersive3d.html"'));
 }finally{await fs.rm(out,{recursive:true,force:true});}
});
