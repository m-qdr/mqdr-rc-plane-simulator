const assert=require('node:assert/strict');
module.exports=async ev=>{
 const result=await ev(`(async()=>{
  const select=(key,value)=>{$(key).value=value;$(key).dispatchEvent(new Event('change'))};
  select('place','field');select('weather','rain');pause();
  effects.setActive(true);
  $('mute').click();
  effects.update({...sim,storm:{rumble:1}},false,view);
  const muted=effects.output.gain.value===0&&$('mute').getAttribute('aria-pressed')==='true';
  effects.setActive(false);
  const gl=canvas.getContext('webgl'),debug=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
  const storm=sim.storm,eye=[0,12,0],wind={x:5,z:-3};
  const frame=()=>{render(sim,view);return canvas.toDataURL('image/jpeg',.65)};
  const before=frame();
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const paused=before===frame();
  sim.elapsed+=.04;
  const moved=before!==frame();
  let seed=31;
  const sample=createStorm(0,()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  sample.update(.02,wind);
  const a=sample.lines(eye,6000).slice();
  sample.update(.021,wind);
  const b=sample.lines(eye,6000);
  const lengths=new Set(),angles=new Set(),speeds=new Set();
  for(let i=0;i<Math.min(a.length,b.length);i+=12){
   const speed=(a[i+1]-b[i+1])*1000;
   if(speed<5.99||speed>14.01||b[i]<=a[i]||b[i+2]>=a[i+2])break;
   lengths.add(Math.round((a[i+7]-a[i+1])*100));
   angles.add(Math.round((a[i]-a[i+6])/(a[i+7]-a[i+1])*100));
   speeds.add(Math.round(speed*10));
  }
  const strikes=[],delays=[];
  let peak=0,jump=0,rumble=0;
  for(let i=1;i<=1800;i++){
   const prev=storm.flash,old=storm.rumble;
   sim.elapsed+=.05;storm.update(sim.elapsed,wind);
   if(!prev&&storm.flash)strikes.push(sim.elapsed);
   if(!old&&storm.rumble)delays.push(sim.elapsed-strikes.at(-1));
   if(storm.flash>peak){peak=storm.flash;render(sim,view)}
   jump=Math.max(jump,Math.abs(storm.flash-prev));
   rumble=Math.max(rumble,storm.rumble);
  }
  const ctx=new OfflineAudioContext(1,48000,48000),engine=createEngine(ctx,ctx.destination);
  const state={...sim,throttle:0,speed:0,storm:{rumble}};
  engine.update(state,false,view,0);
  engine.update({...state,storm:null},false,view,.4);
  const pcm=(await ctx.startRendering()).getChannelData(0);
  const rms=i=>Math.sqrt(pcm.slice(i,i+9600).reduce((s,v)=>s+v*v,0)/9600);
  for(const sky of ['fog','cloud','clear']){
   select('weather',sky);render(sim,view);
   if(sim.storm)throw Error('storm persisted');
  }
  const heights=[1,6,12,24,48],profiles={};
  function sampleFog(camera,height,sky,row){
   sim.weather=sky;sim.y=height;sim.pitch=0;sim.bank=0;
   render(sim,camera,1);
   const pixels=new Uint8Array(64*4);
   gl.readPixels(Math.floor(canvas.width*.42),Math.floor(canvas.height*row),64,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   return pixels;
  }
  function delta(camera,height,row){
   const fog=sampleFog(camera,height,'fog',row),clear=sampleFog(camera,height,'clear',row);
   return fog.reduce((sum,n,i)=>sum+Math.abs(n-clear[i]),0)/fog.length;
  }
  for(const cam of ['fpv','chase','los'])profiles[cam]=heights.map(h=>delta(cam,h,.74));
  const below=delta('fpv',48,.16);
  return {muted,profiles,below,gpu,paused,moved,lengths:lengths.size,angles:angles.size,speeds:speeds.size,
   strikes,delays,peak,jump,loud:rms(4800),quiet:rms(36000),error:gl.getError()};
 })()`);
 console.log(result);
 const r=result;
 assert.ok(r.muted&&r.paused&&r.moved&&r.lengths>12&&r.angles>12&&r.speeds>20);
 assert.ok(r.strikes.length>=2&&r.strikes.every((t,i)=>!i||t-r.strikes[i-1]>=19));
 assert.ok(r.delays.length>=r.strikes.length-1&&r.delays.every(t=>t>=1.34&&t<=4.05));
 assert.ok(r.peak>.95&&r.jump<.35&&r.loud>.005&&r.quiet<.001);
 for(const camera of ['fpv','chase']){
  const d=r.profiles[camera];
  assert.ok(d[0]>d[1]&&d[1]>d[2]&&d[2]>d[3]&&d[4]<1);
 }
 assert.ok(r.below>2&&r.profiles.los[4]>1);
 assert.equal(r.error,0);
};
