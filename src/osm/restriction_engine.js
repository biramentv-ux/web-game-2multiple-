'use strict';
// State-sensitive OSM restrictions: via-node, ordered via-way chains and a
// conservative subset of restriction:conditional evaluated in Europe/Sofia.
// Unknown conditions are treated as active, never silently allowed.
const DAYS=['Su','Mo','Tu','We','Th','Fr','Sa'];
function conditionState(expression,at=new Date()){
  if(!expression)return 'always';
  const expr=expression.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
  const match=expr.match(/^(?:(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?\s*)?(?:(\d{2}:\d{2})-(\d{2}:\d{2}))?$/);
  if(!match)return 'unknown';
  const date=new Date(at);
  if(Number.isNaN(date.getTime()))return 'unknown';
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Sofia',
    weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const fields=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const day=DAYS.indexOf(fields.weekday?.slice(0,2)); // Intl "Mon" becomes Mo
  if(day<0)return 'unknown';
  const start=match[1]?DAYS.indexOf(match[1]):null;
  const end=match[2]?DAYS.indexOf(match[2]):start;
  if(start!==null){
    const within=start<=end?day>=start&&day<=end:day>=start||day<=end;
    if(!within)return 'inactive';
  }
  if(match[3]){
    const minutes=Number(fields.hour)*60+Number(fields.minute);
    const startMinutes=Number(match[3].slice(0,2))*60+Number(match[3].slice(3));
    const endMinutes=Number(match[4].slice(0,2))*60+Number(match[4].slice(3));
    if(startMinutes>1440||endMinutes>1440)return 'unknown';
    const inTime=startMinutes<=endMinutes?minutes>=startMinutes&&minutes<endMinutes:
      minutes>=startMinutes||minutes<endMinutes;
    if(!inTime)return 'inactive';
  }
  return 'active';
}
function ruleState(r,at=new Date()){
  if(!r.conditional)return 'active';
  const parts=r.conditional.split(';').map(s=>s.trim()).filter(Boolean);
  if(!parts.length)return 'unknown';
  let unknown=false;
  for(const part of parts){
    const m=part.match(/^(no_[a-z_]+|only_[a-z_]+)\s*@\s*\((.+)\)$/);
    if(!m){unknown=true;continue;}
    const state=conditionState(m[2],at);
    if(state==='active')return 'active';
    if(state==='unknown')unknown=true;
  }
  return unknown?'unknown':'inactive';
}
function allowedRule(r,at){
  // If unconditional restriction exists, it applies even if conditional
  // metadata is also present. Conditional-only rules depend on clock.
  if(r.unconditional!==false)return true;
  return ruleState(r,at)!=='inactive';
}
function buildRestrictionIndex(g){
  const nodeRules=new Map(),viaFrom=new Map(),byId=new Map(),summary={node:0,viaWay:0,conditional:0};
  for(const r of g.restrictions||[]){
    if(r.conditional)summary.conditional++;
    byId.set(String(r.id),r);
    if(Array.isArray(r.viaWays)&&r.viaWays.length){
      if(!viaFrom.has(r.from))viaFrom.set(r.from,[]);
      viaFrom.get(r.from).push(r);
      summary.viaWay++;
    }else if(r.via){
      const k=r.via+'|'+r.from;
      if(!nodeRules.has(k))nodeRules.set(k,[]);
      nodeRules.get(k).push(r);
      summary.node++;
    }
  }
  return {nodeRules,viaFrom,byId,summary};
}
function transition(g,idx,previous,next,active=[],at=new Date()){
  if(previous==null)return {allowed:true,active:[]};
  const incoming=g.edges[previous],outgoing=g.edges[next];
  if(!incoming||!outgoing||incoming.b!==outgoing.a)return {allowed:false,active:[]};
  const restrictions=idx.restrictions||buildRestrictionIndex(g);
  for(const r of restrictions.nodeRules.get(incoming.b+'|'+incoming.wayId)||[]){
    if(!allowedRule(r,at))continue;
    if(r.restriction.startsWith('no_')&&outgoing.wayId===r.to)
      return {allowed:false,active:[]};
    if(r.restriction.startsWith('only_')&&outgoing.wayId!==r.to)
      return {allowed:false,active:[]};
  }
  const continued=[];
  for(const progress of active){
    const r=restrictions.byId.get(String(progress.id));
    if(!r||!allowedRule(r,at))continue;
    const ways=r.viaWays||[],stage=progress.stage;
    if(incoming.wayId!==ways[stage])continue;
    if(outgoing.wayId===ways[stage]){
      continued.push(progress);continue;
    }
    if(stage+1<ways.length&&outgoing.wayId===ways[stage+1]){
      continued.push({id:r.id,stage:stage+1});continue;
    }
    if(stage===ways.length-1&&outgoing.wayId===r.to){
      if(r.restriction.startsWith('no_'))return {allowed:false,active:[]};
      continue;
    }
    // A selected via-way 'only_*' manoeuvre cannot exit the via chain early.
    if(r.restriction.startsWith('only_'))return {allowed:false,active:[]};
  }
  // Start restrictions only at a physical junction with first via-way, not
  // at some unrelated junction of the same (potentially kilometre-long) way.
  for(const r of restrictions.viaFrom.get(incoming.wayId)||[]){
    if(!allowedRule(r,at))continue;
    const entryWay=r.viaWays[0];
    const validEntry=(idx.out.get(incoming.b)||[]).some(id=>g.edges[id].wayId===entryWay);
    if(!validEntry)continue;
    if(outgoing.wayId===entryWay){
      continued.push({id:r.id,stage:0});
    }else if(r.restriction.startsWith('only_')){
      return {allowed:false,active:[]};
    }
  }
  continued.sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  return {allowed:true,active:continued};
}
function route(g,idx,start,target,{maxStates=750000,at=new Date()}={}){
  if(start===target)return [];
  const records=[],queue=[],seen=new Set();
  for(const edgeId of idx.out.get(start)||[]){
    const key=edgeId+'|';
    seen.add(key);records.push({edgeId,active:[],parent:-1});queue.push(records.length-1);
  }
  let end=-1,head=0;
  while(head<queue.length && head<maxStates){
    const recordIndex=queue[head++],r=records[recordIndex],edge=g.edges[r.edgeId];
    if(edge.b===target){end=recordIndex;break;}
    for(const nextId of idx.out.get(edge.b)||[]){
      const result=transition(g,idx,r.edgeId,nextId,r.active,at);
      if(!result.allowed)continue;
      const key=nextId+'|'+result.active.map(v=>v.id+':'+v.stage).join(',');
      if(seen.has(key))continue;
      seen.add(key);records.push({edgeId:nextId,active:result.active,parent:recordIndex});
      queue.push(records.length-1);
    }
  }
  if(end===-1)return null;
  const path=[];
  for(let n=end;n!==-1;n=records[n].parent)path.push(records[n].edgeId);
  return path.reverse();
}
module.exports={conditionState,ruleState,buildRestrictionIndex,transition,route};
