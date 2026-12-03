'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function load(){
 const src=fs.readFileSync(path.join(__dirname,'..','public','sofia_radar.js'),'utf8');
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
test('real OSM radar coordinates center the driver and rotate with yaw, not a fictional ring',async()=>{
 const {radarPosition}=await load(),center={x:100,z:200};
 assert.ok(radarPosition(100,200,center,0,1).every(v=>Math.abs(v)<1e-10));
 assert.deepEqual(radarPosition(120,200,center,0,1),[20,0]);
 assert.deepEqual(radarPosition(100,220,center,0,1),[0,-20]);
 const [x,y]=radarPosition(120,200,center,Math.PI/2,1);
 assert.ok(Math.abs(x)<1e-10);
 assert.ok(Math.abs(y+20)<1e-10);
});
test('Sofia radar renders only supplied real road segments and actual cars',async()=>{
 const {drawSofiaRadar}=await load();
 const calls=[];
 const ctx=new Proxy({},{
  get(obj,name){
   if(['clearRect','fillRect','moveTo','lineTo','fillText','arc','stroke','fill','strokeRect','save','restore','beginPath','closePath','clip','rect'].includes(name))
    return (...args)=>calls.push([name,...args]);
   return obj[name];
  },
  set(obj,name,value){obj[name]=value;return true;}
 });
 const canvas={width:190,height:190,getContext:kind=>kind==='2d'?ctx:null};
 drawSofiaRadar(canvas,[{id:'p',x:10,z:20,yaw:0},
  {id:'q',x:25,z:22,yaw:0}],'p',
  [[-5,20,20,20,8,0],[10,10,10,30,6,0]]);
 assert.equal(calls.filter(v=>v[0]==='moveTo').length,3); // 2 real segments + driver indicator
 assert.equal(calls.filter(v=>v[0]==='arc').length,1); // only other car marker
 assert.ok(calls.some(v=>v[0]==='fillText'&&v[1].includes('REAL OSM')));
 calls.length=0;
 drawSofiaRadar(canvas,[],'p',[]);
 assert.ok(calls.some(v=>v[0]==='fillText'&&v[1].includes('СОФИЯ')));
});
