'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {once}=require('node:events');
const {server}=require('../server');

test('GTA collection covers the four legacy games and five extras without labelling fan concepts as official',async()=>{
  const {editions}=await import('../public/gta-arcade-engine.mjs');
  assert.deepEqual(editions.map(e=>e.id),['gta3','vicecity','sa','gtav','sa-mission-pack','sa-survival','gtav-lost-damned','gtav-ballad-gay-tony','gtav-lost-pack']);
  assert.equal(new Set(editions.map(e=>e.mission)).size,9);
  assert.equal(editions.filter(e=>e.official).length,6);
  assert.ok(editions.filter(e=>e.official).every(e=>new URL(e.official).hostname.endsWith('.rockstargames.com')));
});
test('all nine stages start, have distinct courses, can finish, and can restart',async()=>{
  const {editions,start,advance}=await import('../public/gta-arcade-engine.mjs');
  const courses=new Set();
  for(const edition of editions){
    const game=start(edition);
    courses.add(JSON.stringify([game.targets,game.blocks]));
    assert.equal(game.targets.length,edition.goals);
    // Pause before the player starts. Solve by stepping all five columns via corridors
    // between rows, so this test exercises movement, collision geometry and goal triggers.
    advance(game,{},.05);
    assert.equal(game.time,edition.seconds);
    function move(axis,dest){
      const neg=axis==='x'?'left':'up',pos=axis==='x'?'right':'down';
      const total=game[axis]-dest;
      for(let pixels=Math.abs(total);pixels>.0001&&game.status!=='won';){
        const step=Math.min(10,pixels);
        advance(game,{[total>0?neg:pos]:true},step/233);
        pixels-=step;
      }
    }
    for(const target of game.targets){
      move('y',game.y-35);
      move('x',55);
      move('y',target.y-35);
      move('x',target.x);
      move('y',target.y);
    }
    assert.equal(game.status,'won',edition.id+': '+game.index+' checkpoints, '+Math.round(game.time)+' seconds remaining');
    assert.equal(start(edition).status,'ready');
  }
  assert.equal(courses.size,9);
  const timed=start(editions[0]); timed.time=.01; advance(timed,{up:true},.02);
  assert.equal(timed.status,'lost');
});
test('Racing links to the GTA page and serves its HTML, CSS and JavaScript with proper MIME types',async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  try{
    assert.match(await (await fetch(base)).text(),/href="\/gta-collection.html"/);
    for(const [path,type] of Object.entries({
      'gta-collection.html':/text\/html/,
      'gta-collection.css':/text\/css/,
      'gta-collection.mjs':/javascript/,
      'gta-arcade-engine.mjs':/javascript/
    })){
      const response=await fetch(base+'/'+path);
      assert.equal(response.status,200,path);
      assert.match(response.headers.get('content-type'),type,path);
    }
    assert.match(fs.readFileSync('mobile/www/gta-collection.html','utf8'),/gta-collection.mjs/);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
