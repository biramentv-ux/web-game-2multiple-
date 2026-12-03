// First-party city centers and neighborhoods, taken from the game's OSM
// profile. These are camera presets only; no Google imagery is extracted.
export const CITIES=Object.freeze({
 sofia:Object.freeze({name:'София',center:'Center',districts:Object.freeze({
  Center:Object.freeze({name:'Център',lat:42.6977,lng:23.3219}),
  Lozenets:Object.freeze({name:'Лозенец',lat:42.6652,lng:23.329}),
  Mladost:Object.freeze({name:'Младост',lat:42.6452,lng:23.381}),
  Lyulin:Object.freeze({name:'Люлин',lat:42.715,lng:23.251})
 })}),
 plovdiv:Object.freeze({name:'Пловдив',center:'Center',districts:Object.freeze({
  Center:Object.freeze({name:'Център',lat:42.1438,lng:24.7495}),
  Karshiyaka:Object.freeze({name:'Кършияка',lat:42.1596,lng:24.7494}),
  Trakia:Object.freeze({name:'Тракия',lat:42.1337,lng:24.7937}),
  Komatevo:Object.freeze({name:'Коматево',lat:42.1095,lng:24.7023})
 })})
});
export function preset(city,district='Center'){
 const selected=Object.hasOwn(CITIES,city)?CITIES[city]:CITIES.sofia;
 return selected.districts[district]||selected.districts.Center;
}
export function cameraState(city,district='Center'){
 const p=preset(city,district);
 return {center:`${p.lat},${p.lng},120`,range:1350,tilt:65,heading:28};
}
