const assert=require('node:assert/strict');

module.exports=async ev=>{
 const report=await ev(`(async()=>{
  const raf=()=>new Promise(requestAnimationFrame);
  const select=(id,value)=>{
   $(id).value=value;
   if($(id).value!==value)throw Error('Missing '+id+' '+value);
   $(id).dispatchEvent(new Event('change'));
  };
  select('place','lake');select('model','aqua');select('mode','angle');
  select('weather','clear');select('wind','1');
  const water=sim.afloat&&sim.ground&&G.lake.depthAt(sim.x,sim.z)>1;
  const wind=!$('outside').hidden&&!$('wind-hud').hidden&&G.windInfo(sim).speed>0;
  const gl=canvas.getContext('webgl'),frames=[];
  for(const quality of ['low','medium','high','ultra']){
   select('quality',quality);await raf();await raf();
   const pictures=new Set();
   for(let i=0;i<3;i++){
    render(sim,view,0);
    const picture=canvas.toDataURL('image/jpeg',.85);
    if(picture.length<8000||gl.getError())throw Error('Empty lake frame '+quality+' '+view);
    pictures.add(picture);
    frames.push([quality,view,canvas.width,canvas.height,gl.getUniform(gl.getParameter(gl.CURRENT_PROGRAM),gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),'reflectionEnabled'))]);
    $('camera').click();
   }
   if(pictures.size!==3)throw Error('Camera views identical '+quality);
  }
  const send=(type,code)=>canvas.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  $('start').click();send('keydown','KeyW');
  const times=[];let t=await raf(),up=false;
  while(running&&sim.elapsed<3.6&&times.length<520){
   if(!up&&sim.speed>7){send('keydown','ArrowUp');up=true}
   const now=await raf();times.push(now-t);t=now;
  }
  send('keyup','KeyW');send('keyup','ArrowUp');
  const flight=running&&!sim.ground&&!sim.afloat&&!sim.crashed&&sim.y>1&&sim.z> -80;
  if(running)$('pause').click();
  const pos=[sim.x,sim.y,sim.z,sim.elapsed];
  $('reset').click();
  const reset=sim.afloat&&!sim.crashed&&!sim.elapsed;
  select('model','breeze');
  const dry=sim.ground&&!G.lake.waterAt(sim.x,sim.z)&&!sim.afloat;
  // Recheck the dry strip, including the shallow LOS angle that exposed z-fighting.
  const dryFrames=[];
  for(const quality of ['low','medium','high','ultra']){
   select('quality',quality);await raf();
   for(const camera of ['chase','fpv','los']){
    render(sim,camera,0);
    if(gl.getError()||canvas.toDataURL('image/jpeg',.85).length<8000)throw Error('Dry strip '+quality+' '+camera);
    dryFrames.push(quality+' '+camera);
   }
  }
  times.sort((a,b)=>a-b);
  const q=p=>times[Math.ceil(p*times.length)-1];
  return {water,wind,flight,pos,reset,dry,frames,dryFrames,error:gl.getError(),rafMs:{n:times.length,median:q(.5),p95:q(.95)}};
 })()`);
 assert.ok(report.water&&report.wind&&report.flight&&report.reset&&report.dry&&!report.error,JSON.stringify(report));
 assert.equal(report.frames.length,12);
 assert.equal(report.dryFrames.length,12);
 for(const [quality,view,w,h,reflection] of report.frames){
  assert.ok(w>0&&h>0);
  assert.equal(reflection,Number(['high','ultra'].includes(quality)),quality+' '+view);
 }
 console.log('PASS lake: dry strip, wind, three views × four presets, reflections, keyboard water takeoff, reset. Ultra rAF ms',report.rafMs);
};
