'use strict';
const fs=require('node:fs'),path=require('node:path');
const T=require('./terrain');
const {downRayAt,polygonPrismOverlap}=require('./collision3d');
const DEG=Math.PI/180,R=6378137;
const ORIGIN=require('./city_profiles').cityProfile('plovdiv').origin;
const SURVEYS=path.join(__dirname,'..','..','data','surveys','plovdiv_decks.json');
const terrain=T.loadTerrain(path.join(__dirname,'..','..','data','terrain','plovdiv_copdem_glo30.json.gz'),'Plovdiv');
if(!terrain)throw Error('Missing Copernicus DSM; 6DoF real-world physics unavailable');
const baseElevation=T.sampleMeters(terrain,0,0,ORIGIN);
if(!Number.isFinite(baseElevation))throw Error('Terrain projection origin has no elevation');
const rasterCache=new Map();
let deckSurveys={triangles:[],undersideTriangles:[],obstacles:[],source:null};
function requireSurvey(file=SURVEYS){
  if(!fs.existsSync(file))return {triangles:[],undersideTriangles:[],obstacles:[],source:null};
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data.schemaVersion!==2||data.kind!=='verified_road_deck_mesh'||
    data.verified!==true||data.audit?.checked!==true||
    !/^[0-9a-f]{64}$/i.test(data.source?.evidenceSha256||'')||
    !data.source?.license||!data.source?.url||
    data.verticalCrs!==terrain.verticalCrs||
    Math.abs(data.baseElevationMeters-baseElevation)>.025||
    !Array.isArray(data.triangles)||!Array.isArray(data.undersideTriangles)||
    !Array.isArray(data.obstacles))
    throw Error('Survey manifest missing validated provenance, CRS or geometry');
  for(const tri of [...data.triangles,...data.undersideTriangles])
    if(!Array.isArray(tri.vertices)||tri.vertices.length!==3||
      !tri.vertices.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))
      throw Error('Survey triangle vertex invalid');
  for(const obstacle of data.obstacles)
    if(!Array.isArray(obstacle.polygon)||obstacle.polygon.length<3||
      !Number.isFinite(obstacle.bottom)||!Number.isFinite(obstacle.top))
      throw Error('Survey obstacle prism invalid');
  return data;
}
deckSurveys=requireSurvey();
function gridCoordinates(x,z){
  const [lat,lon]=T.metersToLatLon(x,z,ORIGIN);
  const u=(lon-terrain.originLon)/terrain.lonStep,
    v=(lat-terrain.originLat)/terrain.latStep;
  if(u<0||v<0||u>=terrain.width-1||v>=terrain.height-1)return null;
  return {ix:Math.floor(u),iy:Math.floor(v)};
}
function rasterTriangles(x,z){
  const uv=gridCoordinates(x,z);if(!uv)return [];
  const {ix,iy}=uv,key=ix+':'+iy;
  if(rasterCache.has(key))return rasterCache.get(key);
  const lon0=terrain.originLon+ix*terrain.lonStep,
    lon1=lon0+terrain.lonStep,
    lat0=terrain.originLat+iy*terrain.latStep,
    lat1=lat0+terrain.latStep;
  const toX=lon=>(lon-ORIGIN.lon)*DEG*R*Math.cos(ORIGIN.lat*DEG),
    toZ=lat=>(lat-ORIGIN.lat)*DEG*R;
  const H=(u,v)=>terrain.heights[v*terrain.width+u];
  const y00=H(ix,iy),y10=H(ix+1,iy),y01=H(ix,iy+1),y11=H(ix+1,iy+1);
  if(![y00,y10,y01,y11].every(Number.isFinite))return [];
  const a=[toX(lon0),y00-baseElevation,toZ(lat0)],
    b=[toX(lon1),y10-baseElevation,toZ(lat0)],
    c=[toX(lon1),y11-baseElevation,toZ(lat1)],
    d=[toX(lon0),y01-baseElevation,toZ(lat1)];
  const tris=[{vertices:[a,b,c],source:'Copernicus-DSM-preview'},
    {vertices:[a,c,d],source:'Copernicus-DSM-preview'}];
  rasterCache.set(key,tris);
  if(rasterCache.size>1000)rasterCache.delete(rasterCache.keys().next().value);
  return tris;
}
function sampleGround(x,z){
  const triangles=rasterTriangles(x,z);
  if(!triangles.length)return null;
  // Absolute relative height is unknown up-front; choose a high ray above
  // the local DSM envelope. No other vertical surface is inferred here.
  const elevation=T.sampleMeters(terrain,x,z,ORIGIN);
  if(!Number.isFinite(elevation))return null;
  const hit=downRayAt(x,elevation-baseElevation+8,z,triangles,32);
  return hit?.y??null;
}
function raycastDown(x,y,z,length=4){
  const triangles=rasterTriangles(x,z);
  // Real surveyed deck triangles may replace the terrain when present.
  const survey=deckSurveys.triangles.filter(tri=>{
    const xs=tri.vertices.map(p=>p[0]),zs=tri.vertices.map(p=>p[2]);
    return x>=Math.min(...xs)&&x<=Math.max(...xs)&&z>=Math.min(...zs)&&z<=Math.max(...zs);
  });
  return downRayAt(x,y,z,triangles.concat(survey),length);
}
function availableDeck(x,z){
  // Barycentric triangle interior check instead of accepting a bounding box.
  return downRayAt(x,9000,z,deckSurveys.triangles,18000)!==null;
}
function deckTrianglesForCell(cell,size=512){
  const [ix,iz]=cell.split(':').map(Number);
  const bounds=[ix*size,iz*size,(ix+1)*size,(iz+1)*size];
  return deckSurveys.triangles.filter(tri=>{
    const xs=tri.vertices.map(p=>p[0]),zs=tri.vertices.map(p=>p[2]);
    return Math.max(...xs)>=bounds[0]&&Math.min(...xs)<=bounds[2]&&
      Math.max(...zs)>=bounds[1]&&Math.min(...zs)<=bounds[3];
  }).map(tri=>({vertices:tri.vertices,source:tri.source||deckSurveys.source?.url}));
}
function undersideTrianglesForCell(cell,size=512){
  const [ix,iz]=cell.split(':').map(Number);
  const bounds=[ix*size,iz*size,(ix+1)*size,(iz+1)*size];
  return deckSurveys.undersideTriangles.filter(tri=>{
    const xs=tri.vertices.map(p=>p[0]),zs=tri.vertices.map(p=>p[2]);
    return Math.max(...xs)>=bounds[0]&&Math.min(...xs)<=bounds[2]&&
      Math.max(...zs)>=bounds[1]&&Math.min(...zs)<=bounds[3];
  }).map(tri=>({vertices:tri.vertices,source:tri.source||deckSurveys.source?.url}));
}
function detectUndersideContact(p,triangles=deckSurveys.undersideTriangles){
  if(!triangles.length||!Number.isFinite(p.bodyY))return [];
  const width=1.175,length=2.325,yaw=p.yaw||0,
    s=Math.sin(yaw),c=Math.cos(yaw),roof=p.bodyY+1.26;
  const samples=[[0,0],[-width,-length],[width,-length],
    [-width,length],[width,length]];
  const hits=[];
  for(const [side,forward] of samples){
    const x=p.x+c*side+s*forward,z=p.z-s*side+c*forward;
    // Underside is a measured soffit surface, never OSM layer-derived.
    const hit=downRayAt(x,9000,z,triangles,18000);
    if(hit && p.bodyY < hit.y && roof>hit.y){
      hits.push({x,z,undersideY:hit.y,penetration:roof-hit.y,source:hit.source});
    }
  }
  return hits;
}
function collideBridgeUnderside(p){return detectUndersideContact(p);}
function collideObstacles(p){
  return deckSurveys.obstacles.filter(o=>polygonPrismOverlap({
    x:p.x,z:p.z,y:p.bodyY,yaw:p.yaw,length:4.7,width:2.4,height:1.75
  },o));
}
function tileHeights(cell,steps=16,size=512){
  const [ix,iz]=cell.split(':').map(Number),data=[];
  for(let z=0;z<=steps;z++)for(let x=0;x<=steps;x++){
    const wx=ix*size+x*size/steps,wz=iz*size+z*size/steps;
    const h=sampleGround(wx,wz);
    data.push(Number.isFinite(h)?+h.toFixed(2):null);
  }
  return {n:steps+1,values:data,source:'Copernicus-DSM-preview',
    heightDatum:'EGM2008, local offset relative Plovdiv Center',
    baseElevationMeters:baseElevation,notSurveyedRoadDeck:true};
}
module.exports={ORIGIN,terrain,baseElevation,rasterTriangles,sampleGround,
  raycastDown,availableDeck,deckTrianglesForCell,undersideTrianglesForCell,
  collideBridgeUnderside,detectUndersideContact,
  collideObstacles,tileHeights,requireSurvey};
