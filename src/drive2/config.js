'use strict';
/* Server-controlled rollout. Client commands never set vehicle physics profiles.
 * Default stays LEGACY while calibration, benchmarks and real device tests run. */
const MODES=Object.freeze(['legacy','arcade','sport','simulation']);
function physicsMode(raw=process.env.DYRAK_DRIVE2_MODE){
 return typeof raw==='string'&&MODES.includes(raw.trim().toLowerCase())?
  raw.trim().toLowerCase():'legacy';
}
module.exports={MODES,physicsMode};
