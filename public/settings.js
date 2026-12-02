const KEY='dyrak-client-settings-v1';
export function createSettings($){
  let data={language:'bg',volume:35};
  try{
    const loaded=JSON.parse(localStorage.getItem(KEY));
    if(['bg','en'].includes(loaded?.language))data.language=loaded.language;
    if(Number.isInteger(loaded?.volume))data.volume=Math.max(0,Math.min(100,loaded.volume));
  }catch{}
  const translations={
    bg:{
      create:'+ СЪЗДАЙ СЕСИЯ',join:'ВЛЕЗ →',start:'СТАРТИРАЙ СЪСТЕЗАНИЕТО →',
      leave:'НАПУСНИ СТАЯТА',rematch:'↻ НОВО СЪСТЕЗАНИЕ',
      connected:'ONLINE',connecting:'СВЪРЗВАНЕ',offline:'OFFLINE',
      reconnect:'⚠ ВРЪЗКАТА Е ПРЕКЪСНАТА · АВТОМАТИЧНО ВЪЗСТАНОВЯВАНЕ',
      resumed:'✅ ВРЪЗКАТА Е ВЪЗСТАНОВЕНА',failed:'Възстановяването не успя.'
    },
    en:{
      create:'+ CREATE ROOM',join:'JOIN →',start:'START RACE →',
      leave:'LEAVE ROOM',rematch:'↻ REMATCH',
      connected:'ONLINE',connecting:'CONNECTING',offline:'OFFLINE',
      reconnect:'⚠ CONNECTION LOST · RECONNECTING',
      resumed:'✅ SESSION RESTORED',failed:'Session recovery failed.'
    }
  };
  function t(id){return translations[data.language][id]||translations.bg[id]||id;}
  function apply(){
    document.documentElement.lang=data.language;
    $('language').value=data.language;
    $('volume').value=data.volume;
    $('volume-value').textContent=data.volume+'%';
    $('join').textContent=t('join');
    $('leave').textContent=t('leave');
    $('rematch').textContent=t('rematch');
    $('create').firstChild.textContent=t('create')+' ';
    $('connection-overlay').textContent=t('reconnect');
  }
  function save(){try{localStorage.setItem(KEY,JSON.stringify(data));}catch{}}
  $('language').addEventListener('change',()=>{data.language=$('language').value;apply();save()});
  $('volume').addEventListener('input',()=>{data.volume=Number($('volume').value);apply();save()});
  apply();
  return {t,get language(){return data.language},get volume(){return data.volume},apply};
}
