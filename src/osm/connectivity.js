'use strict';
// OSM Relation:connectivity lane numbers start at 1 from left in travel direction.
// Parentheses indicate optional/lane-change rather than default continuity.
// All nonstandard or partially malformed specifications fail closed.
function parse(spec){
  if(typeof spec!=='string'||!spec.trim())return null;
  const output=[],seen=new Set();
  for(const entry of spec.split('|')){
    const parts=entry.trim().split(':');
    if(parts.length!==2||!/^[1-9]\d*$/.test(parts[0]))return null;
    const from=Number(parts[0])-1;
    const choices=parts[1].match(/\([1-9]\d*\)|[1-9]\d*/g);
    if(!choices||choices.join(',')!==parts[1].replace(/\s/g,''))return null;
    for(const choice of choices){
      const optional=choice.startsWith('(');
      const n=Number(choice.replace(/[()]/g,''))-1;
      if(from>11||n>11)return null;
      const key=from+'|'+n;
      if(seen.has(key))continue;
      seen.add(key);output.push({fromLane:from,toLane:n,optional});
    }
  }
  return output.length?output:null;
}
function index(g){
  const byJunction=new Map(),unsupported=[];
  for(const rel of g.connectivity||[]){
    const mapped=parse(rel.spec);
    if(!rel.via||!mapped){unsupported.push(rel.id);continue;}
    const key=rel.via+'|'+rel.from+'|'+rel.to;
    if(!byJunction.has(key))byJunction.set(key,[]);
    byJunction.get(key).push({...rel,mapped});
  }
  return {byJunction,unsupported};
}
function allowedLinks(g,idx,fromEdge,toEdge,via){
  const a=g.edges[fromEdge],b=g.edges[toEdge];
  if(a.b!==via||b.a!==via)return null;
  const store=idx.connectivity||index(g);
  const rels=store.byJunction.get(via+'|'+a.wayId+'|'+b.wayId);
  if(!rels?.length)return null;
  const result=[];
  for(const r of rels)
    for(const link of r.mapped)
      if(link.fromLane<(a.laneInfo?.count||1) &&link.toLane<(b.laneInfo?.count||1))
        result.push({...link,sourceRelation:r.id});
  return result;
}
module.exports={parse,index,allowedLinks};
