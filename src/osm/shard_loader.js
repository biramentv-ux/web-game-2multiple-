'use strict';
const fs=require('node:fs'),path=require('node:path');
const zlib=require('node:zlib'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function loadShards(parentFile,audit){
  const dir=path.join(path.dirname(parentFile),'shards'),
    manifestFile=path.join(dir,'manifest.json');
  if(!fs.existsSync(manifestFile))throw Error('Missing production OSM shard manifest');
  const bytes=fs.readFileSync(manifestFile);
  if(!/^[a-f0-9]{64}$/i.test(audit.shardManifestSha256||'')||
    hash(bytes)!==audit.shardManifestSha256)
    throw Error('OSM shard manifest SHA-256 mismatch');
  const manifest=JSON.parse(bytes);
  if(manifest.schemaVersion!==1||manifest.kind!=='verified_osm_shards'||
    manifest.graphSha256!==audit.graphSha256)
    throw Error('OSM parent graph provenance mismatch');
  const sections=manifest.sections;
  if(!sections||!['meta','nodes','edges','tiles','restrictions','connectivity']
    .every(s=>Array.isArray(sections[s])&&sections[s].length>0))
    throw Error('OSM shard section inventory incomplete');
  const read=(section,consume)=>{
    const entries=sections[section],names=new Set();
    for(const entry of entries){
      if(!/^(meta|nodes|edges|tiles|restrictions|connectivity)-\d{3}\.json\.gz$/.test(entry.file)||
        !entry.file.startsWith(section+'-')||names.has(entry.file))
        throw Error('Unsafe or duplicate OSM shard path');
      names.add(entry.file);
      const file=path.join(dir,entry.file),compressed=fs.readFileSync(file);
      if(compressed.length!==entry.bytes||hash(compressed)!==entry.sha256)
        throw Error('OSM shard corrupted: '+entry.file);
      const objects=JSON.parse(zlib.gunzipSync(compressed));
      if(!Array.isArray(objects)||objects.length!==entry.items)
        throw Error('OSM shard item count mismatch: '+entry.file);
      consume(objects);
    }
  };
  let graph=null;
  read('meta',objects=>{
    if(graph!==null||objects.length!==1)throw Error('OSM meta shard malformed');
    graph={...objects[0],nodes:{},edges:[],tiles:{},restrictions:[],connectivity:[],
      unsupportedRestrictions:manifest.unsupportedRestrictions||[],
      unsupportedConnectivity:manifest.unsupportedConnectivity||[]};
  });
  read('nodes',objects=>{
    for(const [id,p] of objects){
      if(!/^\d+$/.test(id)||!Array.isArray(p)||p.length<4||p.some(x=>!Number.isFinite(x))||
        graph.nodes[id])throw Error('Invalid or duplicate OSM node: '+id);
      graph.nodes[id]=p;
    }
  });
  read('edges',objects=>{
    for(const edge of objects){
      if(edge.id!==graph.edges.length)throw Error('Noncontiguous OSM edge ID');
      if(!graph.nodes[edge.a]||!graph.nodes[edge.b])
        throw Error('OSM edge without original endpoint');
      graph.edges.push(edge);
    }
  });
  read('tiles',objects=>{
    for(const [id,edges] of objects){
      if(!/^-?\d+:-?\d+$/.test(id)||graph.tiles[id]||
        !Array.isArray(edges)||edges.some(n=>!Number.isInteger(n)||n<0||n>=graph.edges.length))
        throw Error('OSM tile membership invalid');
      graph.tiles[id]=edges;
    }
  });
  read('restrictions',objects=>graph.restrictions.push(...objects));
  read('connectivity',objects=>graph.connectivity.push(...objects));
  const expected=manifest.expected;
  if(!expected||Object.keys(graph.nodes).length!==expected.nodes||
    graph.edges.length!==expected.edges||Object.keys(graph.tiles).length!==expected.tiles||
    graph.restrictions.length!==expected.restrictions||
    graph.connectivity.length!==expected.connectivity)
    throw Error('OSM shards coverage mismatch');
  return graph;
}
module.exports={loadShards};
