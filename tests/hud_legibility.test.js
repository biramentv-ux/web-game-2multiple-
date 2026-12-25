'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const css=fs.readFileSync(require.resolve('../public/styles.css'),'utf8');
const start=css.indexOf('/* HUD legibility over a bright scene:');
assert.ok(start>=0);
const stage=css.slice(start);
const hex=s=>s.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16));
const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const ratio=(fg,bg)=>{const a=lum(hex(fg)),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
function worstBg(rgba){const [r,g,b,a]=rgba.match(/\d*\.?\d+/g).map(Number);return [r,g,b].map(v=>v*a+255*(1-a));}
test('HUD labels have a dark backplate and readable calculated worst-case bright-scene contrast',()=>{
 const group=stage.match(/\.hud-top>div,\.hud-left \.hud-player,\.hud-room,\.heat-line,\.speed-ring,\s*\.nitro-meter,\.connection-metrics,\.radar-label\{\s*background-color:(rgba\([^)]+\))/);
 assert.ok(group);
 const bg=worstBg(group[1]);
 for(const color of ['#d4e5ef','#e1edf4','#a7eaff','#f3fbff','#00e5ff','#bce4f4','#b7dbe8','#ffc44d','#ffc66e']){
  assert.ok(ratio(color,bg)>=4.5,color+' '+ratio(color,bg));
 }
 // Explicit text colors are pinned to this presentation-only update.
 for(const pair of [['.hud-top small','#d4e5ef'],['.hud-left .hud-player','#e1edf4'],['#weather-hud','#a7eaff'],['.heat-line span','#d4e5ef']]){
  assert.ok(stage.includes(pair[0]+'{color:'+pair[1]+'}'),pair[0]);
 }
 assert.ok(stage.includes('@media (prefers-contrast:more)'));
 assert.ok(stage.includes('background-color:#030d18'));
});
test('HUD presentation update does not alter geometry, layering, visibility or input',()=>{
 const rules=stage.replace(/\/\*[\s\S]*?\*\//g,'');
 assert.doesNotMatch(rules,/(?:^|[;{])\s*(?:width|height|min-width|min-height|max-width|max-height|padding|margin|position|top|left|right|bottom|display|z-index|pointer-events|touch-action|visibility)\s*:/m);
 assert.doesNotMatch(rules,/\.controls|\.pedals|\.steering|\.touch-button|\.steer-wheel/);
 assert.match(stage,/\.speed-ring strong,\.hud-top b\{font-variant-numeric:tabular-nums\}/);
});
test('motion preference disables remaining decorative shimmer, sweep and hover displacement',()=>{
 const reduced=stage.slice(stage.indexOf('@media (prefers-reduced-motion:reduce)'));
 for(const selector of ['.lobby-heading','.lobby-card::after','.toast::before','.map-card.selected','.map-card[aria-pressed=true]'])assert.ok(reduced.includes(selector));
 assert.match(reduced,/animation:none/);
 assert.match(reduced,/\.lobby-card::after,\.toast::before\{opacity:0\}/);
 assert.match(reduced,/transform:none;transition:none/);
 assert.match(stage,/select:focus-visible\{outline:2px solid var\(--cyan\);outline-offset:3px\}/);
});
