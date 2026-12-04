'use strict';
/* Release-gate validator for user-collected real-device runs.
 * Self-reported files are NOT hardware attestation. Never accepts mock fixtures
 * as a production release gate. No location, account ID, IP or phone serial. */
const fs=require('node:fs'),path=require('node:path');
const FORMAT=1,MIN_DURATION_MS=30*60*1000;
const allowed=new Set(['android','ios']);
const finite=(x)=>typeof x==='number'&&Number.isFinite(x);
function validateDeviceRun(record){
 const errors=[];
 if(record?.schemaVersion!==FORMAT)errors.push('schemaVersion must be 1');
 if(typeof record?.deviceLabel!=='string'||!/^[A-Za-z0-9_-]{3,32}$/.test(record.deviceLabel))
   errors.push('deviceLabel must be pseudonymous 3-32 safe characters');
 if(!allowed.has(record?.platform))errors.push('platform must be ios or android');
 if(record?.physicalDevice!==true)errors.push('physicalDevice must be declared true');
 if(!['wifi','cellular'].includes(record?.networkType))errors.push('networkType must be wifi/cellular');
 if(typeof record?.networkGroup!=='string'||!/^[A-Za-z0-9_-]{1,16}$/.test(record.networkGroup))
   errors.push('networkGroup must be pseudonymous');
 const start=Date.parse(record?.startedAt),end=Date.parse(record?.finishedAt);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<MIN_DURATION_MS)
   errors.push('30+ minutes of timestamped run required');
 if(!(end-start<=4*60*60*1000))errors.push('single test duration must be <=4 hours');
 const metrics=record?.metrics||{};
 for(const k of ['p95FrameMs','p95PingMs','p95JitterMs','packetLossPct']){
  if(!finite(metrics[k])||metrics[k]<0)errors.push(k+' must be a nonnegative finite number');
 }
 if(finite(metrics.p95FrameMs)&&metrics.p95FrameMs>43)
  errors.push('mobile frame P95 must be <=43ms');
 if(finite(metrics.p95PingMs)&&metrics.p95PingMs>350)
  errors.push('ping P95 must be <=350ms');
 if(finite(metrics.p95JitterMs)&&metrics.p95JitterMs>120)
  errors.push('jitter P95 must be <=120ms');
 if(finite(metrics.packetLossPct)&&metrics.packetLossPct>8)
  errors.push('packet loss must be <=8% for acceptance');
 const checks=record?.checks||{};
 for(const k of ['drive','reverse','brake','steer','reconnect','backgroundResume'])
  if(checks[k]!==true)errors.push(k+' manual test is incomplete');
 return {deviceLabel:record?.deviceLabel||null,passed:errors.length===0,errors};
}
function summarizeDeviceRuns(records){
 const checks=(records||[]).map(validateDeviceRun);
 const labels=checks.map(x=>x.deviceLabel);
 const networks=new Set((records||[]).map(x=>x.networkGroup));
 const platforms=new Set((records||[]).map(x=>x.platform));
 const errors=[];
 if(checks.length!==10)errors.push('exactly 10 independently tested phones are required');
 if(new Set(labels).size!==labels.length)errors.push('duplicate deviceLabel');
 if(networks.size<2)errors.push('at least two independent network groups');
 if(!platforms.has('ios')||!platforms.has('android'))
  errors.push('both physical iOS and Android must be represented');
 if(checks.some(x=>!x.passed))errors.push('one or more individual phone checks failed');
 return {ready:errors.length===0,count:checks.length,
  networkGroups:[...networks].sort(),platforms:[...platforms].sort(),
  checks,errors,
  disclaimer:'Self-declared device measurements only, NOT independent hardware or network attestation.'};
}
if(require.main===module){
 const input=process.argv[2]||path.join(__dirname,'..','docs','drive2-device-results');
 let files=[];
 if(fs.existsSync(input)&&fs.statSync(input).isDirectory())
  files=fs.readdirSync(input).filter(x=>x.endsWith('.json')).sort().map(x=>path.join(input,x));
 const data=files.map(file=>{
  try{return JSON.parse(fs.readFileSync(file,'utf8'));}
  catch{return null;}
 });
 const report=summarizeDeviceRuns(data);
 console.log(JSON.stringify(report,null,2));
 if(!report.ready)process.exitCode=2;
}
module.exports={validateDeviceRun,summarizeDeviceRuns,MIN_DURATION_MS};
