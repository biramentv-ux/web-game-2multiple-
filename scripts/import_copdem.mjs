// Licensed, measured GLO-30 DSM crop. Does NOT estimate under-bridge clearance.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {fromFile} from 'geotiff';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {cityProfile}=require('../src/osm/city_profiles.js');
const input=process.argv[2],cityId=(process.argv[4]||'sofia').toLowerCase();
const profile=cityProfile(cityId);
const target=process.argv[3]||path.resolve('data/terrain/'+cityId+'_copdem_glo30.json.gz');
if(!input||!fs.existsSync(input))throw Error('Usage: node scripts/import_copdem.mjs input.tif [output.gz] [sofia|plovdiv]');
const src=await fromFile(input),image=await src.getImage();
const origin=image.getOrigin(),resolution=image.getResolution(),bbox=profile.bbox;
if(!(resolution[0]>0 && resolution[1]<0))throw Error('Unexpected GeoTIFF orientation');
const x0=Math.max(0,Math.floor((bbox.minLon-origin[0])/resolution[0]));
const x1=Math.min(image.getWidth(),Math.ceil((bbox.maxLon-origin[0])/resolution[0])+1);
const y0=Math.max(0,Math.floor((bbox.maxLat-origin[1])/resolution[1]));
const y1=Math.min(image.getHeight(),Math.ceil((bbox.minLat-origin[1])/resolution[1])+1);
if(x1<=x0||y1<=y0)throw Error('DEM crop out of range');
const raster=await image.readRasters({window:[x0,y0,x1,y1],interleave:true});
const nodata=image.getGDALNoData();
const heights=[];
let count=0,min=Infinity,max=-Infinity;
for(const v of raster){
  if(Number.isFinite(v) && (!Number.isFinite(nodata)||v!==nodata) && v>-500&&v<9000){
    const value=+v.toFixed(3);
    heights.push(value);count++;min=Math.min(min,value);max=Math.max(max,value);
  }else heights.push(null);
}
const width=x1-x0,height=y1-y0,coverage=count/(width*height);
const payload={schemaVersion:1,city:profile.city,dataset:'Copernicus DEM GLO-30 2021 AWS COG',
  kind:'DSM',notTerrainModel:true,precision:'30 m sampling, not road deck survey',
  source:{
    url:'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N42_00_'+
      (cityId==='sofia'?'E023':'E024')+'_00_DEM/Copernicus_DSM_COG_10_N42_00_'+
      (cityId==='sofia'?'E023':'E024')+'_00_DEM.tif',
    sha256:crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex'),
    details:'https://registry.opendata.aws/copernicus-dem/',
    license:'Copernicus DEM GLO-30 free data licence',
    licenseUrl:'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
    attribution:'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved'
  },
  horizontalCrs:'EPSG:4326',verticalCrs:'EPSG:3855 (EGM2008)',unit:'meters',
  originLon:origin[0]+x0*resolution[0],originLat:origin[1]+y0*resolution[1],
  lonStep:resolution[0],latStep:resolution[1],width,height,
  qa:{sampleCount:width*height,validSamples:count,validCoverage:coverage,minMeters:min,maxMeters:max,
    bbox,validForRoadDeck:false,validForBridgeClearance:false},
  heights};
if(coverage<.98)throw Error('DEM coverage below 98% '+coverage);
fs.mkdirSync(path.dirname(target),{recursive:true});
fs.writeFileSync(target,zlib.gzipSync(JSON.stringify(payload),{level:9}));
fs.writeFileSync(path.join(path.dirname(target),cityId+'_copdem_qa.json'),
  JSON.stringify({...payload,heights:undefined},null,2)+'\n');
console.log(JSON.stringify({target,bytes:fs.statSync(target).size,qa:payload.qa,
  source:payload.source.url,origin:[payload.originLon,payload.originLat],step:[payload.lonStep,payload.latStep]},null,2));
