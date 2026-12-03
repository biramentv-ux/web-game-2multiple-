/* Conservative GPU gate. Optional post processing is NEVER a gameplay feature. */
export function postfxAllowed({quality='medium',mobile=false,p95=null,enabled=true}={}){
 return Boolean(enabled)&&!mobile&&['high','ultra'].includes(quality)&&
   !(Number.isFinite(p95)&&p95>19.5);
}
export function bloomSettings(hour=12,weather='clear',quality='high'){
 const h=Number.isFinite(hour)?((hour%24)+24)%24:12;
 const night=h<6||h>=19;
 const wet=['rain','storm','snow'].includes(weather);
 return {luminanceThreshold:night ? 0.82 : 1.04,
   intensity:(quality==='ultra' ? 0.54 : 0.38)*(night?1:.7)*(wet?1.12:1),
   mipmapBlur:true};
}
