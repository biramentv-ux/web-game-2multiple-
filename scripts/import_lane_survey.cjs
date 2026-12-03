'use strict';
const fs=require('node:fs'),path=require('node:path');
const SURVEY=require('../src/osm/lane_survey');
const OSM=require('../src/osm/sofia_world');
const [inputFile,evidenceFile]=process.argv.slice(2);
if(!inputFile||!evidenceFile){
  console.error('Usage: node scripts/import_lane_survey.cjs measured_lanes.json original_survey_evidence.bin');
  process.exit(2);
}
try{
  const graph=OSM.currentWorld()?.graph;
  if(!graph)throw Error('Missing real OSM graph');
  const data=SURVEY.validate(JSON.parse(fs.readFileSync(inputFile,'utf8')),
    graph,{evidenceBytes:fs.readFileSync(evidenceFile)});
  const target=path.resolve('data/surveys/sofia_lanes.json');
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target+'.tmp',JSON.stringify(data,null,2)+'\n');
  fs.renameSync(target+'.tmp',target);
  fs.writeFileSync(path.resolve('data/surveys/sofia_lanes_qa.json'),
    JSON.stringify({source:data.source,audit:data.audit},null,2)+'\n');
  console.log(JSON.stringify({target,audit:data.audit},null,2));
}catch(error){console.error(error.stack);process.exit(1);}
