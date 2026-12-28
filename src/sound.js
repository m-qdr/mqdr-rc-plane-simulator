'use strict';
// All effects are generated locally using only Web Audio.
function createEffects(volume,mute,readout,preferences,onChange){
 let muted=preferences.muted,active=false,ctx,master,engine;
 volume.value=preferences.level;
 function build(){
  ctx=new AudioContext();
  master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
  engine=createEngine(ctx,master);
 }
 function sync(){
  const level=Number(volume.value);
  mute.textContent=muted?'Включить звук':'Выключить звук';
  mute.setAttribute('aria-pressed',String(muted));
  readout.textContent=level+'%';
  if(!active||muted||!level){
   if(ctx){
    for(const node of [master,...engine.channels]){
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
  onChange();
 }
 mute.onclick=()=>{muted=!muted;save()};
 volume.oninput=save;
 sync();

 function update(s,impact,view){
  if(ctx&&active&&!muted&&Number(volume.value))engine.update(s,impact,view,ctx.currentTime);
 }
 return {reset(){volume.value=volume.defaultValue;muted=false;sync()},setActive(value){active=value;sync()},update,get context(){return ctx},get output(){return master},get impact(){return engine.hit},get floor(){return engine.floor}};
}

// Relative colour, pitch and pulse shape for five fictional electric models.
const timbres={
 ruby:{top:143,decay:.78,imbalance:.18,whine:8.5},
 aqua:{top:110,decay:.58,imbalance:.17,whine:6.7},
 glider:{top:83,decay:.56,imbalance:.13,whine:7.9},
 moth:{top:163,decay:.73,imbalance:.12,whine:9.2},
 breeze:{top:119,decay:.61,imbalance:.22,whine:7.3},
 dart:{top:96,decay:.82,imbalance:.29,whine:11.1}
};
function createEngine(ctx,output){
 const channels=[];
 function channel(destination=output,level=0){
  const node=ctx.createGain();node.gain.value=level;node.connect(destination);
  if(destination===output)channels.push(node);
  return node;
 }
 function oscillator(destination,hz){
  const node=ctx.createOscillator();node.frequency.value=hz;
  node.connect(destination);node.start();return node;
 }
 const motor=channel(),wind=channel(),hit=channel(),floor=channel();
 // A short hollow knock plus the sharper crack of the initial contact.
 const knock=oscillator(channel(floor,.54),126);

 const prop=oscillator(motor,22);
 const electric=oscillator(channel(motor,.064),200);
 // Slightly irregular speed and changing load break up a sustained pitch.
 const flutter=oscillator(channel(prop.detune,8),5.7);
 oscillator(channel(electric.detune,11),8.3);
 const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
 const samples=buffer.getChannelData(0);
 for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
 function noise(gain,type,hz){
  const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
  src.buffer=buffer;src.loop=true;filter.type=type;filter.frequency.value=hz;
  src.connect(filter).connect(gain);src.start();return filter;
 }
 const thunder=channel();
 const roll=noise(thunder,'lowpass',115);
 const tap=noise(channel(floor,.72),'bandpass',1550);
 const air=noise(wind,'bandpass',450),thump=noise(hit,'lowpass',700);
 // The blade waveform gates a narrow band of turbulent air on each pass.
 const sweep=channel(motor,.17);
 prop.connect(channel(sweep.gain,.43));
 noise(sweep,'bandpass',1650);
 noise(channel(prop.detune,105),'lowpass',54);
 let selected,rolling=false;
 function update(s,impact,view,t){
  const rumble=s.storm?.rumble||0;
  if(rumble||rolling){
   rolling=rumble>0;
   thunder.gain.setTargetAtTime(rumble*.95,t,.035);
   roll.frequency.setTargetAtTime(82+170*rumble,t,.05);
  }
  const voice=timbres[s.model];
  if(selected!==voice){
   selected=voice;
   // Even harmonics form two pulses. Odd terms distinguish the two blades.
   const real=new Float32Array(33),imag=new Float32Array(33);
   for(let n=1;n<real.length;n++){
    const amp=voice.decay**(n/2)*(n%2?voice.imbalance:1);
    real[n]=amp*Math.cos(.014*n*n);imag[n]=amp*Math.sin(.014*n*n);
   }
   prop.setPeriodicWave(ctx.createPeriodicWave(real,imag));
  }
  const gas=s.crashed?0:s.throttle,speed=Math.min(1,s.speed/30);
  let distanceGain=1;
  if(view==='los'){
   const [x,y,z]=RCGame.observerEye(s.place);
   const d=Math.hypot(s.x-x,s.y-y,s.z-z);
   distanceGain=1/Math.sqrt(1+(d/13)**2);
  }
  const hz=14+(voice.top-14)*gas**.78+speed*3;
  prop.frequency.setTargetAtTime(hz,t,.055);
  electric.frequency.setTargetAtTime(hz*voice.whine,t,.061);
  flutter.frequency.setTargetAtTime(3+gas*5,t,.08);
  motor.gain.setTargetAtTime(.32*gas**.85*distanceGain,t,.04);
  air.frequency.setTargetAtTime(310+540*speed,t,.08);
  wind.gain.setTargetAtTime(.019*speed*(.12+.88*gas)*distanceGain,t,.06);
  if(s.floorHit>.35){
   const strength=Math.min(1,s.floorHit/7);
   knock.frequency.setValueAtTime(185,t);
   knock.frequency.exponentialRampToValueAtTime(77,t+.085);
   tap.frequency.setValueAtTime(2100,t);
   tap.frequency.exponentialRampToValueAtTime(420,t+.065);
   floor.gain.cancelScheduledValues(t);
   floor.gain.setValueAtTime(.035+.51*strength,t);
   floor.gain.exponentialRampToValueAtTime(.0001,t+.145);
   floor.gain.setValueAtTime(0,t+.15);
  }
  if(impact&&!s.floorHit){
   thump.frequency.setValueAtTime(1300,t);
   thump.frequency.exponentialRampToValueAtTime(170,t+.18);
   hit.gain.cancelScheduledValues(t);
   hit.gain.setValueAtTime(.72,t);
   hit.gain.exponentialRampToValueAtTime(.0001,t+.32);
   hit.gain.setValueAtTime(0,t+.33);
  }
 }
 return {channels,hit,floor,update};
}
