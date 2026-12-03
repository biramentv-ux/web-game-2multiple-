/* DYRAK native PBR finishes consuming the EXISTING Sofia OSM spatial cubemap.
 * No extra CubeCamera captures, external imagery, SSR, physics or networking.
 * The upstream capture samples actual streamed Sofia buildings/roads every few
 * seconds on capable desktops, and gracefully falls back to horizon lighting. */
export function cityCarReflectionPolicy({quality='medium',mobile=false,
  wet=0,night=0,probeActive=false,p95=null}={}){
 const enabled=!mobile&&(quality==='high'||quality==='ultra');
 const healthy=p95==null||Number.isFinite(p95)&&p95<=
   (quality==='ultra'?15:12);
 const safeWet=Number.isFinite(wet)?Math.max(0,Math.min(1,wet)):0;
 const safeNight=Number.isFinite(night)?Math.max(0,Math.min(1,night)):0;
 if(!enabled)return Object.freeze({enabled:false,source:'disabled',intensity:0});
 // Camera-facing metal clearcoat highlights become stronger on wet city roads.
 // Material.envMapIntensity modulates the scene.environment already populated by
 // Sofia's bounded spatial probe: self car hidden during capture.
 const intensity=Math.min(1.55,Math.max(.18,
    (probeActive&&healthy?1.12:.45)*(1+safeWet*.18)*(1-safeNight*.08)));
 return Object.freeze({enabled:true,source:probeActive&&healthy?'sofia-live-osm':'horizon-fallback',
   intensity:Math.round(intensity*1000)/1000});
}
export function updateNativeCarCityReflections(node,settings={}){
 const overlay=node?.userData?.polyforkOverlay;
 if(!overlay||!overlay.userData?.dyrakWheelGroups)return {updated:0,source:'none'};
 const policy=cityCarReflectionPolicy(settings);
 let updated=0;
 overlay.traverse(obj=>{
  if(!obj.isMesh)return;
  for(const mat of (Array.isArray(obj.material)?obj.material:[obj.material])){
   if(!mat||!('envMapIntensity' in mat))continue;
   if(mat.name==='DYRAK_Studio_Paint'||mat.name==='DYRAK_Studio_Roof'){
    mat.envMapIntensity=policy.enabled?policy.intensity:.30;
    updated++;
   }else if(mat.name==='DYRAK_CarbonWeave'){
    mat.envMapIntensity=policy.enabled?policy.intensity*.48:.20;
    updated++;
   }
  }
 });
 return {updated,source:policy.source,intensity:policy.intensity};
}
