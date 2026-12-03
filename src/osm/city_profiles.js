'use strict';
// Separate verified geographic extents. Never alias Plovdiv to Sofia geometry.
const PROFILES=Object.freeze({
  sofia:Object.freeze({
    id:'sofia',city:'Sofia',
    bbox:Object.freeze({minLat:42.625,maxLat:42.765,minLon:23.17,maxLon:23.44}),
    origin:Object.freeze({lat:42.6977,lon:23.3219}),
    districts:Object.freeze({
      Center:[42.6977,23.3219],Lozenets:[42.6652,23.329],
      Mladost:[42.6452,23.381],Lyulin:[42.715,23.251]
    })
  }),
  plovdiv:Object.freeze({
    id:'plovdiv',city:'Plovdiv',
    // Independent extract: central urban roads, Trakia, Karshiyaka,
    // Komatevo and connecting streets. Bounds are a rectangle, not a city
    // administrative boundary or a fabricated OSM district outline.
    bbox:Object.freeze({minLat:42.095,maxLat:42.185,minLon:24.670,maxLon:24.865}),
    origin:Object.freeze({lat:42.1438,lon:24.7495}),
    districts:Object.freeze({
      Center:[42.1438,24.7495],
      Trakia:[42.1337,24.7937],
      Karshiyaka:[42.1596,24.7494],
      Komatevo:[42.1095,24.7023]
    })
  })
});
function cityProfile(id='sofia'){
  const profile=PROFILES[String(id).toLowerCase()];
  if(!profile)throw Error('Unsupported OSM city: '+id);
  return profile;
}
module.exports={PROFILES,cityProfile};
