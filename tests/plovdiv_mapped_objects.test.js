'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const THREE=require('three'),{project,key}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_MAPPED_THREE=THREE;
const dataUrl=url(f('plovdiv_mapped_objects_data.js'));
const modUrl=url(f('plovdiv_mapped_objects.js').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'"));
const cityUrl=url(f('city_osm_features.js').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects.js'","from '"+modUrl+"'"));
const source=import(dataUrl),visual=import(modUrl),city=import(cityUrl);
test('all 1740 authentic points retain original OSM projection and single tile ownership',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');assert.match(d.attribution,/OpenStreetMap/);
 assert.equal(Object.keys(d.tiles).length,187);assert.deepEqual(d.stats,{bench:852,waste_basket:102,bicycle_parking:170,drinking_water:75,fountain:11,bus_stop:530});
 const counts=Object.fromEntries(Object.keys(d.stats).map(k=>[k,0])),ids=new Set();
 for(const [cell,items] of Object.entries(d.tiles))for(const item of items){
  assert.match(item.id,/^\d+$/);assert.ok(!ids.has(item.id));ids.add(item.id);assert.ok(Object.hasOwn(counts,item.kind));counts[item.kind]++;
  assert.deepEqual(item.v,project(item.lat,item.lon,profile.origin));assert.equal(key(...item.v),cell);
  assert.ok(item.lat>=profile.bbox.minLat&&item.lat<=profile.bbox.maxLat&&item.lon>=profile.bbox.minLon&&item.lon<=profile.bbox.maxLon);
 }
 assert.deepEqual(counts,d.stats);assert.equal(ids.size,1740);
 const sw=f('sw.js');assert.match(sw,/\/plovdiv_mapped_objects\.js/);assert.match(sw,/\/plovdiv_mapped_objects_data\.js/);
});
test('real Plovdiv tiles render one bounded original mesh, exact source centers, finite vertices, no data mutation',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects,mappedObjectPlacements,PLOVDIV_OBJECT_TRIANGLE_CAP}=await visual;
 const {generateCityOsmFeatures}=await city;let tiles=0,accepted=0,skipped=0;
 const height=(x,z)=>15+x/1000-z/1000;
 for(const [cell,items] of Object.entries(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet){skipped+=items.length;continue;}
  const original=JSON.stringify(packet),expected=mappedObjectPlacements(packet,height,{quality:'ultra'});
  const mesh=createPlovdivMappedObjects(packet,height,{quality:'ultra'});assert.equal(JSON.stringify(packet),original);
  assert.ok(expected.length<=64);
  if(!expected.length){assert.equal(mesh,null);continue;}
  assert.ok(mesh?.isMesh);const p=mesh.geometry.attributes.position,meta=mesh.userData.osmMappedProps;
  assert.ok(meta.triangles<=PLOVDIV_OBJECT_TRIANGLE_CAP);assert.equal(p.count,meta.triangles*3);assert.equal(p.count,mesh.geometry.attributes.color.count);
  assert.ok(p.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
  assert.equal(meta.count,meta.positions.length);assert.deepEqual(meta.positions,expected.slice(0,meta.count));
  for(const instance of meta.positions){const item=items.find(n=>n.id===instance.id);assert.deepEqual([instance.x,instance.z],item.v);assert.equal(instance.y,height(...item.v));}
  assert.equal(mesh.material.map,null);assert.equal(mesh.geometry.boundsTree,undefined);tiles++;accepted+=meta.count;
  mesh.geometry.dispose();mesh.material.dispose();
 }
 assert.ok(tiles>100);assert.ok(accepted>500);console.log({tilesWithVisibleFurniture:tiles,ultraVisibleAcrossStreamableTiles:accepted,nonStreamableSourceNodes:skipped});
 const tile=worldModule.tilePayload('-1:-1',world);const root=generateCityOsmFeatures(tile,height,{quality:'high'});
 assert.ok(root.children.some(x=>x.userData.osmMappedProps));
 assert.ok(!generateCityOsmFeatures({...tile,city:'Sofia'},height,{quality:'ultra'}).children.some(x=>x.userData.osmMappedProps));
});
test('tier budgets, wrong city/projection, no real OSM, nonfinite ground and road overlap all fail closed',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{mappedObjectPlacements,createPlovdivMappedObjects}=await visual;
 const cell='-1:-1',tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[]};
 for(const [quality,mobile,limit] of [['low',false,12],['medium',false,24],['high',false,48],['ultra',false,64],['ultra',true,12]])assert.equal(mappedObjectPlacements(tile,()=>0,{quality,mobile}).length,limit);
 for(const t of [{...tile,city:'Sofia'},{...tile,realOsm:false},{...tile,origin:{lat:1,lon:1}},{...tile,cell:'invalid'}])assert.equal(createPlovdivMappedObjects(t,()=>0),null);
 assert.equal(createPlovdivMappedObjects(tile,()=>NaN),null);
 const item=d.tiles[cell][0],[x,z]=item.v;
 const before=mappedObjectPlacements(tile,()=>0,{quality:'ultra'}),after=mappedObjectPlacements({...tile,edges:[[x-10,z,x+10,z,9,0,0,'test']]},()=>0,{quality:'ultra'});
 assert.ok(before.length>0);assert.ok(!after.some(v=>v.id===item.id));
});

test('SimReady derivative preserves all mapped positions and original acceptance budget',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects,mappedObjectPlacements,PLOVDIV_OBJECT_TRIANGLE_CAP,SIMREADY_WASTE_TRIANGLES,SIMREADY_MAX_PER_CELL,SIMREADY_BENCH_TRIANGLES,SIMREADY_BENCH_MAX_PER_CELL}=await visual;
 assert.equal(SIMREADY_WASTE_TRIANGLES,328);assert.equal(SIMREADY_MAX_PER_CELL,2);assert.equal(SIMREADY_BENCH_TRIANGLES,248);assert.equal(SIMREADY_BENCH_MAX_PER_CELL,2);
 const originalCounts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};
 let replacements=0,eligibleCells=0,benchReplacements=0,benchCells=0;const h=(x,z)=>15+x/1000-z/1000;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const quality of ['high','ultra']){
   const expect=mappedObjectPlacements(packet,h,{quality}),accepted=[];let baseline=0;
   for(const p of expect){const n=originalCounts[p.kind];assert.ok(n);if(baseline+n>PLOVDIV_OBJECT_TRIANGLE_CAP)break;baseline+=n;accepted.push(p);}
   const m=createPlovdivMappedObjects(packet,h,{quality});if(!accepted.length){assert.equal(m,null);continue;}
   const meta=m.userData.osmMappedProps;assert.deepEqual(meta.positions,accepted);assert.ok(meta.simreadyCount<=2);assert.ok(meta.simreadyCount<=accepted.filter(x=>x.kind==='waste_basket').length);
   const budget=PLOVDIV_OBJECT_TRIANGLE_CAP-baseline;
   const expectedBins=Math.min(2,accepted.filter(x=>x.kind==='waste_basket').length,Math.floor(budget/(328-76)));
   assert.equal(meta.simreadyCount,expectedBins);
   const expectedBenches=Math.min(2,accepted.filter(x=>x.kind==='bench').length,Math.floor((budget-expectedBins*(328-76))/(248-72)));
   assert.equal(meta.simreadyBenchCount,expectedBenches);
   assert.equal(meta.triangles,baseline+meta.simreadyCount*(328-76)+meta.simreadyBenchCount*(248-72));assert.ok(meta.triangles<=PLOVDIV_OBJECT_TRIANGLE_CAP);
   if(meta.simreadyBenchCount){benchReplacements+=meta.simreadyBenchCount;benchCells++;assert.equal(meta.simreadyLicense,'CC-BY-4.0');}
   if(meta.simreadyCount){replacements+=meta.simreadyCount;eligibleCells++;assert.equal(meta.simreadyLicense,'CC-BY-4.0');}
   m.geometry.dispose();m.material.dispose();
  }
  for(const options of [{quality:'low'},{quality:'medium'},{quality:'ultra',mobile:true}]){const m=createPlovdivMappedObjects(packet,h,options);if(m){assert.equal(m.userData.osmMappedProps.simreadyCount,0);assert.equal(m.userData.osmMappedProps.simreadyBenchCount,0);assert.equal(m.userData.osmMappedProps.simreadyLicense,null);m.geometry.dispose();m.material.dispose();}}
 }
 assert.ok(replacements>0);assert.ok(benchReplacements>0);console.log({simreadyReplacements:replacements,tierCells:eligibleCells,benchReplacements,benchCells});
 const index=f('index.html');assert.match(index,/NVIDIA SimReady Assets/);assert.match(index,/creativecommons\.org\/licenses\/by\/4\.0\//);
 assert.match(f('sw.js'),/dyrak-racing-shell-v0\.66\.0-independent-racing-plovdiv-urban-services-simready-wastebasket-wooden-bench-fountain-basin/);
});

test('wooden bench adapts the source miniature within the previously reserved radius, with finite normals and sampled colors',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const fixture=Object.entries(d.tiles).find(([_,nodes])=>nodes.length===1&&nodes[0].kind==='bench');assert.ok(fixture);
 const [cell,[node]]=fixture,[x,z]=node.v;const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[]};
 const mesh=createPlovdivMappedObjects(tile,()=>10,{quality:'ultra'});assert.equal(mesh.userData.osmMappedProps.simreadyBenchCount,1);assert.equal(mesh.userData.osmMappedProps.triangles,248);assert.equal(mesh.userData.osmMappedProps.positions[0].id,node.id);
 const a=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal,c=mesh.geometry.attributes.color;const colors=new Set();let top=0,base=Infinity;
 for(let k=0;k<a.count;k++){assert.ok(Math.hypot(a.getX(k)-x,a.getZ(k)-z)<1.1);const y=a.getY(k)-10;top=Math.max(top,y);base=Math.min(base,y);assert.ok(y>=-1e-4);assert.ok(Math.abs(Math.hypot(n.getX(k),n.getY(k),n.getZ(k))-1)<0.001);for(const q of [c.getX(k),c.getY(k),c.getZ(k)])assert.ok(q>=0&&q<=1);colors.add([c.getX(k),c.getY(k),c.getZ(k)].join(','));}
 assert.ok(base<0.001&&top>0.48&&top<0.51);assert.ok(colors.size>16);assert.equal(mesh.material.map,null);mesh.geometry.dispose();mesh.material.dispose();
});

test('original recessed fountain basin preserves 96 triangles, footprint, ground anchor and allocation',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js');
 const marker="if(enhanced&&entry.kind==='fountain'&&count===96)";assert.equal(code.split(marker).length,2);
 const priorUrl=url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'"));
 const prior=await import(priorUrl),h=()=>7;let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes;assert.equal(ap.position.count,bp.position.count);
   const active=!options.mobile&&['high','ultra'].includes(options.quality);
   const meta=b.userData.osmMappedProps,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(active&&node.kind==='fountain'){
     const water=new THREE.Color(0x377fa2);let waterVertices=0,bottom=Infinity,top=-Infinity;
     for(let i=cursor;i<cursor+n*3;i++){
      const x=bp.position.getX(i)-node.x,y=bp.position.getY(i)-node.y,z=bp.position.getZ(i)-node.z;
      assert.ok(Math.hypot(x,z)<=1.2501&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      const nr=bp.normal;assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<0.001);
      if(Math.abs(bp.color.getX(i)-water.r)<1e-6&&Math.abs(bp.color.getY(i)-water.g)<1e-6&&Math.abs(bp.color.getZ(i)-water.b)<1e-6){assert.ok(Math.abs(y-.30)<1e-4);assert.ok(nr.getY(i)>.999);waterVertices++;}
     }
     assert.equal(waterVertices,48);assert.ok(bottom<.0001&&Math.abs(top-.88)<.0001);
     assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0);assert.ok(parity>0);console.log({recessedFountainInstances:changed,unchangedObjectInstances:parity});
});

test('rounded original bicycle racks preserve the 72-triangle budget, placements and all other tier geometry',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js'),marker="if(enhanced&&entry.kind==='bicycle_parking'&&count===72)";
 const prior=await import(url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'")));
 const h=(x,z)=>15+x/1000-z/1000,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes,meta=b.userData.osmMappedProps;assert.equal(ap.position.count,bp.position.count);assert.ok(meta.triangles<=6144);
   let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(!options.mobile&&['high','ultra'].includes(options.quality)&&node.kind==='bicycle_parking'){
     assert.equal(n,72);const p=bp.position,nr=bp.normal;let bottom=Infinity,top=-Infinity;
     for(let i=cursor;i<cursor+n*3;i++){
      const x=p.getX(i)-node.x,y=p.getY(i)-node.y,z=p.getZ(i)-node.z;assert.ok(Math.hypot(x,z)<1&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<.001);
     }
     assert.ok(bottom<.0001&&top>.73&&top<.78);assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0&&parity>0);console.log({roundedRackInstances:changed,unchangedObjectInstances:parity});
});

test('chamfered original bus-stop signs preserve the 56-triangle budget, placements and all other tier geometry',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js'),marker="if(enhanced&&entry.kind==='bus_stop'&&count===56)";
 assert.equal(code.split(marker).length,2);
 const prior=await import(url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'")));
 const h=(x,z)=>15+x/1000-z/1000,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes,meta=b.userData.osmMappedProps;assert.equal(ap.position.count,bp.position.count);assert.ok(meta.triangles<=6144);
   let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(!options.mobile&&['high','ultra'].includes(options.quality)&&node.kind==='bus_stop'){
     assert.equal(n,56);const p=bp.position,nr=bp.normal;let bottom=Infinity,top=-Infinity,faceCount=0;const face=new THREE.Color(0xeee9da);const colors=bp.color;const normalDirections=new Set();
     for(let i=cursor;i<cursor+n*3;i++){
      const x=p.getX(i)-node.x,y=p.getY(i)-node.y,z=p.getZ(i)-node.z;assert.ok(Math.hypot(x,z)<.35&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<.001);
      if(Math.abs(colors.getX(i)-face.r)<1e-6&&Math.abs(colors.getY(i)-face.g)<1e-6&&Math.abs(colors.getZ(i)-face.b)<1e-6){assert.ok(y>2.05&&y<2.35);assert.ok(Math.abs(nr.getY(i))<1e-6);faceCount++;normalDirections.add([nr.getX(i).toFixed(3),nr.getZ(i).toFixed(3)].join(','));}
     }
     assert.equal(faceCount,12);assert.equal(normalDirections.size,2);assert.ok(bottom<.0001&&top>2.42&&top<2.43);assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0&&parity>0);console.log({chamferedStopInstances:changed,unchangedObjectInstances:parity});
});

test('recessed drinking-water bowls preserve the 76-triangle budget, placements and all other tier geometry',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js'),marker="if(enhanced&&entry.kind==='drinking_water'&&count===76)";
 assert.equal(code.split(marker).length,2);
 const prior=await import(url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'")));
 const h=(x,z)=>15+x/1000-z/1000,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes,meta=b.userData.osmMappedProps;assert.equal(ap.position.count,bp.position.count);assert.ok(meta.triangles<=6144);
   let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(!options.mobile&&['high','ultra'].includes(options.quality)&&node.kind==='drinking_water'){
     assert.equal(n,76);const p=bp.position,nr=bp.normal;let bottom=Infinity,top=-Infinity,floorCount=0;const floor=new THREE.Color(0x567b8a);const colors=bp.color;
     for(let i=cursor;i<cursor+n*3;i++){
      const x=p.getX(i)-node.x,y=p.getY(i)-node.y,z=p.getZ(i)-node.z;assert.ok(Math.hypot(x,z)<.4&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<.001);
      if(Math.abs(colors.getX(i)-floor.r)<1e-6&&Math.abs(colors.getY(i)-floor.g)<1e-6&&Math.abs(colors.getZ(i)-floor.b)<1e-6){assert.ok(Math.abs(y-.76)<1e-4);assert.ok(nr.getY(i)>.999);floorCount++;}
     }
     assert.equal(floorCount,12);assert.ok(bottom<.0001&&top>.96&&top<.98);assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0&&parity>0);console.log({recessedDrinkingWaterInstances:changed,unchangedObjectInstances:parity});
});

test('original slatted fallback benches preserve actual OSM placements, counts, untouched assets and lower tiers',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js'),marker="if(enhanced&&entry.kind==='bench'&&count===72)";
 const prior=await import(url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'")));
 const h=(x,z)=>15+x/1000-z/1000,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'high',mobile:true},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes,meta=b.userData.osmMappedProps;assert.equal(ap.position.count,bp.position.count);assert.ok(meta.triangles<=6144);
   let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(!options.mobile&&['high','ultra'].includes(options.quality)&&node.kind==='bench'&&n===72){
     const p=bp.position,nr=bp.normal;let bottom=Infinity,top=-Infinity;const seatHeights=new Set(),wood=new THREE.Color(0xa2734b),col=bp.color;
     for(let i=cursor;i<cursor+n*3;i++){
      const x=p.getX(i)-node.x,y=p.getY(i)-node.y,z=p.getZ(i)-node.z;assert.ok(Math.hypot(x,z)<1.1&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<.001);
      if(Math.abs(col.getX(i)-wood.r)<1e-6&&Math.abs(col.getY(i)-wood.g)<1e-6&&Math.abs(col.getZ(i)-wood.b)<1e-6)seatHeights.add(Math.round(y*100));
     }
     assert.ok(bottom<.0001&&top>.94&&top<1.02);assert.ok(seatHeights.size>=4,'new wood slats must have more than one height');assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0&&parity>0);console.log({slattedFallbackBenchInstances:changed,unchangedObjectInstances:parity});
});

test('original recessed fallback bins preserve actual OSM placements, counts, untouched assets and lower tiers',async()=>{
 const {PLOVDIV_MAPPED_OBJECTS:d}=await source,{createPlovdivMappedObjects}=await visual;
 const code=f('plovdiv_mapped_objects.js'),marker="if(enhanced&&entry.kind==='waste_basket'&&count===76)";
 assert.equal(code.split(marker).length,2);
 const prior=await import(url(code.replace(marker,'if(false)').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_MAPPED_THREE;').replace("from '/plovdiv_mapped_objects_data.js'","from '"+dataUrl+"'")));
 const h=(x,z)=>15+x/1000-z/1000,counts={bench:72,waste_basket:76,bicycle_parking:72,drinking_water:76,fountain:96,bus_stop:56};let changed=0,parity=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const options of [{quality:'high'},{quality:'ultra'},{quality:'low'},{quality:'medium'},{quality:'high',mobile:true},{quality:'ultra',mobile:true}]){
   const a=prior.createPlovdivMappedObjects(packet,h,options),b=createPlovdivMappedObjects(packet,h,options);
   if(!a){assert.equal(b,null);continue;}assert.ok(b);assert.deepEqual(a.userData.osmMappedProps,b.userData.osmMappedProps);
   const ap=a.geometry.attributes,bp=b.geometry.attributes,meta=b.userData.osmMappedProps;assert.equal(ap.position.count,bp.position.count);assert.ok(meta.triangles<=6144);
   let cursor=0,bins=0,benches=0;
   for(const node of meta.positions){let n=counts[node.kind];if(node.kind==='bench'&&benches<meta.simreadyBenchCount){n=248;benches++;}if(node.kind==='waste_basket'&&bins<meta.simreadyCount){n=328;bins++;}
    if(!options.mobile&&['high','ultra'].includes(options.quality)&&node.kind==='waste_basket'&&n===76){
     const p=bp.position,nr=bp.normal;let bottom=Infinity,top=-Infinity,floorCount=0,rimCount=0;
     const floor=new THREE.Color(0x293638),rim=new THREE.Color(0x7d8988),col=bp.color;
     for(let i=cursor;i<cursor+n*3;i++){
      const x=p.getX(i)-node.x,y=p.getY(i)-node.y,z=p.getZ(i)-node.z;assert.ok(Math.hypot(x,z)<.4&&y>=-1e-4);bottom=Math.min(bottom,y);top=Math.max(top,y);
      assert.ok(Math.abs(Math.hypot(nr.getX(i),nr.getY(i),nr.getZ(i))-1)<.001);
      if(Math.abs(col.getX(i)-floor.r)<1e-6&&Math.abs(col.getY(i)-floor.g)<1e-6&&Math.abs(col.getZ(i)-floor.b)<1e-6){assert.ok(Math.abs(y-.56)<1e-4);assert.ok(nr.getY(i)>.999);floorCount++;}
      if(Math.abs(col.getX(i)-rim.r)<1e-6&&Math.abs(col.getY(i)-rim.g)<1e-6&&Math.abs(col.getZ(i)-rim.b)<1e-6){assert.ok(Math.abs(y-.81)<1e-4);assert.ok(nr.getY(i)>.999);rimCount++;}
     }
     assert.ok(bottom<.0001&&Math.abs(top-.81)<1e-4);assert.equal(floorCount,24);assert.equal(rimCount,48);
     assert.notDeepEqual(ap.position.array.slice(cursor*3,(cursor+n*3)*3),bp.position.array.slice(cursor*3,(cursor+n*3)*3));changed++;
    }else{for(const attr of ['position','color','normal'])assert.deepEqual(ap[attr].array.slice(cursor*3,(cursor+n*3)*3),bp[attr].array.slice(cursor*3,(cursor+n*3)*3));parity++;}
    cursor+=n*3;
   }
   assert.equal(cursor,bp.position.count);assert.equal(b.material.map,null);a.geometry.dispose();a.material.dispose();b.geometry.dispose();b.material.dispose();
  }
 }
 assert.ok(changed>0&&parity>0);console.log({recessedFallbackBinInstances:changed,unchangedObjectInstances:parity});
});
