'use strict';
// Accept only a separately licensed, independently measured survey with a
// matching evidence file. Do NOT manufacture deck heights from OSM layer tags.
const fs=require('node:fs'),path=require('node:path');
const SURVEY=require('../src/osm/survey_qa');
const T=require('../src/osm/surface_world');
const OSM=require('../src/osm/sofia_world');
const [inputFile,evidenceFile]=process.argv.slice(2);
if(!inputFile||!evidenceFile) {
  console.error('Usage: node scripts/import_survey.cjs survey_submission.json source_evidence.bin');
  process.exit(2);
}
try {
  const submitted=JSON.parse(fs.readFileSync(inputFile,'utf8'));
  const world=OSM.currentWorld();
  if(!world)throw Error('Real Sofia OSM graph is not installed');
  const data=SURVEY.importVerifiedSurvey(submitted,world.graph,T,
    {evidenceBytes:fs.readFileSync(evidenceFile)});
  const target=path.resolve('data/surveys/sofia_decks.json');
  fs.mkdirSync(path.dirname(target),{recursive:true});
  // Write temp and atomic rename so the service cannot pick up a partial file.
  const temp=target+'.new';fs.writeFileSync(temp,JSON.stringify(data,null,2)+'\n');
  fs.renameSync(temp,target);
  fs.writeFileSync(path.resolve('data/surveys/sofia_decks_qa.json'),
    JSON.stringify({source:data.source,audit:data.audit},null,2)+'\n');
  console.log(JSON.stringify({target,audit:data.audit},null,2));
  if(data.audit.uncoveredBridgeWays>0)
    console.error('NOTE: uncovered bridges remain strictly blocked');
}catch(error){console.error(error.stack);process.exit(1);}
