/* Local render-frame telemetry for Dyrak Racing, no tracking.
 * 60Hz = 16.67ms budget. Reports percentile instead of making FPS claims.
 */
export const FRAME_60HZ_MS=1000/60;
export function percentile(values,p){
 const sorted=values.filter(x=>Number.isFinite(x)&&x>=0).sort((a,b)=>a-b);
 if(!sorted.length)return null;
 return sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(p*sorted.length)-1))];
}
export function createFramePacing({maxSamples=180,targetFps=60}={}){
 const window=Array(Math.min(600,Math.max(30,maxSamples))).fill(0);
 let count=0,next=0;
 const budget=1000/Math.max(1,targetFps);
 function record(ms){
  if(!Number.isFinite(ms)||ms<0||ms>1000)return;
  window[next]=ms;next=(next+1)%window.length;count=Math.min(count+1,window.length);
 }
 function snapshot(){
  if(!count)return {count:0,targetFps,p95:null,avgFps:null,meetsTarget:false};
  const data=window.slice(0,count);
  const mean=data.reduce((a,b)=>a+b,0)/data.length;
  const p95=percentile(data,.95);
  return {count,targetFps,
   p95:Math.round(p95*10)/10,
   avgFps:Math.round(1000/Math.max(mean,.01)),
   meetsTarget:count>=30&&p95<=budget};
 }
 return {record,snapshot};
}
