/* Dyrak Graphics 4–6 rollout: bounded, visual-only quality policy.
 * No 3D GPU effects on touch/Low, no edits to OSM geometry or physics.
 * Late-stage effects remain experimental unless separately verified.
 */
const qnames=['low','medium','high','ultra'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function graphicsStagePolicy({quality='medium',mobile=false,p95=null,drawCalls=0}={}){
 const q=qnames.includes(quality)?quality:'medium';
 const pressure=Number.isFinite(p95)&&p95>(mobile?35:q==='ultra'?20:24);
 const effective=mobile?q==='low'?'low':'medium':pressure&&q==='ultra'?'high':q;
 const index=qnames.indexOf(effective);
 return Object.freeze({
  quality:q,effective,pressure,mobile,
  cityLodDistances:[120,260,470,800].map(v=>Math.round(v*(mobile?.55:1))),
  // High-priority core OSM roads, buildings and bridges NEVER culled here.
  decorativeMaxDistance:index===0?90:index===1?260:index===2?450:650,
  premiumVehicle:index===3&&!mobile&&!pressure,
  ambientOcclusion:false, // explicit experimental gate, not silent GPU cost
  cascadedShadows:false, // verified 2026 Chrome GLB shadow regression: disabled
  screenSpaceReflections:false, // avoid unverified rendering passes
  filmicVignette:index===3&&!mobile&&!pressure,
  dynamicSpray:index>=2&&!mobile&&!pressure,
  totalDrawCallBudget:mobile?250:q==='ultra'?1450:q==='high'?1050:650,
  drawCallPressure:Number.isFinite(drawCalls)&&drawCalls>(mobile?250:q==='ultra'?1450:q==='high'?1050:650)
 });
}
export function cityFourTierLod(distance,{quality='medium',mobile=false,p95=null}={}){
 const policy=graphicsStagePolicy({quality,mobile,p95});
 const d=Number.isFinite(distance)?Math.max(0,distance):Infinity;
 const breaks=policy.cityLodDistances;
 const stage=d<breaks[0]?0:d<breaks[1]?1:d<breaks[2]?2:3;
 return Object.freeze({
  level:stage,detail:['full','medium','reduced','distant'][stage],
  // Keep the near cell (including boundary-adjacent facades) detailed.
  // When the measured frame budget is exceeded, shed only farther cosmetic
  // meshes. The distance tiers and geographic streaming remain unchanged.
  windows:stage<=(policy.pressure?0:1)&&policy.effective!=='low',
  trim:stage===0&&['high','ultra'].includes(policy.effective)&&
    (!policy.pressure||d<breaks[0]*.5),
  urban:stage===0&&!policy.pressure&&['high','ultra'].includes(policy.effective),
  walkers:stage<=1, // scene-local NPC walkers are visual only
  roadPaint:stage<=(policy.pressure?1:2), // approximate paint, NOT road geometry
  frustumOptional:true, neverCullPhysicsRoad:true
 });
}
export function vehicleFourTierLod({distance=0,quality='medium',mobile=false,
  localPlayer=false,previous=3,p95=null}={}){
 const p=graphicsStagePolicy({quality,mobile,p95});
 if(localPlayer)return ['high','ultra'].includes(p.effective)?3:1;
 if(mobile||p.effective==='low')return 0;
 const d=Number.isFinite(distance)?Math.max(0,distance):Infinity;
 const margins=[26,65,112];
 const hysteresis=clamp(Number(previous),0,3);
 const cut=margins.map((t,i)=>t*(p.effective==='ultra'?1.32:p.effective==='high'?1:0.72)*
   (hysteresis>i?.87:1.13));
 return d<cut[0]?3:d<cut[1]?2:d<cut[2]?1:0;
}
export function graphicCostTelemetry(renderer,pacing,policy){
 const info=renderer?.info;
 return Object.freeze({
  drawCalls:Math.max(0,Math.floor(info?.render?.calls||0)),
  triangles:Math.max(0,Math.floor(info?.render?.triangles||0)),
  textures:Math.max(0,Math.floor(info?.memory?.textures||0)),
  geometries:Math.max(0,Math.floor(info?.memory?.geometries||0)),
  p95Ms:Number.isFinite(pacing?.p95)?pacing.p95:null,
  policy:policy?.effective||'medium',
  gpuMemoryBytes:null, // Three.js exposes counts, not reliable VRAM byte usage
  measuredGpuTimeMs:null // absent EXT_disjoint_timer_query instrumentation
 });
}
