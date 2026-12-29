const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness(scope='https://example.test/', network=async()=>{throw new Error('offline');}){
  const listeners={}, contents=new Map(), opened=[], deleted=[], installed=[], stored=[];
  const old='dyrak-racing-shell-v0.42.0-independent-racing-indexed-canopies';
  const caches={
    open:async key=>{
      opened.push(key);
      return {
        addAll:async paths=>installed.push(...paths),
        match:async req=>contents.get(req.url),
        put:async req=>stored.push(req.url)
      };
    },
    keys:async()=>[old,'unrelated-project',...new Set(opened)],
    delete:async key=>deleted.push(key),
    match:async()=>{throw new Error('origin-global cache lookup forbidden');}
  };
  const self={registration:{scope},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(key,handler)=>listeners[key]=handler};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/sw.js'),'utf8'),{self,caches,URL,Response,fetch:network});
  async function fire(type,request){
    const waiting=[];let response;
    listeners[type]({request,waitUntil:p=>waiting.push(p),respondWith:p=>{response=p;}});
    const result=await response;
    await Promise.all(waiting);
    return result;
  }
  return {fire,contents,opened,deleted,installed,stored,old};
}

test('standalone shell activation expires old app caches without touching other projects',async()=>{
  const h=harness();
  await h.fire('install');
  assert.ok(h.installed.includes('/game.js'));
  assert.ok(h.installed.includes('/vortex_gt.js'));
  assert.ok(h.installed.includes('/obsidian_rs.js'));
  assert.ok(!h.installed.some(p=>/gta-collection|gta-arcade/.test(p)));
  await h.fire('activate');
  assert.deepEqual(h.deleted,[h.old]);
  assert.match(h.opened[0],/independent-racing-plovdiv-urban-services-simready-wastebasket-wooden-bench-fountain-basin-plovdiv-facades-tubular-bike-racks-chamfered-bus-stop-signs-recessed-drinking-water-bowls-angled-parking-terminals-framed-information-boards-vending-cabinet-detail-sloped-shelter-roofs-green-area-tones-maritsa-ripples-green-microtexture-slatted-fallback-benches-recessed-fallback-bins-plovdiv-tree-bark-canopy-grain-atmosphere-static-cache-radar-projection-cache-garage-reduced-motion-spatial-probe-recovery-postfx-native-fallback$/);
});
test('offline requests can only use current shell cache; removed content and cross-scope requests never leak',async()=>{
  const h=harness('https://example.test/racing/');
  h.contents.set('https://example.test/racing/game.js',new Response('current'));
  assert.equal(await (await h.fire('fetch',{method:'GET',url:'https://example.test/racing/game.js'})).text(),'current');
  assert.equal((await h.fire('fetch',{method:'GET',url:'https://example.test/racing/gta-collection.html'})).type,'error');
  for(const [method,url] of [
    ['GET','https://example.test/other/game.js'],
    ['GET','https://example.test/racing-other/game.js'],
    ['GET','https://elsewhere.test/racing/game.js'],
    ['GET','https://example.test/racing/api/health'],
    ['GET','https://example.test/racing/ws'],
    ['POST','https://example.test/racing/game.js']
  ]) assert.equal(await h.fire('fetch',{method,url}),undefined,url);
});
test('network 404 stays 404 even when old content is cached; successful responses are cached',async()=>{
  const h=harness('https://example.test/',async req=>new Response('network',{status:req.url.includes('missing')?404:200}));
  h.contents.set('https://example.test/missing',new Response('stale'));
  assert.equal((await h.fire('fetch',{method:'GET',url:'https://example.test/missing'})).status,404);
  assert.equal((await h.fire('fetch',{method:'GET',url:'https://example.test/game.js'})).status,200);
  assert.deepEqual(h.stored,['https://example.test/game.js']);
});
