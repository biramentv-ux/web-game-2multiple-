'use strict';
const {transition}=require('./restriction_engine');
const CONNECT=require('./connectivity');
const SURVEYED=require('./lane_survey');
// OSM lane tags are left-to-right in the direction of travel. Unmapped lane
// geometry/turn rules are UNKNOWN, never silently marked surveyed.
const FLAGS=new Set(['left','slight_left','sharp_left','through','right','slight_right',
  'sharp_right','reverse','merge_to_left','merge_to_right','none']);
const CHANGE=new Set(['yes','no','not_left','not_right','only_left','only_right']);
function laneTokens(raw,count,delim='|'){
  if(!raw)return null;
  const parts=raw.split(delim).map(s=>s.trim());
  if(parts.length!==count)return null;
  return parts;
}
function directionalLane(tags,d){
  const one=tags.oneway==='yes'||tags.oneway==='1'||tags.oneway==='-1'||
    tags.junction==='roundabout'||tags.highway==='motorway';
  const directed=tags['lanes:'+d];
  const total=Number.parseInt(tags.lanes||'',10);
  let count=Number.parseInt(directed||'',10),confidence='explicit';
  if(!(count>0&&count<=12)){
    if(one&&total>0&&total<=12){count=total;confidence='explicit-total';}
    else if(total>0&&total<=12&&Number.isInteger(total/2)){
      count=total/2;confidence='inferred-symmetric';}
    else{count=1;confidence='unknown';}
  }
  const turns=laneTokens(tags['turn:lanes:'+d]||(one?tags['turn:lanes']:''),count);
  const changes=laneTokens(tags['change:lanes:'+d]||(one?tags['change:lanes']:''),count);
  const destinations=laneTokens(tags['destination:lanes:'+d]||(one?tags['destination:lanes']:''),count);
  const lanes=Array.from({length:count},(_,i)=>({
    index:i,turn:turns?.[i]?turns[i].split(';').map(s=>s.trim()).filter(t=>FLAGS.has(t)):null,
    change:changes&&CHANGE.has(changes[i])?changes[i]:null,
    destination:destinations?.[i]||null}));
  return {count,confidence,lanes,turnSource:turns?'explicit':'unknown',
    changeSource:changes?'explicit':'unknown'};
}
function turnKind(g,from,to){
  const first=g.edges[from],next=g.edges[to];
  if(first?.b!==next?.a)return null;
  const a=g.nodes[first.a],b=g.nodes[first.b],c=g.nodes[next.b];
  const dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-b[0],ez=c[1]-b[1];
  const angle=Math.atan2(dx*ez-dz*ex,dx*ex+dz*ez)*180/Math.PI;
  if(Math.abs(angle)>145)return 'reverse';
  if(angle < -45)return 'right';
  if(angle > 45)return 'left';
  if(angle < -18)return 'slight_right';
  if(angle > 18)return 'slight_left';
  return 'through';
}
function movementAllowed(lane,turn){
  if(lane.turn===null||!lane.turn.length||lane.turn.includes('none'))
    return {allowed:true,confidence:'unknown'};
  const fits=lane.turn.includes(turn) ||
    (turn==='left'&&lane.turn.includes('sharp_left')) ||
    (turn==='right'&&lane.turn.includes('sharp_right'));
  return {allowed:fits,confidence:'explicit'};
}
function laneGraphAt(world,node,context=[]){
  if(!world)return [];
  const {graph:g,idx}=world,output=[];
  for(const from of idx.into.get(node)||[]){
    const inEdge=g.edges[from],inLanes=inEdge.laneInfo?.lanes||[{index:0,turn:null}];
    for(const to of idx.out.get(node)||[]){
      const action=transition(g,idx,from,to,context);
      if(!action.allowed)continue;
      const outEdge=g.edges[to],outLanes=outEdge.laneInfo?.lanes||[{index:0,turn:null}];
      const explicit=CONNECT.allowedLinks(g,idx,from,to,node);
      if(explicit!==null){
        for(const link of explicit){
          output.push({from,to,fromLane:link.fromLane,toLane:link.toLane,
            turn:turnKind(g,from,to),source:'osm-connectivity-relation',
            sourceRelation:link.sourceRelation,optionalLaneChange:link.optional,
            explicitGeometry:!!SURVEYED.link(node,inEdge.wayId,outEdge.wayId,
              link.fromLane,link.toLane),explicitLaneTopology:true,active:action.active});
        }
        continue;
      }
      const measured=SURVEYED.linksAt(node,inEdge.wayId,outEdge.wayId);
      if(measured.length){
        for(const m of measured){
          if(m.fromLane>=inLanes.length||m.toLane>=outLanes.length)continue;
          output.push({from,to,fromLane:m.fromLane,toLane:m.toLane,
            turn:turnKind(g,from,to),source:'independent-lane-survey',
            explicitGeometry:true,explicitLaneTopology:true,active:action.active});
        }
        continue;
      }
      const turn=turnKind(g,from,to);
      for(const lane of inLanes){
        const valid=inEdge.wayId===outEdge.wayId?
          {allowed:true,confidence:'same-osm-way'}:movementAllowed(lane,turn);
        if(!valid.allowed)continue;
        // Exact lane-to-lane mapping requires OSM connectivity relations or
        // surveyed topology, so each outgoing lane remains a candidate.
        for(const targetLane of outLanes){
          output.push({from,to,fromLane:lane.index,toLane:targetLane.index,
            turn,source:valid.confidence,explicitGeometry:false,active:action.active});
        }
      }
    }
  }
  return output;
}
function laneChangeAllowed(edge,from,to){
  if(from===to)return true;
  if(!edge?.laneInfo)return false;
  const l=edge.laneInfo.lanes[from];if(!l||!edge.laneInfo.lanes[to])return false;
  if(Math.abs(from-to)!==1)return false;
  if(l.change===null)return false; // fail closed: unknown road markings
  if(l.change==='no')return false;
  if(to<from)return ['yes','only_left','not_right'].includes(l.change);
  return ['yes','only_right','not_left'].includes(l.change);
}
module.exports={directionalLane,turnKind,movementAllowed,laneGraphAt,laneChangeAllowed};
