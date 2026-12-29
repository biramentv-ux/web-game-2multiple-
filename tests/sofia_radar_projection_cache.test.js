'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../public/sofia_radar.js'),'utf8');
async function loadCounted(){
 const prefix=`const counts={sin:0,cos:0};
const Math=Object.create(globalThis.Math);
Math.sin=x=>{counts.sin++;return globalThis.Math.sin(x)};
Math.cos=x=>{counts.cos++;return globalThis.Math.cos(x)};
export {counts};
`;
 return import('data:text/javascript;base64,'+Buffer.from(prefix+src).toString('base64'));
}
function canvas(w=190,h=190){
 const calls=[];
 const ctx=new Proxy({},{
  get(obj,name){
   if(['clearRect','fillRect','moveTo','lineTo','fillText','arc','stroke','fill','strokeRect','save','restore','beginPath','closePath','clip','rect','setLineDash'].includes(name))
    return (...args)=>calls.push([name,...args]);
   return obj[name];
  },
  set(obj,name,value){calls.push(['set',name,value]);obj[name]=value;return true;}
 });
 return {calls,width:w,height:h,getContext:kind=>kind==='2d'?ctx:null};
}
test('real-city radar computes rotation only once per rendered frame, without caching between frames',async()=>{
 const {drawSofiaRadar,counts,radarPosition}=await loadCounted();
 const roads=Array.from({length:1200},(_,i)=>[-160+i%320,10+i%120,-155+i%320,14+i%120,7,i%3]);
 roads.push([NaN,0,1,1,5,0],[10000,10000,10001,10001,6,0]);
 const cars=[{id:'p',x:10,z:20,yaw:.7},{id:'q',x:25,z:33,kind:'police'},{id:'r',x:2,z:5}];
 const c=canvas(); drawSofiaRadar(c,cars,'p',roads,'Plovdiv');
 assert.deepEqual(counts,{sin:1,cos:1});
 const expected=[];
 for(const [ax,az,bx,bz] of roads){
  if(![ax,az,bx,bz].every(Number.isFinite))continue;
  const [dx,dz]=radarPosition(ax,az,cars[0],.7,190/320),[ex,ez]=radarPosition(bx,bz,cars[0],.7,190/320);
  const x0=95+dx,z0=95+dz,x1=95+ex,z1=95+ez;
  if(Math.max(x0,x1)<-20||Math.min(x0,x1)>210||Math.max(z0,z1)<-20||Math.min(z0,z1)>210)continue;
  expected.push(['moveTo',x0,z0],['lineTo',x1,z1]);
 }
 const roadCommands=c.calls.filter(x=>x[0]==='moveTo'||x[0]==='lineTo').slice(0,expected.length);
 assert.deepEqual(roadCommands,expected);
 const expectedCar=cars.slice(1).map(car=>{const [x,z]=radarPosition(car.x,car.z,cars[0],.7,190/320);return ['arc',95+x,95+z,3.8,0,Math.PI*2]});
 assert.deepEqual(c.calls.filter(x=>x[0]==='arc'),expectedCar);
 assert.ok(c.calls.some(x=>x[0]==='fillText'&&x[1]==='PLOVDIV • REAL OSM'));
 assert.ok(c.calls.some(x=>x[0]==='setLineDash'&&x[1].join(',')==='4,4'));
 const before={...counts};const d=canvas(240,150);
 cars[0].yaw=-1.1;cars[0].x=-18;cars[0].z=42;drawSofiaRadar(d,cars,'p',roads,'Sofia');
 assert.deepEqual(counts,{sin:before.sin+1,cos:before.cos+1});
 const [x,z]=radarPosition(cars[1].x,cars[1].z,cars[0],-1.1,150/320);
 assert.deepEqual(d.calls.find(x=>x[0]==='arc'),['arc',120+x,75+z,3.8,0,Math.PI*2]);
 assert.ok(d.calls.some(x=>x[0]==='fillText'&&x[1]==='SOFIA • REAL OSM'));
 const empty=canvas();const baseline={...counts};drawSofiaRadar(empty,[],'p',roads,'Plovdiv');
 assert.deepEqual(counts,baseline);
 assert.ok(empty.calls.some(x=>x[0]==='fillText'&&x[1]==='ПЛОВДИВ • OSM'));
});
