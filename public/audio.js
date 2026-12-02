/*
 * Dyrak Synth Audio: original procedural oscillator-based engine, tire noise and
 * police siren. No samples, recordings, licensed game music or background audio.
 * Lazy AudioContext activation only after a user gesture.
 */
export function createRacingAudio(){
  let context=null,master=null,engine=null,low=null,engineGain=null,skid=null,skidGain=null,siren=null,sirenGain=null;
  let active=false;
  async function toggle(){
    if(!context){
      const AudioContextCtor=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextCtor)throw new Error('Web Audio unavailable');
      context=new AudioContextCtor();
      const compressor=context.createDynamicsCompressor();
      compressor.threshold.value=-20;compressor.ratio.value=3;
      master=context.createGain();master.gain.value=0;
      master.connect(compressor);compressor.connect(context.destination);
      engine=context.createOscillator();engine.type='sawtooth';
      const engineFilter=context.createBiquadFilter();
      engineFilter.type='lowpass';engineFilter.frequency.value=500;
      engineGain=context.createGain();engineGain.gain.value=.12;
      engine.connect(engineFilter);engineFilter.connect(engineGain);engineGain.connect(master);engine.start();
      skid=context.createOscillator();skid.type='triangle';skid.frequency.value=230;
      skidGain=context.createGain();skidGain.gain.value=0;
      skid.connect(skidGain);skidGain.connect(master);skid.start();
      siren=context.createOscillator();siren.type='sine';siren.frequency.value=510;
      sirenGain=context.createGain();sirenGain.gain.value=0;
      siren.connect(sirenGain);sirenGain.connect(master);siren.start();
    }
    if(!active)await context.resume();
    active=!active;
    return active;
  }
  function update(car,volume){
    if(!context)return;
    const t=context.currentTime;
    const enabled=active&&document.visibilityState==='visible';
    master.gain.setTargetAtTime(enabled?Math.max(0,Math.min(100,volume))/100*.23:0,t,.09);
    if(!car)return;
    engine.frequency.setTargetAtTime(38+Math.max(900,car.rpm||900)/52,t,.045);
    engineGain.gain.setTargetAtTime(.08+Math.min(.23,Math.abs(car.speed||0)/370),t,.08);
    skid.frequency.setTargetAtTime(160+Math.abs(car.slip||0)*3,t,.09);
    skidGain.gain.setTargetAtTime(Math.max(0,Math.min(.11,(Math.abs(car.slip||0)-5)/270)),t,.08);
    siren.frequency.setTargetAtTime(490+Math.sin(t*10)*130,t,.07);
    sirenGain.gain.setTargetAtTime((car.heat||0)>.2?.07:0,t,.1);
  }
  function suspend(){
    if(context&&context.state==='running')void context.suspend();
  }
  function resume(){
    if(active&&context&&context.state==='suspended')void context.resume();
  }
  return {toggle,update,suspend,resume,get active(){return active}};
}
