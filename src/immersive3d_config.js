'use strict';
// A separate, user-activated Google Maps JavaScript 3D preview.
// New EEA projects cannot use raw Map Tiles API Photorealistic 3D Tiles.
// This adapter uses the officially suggested Maps JavaScript 3D Maps API,
// which is a VISUALIZATION only, never OSM driving physics or model extraction.
const KEY=/^AIza[0-9A-Za-z_-]{30,180}$/;
const STATES=Object.freeze({
  disabled:'3D режимът е изключен. Google Maps JavaScript API няма да бъде зареден.',
  missingKey:'Няма конфигуриран Google Maps JavaScript API ключ за този проект.',
  missingChecks:'Не са потвърдени ограниченията на ключа, квотите и Google Cloud таксуването.'
});
function previewConfig(env=process.env){
 const optedIn=env.DYRAK_GOOGLE_IMMERSIVE3D_ENABLED==='1';
 const key=String(env.GOOGLE_MAPS_JS_API_KEY||'');
 const reviewed=env.DYRAK_GOOGLE_MAPS_BROWSER_KEY_REVIEWED==='1';
 const ok=optedIn&&KEY.test(key)&&reviewed;
 const reason=!optedIn?STATES.disabled:!KEY.test(key)?STATES.missingKey:
  !reviewed?STATES.missingChecks:null;
 return {
  enabled:ok,
  provider:'google-maps-javascript-3d',
  rawGoogleTilesEnabled:false,
  paidExternalApi:ok,
  renderScope:'standalone-view-only',
  attribution:'google-maps-managed',
  // Browser keys are inherently public in Google Maps JS. Before enabling
  // restrict HTTP referrers to this site's hosts and APIs to Maps JavaScript.
  ...(ok?{browserKey:key}:{}),
  ...(reason?{reason}:{}),
  geographicCoverage:'Google-dependent; 3D building meshes are not guaranteed in every district'
 };
}
module.exports={previewConfig,STATES};
