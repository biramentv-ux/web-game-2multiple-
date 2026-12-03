import { apiUrl } from '/runtime.js';
import {loadGarageArtwork,showGarageArtwork} from '/garage_art.js';
/** Browser-only career demonstration. No accounts or trusted cloud economy yet. */
const KEY='dyrak-career-v1';
const STARTER='street-fox';
const PARTS=['engine','tires','brakes'];
const DEFAULT={
  credits:1200,xp:0,wins:0,races:0,owned:[STARTER],
  current:STARTER,
  upgrades:{[STARTER]:{engine:0,tires:0,brakes:0}},rewardIds:[]
};
function safeState(raw) {
  if(!raw||typeof raw!=='object')return structuredClone(DEFAULT);
  const s=structuredClone(DEFAULT);
  for(const field of ['credits','xp','wins','races']){
    const value=raw[field];
    s[field]=Number.isSafeInteger(value)?Math.max(0,Math.min(9999999,value)):s[field];
  }
  s.owned=Array.isArray(raw.owned)?[...new Set([STARTER,...raw.owned.filter(x=>typeof x==='string')])].slice(0,10):[STARTER];
  s.current=s.owned.includes(raw.current)?raw.current:STARTER;
  if(raw.upgrades&&typeof raw.upgrades==='object'){
    for(const id of s.owned) {
      const u=raw.upgrades[id]||{};
      s.upgrades[id]=Object.fromEntries(PARTS.map(part=>[
        part,Number.isInteger(u[part])&&u[part]>=0&&u[part]<=3?u[part]:0
      ]));
    }
  }
  s.rewardIds=Array.isArray(raw.rewardIds)?raw.rewardIds.filter(x=>typeof x==='string').slice(-100):[];
  return s;
}
export function createCareerUI({onChange=()=>{}}={}) {
  let state;
  try {state=safeState(JSON.parse(localStorage.getItem(KEY)));}catch{state=structuredClone(DEFAULT);}
  let catalog={vehicles:[],upgradePrices:[0,350,650,1100]};
  const $=id=>document.getElementById(id);
  function persist() {try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
  function findVehicle(id){return catalog.vehicles.find(car=>car.id===id);}
  function selected() {return $('vehicle').value||state.current;}
  function loadout() {
    return {vehicle:state.current,upgrades:{...state.upgrades[state.current]||DEFAULT.upgrades[STARTER]}};
  }
  function render() {
    if(!$('career-credits'))return;
    $('career-credits').textContent=state.credits.toLocaleString('bg-BG')+' CR';
    $('career-stats').textContent=state.wins+' победи · '+state.races+' старта · '+state.xp+' XP';
    showGarageArtwork($('garage-art'),selected());
    showGarageArtwork($('hud-car-art'),state.current);
    const wanted=findVehicle(selected()),owned=state.owned.includes(selected());
    $('vehicle-buy').disabled=!wanted||owned||state.credits<wanted.price;
    $('vehicle-buy').textContent=owned?'✓ ПРИТЕЖАВАШ':('КУПИ • '+(wanted?.price||0)+' CR');
    $('vehicle-status').textContent=wanted?(wanted.class+' · '+(owned?'В ГАРАЖА':'НЕЗАКУПЕН')):'СТАРТОВА КОЛА';
    for(const part of PARTS){
      const button=$('upgrade-'+part);
      const current=(state.upgrades[state.current]||{})[part]||0;
      const price=catalog.upgradePrices[current+1];
      button.disabled=!owned||current>=3||price===undefined||state.credits<price;
      button.textContent=part.toUpperCase()+' '+current+'/3'+(price?' • '+price+' CR':' • MAX');
    }
  }
  function notify(){persist();render();onChange(loadout());}
  async function init() {
    try {
      const resp=await fetch(apiUrl('/api/garage'),{cache:'no-store'});
      if(!resp.ok)throw Error('Garage unavailable');
      catalog=await resp.json();
      $('vehicle').replaceChildren();
      for(const car of catalog.vehicles){
        const option=document.createElement('option');
        option.value=car.id;option.textContent=car.name+' / '+car.class;
        $('vehicle').append(option);
      }
      $('vehicle').value=state.current;
      render();
    }catch(err){console.warn(err);$('vehicle-status').textContent='ГАРАЖЪТ Е ВРЕМЕННО НЕДОСТЪПЕН';}
  }
  $('vehicle').addEventListener('change',()=>{
    if(state.owned.includes(selected())){
      state.current=selected();
      notify();
    }else render();
  });
  $('vehicle-buy').addEventListener('click',()=>{
    const car=findVehicle(selected());
    if(!car||state.owned.includes(car.id)||state.credits<car.price)return;
    state.credits-=car.price;
    state.owned.push(car.id);
    state.current=car.id;
    state.upgrades[car.id]={engine:0,tires:0,brakes:0};
    notify();
  });
  for(const part of PARTS){
    $('upgrade-'+part).addEventListener('click',()=>{
      const u=state.upgrades[state.current]||{engine:0,tires:0,brakes:0};
      const current=u[part]||0,price=catalog.upgradePrices[current+1];
      if(current>=3||price===undefined||state.credits<price)return;
      state.credits-=price;u[part]=current+1;
      state.upgrades[state.current]=u;
      notify();
    });
  }
  render();init();
  void loadGarageArtwork().then(render).catch(error=>console.warn('Optional garage art unavailable:',error));
  return {
    loadout,
    reward(data) {
      if(typeof data?.rewardId!=='string'||state.rewardIds.includes(data.rewardId))return false;
      const credits=Number.isInteger(data.credits)?Math.min(2000,Math.max(0,data.credits)):0;
      const xp=Number.isInteger(data.xp)?Math.min(1000,Math.max(0,data.xp)):0;
      state.rewardIds.push(data.rewardId);
      state.rewardIds=state.rewardIds.slice(-100);
      state.credits=Math.min(9999999,state.credits+credits);
      state.xp=Math.min(9999999,state.xp+xp);
      state.races++;
      if(data.won===true)state.wins++;
      persist();render();
      return credits;
    }
  };
}
