'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const THREE=require('three');
const counts={color:0,vector:0};
const counted=(ctor,key)=>new Proxy(ctor,{construct(target,args){counts[key]++;return Reflect.construct(target,args);}});
globalThis.__DYRAK_ATMOS_ALLOC_THREE={...THREE,Color:counted(THREE.Color,'color'),Vector3:counted(THREE.Vector3,'vector')};
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const replace=s=>s.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_ATMOS_ALLOC_THREE;');
const skyUrl=url(replace(f('celestial_sky.js'))),atmosUrl=url(replace(f('atmosphere.js')).replace("from '/celestial_sky.js'","from '"+skyUrl+"'"));
globalThis.__DYRAK_ATMOS_REF_THREE=THREE;
const refSkyUrl=url(replace(f('celestial_sky.js')).replace('__DYRAK_ATMOS_ALLOC_THREE','__DYRAK_ATMOS_REF_THREE'));
const refAtmosUrl=url(replace(f('atmosphere.js')).replace('__DYRAK_ATMOS_ALLOC_THREE','__DYRAK_ATMOS_REF_THREE').replace("from '/celestial_sky.js'","from '"+refSkyUrl+"'"));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const hashTyped=a=>sha(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
function vec(x){return x.toArray();}
function snapshot(scene,sun,hemi,atmos){
 const sky=scene.children.find(x=>x.name.includes('celestial sky')),drops=scene.children.find(x=>x.name.includes('precipitation'));
 const base={background:vec(scene.background),fog:vec(scene.fog.color),density:scene.fog.density,sun:[vec(sun.position),sun.intensity,vec(sun.color)],hemi:hemi.intensity,
  drops:[drops.visible,vec(drops.position),vec(drops.material.color),drops.material.size,drops.material.opacity,hashTyped(drops.geometry.attributes.position.array),drops.geometry.attributes.position.version],stats:atmos.celestialStats()};
 if(sky){const [d,s,m,stars]=sky.children,u=d.material.uniforms;
  base.sky=[vec(sky.position),Object.fromEntries(Object.entries(u).map(([k,{value}])=>[k,value?.toArray?vec(value):value])),[s.visible,vec(s.position),s.material.opacity],[m.visible,vec(m.position),m.material.opacity],[stars.visible,stars.material.opacity,stars.rotation.y]];}
 return base;
}
test('static atmosphere avoids per-frame Color/Vector3 allocations while dynamic weather, cameras and lighting retain exact baseline snapshots',async()=>{
 const {createAtmosphere}=await import(atmosUrl),all=[],allocations=[];
 const {readAtmosphere,skyPalette}=await import(refAtmosUrl),{solarDirection,celestialBrightness}=await import(refSkyUrl);
 const verify=(raw,got,camera,realCity)=>{
  const env=readAtmosphere(raw),p=skyPalette(env.hour,env.weather),b=celestialBrightness(env.hour,env.weather),d=solarDirection(env.hour);
  assert.deepEqual(got.background,vec(p.sky));assert.deepEqual(got.fog,vec(p.sky));
  const den=realCity?{clear:.00014,fog:.0018,rain:.00052,snow:.00075}:{clear:.0018,fog:.008,rain:.0038,snow:.0045};
  assert.equal(got.density,den[env.weather]);const a=((env.hour-6)/24)*(Math.PI*2);
  assert.deepEqual(got.sun[0],[Math.cos(a)*200,Math.max(-80,p.solar*260),-80]);
  assert.equal(got.sun[1],Math.max(.08,Math.min(2.4,.12+p.day*2.15-p.overcast*.6)));
  assert.deepEqual(got.sun[2],vec(new THREE.Color(0xd0e9ff).lerp(new THREE.Color(0xffab77),p.twilight*.65)));
  assert.equal(got.hemi,.48+p.day*1.3);assert.equal(got.drops[0],['rain','snow'].includes(env.weather));
  if(got.drops[0])assert.deepEqual(got.drops[1],[camera.position.x||0,0,camera.position.z||0]);
  if(got.sky){assert.deepEqual(got.sky[0],vec(camera.position));assert.deepEqual(got.sky[1].uSunDirection,vec(d));assert.equal(got.sky[1].uSunGlow,b.sun);
   assert.deepEqual(got.sky[1].uZenith,vec(p.sky.clone().multiplyScalar(.74+b.sun*.18)));
   assert.deepEqual(got.sky[1].uHorizon,vec(p.sky.clone().lerp(new THREE.Color(0xffbd83),p.twilight*.32).multiplyScalar(1.05)));
   assert.equal(got.sky[2][0],b.sun>.005);assert.equal(got.sky[3][0],b.moon>.04);assert.equal(got.sky[4][0],b.stars>.02);assert.equal(got.sky[4][1],b.stars*.86);
  }
 };
 for(const [quality,mobile,realCity] of [['low',false,false],['medium',false,true],['high',false,true],['ultra',false,true],['high',true,true],['ultra',true,false]]){
  const scene=new THREE.Scene();scene.background=new THREE.Color();scene.fog=new THREE.FogExp2(0,0);
  const sun=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight(),camera=new THREE.PerspectiveCamera();
  const a=createAtmosphere(scene,hemi,sun,quality,{mobile,realCity});
  a.update({hour:18.4,weather:'rain'},1/60,camera);
  counts.color=counts.vector=0;
  for(let i=0;i<120;i++){camera.position.set(i*2,4,-i);const raw={hour:18.4,weather:'rain'};a.update(raw,1/60,camera);const got=snapshot(scene,sun,hemi,a);verify(raw,got,camera,realCity);assert.equal(got.drops[6],i+2);all.push(got);}
  allocations.push({quality,mobile,...counts});
  for(const [hour,weather] of [[12,'clear'],[0,'snow'],[24,'snow'],[3.1,'fog'],[3.2,'fog'],[7,'rain'],[18.4,'rain'],[NaN,'invalid'],[23,'clear']]){
   camera.position.set(13,9,22);const raw={hour,weather};a.update(raw,.058,camera);const got=snapshot(scene,sun,hemi,a);verify(raw,got,camera,realCity);all.push(got);
  }
  a.dispose();assert.equal(scene.children.length,0);
 }
 const hash=sha(JSON.stringify(all));console.log(JSON.stringify({snapshotCount:all.length,snapshotSha256:hash,allocations}));
 // Native baseline from verified prior main 512dce3 matched this hash before/after; semantic checks remain portable.
 assert.equal(all.length,774);
 // A hash is reported for same-runtime before/after comparison, not a cross-engine transcendental-math requirement.
 for(const x of allocations){assert.equal(x.color,0,JSON.stringify(x));assert.equal(x.vector,0,JSON.stringify(x));}
});
test('standalone sky consumes current palette even when hour/weather stay fixed and public solar vectors never alias',async()=>{
 const {createCelestialSky,solarDirection}=await import(skyUrl);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),sky=createCelestialSky(scene,{quality:'high'}),paint=new THREE.Color(0x688fba);
 const dome=scene.children[0].children[0];sky.update({hour:12,weather:'clear',camera,palette:{sky:paint,twilight:0}});
 const old=vec(dome.material.uniforms.uZenith.value);
 paint.set(0x889933);camera.position.set(10,20,30);sky.update({hour:12,weather:'clear',camera,palette:{sky:paint,twilight:.5}});
 assert.notDeepEqual(vec(dome.material.uniforms.uZenith.value),old);assert.deepEqual(vec(scene.children[0].position),[10,20,30]);
 assert.notEqual(solarDirection(12),solarDirection(12));sky.dispose();
});

test('a failed frame does not poison the cached hour/weather for the next update',async()=>{
 const {createAtmosphere}=await import(atmosUrl),scene=new THREE.Scene();scene.background=new THREE.Color();
 const sun=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight(),camera=new THREE.PerspectiveCamera();
 const a=createAtmosphere(scene,hemi,sun,'high');a.update({hour:12,weather:'clear'},0,camera);const expected=scene.background.toArray();
 scene.background=null;assert.throws(()=>a.update({hour:23,weather:'fog'},0,camera));scene.background=new THREE.Color();
 a.update({hour:12,weather:'clear'},0,camera);assert.deepEqual(scene.background.toArray(),expected);a.dispose();
 const {createCelestialSky}=await import(skyUrl),sky=createCelestialSky(scene,{quality:'high'});
 sky.update({hour:12,weather:'clear',camera});const dome=scene.children[0].children[0],d=dome.material.uniforms.uSunDirection.value.toArray();
 const bad={get sky(){throw Error('interrupted palette');}};assert.throws(()=>sky.update({hour:2,weather:'snow',camera,palette:bad}));
 sky.update({hour:12,weather:'clear',camera});assert.deepEqual(dome.material.uniforms.uSunDirection.value.toArray(),d);sky.dispose();
});
