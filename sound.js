'use strict';
// All effects are generated locally from an oscillator and filtered noise.
function createEffects(volume,mute,readout){
 const key='rcfield-sound-v1';
 let muted=false,active=false,ctx,master,motor,prop,wind,air,hit,thump;
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(Number.isFinite(saved?.level))volume.value=saved.level;
  muted=saved?.muted===true;
 }catch{}
 function build(){
  ctx=new AudioContext();
  master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
  function channel(){
   const gain=ctx.createGain();gain.gain.value=0;gain.connect(master);return gain;
  }
  motor=channel();wind=channel();hit=channel();
  prop=ctx.createOscillator();prop.connect(motor);prop.start();
  const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  function noise(gain,type,hz){
   const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
   src.buffer=buffer;src.loop=true;filter.type=type;filter.frequency.value=hz;
   src.connect(filter).connect(gain);src.start();return filter;
  }
  air=noise(wind,'bandpass',450);thump=noise(hit,'lowpass',700);
 }
 function sync(){
  const level=Number(volume.value);
  mute.textContent=muted?'Включить звук':'Выключить звук';
  mute.setAttribute('aria-pressed',String(muted));
  readout.textContent=level+'%';
  if(!active||muted||!level){
   if(ctx){
    for(const node of [master,motor,wind,hit]){
     node.gain.cancelScheduledValues(0);node.gain.value=0;
    }
    ctx.suspend().catch(()=>{});
   }
   return;
  }
  if(!ctx){
   if(!window.AudioContext||navigator.userActivation?.hasBeenActive===false)return;
   try{build()}catch{ctx=null;return}
  }
  master.gain.setTargetAtTime(level/100,ctx.currentTime,.012);
  if(ctx.state!=='running')ctx.resume().catch(()=>{});
 }
 function save(){
  sync();
  try{localStorage.setItem(key,JSON.stringify({level:Number(volume.value),muted}))}catch{}
 }
 mute.onclick=()=>{muted=!muted;save()};
 volume.oninput=save;
 sync();
 const voices={moth:['triangle',235],breeze:['sine',164],dart:['sawtooth',112]};
 function update(s,impact){
  if(!ctx||!active||muted||!Number(volume.value))return;
  const t=ctx.currentTime,[wave,base]=voices[s.model];
  const gas=s.crashed?0:s.throttle,speed=Math.min(1,s.speed/30);
  if(prop.type!==wave)prop.type=wave;
  prop.frequency.setTargetAtTime(base*(.32+gas+speed*.16),t,.055);
  motor.gain.setTargetAtTime(.16*gas,t,.035);
  air.frequency.setTargetAtTime(360+1250*speed,t,.06);
  wind.gain.setTargetAtTime(.31*speed,t,.04);
  if(impact){
   thump.frequency.setValueAtTime(1300,t);
   thump.frequency.exponentialRampToValueAtTime(170,t+.18);
   hit.gain.cancelScheduledValues(t);
   hit.gain.setValueAtTime(.8,t);
   hit.gain.exponentialRampToValueAtTime(.0001,t+.32);
  }
 }
 return {setActive(value){active=value;sync()},update,get context(){return ctx},get output(){return master},get voice(){return prop},get impact(){return hit}};
}
