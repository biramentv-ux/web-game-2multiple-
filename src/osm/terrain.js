'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const FILE=path.join(__dirname,'..','..','data','terrain','sofia_copdem_glo30.json.gz');
let cached=null;
function loadTerrain(file=FILE,city='Sofia'){
  if(!fs.existsSync(file))return null;
  const g=JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  if(g.schemaVersion!==1||g.city!==city||g.kind!=='DSM'||
      g.horizontalCrs!=='EPSG:4326'||g.qa.validCoverage<.98)
    throw Error('DEM coverage or provenance QA failed');
  if(g.heights.length!==g.width*g.height)throw Error('DEM raster dimensions do not match samples');
  return g;
}
function currentTerrain(){
  if(cached===null)cached=loadTerrain()||false;
  return cached||null;
}
function sampleTerrain(g,lat,lon){
  if(!g||!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  const u=(lon-g.originLon)/g.lonStep,v=(lat-g.originLat)/g.latStep;
  if(u<0||v<0||u>g.width-1||v>g.height-1)return null;
  const x=Math.floor(u),y=Math.floor(v),x1=Math.min(g.width-1,x+1),y1=Math.min(g.height-1,y+1);
  const a=g.heights[y*g.width+x],b=g.heights[y*g.width+x1];
  const c=g.heights[y1*g.width+x],d=g.heights[y1*g.width+x1];
  if(![a,b,c,d].every(Number.isFinite))return null;
  const tx=u-x,ty=v-y;
  return a*(1-tx)*(1-ty)+b*tx*(1-ty)+c*(1-tx)*ty+d*tx*ty;
}
function metersToLatLon(x,z,origin={lat:42.6977,lon:23.3219}){
  const deg=Math.PI/180,r=6378137;
  return [origin.lat+z/(deg*r),origin.lon+x/(deg*r*Math.cos(origin.lat*deg))];
}
function sampleMeters(g,x,z,origin){
  const [lat,lon]=metersToLatLon(x,z,origin);
  return sampleTerrain(g,lat,lon);
}
function report(g=currentTerrain()){
  return g?{dataset:g.dataset,kind:g.kind,notTerrainModel:true,source:g.source,
    qa:g.qa,verticalCrs:g.verticalCrs,horizontalCrs:g.horizontalCrs}:null;
}
module.exports={loadTerrain,currentTerrain,sampleTerrain,sampleMeters,metersToLatLon,report};
