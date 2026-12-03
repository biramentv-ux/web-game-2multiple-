'use strict';

/**
 * Small bounded OSM XML extraction, no player data and no outside dependencies.
 * Stores only map geometry needed for an original 3D racing world. ODbL 1.0.
 */
const MAX_XML_BYTES=30*1024*1024;
const MAX_BUILDINGS=1500;
const MAX_SIGNALS=180;
const MAX_VERTICES=22;
const tagsAllowed=new Set(['highway','name','access','vehicle','motor_vehicle','area',
  'bridge','layer','tunnel','oneway','building','building:part','building:levels',
  'height','min_height','roof:height','building:colour']);
function xmlUnescape(s){
  return String(s||'').replace(/&(?:amp|lt|gt|quot|apos|#(?:\d+|x[0-9a-f]+));/gi,x=>{
    if(x==='&amp;')return '&';if(x==='&lt;')return '<';
    if(x==='&gt;')return '>';if(x==='&quot;')return '"';
    if(x==='&apos;')return "'";
    const u=x.match(/^&#(x[0-9a-f]+|\d+);$/i);
    if(u){const c=u[1][0].toLowerCase()==='x'?
      parseInt(u[1].slice(1),16):parseInt(u[1],10);
      return c>0&&c<=0x10ffff?String.fromCodePoint(c):'';}
    return x;
  });
}
function attribute(str,name){
  const found=str.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'));
  return found?xmlUnescape(found[1]):'';
}
function parseOsmXml(xml){
  if(typeof xml!=='string'||xml.length>MAX_XML_BYTES)
    throw Error('OSM XML missing or exceeds fixed import limit');
  const nodes=new Map();
  const signals=[];
  for(const match of xml.matchAll(/<node\b([^>]*?)(?:\/>|>([\s\S]*?)<\/node>)/g)){
    const id=attribute(match[1],'id'),lat=Number(attribute(match[1],'lat')),
      lon=Number(attribute(match[1],'lon'));
    if(!id||!Number.isFinite(lat)||!Number.isFinite(lon))continue;
    nodes.set(id,{lat,lon});
    if(match[2]){
      for(const tag of match[2].matchAll(/<tag\b([^>]*?)\/?\s*>/g)){
        if(attribute(tag[1],'k')==='highway'&&
           attribute(tag[1],'v')==='traffic_signals'){
          signals.push({lat,lon});break;
        }
      }
    }
  }
  const ways=[];
  for(const match of xml.matchAll(/<way\b[^>]*>([\s\S]*?)<\/way>/g)){
    const content=match[1],tags={};
    for(const entry of content.matchAll(/<tag\b([^>]*?)\/?\s*>/g)){
      const key=attribute(entry[1],'k');
      if(tagsAllowed.has(key))tags[key]=attribute(entry[1],'v');
    }
    if(!tags.highway&&!tags.building&&!tags['building:part'])continue;
    const geometry=[];
    for(const nd of content.matchAll(/<nd\b([^>]*?)\/?\s*>/g)){
      const p=nodes.get(attribute(nd[1],'ref'));
      if(p)geometry.push(p);
    }
    if(geometry.length>=2)ways.push({type:'way',tags,geometry});
  }
  return {elements:ways,signals};
}
function project(center,point){
  const rad=Math.PI/180;
  return {x:Number(((point.lon-center.lon)*111320*Math.cos(center.lat*rad)).toFixed(2)),
    z:Number(((point.lat-center.lat)*111132).toFixed(2))};
}
function parseHeight(value,levels){
  const match=String(value||'').match(/^\s*(\d+(?:\.\d+)?)\s*(m|metres|meters)?\s*$/i);
  if(match){const n=Number(match[1]);if(n>=2&&n<=250)return {height:n,source:'height'};}
  const floors=Number(levels);
  if(Number.isFinite(floors)&&floors>=1&&floors<=60)
    return {height:Math.min(190,Math.max(3,Number((floors*3.1).toFixed(1)))),source:'levels'};
  return {height:10,source:'estimated'};
}
function polygonArea(points){
  let s=0;for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];s+=a.x*b.z-b.x*a.z;
  }
  return s*.5;
}
function simplify(points){
  if(points.length<=MAX_VERTICES)return points;
  const result=[];for(let i=0;i<MAX_VERTICES;i++)
    result.push(points[Math.floor(i*points.length/MAX_VERTICES)]);
  return result;
}
function worldFromParsed(parsed,center){
  if(!parsed||!Array.isArray(parsed.elements))throw Error('Missing OSM elements');
  const buildings=[],bridges=[],signals=[];
  const maxRadius=650;
  for(const way of parsed.elements){
    const t=way.tags||{};
    const coordinates=(way.geometry||[]).map(p=>project(center,p));
    if(t.building&&t.building!=='no'||t['building:part']==='yes'){
      if(buildings.length>=MAX_BUILDINGS||coordinates.length<4)continue;
      let polygon=coordinates.slice();
      if(Math.hypot(polygon[0].x-polygon.at(-1).x,
        polygon[0].z-polygon.at(-1).z)<.5)polygon.pop();
      polygon=simplify(polygon);
      if(polygon.length<3||polygon.some(p=>Math.abs(p.x)>maxRadius||Math.abs(p.z)>maxRadius))
        continue;
      const area=Math.abs(polygonArea(polygon));
      if(area<14||area>25000)continue;
      const h=parseHeight(t.height,t['building:levels']);
      buildings.push({points:polygon,height:h.height,heightSource:h.source,
        name:typeof t.name==='string'?t.name.slice(0,70):''});
    }
    if(t.highway&&t.bridge&&t.bridge!=='no'&&t.bridge!=='0'&&bridges.length<300){
      const pts=coordinates.filter(p=>Math.abs(p.x)<=maxRadius&&Math.abs(p.z)<=maxRadius);
      if(pts.length>1)bridges.push({points:pts.slice(0,30),layer:
        Math.max(0,Math.min(5,Number(t.layer)||1))});
    }
  }
  for(const signal of parsed.signals||[]){
    if(signals.length>=MAX_SIGNALS)break;
    const p=project(center,signal);
    if(Math.abs(p.x)>maxRadius||Math.abs(p.z)>maxRadius)continue;
    if(signals.some(s=>Math.hypot(s.x-p.x,s.z-p.z)<5))continue;
    signals.push(p);
  }
  return {buildings,signals,bridges};
}
module.exports={parseOsmXml,project,parseHeight,worldFromParsed,polygonArea,MAX_BUILDINGS};
