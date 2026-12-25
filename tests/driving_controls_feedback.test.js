'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const css=fs.readFileSync(require.resolve('../public/styles.css'),'utf8');
const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');
const stage=css.slice(css.indexOf('/* Driving controls:'),css.indexOf('/* Garage preview interaction:'));
const controls=html.match(/<section id="controls"[\s\S]*?<\/section>/)?.[0];
assert.ok(stage.length>0&&controls);
const rgb=s=>s.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16));
const lum=s=>rgb(s).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const declarations=selector=>{
 const normalized=stage.split('@media (forced-colors:active)')[0].replace(/\/\*[\s\S]*?\*\//g,'');
 const matches=[...normalized.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
 const pair=matches.find(([_,names])=>names.split(',').map(s=>s.trim()).includes(selector));
 assert.ok(pair,selector);
 return Object.fromEntries([...pair[2].matchAll(/([\w-]+):\s*([^;\n]+)/g)].map(m=>[m[1],m[2].trim()]));
};
test('pedals, reverse, auxiliary controls and keyboard hints have legible opaque paint',()=>{
 for(const selector of [
  '.desktop-hints','.desktop-hints b','.controls .touch-button',
  '.controls .pedals .gas','.controls .pedals .brake','.controls .pedals .nitro',
  '.controls .reverse-gear-control','.controls .touch-button.active',
  '.controls .pedals .gas.active','.controls .pedals .brake.active',
  '.controls .pedals .nitro.active','.controls .reverse-gear-control.active'
 ]){
  const d=declarations(selector);
  assert.match(d.background,/^#[a-f0-9]{6}$/i);
  assert.match(d.color,/^#[a-f0-9]{6}$/i);
  assert.ok(ratio(d.color,d.background)>=4.5,selector);
  if(d['border-color'])assert.ok(ratio(d['border-color'],d.background)>=3||selector.endsWith('.active'),selector);
 }
 // All four action colors remain distinct; bright held fill is not a subtle tint.
 const pedals=['.controls .pedals .gas','.controls .pedals .brake',
  '.controls .pedals .nitro','.controls .reverse-gear-control'];
 assert.equal(new Set(pedals.map(p=>declarations(p).background)).size,4);
 for(const p of pedals)assert.ok(ratio(declarations(p).background,declarations(p+'.active').background)>=4.5,p);
});
test('held state and steering offset have a non-color cue, keyboard focus, and forced-colors support',()=>{
 for(const selector of ['.controls .touch-button.active','.controls .mini-control.active',
  '.controls .mini-control[aria-pressed="true"]']){
  const d=declarations(selector);
  assert.equal(d['text-decoration'],'underline');
  assert.match(d['box-shadow'],/^inset 0 0 0 3px/);
 }
 const wheel=declarations('.controls .steer-wheel[aria-valuenow]:not([aria-valuenow="0"]) .steer-thumb');
 assert.equal(wheel['text-decoration'],'underline');
 assert.ok(ratio(wheel.color,wheel.background)>=4.5);
 assert.match(stage,/outline:3px solid #fff4bd;outline-offset:3px;box-shadow:0 0 0 3px #081521/);
 assert.ok(ratio('#fff4bd','#081521')>=3);
 assert.ok(ratio('#ffffff','#081521')>=3);
 assert.match(stage,/@media \(forced-colors:active\)/);
 assert.match(stage,/background:Highlight;color:HighlightText;border-color:Highlight;text-decoration:underline/);
});
test('feedback changes only paint, not geometry, hit areas, input or motion',()=>{
 const rules=stage.replace(/\/\*[\s\S]*?\*\//g,'');
 const allowed=new Set(['background','color','border-color','border-radius','box-shadow','text-decoration',
  'text-underline-offset','text-decoration-thickness','outline','outline-offset','outline-color']);
 for(const m of rules.matchAll(/(?:^|[;{])\s*([\w-]+)\s*:/gm)){
  assert.ok(allowed.has(m[1]),m[1]);
 }
 assert.doesNotMatch(rules,/url\s*\(|@import|!important/);
 assert.match(css,/@media \(pointer:fine\) and \(min-width:840px\)\{\s*\.controls\{display:none!important\}/);
 assert.match(css,/@media \(pointer:coarse\),\(max-width:839px\)\{\s*\.desktop-hints,\.keyboard-settings-toggle\{display:none!important\}/);
 const actions=[...controls.matchAll(/data-control="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(actions,['left','right','handbrake','focus','reverse','nitro','brake','throttle']);
 for(const id of ['steer-wheel','tilt','camera','audio'])assert.match(controls,new RegExp('id="'+id+'"'));
 assert.match(html,/<b>W<\/b> НАПРЕД · <b>S<\/b> НАЗАД · <b>A<\/b> ЛЯВО · <b>D<\/b> ДЯСНО · <b>SPACE<\/b> СПИРАЧКА/);
});
test('existing button action names include their visible labels and only actual toggles are pressed',()=>{
 for(const [selector,name] of [
  ['data-control="throttle"','GAS'],['data-control="brake"','BRAKE'],
  ['data-control="nitro"','N₂O'],['data-control="handbrake"','DRIFT'],
  ['data-control="focus"','FOCUS'],['id="tilt"','GYRO'],['id="camera"','CAM'],['id="audio"','SOUND']
 ]){
  const button=[...controls.matchAll(/<button[^>]*>/g)].map(m=>m[0]).find(s=>s.includes(selector));
  assert.ok(button,selector);assert.ok(button.includes('aria-label="'+name+' — '),name);
  assert.equal(button.includes('aria-pressed='),['GYRO','SOUND'].includes(name));
 }
 assert.match(controls,/role="slider" aria-label="[^"]+" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" tabindex="0"/);
});
test('existing multipointer state drives exactly the painted classes and wheel value',async()=>{
 const bytes=fs.readFileSync(require.resolve('../public/touch_controls.js'));
 const {createTouchControls,mergeDrivingInput}=await import('data:text/javascript;base64,'+bytes.toString('base64'));
 class Target{
  constructor(name){this.dataset={control:name};this.attributes={};this.events=new Map();this.classes=new Set();
   this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n)};
   this.style={setProperty:()=>{}};}
  addEventListener(name,fn){this.events.set(name,fn);}
  setAttribute(n,v){this.attributes[n]=v;}
  getBoundingClientRect(){return {left:20,width:140};}
  emit(name,id,clientX=90){this.events.get(name)?.({pointerId:id,clientX,preventDefault(){}});}
 }
 const wheel=new Target(),gas=new Target('throttle'),brake=new Target('brake'),drift=new Target('handbrake');
 const input=createTouchControls({wheel,buttons:[gas,brake,drift]});
 const state=()=>[gas.classes.has('active'),brake.classes.has('active'),drift.classes.has('active')];
 wheel.emit('pointerdown',1,131);
 gas.emit('pointerdown',2);gas.emit('pointerdown',3);brake.emit('pointerdown',4);
 drift.emit('pointerdown',5);
 assert.notEqual(wheel.attributes['aria-valuenow'],'0');assert.deepEqual(state(),[true,true,true]);
 gas.emit('pointerup',2);assert.equal(gas.classes.has('active'),true);
 brake.emit('lostpointercapture',4);assert.deepEqual(state(),[true,false,true]);
 let control=mergeDrivingInput({touch:input.read()});
 assert.equal(control.throttle,1);assert.equal(control.brake,0);assert.equal(control.handbrake,true);
 input.reset();assert.deepEqual(state(),[false,false,false]);assert.equal(wheel.attributes['aria-valuenow'],'0');
 assert.deepEqual(mergeDrivingInput({touch:input.read()}),mergeDrivingInput());
});
