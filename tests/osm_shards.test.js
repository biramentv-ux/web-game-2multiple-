'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const {buildGraph,indexes,findRoute}=require('../src/osm/road_network');
const {writeShards}=require('../scripts/generate_osm_shards.cjs');
const {loadShards}=require('../src/osm/shard_loader');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sofia-shards-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const coords=new Map([
    ['101',[42.6977,23.3219]],
    ['102',[42.6978,23.3219]],
    ['103',[42.6979,23.3219]]]);
  const graph=buildGraph({nodes:coords,ways:[
    {id:'2001',refs:['101','102'],tags:{highway:'residential'}},
    {id:'2002',refs:['102','103'],tags:{highway:'residential',oneway:'yes'}}
  ],bbox:{},source:{name:'test fixture, not real OSM',license:'ODbL-1.0'}});
  const file=path.join(dir,'road_network.json.gz');
  const bytes=zlib.gzipSync(JSON.stringify(graph));
  fs.writeFileSync(file,bytes);
  const qa={graphSha256:sha(bytes),outputBytes:bytes.length};
  const written=writeShards(graph,file,qa);
  return {dir,file,graph,qa,written};
}
test('fixed source SHA and per-shard checksums preserve original road nodes and directed segments',t=>{
  const {file,graph,qa,written}=setup(t);
  const decoded=loadShards(file,qa);
  assert.deepEqual(decoded,graph);
  assert.deepEqual(findRoute(decoded,indexes(decoded),'101','103').length,2);
  assert.equal(findRoute(decoded,indexes(decoded),'103','101'),null);
  assert.ok(written.shardFiles>=6);
  const manifest=JSON.parse(fs.readFileSync(written.manifestPath));
  assert.equal(manifest.graphSha256,qa.graphSha256);
  assert.equal(manifest.expected.edges,graph.edges.length);
  assert.ok(manifest.sections.connectivity.length>0,'empty relations have checksum-covered file');
});
test('byte-level corruption, deletion and stale shard manifest fail closed',t=>{
  const {dir,file,qa,written}=setup(t);
  const manifest=JSON.parse(fs.readFileSync(written.manifestPath));
  const filename=path.join(dir,'shards',manifest.sections.edges[0].file);
  const original=fs.readFileSync(filename);
  const damaged=Buffer.from(original);damaged[damaged.length-2]^=1;
  fs.writeFileSync(filename,damaged);
  assert.throws(()=>loadShards(file,qa),/corrupted/);
  fs.writeFileSync(filename,original);
  assert.deepEqual(loadShards(file,qa).edges.length,2+1);
  fs.rmSync(filename);
  assert.throws(()=>loadShards(file,qa),/ENOENT/);
  fs.writeFileSync(filename,original);
  const badQa={...qa,shardManifestSha256:'0'.repeat(64)};
  assert.throws(()=>loadShards(file,badQa),/manifest SHA-256 mismatch/);
});
test('the same fixed OSM source yields deterministic shard fingerprints',t=>{
  const first=setup(t),second=setup(t);
  assert.equal(first.qa.graphSha256,second.qa.graphSha256);
  assert.equal(first.qa.shardManifestSha256,second.qa.shardManifestSha256);
  const m=JSON.parse(fs.readFileSync(first.written.manifestPath));
  for(const [section,entries] of Object.entries(m.sections)){
    const o=JSON.parse(fs.readFileSync(second.written.manifestPath)).sections[section];
    assert.deepEqual(entries,o,'deterministic section '+section);
  }
});
