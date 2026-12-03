'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
function source(name){return fs.readFileSync(path.join(root,'public',name),'utf8');}
async function policy(){
 return import('data:text/javascript;base64,'+
  Buffer.from(source('sofia_urban_policy.js')).toString('base64'));
}
const entry={id:'cc0-tree',kind:'tree',src:'/assets/urban/cc0-tree.glb',
  license:'CC0-1.0',author:'Example Author',origin:'https://example.org/asset'};
test('urban pack requires same-origin GLB and explicit CC0 provenance',async()=>{
 const {validateUrbanManifest}=await policy();
 const valid=validateUrbanManifest({version:1,assets:[entry]});
 assert.equal(valid.length,1);
 assert.ok(Object.isFrozen(valid[0]));
 for(const assets of [
   [{...entry,src:'https://remote.host/model.glb'}],
   [{...entry,src:'/assets/urban/../secret.glb'}],
   [{...entry,src:'/assets/urban/model.gltf'}],
   [{...entry,license:'unknown'}],
   [{...entry,origin:'javascript:alert(1)'}],
   [entry,entry],
   Array(5).fill(entry)
 ])assert.throws(()=>validateUrbanManifest({version:1,assets}));
 assert.deepEqual(validateUrbanManifest({version:1,assets:[]}),[]);
 assert.throws(()=>validateUrbanManifest({version:0,assets:[]}));
});
test('urban props stay within mapped cell and strict graphics budget',async()=>{
 const {urbanPlacements}=await policy();
 const trees=Array.from({length:400},(_,i)=>({
   id:'tree:'+i,position:[(i*73)%512+0.125,(i*39)%512+0.25]
 }));
 trees.push({id:'outside',position:[-10,15]},
   {id:'faraway',position:[5000,10]},
   {id:'bad',position:[Infinity,1]});
 const tile={cell:'0:0',streetscape:{trees,lamps:trees}};
 const high=urbanPlacements(tile,'tree','high');
 const ultra=urbanPlacements(tile,'tree','ultra');
 assert.equal(high.length,4);
 assert.equal(ultra.length,7);
 assert.deepEqual(high,urbanPlacements(tile,'tree','high'));
 for(const item of ultra){
   assert.ok(item.x>=0&&item.x<512&&item.z>=0&&item.z<512);
 }
 assert.deepEqual(urbanPlacements(tile,'tree','low'),[]);
 assert.deepEqual(urbanPlacements(tile,'lamp','medium'),[]);
 assert.deepEqual(urbanPlacements({cell:'bogus',streetscape:{trees}},'tree','high'),[]);
});
test('city detail LOD reacts to distance and real frame-time pressure',async()=>{
 const {cityDetailPolicy}=await policy();
 assert.deepEqual(cityDetailPolicy('low',0),{windows:false,trim:false,urban:false});
 assert.equal(cityDetailPolicy('high',50).windows,true);
 assert.equal(cityDetailPolicy('high',50).trim,true);
 assert.equal(cityDetailPolicy('high',50).urban,true);
 assert.equal(cityDetailPolicy('high',500).trim,false);
 assert.equal(cityDetailPolicy('high',500).windows,true);
 assert.equal(cityDetailPolicy('high',50,40).urban,false);
 assert.equal(cityDetailPolicy('high',500,40).windows,false);
 assert.equal(cityDetailPolicy('ultra',30).urban,true);
 assert.equal(cityDetailPolicy('medium',50).trim,false);
});
test('OSM rendering integrates optional local overlays without touching physics or movement',()=>{
 const osm=source('osm_world.js'),game=source('game.js'),urban=source('sofia_city_assets.js');
 const manifest=JSON.parse(source('assets/urban/manifest.json'));
 assert.deepEqual(manifest,{version:1,assets:[]});
 assert.match(osm,/populateUrbanTile\(/);
 assert.match(osm,/cityDetailPolicy\(/);
 assert.match(osm,/sharedUrbanAsset/);
 assert.match(game,/updateOsmStreetLife\(self.position,roadClock,lastFrameP95\)/);
 assert.match(urban,/inspectGlb\(bytes\)/);
 assert.match(urban,/credentials:'same-origin'/);
 assert.match(urban,/URBAN_MAX_TRIANGLES/);
 assert.doesNotMatch(urban,/https?:\/\/[^\s'"]+\/cdn\//);
 assert.match(source('keyboard_controls.js'),/throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space'/);
});
