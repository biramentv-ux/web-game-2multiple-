/* Local, privacy-minimal frame QA report. Never sends player/device data.
 * FPS/CPU frame pacing are estimates from requestAnimationFrame, not a GPU
 * timer, physical thermal measurement or certification of any phone model.
 */
function finite(v,f=null){return Number.isFinite(v)?v:f;}
export function createGraphicsQaRecorder({maxSeconds=300}={}){
 const samples=[];
 const max=Math.min(900,Math.max(30,maxSeconds));
 const round=(n,dec=1)=>Number(n.toFixed(dec));
 function sample({pacing,rendererInfo=null,rendererMemory=null,pixelRatio=1,quality='auto',map='unknown',
   opponentCount=0}={}){
  if(!pacing||pacing.count<30||!Number.isFinite(pacing.avgFps)||
     !Number.isFinite(pacing.p95))return false;
  const row={
   fps:Math.max(0,Math.min(300,Math.round(pacing.avgFps))),
   p95Ms:Math.max(0,Math.min(1000,round(pacing.p95))),
   drawCalls:Math.max(0,Math.round(finite(rendererInfo?.calls,0))),
   triangles:Math.max(0,Math.round(finite(rendererInfo?.triangles,0))),
   textureCount:Math.max(0,Math.round(finite(rendererMemory?.textures,0))),
   geometryCount:Math.max(0,Math.round(finite(rendererMemory?.geometries,0))),
   pixelRatio:round(Math.max(.5,Math.min(4,finite(pixelRatio,1))),2),
   quality:String(quality).slice(0,30),
   map:String(map).slice(0,50),
   opponentCount:Math.max(0,Math.min(128,Math.round(finite(opponentCount,0))))
  };
  samples.push(row);
  if(samples.length>max)samples.shift();
  return true;
 }
 function report(){
  const n=samples.length;
  const sorted=(key)=>samples.map(x=>x[key]).sort((a,b)=>a-b);
  const mean=(key)=>n?round(samples.reduce((s,x)=>s+x[key],0)/n):null;
  const p95=(key)=>n?sorted(key)[Math.ceil(.95*n)-1]:null;
  return {
   title:'Dyrak Racing local browser graphics QA',
   methodology:'Rolling requestAnimationFrame frame intervals, sampled every second',
   status:'browser-measurement-only',
   actualDeviceVerification:false,
   includesIdentityOrGeolocation:false,
   elapsedSamplesSeconds:n,
   maxWindowSeconds:max,
   averageFps:mean('fps'),
   minimumFps:n?sorted('fps')[0]:null,
   p95FrameMs:p95('p95Ms'),
   averageDrawCalls:mean('drawCalls'),
   peakDrawCalls:n?sorted('drawCalls')[n-1]:null,
   averageTriangles:mean('triangles'),
   peakTriangles:n?sorted('triangles')[n-1]:null,
   peakTextureCount:n?sorted('textureCount')[n-1]:null,
   peakGeometryCount:n?sorted('geometryCount')[n-1]:null,
   measuredGpuTimeMs:null,
   measuredGpuMemoryBytes:null,
   // Renderer.info.memory reports counts, not VRAM bytes.
   maps:[...new Set(samples.map(s=>s.map))].sort(),
   graphicsModes:[...new Set(samples.map(s=>s.quality))].sort(),
   samples:samples.map(x=>({...x}))
  };
 }
 return {sample,report,reset:()=>{samples.length=0;},get count(){return samples.length;}};
}
