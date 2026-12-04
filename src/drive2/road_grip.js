'use strict';
/* Road-contact classification from OSM tags ONLY if present in imported graph.
 * Unknown metadata is neutral (not magically "perfect asphalt").
 * Copernicus DSM is elevation, not a sensor for tire friction. */
const SURFACE=Object.freeze({
 asphalt:1,concrete:.96,concrete_lanes:.93,paving_stones:.81,
 sett:.77,cobblestone:.73,unhewn_cobblestone:.67,
 compacted:.71,gravel:.57,fine_gravel:.60,ground:.54,
 dirt:.50,earth:.48,sand:.40,mud:.31,grass:.45
});
const SMOOTHNESS=Object.freeze({
 excellent:1.04,good:1,intermediate:.94,bad:.82,
 very_bad:.73,horrible:.57,very_horrible:.45,impassable:.24
});
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function normalizedTag(value,table){
 return typeof value==='string'&&value.length<=36&&Object.hasOwn(table,value.toLowerCase())
   ?value.toLowerCase():null;
}
function roadContact({surface=null,smoothness=null,offroad=false}={}){
 const s=normalizedTag(surface,SURFACE),t=normalizedTag(smoothness,SMOOTHNESS);
 const known=!!(s||t),base=known?(s?SURFACE[s]:1)*(t?SMOOTHNESS[t]:1):1;
 return Object.freeze({surface:s||'unknown',smoothness:t||'unknown',known,
   mu:clamp(base*(offroad?.60:1),.15,1.08),
   // Roughness is visual/audio road feel, not fabricated geometry.
   roughness:clamp(t?1-SMOOTHNESS[t]:s&&SURFACE[s]<.8?.16:0,0,.8)});
}
module.exports={SURFACE,SMOOTHNESS,normalizedTag,roadContact};
