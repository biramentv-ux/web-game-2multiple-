'use strict';
// Proof-gated bridge survey importer. There is deliberately no synthetic deck
// fallback. Inputs must be independent measured geospatial data with evidence.
const crypto=require('node:crypto');
const {downRayAt}=require('./collision3d');
const SURVEY_CRS='EPSG:3855 (EGM2008)';
const OSM_ORIGIN={lat:42.6977,lon:23.3219};
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
function triangleY(x,z,triangles,above=20000){
  const hit=downRayAt(x,above,z,triangles,40000);
  return hit?.y??null;
}
function asTriangle(tri,offset,source,kind){
  if(!Array.isArray(tri)||tri.length!==3||!tri.every(p=>Array.isArray(p)&&p.length===3&&
    p.every(Number.isFinite)))throw Error('Survey triangle must have three finite XYZ vertices');
  const a=tri.map(([x,y,z])=>[x,y-offset,z]);
  const dx=Math.hypot(a[1][0]-a[0][0],a[1][2]-a[0][2]),
    dz=Math.hypot(a[2][0]-a[0][0],a[2][2]-a[0][2]);
  const area2=(a[1][0]-a[0][0])*(a[2][2]-a[0][2])-
    (a[2][0]-a[0][0])*(a[1][2]-a[0][2]);
  if(dx<.02||dz<.02||Math.abs(area2)<.01)throw Error('Survey triangle is degenerate');
  return {vertices:a,source,kind};
}
function importVerifiedSurvey(input,graph,terrain,{evidenceBytes}={}){
  if(!input||input.kind!=='independent_bridge_survey_v1')
    throw Error('Input is not independent_bridge_survey_v1');
  const src=input.source||{};
  if(!src.url||!src.license||!src.provider||!src.method||!src.measuredAt||
    !Number.isFinite(src.verticalAccuracyMeters)||src.verticalAccuracyMeters<=0||
    src.verticalAccuracyMeters>.25)
    throw Error('Source lacks independent survey provenance or <= 0.25m vertical accuracy');
  if(!Buffer.isBuffer(evidenceBytes)||evidenceBytes.length<32)
    throw Error('Original immutable survey evidence bytes required');
  if(!/^[a-f0-9]{64}$/i.test(src.evidenceSha256)||sha(evidenceBytes)!==src.evidenceSha256.toLowerCase())
    throw Error('Survey evidence checksum mismatch');
  if(input.horizontalCrs!=='LOCAL_SOFIA_METERS'||
    input.origin?.lat!==OSM_ORIGIN.lat||input.origin?.lon!==OSM_ORIGIN.lon||
    input.verticalCrs!==SURVEY_CRS||input.unit!=='meters'||
    input.elevationRepresentation!=='EGM2008_ABSOLUTE'||
    !Number.isFinite(input.baseElevationMeters)||
    Math.abs(input.baseElevationMeters-(terrain.baseElevationMeters??terrain.baseElevation))>.025)
    throw Error('Survey CRS / fixed map origin / EGM2008 base datum conflict');
  if(!Array.isArray(input.bridges)||input.bridges.length===0)
    throw Error('No measured bridge surveys present');
  const triangles=[],undersideTriangles=[],obstacles=[],audits=[],coveredWays=new Set();
  for(const entry of input.bridges){
    const osmWayId=String(entry.osmWayId||'');
    if(coveredWays.has(osmWayId))throw Error('Duplicate bridge survey '+osmWayId);
    const edges=graph.edges.filter(e=>e.wayId===osmWayId&&e.bridge===true);
    if(!edges.length)throw Error('Survey refers to no actual bridge way: '+osmWayId);
    if(!Array.isArray(entry.deckTriangles)||!entry.deckTriangles.length||
      !Array.isArray(entry.undersideTriangles)||!entry.undersideTriangles.length||
      !Array.isArray(entry.clearanceSamples)||!entry.clearanceSamples.length)
      throw Error('Both measured deck and underside plus clearance samples required');
    const deck=entry.deckTriangles.map(t=>asTriangle(t,input.baseElevationMeters,src.url,'deck'));
    const under=entry.undersideTriangles.map(t=>asTriangle(t,input.baseElevationMeters,src.url,'underside'));
    let minClearance=Infinity;
    for(const sample of entry.clearanceSamples){
      if(![sample.x,sample.z,sample.lowerRoadY,sample.undersideY,sample.clearanceMeters]
        .every(Number.isFinite))throw Error('Nonfinite clearance measurement');
      if(sample.clearanceMeters<=0||
        Math.abs(sample.undersideY-sample.lowerRoadY-sample.clearanceMeters) >
          Math.max(.06,2*src.verticalAccuracyMeters))
        throw Error('Clearance not consistent with measured lower road and soffit');
      const underside=triangleY(sample.x,sample.z,under);
      if(underside===null||
        Math.abs(underside+input.baseElevationMeters-sample.undersideY)>
          Math.max(.06,2*src.verticalAccuracyMeters))
        throw Error('Survey underside mesh does not match clearance samples');
      minClearance=Math.min(minClearance,sample.clearanceMeters);
    }
    const seen=new Set(),notCovered=[];
    for(const edge of edges){
      const segment=edge.osmId.replace(/:(?:forward|reverse)$/,'');
      if(seen.has(segment))continue;seen.add(segment);
      const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
      const coordinates=[[a[0],a[1]],[b[0],b[1]],
        [(a[0]+b[0])/2,(a[1]+b[1])/2]];
      if(coordinates.some(([x,z])=>triangleY(x,z,deck)===null))
        notCovered.push(segment);
    }
    if(notCovered.length)throw Error('Survey deck does not cover OSM segments: '+notCovered.slice(0,8).join(','));
    if(entry.obstacles){
      for(const obs of entry.obstacles){
        if(!Array.isArray(obs.polygon)||obs.polygon.length<3||
          !obs.polygon.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
          !Number.isFinite(obs.bottom)||!Number.isFinite(obs.top)||obs.bottom>=obs.top)
          throw Error('Invalid surveyed bridge obstacle prism');
        obstacles.push({...obs,source:src.url,
          bottom:obs.bottom-input.baseElevationMeters,
          top:obs.top-input.baseElevationMeters});
      }
    }
    triangles.push(...deck);undersideTriangles.push(...under);
    audits.push({osmWayId,segments:seen.size,deckTriangles:deck.length,
      undersideTriangles:under.length,clearanceSamples:entry.clearanceSamples.length,
      measuredMinimumClearanceMeters:minClearance});
    coveredWays.add(osmWayId);
  }
  return {schemaVersion:2,kind:'verified_road_deck_mesh',verified:true,
    origin:OSM_ORIGIN,horizontalCrs:'LOCAL_SOFIA_METERS',verticalCrs:SURVEY_CRS,
    baseElevationMeters:input.baseElevationMeters,source:{...src},
    triangles,undersideTriangles,obstacles,
    audit:{checked:true,bridges:audits,rawEvidenceBytes:evidenceBytes.length,
      coveredBridgeWays:coveredWays.size,
      uncoveredBridgeWays:new Set(graph.edges.filter(e=>e.bridge).map(e=>e.wayId)).size-coveredWays.size,
      note:'Input checked against its evidence hash and OSM topology; independent authenticity still requires professional sign-off.'}};
}
module.exports={sha,triangleY,importVerifiedSurvey};
