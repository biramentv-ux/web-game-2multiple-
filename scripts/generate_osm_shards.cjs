'use strict';
// Deterministic production representation. No synthetic OSM nodes are added.
// Shards bound transient JSON parse memory so a 512 MiB server can start.
const fs=require('node:fs'),path=require('node:path');
const zlib=require('node:zlib'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function split(items,size){
  const out=[];for(let i=0;i<items.length;i+=size)out.push(items.slice(i,i+size));
  return out;
}
function writeShards(graph,output,qa){
  const dirname=path.dirname(output),dir=path.join(dirname,'shards');
  fs.mkdirSync(dir,{recursive:true});
  // Old shards cannot survive a source refresh.
  for(const name of fs.readdirSync(dir))
    if(/^(meta|nodes|edges|tiles|restrictions|connectivity)-\d+\.json\.gz$/.test(name))
      fs.unlinkSync(path.join(dir,name));
  const manifest={schemaVersion:1,kind:'verified_osm_shards',
    graphSha256:qa.graphSha256,sections:{}};
  const save=(section,list,batch)=>{
    const files=[],chunks=split(list,batch);
    if(chunks.length===0)chunks.push([]); // empty relations remain verifiable shards
    for(let i=0;i<chunks.length;i++){
      const name=section+'-'+String(i).padStart(3,'0')+'.json.gz';
      const gz=zlib.gzipSync(Buffer.from(JSON.stringify(chunks[i])),{level:6});
      fs.writeFileSync(path.join(dir,name),gz);
      files.push({file:name,sha256:hash(gz),bytes:gz.length,items:chunks[i].length});
    }
    manifest.sections[section]=files;
  };
  const meta={...graph};
  delete meta.nodes;delete meta.edges;delete meta.tiles;
  delete meta.restrictions;delete meta.connectivity;
  delete meta.unsupportedRestrictions;delete meta.unsupportedConnectivity;
  save('meta',[meta],1);
  save('nodes',Object.entries(graph.nodes),12500);
  save('edges',graph.edges,12000);
  save('tiles',Object.entries(graph.tiles),100);
  save('restrictions',graph.restrictions,1000);
  save('connectivity',graph.connectivity||[],500);
  // Unsupported restrictions are metadata, not addressable geometry.
  manifest.unsupportedRestrictions=graph.unsupportedRestrictions||[];
  manifest.unsupportedConnectivity=graph.unsupportedConnectivity||[];
  manifest.expected={nodes:Object.keys(graph.nodes).length,edges:graph.edges.length,
    tiles:Object.keys(graph.tiles).length,restrictions:graph.restrictions.length,
    connectivity:(graph.connectivity||[]).length};
  const bytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
  fs.writeFileSync(path.join(dir,'manifest.json'),bytes);
  qa.shardManifestSha256=hash(bytes);
  qa.shardFiles=Object.values(manifest.sections).flat().length;
  qa.shardedRuntime=true;
  const qaPath=path.join(dirname,'qa_report.json');
  fs.writeFileSync(qaPath,JSON.stringify(qa,null,2)+'\n');
  return {shardFiles:qa.shardFiles,manifestSha256:qa.shardManifestSha256,
    manifestPath:path.join(dir,'manifest.json')};
}
if(require.main===module){
  const target=process.argv[2]||path.join(__dirname,'..','data','osm','sofia','road_network.json.gz');
  const graph=JSON.parse(zlib.gunzipSync(fs.readFileSync(target)));
  const qa=JSON.parse(fs.readFileSync(path.join(path.dirname(target),'qa_report.json')));
  const binary=fs.readFileSync(target);
  if(hash(binary)!==qa.graphSha256)throw Error('OSM parent graph checksum mismatch');
  console.log(writeShards(graph,target,qa));
}
module.exports={writeShards};
