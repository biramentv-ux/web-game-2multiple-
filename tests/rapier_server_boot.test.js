'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
test('opt-in live server initializes Rapier WASM and publishes safe aggregate health',()=>{
 const script=`
 const srv=require('./server');
 srv.listen(0,'127.0.0.1',async()=>{
   let report;
   for(let i=0;i<60;i++){
     const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api/health');
     if(!response.ok)throw Error('health unavailable');
     report=(await response.json()).rapierAudit;
     if(report.initialized)break;
     await new Promise(resolve=>setTimeout(resolve,30));
   }
   if(!report?.initialized||!report.enabled||report.simulationChanged!==false)
     process.exitCode=1;
   await new Promise(resolve=>srv.close(resolve));
 });
 `;
 const run=spawnSync(process.execPath,['-e',script],{
  cwd:path.join(__dirname,'..'),encoding:'utf8',timeout:16000,
  env:{...process.env,DYRAK_RAPIER_CONTACT_AUDIT:'1'}
 });
 assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
});
