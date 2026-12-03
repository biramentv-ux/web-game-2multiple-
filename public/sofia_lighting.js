/* Dyrak original bounded day/night and wet-surface rendering.
 * Game weather is simulated; not an actual Sofia meteorological forecast.
 * All effects are client-only. Authoritative physics remains unchanged.
 */
const clip=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function lightingState(hour=12,weather='clear',quality='medium'){
 const normalized=((Number.isFinite(hour)?hour:12)%24+24)%24;
 // Soft dusk and dawn light blends, rather than a hard switch at 19:00.
 const night=Math.max(
  clip((7.5-normalized)/1.8),
  clip((normalized-18.0)/2.0)
 );
 const wet=['rain','snow'].includes(weather)?weather==='rain'?1:.45:0;
 const enhanced=['high','ultra'].includes(quality);
 return {
  night,wet,
  asphaltRoughness:.91-(enhanced?.56:.19)*wet,
  asphaltClearcoat:enhanced?.06+.78*wet:.01,
  asphaltClearcoatRoughness:enhanced?.3:.85,
  facadeWindowEmissive:.04+night*(enhanced?1.7:.7),
  streetlampEmissive:.06+night*(enhanced?2.45:.9),
  environmentIntensity:enhanced?(.38+(.66-night*.37)*(1-wet*.14)):.3,
  reflectionMode:night>.65?'night':night>.2?'dusk':'day'
 };
}
