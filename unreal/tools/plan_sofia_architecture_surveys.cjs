#!/usr/bin/env node
'use strict';
// Deterministic field/laser survey queue, NOT imported measured heights.
// It prioritises evidence gaps. Survey work and legal rights remain pending.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),zlib=require('node:zlib');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Sofia/ArchitectureEvidence');
const audit=JSON.parse(fs.readFileSync(path.join(base,'manifest.json')));
const gz=fs.readFileSync(path.join(base,'building_evidence.jsonl.gz'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
assert.equal(sha(gz),audit.recordsSha256);
const entries=zlib.gunzipSync(gz).toString().trim().split('\n').map(JSON.parse);
assert.equal(entries.length,101293);
const rows=entries.map(e=>{
 const [x,z]=e.cell.split(':').map(Number);
 const center=x>=-3&&x<=3&&z>=-5&&z<=2;
 const sourceHeight=e.heightSource==='osm-height-tag';
 const roof=!!e.roof,colour=!!(e.appearance?.facadeColor||e.appearance?.roofColor),appearance=!!e.appearance;
 const score=(sourceHeight?350:0)+(roof?200:0)+(colour?170:0)+(appearance?110:0)
            +(center?70:0)+Math.min(50,e.footprintCorners);
 const needs=[
  'independently surveyed height + vertical datum + accuracy',
  ...(roof?['roof ridge and slope direction']:[]),
  ...(appearance?['licensable photographic material/colour validation']:[]),
  'architectural elevations/window positions if legally reusable'
 ];
 return {score,osmWayId:e.osmWayId,cell:e.cell,buildingKind:e.buildingKind,
  provisionalHeightMeters:e.heightMeters,heightSource:e.heightSource,
  taggedRoof:e.roof?.shape||'',taggedFacade:e.appearance?.facadeColor||'',
  taggedRoofColor:e.appearance?.roofColor||'',evidenceStatus:'NOT_SURVEY_VERIFIED',
  inspectionRequirements:needs.join(' | '),
  osmUrl:'https://www.openstreetmap.org/way/'+e.osmWayId};
});
rows.sort((a,b)=>b.score-a.score||a.osmWayId.localeCompare(b.osmWayId,'en',{numeric:true}));
const chosen=rows.slice(0,1500);
assert.equal(new Set(chosen.map(r=>r.osmWayId)).size,1500);
const columns=Object.keys(chosen[0]);
const escape=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
const csv=[columns.map(escape).join(','),...chosen.map(row=>columns.map(c=>escape(row[c])).join(','))].join('\n')+'\n';
const dst=path.join(root,'docs/evidence/sofia-architecture-survey-priorities-1500.csv');
if(process.argv.includes('--check')){
 assert.equal(fs.readFileSync(dst,'utf8'),csv,'Survey queue drift');
}else{
 assert.ok(!fs.existsSync(dst),'Refusing overwrite');
 fs.mkdirSync(path.dirname(dst),{recursive:true});
 fs.writeFileSync(dst,csv);
}
console.log(JSON.stringify({mode:process.argv.includes('--check')?'check':'write',
 records:entries.length,priority:chosen.length,sourceHeightTagged:chosen.filter(r=>r.heightSource==='osm-height-tag').length,
 taggedRoof:chosen.filter(r=>r.taggedRoof).length,taggedAppearance:chosen.filter(r=>r.taggedFacade||r.taggedRoofColor).length,
 surveyVerified:0,sha256:sha(Buffer.from(csv))},null,2));
