'use strict';

/**
 * Dyrak Atmosphere v1.
 * Independently implemented, compatible with the existing Three.js/Node stack.
 * Feature selection inspired by Estella's documented Time of Day and Weather,
 * https://github.com/esengine/estella (Apache-2.0).
 * No Estella runtime, source, third-party physics, assets or editor is bundled.
 */
const WEATHER = Object.freeze({
  clear: Object.freeze({id:'clear',label:'Ясно',grip:1,braking:1,visibility:1}),
  rain: Object.freeze({id:'rain',label:'Дъжд',grip:.78,braking:.84,visibility:.76}),
  fog: Object.freeze({id:'fog',label:'Мъгла',grip:1,braking:1,visibility:.35}),
  snow: Object.freeze({id:'snow',label:'Сняг',grip:.62,braking:.71,visibility:.63})
});
const DAY_TIMES=Object.freeze({
  dawn:6.25,day:12.5,dusk:18.4,night:23
});
const DAY_DURATION_MS=24*60*60*1000;
const CYCLE_DURATION_MS=30*60*1000;
function safeWeather(value) {
  return typeof value==='string' && Object.hasOwn(WEATHER,value)?value:'clear';
}
function safeDayTime(value) {
  return typeof value==='string' && Object.hasOwn(DAY_TIMES,value)?value:'dusk';
}
function safeAtmosphere(raw) {
  const x=raw&&typeof raw==='object'?raw:{};
  return {weather:safeWeather(x.weather),
    timeOfDay:safeDayTime(x.timeOfDay),
    cycle:x.cycle===true};
}
function skyHour(atmosphere,startedAt,now){
  const cfg=safeAtmosphere(atmosphere);
  const base=DAY_TIMES[cfg.timeOfDay];
  if(!cfg.cycle)return base;
  const elapsed=Math.max(0,Number.isFinite(now-startedAt)?now-startedAt:0);
  return (base+elapsed/CYCLE_DURATION_MS*24)%24;
}
function publicAtmosphere(room,now=Date.now()){
  const cfg=safeAtmosphere(room?.atmosphere);
  return {...cfg,hour:Number(skyHour(cfg,room?.atmosphereSetAt||now,now).toFixed(3))};
}
function tireWeatherModifiers(weather){
  const w=WEATHER[safeWeather(weather)];
  return {grip:w.grip,braking:w.braking,visibility:w.visibility};
}
module.exports={WEATHER,DAY_TIMES,CYCLE_DURATION_MS,safeWeather,safeDayTime,
  safeAtmosphere,skyHour,publicAtmosphere,tireWeatherModifiers};
