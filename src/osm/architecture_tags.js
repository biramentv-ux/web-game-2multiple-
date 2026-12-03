/* Fail-closed OSM building appearance tag normalization for the source importer.
 * The snapshot is source data, not verified photogrammetric facade imagery.
 */
'use strict';
const MATERIALS=new Set(['brick','concrete','glass','stone','plaster','wood','metal']);
const NAMES=Object.freeze({
 white:'#e9e9df',grey:'#858584',gray:'#858584',black:'#30343a',
 beige:'#d1c2a8',brown:'#8b6857',red:'#a94b3c',yellow:'#d8ba6e',
 cream:'#e8d8b8',orange:'#c28c57',blue:'#6e98aa',green:'#77917a'
});
function normalizedColor(raw){
 if(typeof raw!=='string')return null;
 const value=raw.trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(value))return value;
 if(/^#[0-9a-f]{3}$/.test(value))
  return '#'+[...value.slice(1)].map(c=>c+c).join('');
 return NAMES[value]||null;
}
function appearanceTags(tags={}){
 const raw=String(tags['building:material']||'').trim().toLowerCase();
 const material=MATERIALS.has(raw)?raw:null;
 const facade=normalizedColor(tags['building:colour']??tags['building:color']);
 const roof=normalizedColor(tags['roof:colour']??tags['roof:color']);
 return material||facade||roof?{material,facade,roof}:null;
}
module.exports={normalizedColor,appearanceTags};
