'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const css=fs.readFileSync(require.resolve('../public/styles.css'),'utf8');
const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');
const stage=css.slice(css.indexOf('/* Garage preview interaction:'),css.indexOf('/* HUD legibility over a bright scene:'));
const rgb=s=>s.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16));
const lum=s=>rgb(s).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test('active garage controls have a non-color cue and readable text contrast',()=>{
 assert.match(stage,/#garage-3d-toggle\[aria-pressed="true"\],#garage-light-mode\[aria-pressed="true"\]\{\s*background-color:#20394d;color:#fff4bd;border-color:#ffc44d;\s*text-decoration:underline/);
 assert.ok(ratio('#fff4bd','#20394d')>=4.5);
 assert.ok(ratio('#ffc44d','#20394d')>=3);
 for(const id of ['garage-3d-toggle','garage-light-mode'])assert.match(html,new RegExp('id="'+id+'" aria-pressed="false"'));
});
test('garage keyboard focus is visible with dark/light two-tone rings and system colors',()=>{
 assert.match(stage,/outline:3px solid #fff4bd;outline-offset:3px;box-shadow:0 0 0 3px #081521/);
 assert.match(stage,/\.garage-3d-stage:focus-within\{\s*outline:3px solid #fff4bd;outline-offset:2px;box-shadow:0 0 0 2px #081521/);
 assert.ok(ratio('#fff4bd','#081521')>=3);
 assert.ok(ratio('#081521','#ffffff')>=3);
 assert.match(stage,/@media \(forced-colors:active\)/);
 assert.match(stage,/outline-color:Highlight;box-shadow:none/);
 assert.match(html,/id="garage-3d-canvas" tabindex="0"/);
});
test('garage focus rules cannot move hit targets or alter visibility, input, or graphics state',()=>{
 assert.ok(stage.length>0);
 const rules=stage.replace(/\/\*[\s\S]*?\*\//g,'');
 assert.doesNotMatch(rules,/(?:^|[;{])\s*(?:width|height|min-width|min-height|max-width|max-height|padding|margin|position|top|left|right|bottom|display|z-index|pointer-events|touch-action|visibility|transform|animation|transition)\s*:/m);
 assert.doesNotMatch(rules,/\.hud|\.pedals|\.steering|\.touch-button|\.steer-wheel/);
});
