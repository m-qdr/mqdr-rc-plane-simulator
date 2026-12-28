// Invoked by graphics-benchmark through CDP. No hooks in production.
const fs=require('node:fs'),assert=require('node:assert/strict');
async function flight(scene,count,probe){
 const indoor=scene==='small'||scene==='hall',street=scene==='street';
 const field=scene==='field',city=scene==='roof',splash=scene==='splash';
 for(const [id,value] of Object.entries({weather:'clear',wind:'0',quality:'ultra',model:'dart',place:indoor?scene:street?'city':field?'field':city?'city':'china'})){
  $(id).value=value;$(id).dispatchEvent(new Event('change'));
 }
 $('overlay').hidden=true;
 const raf=()=>new Promise(requestAnimationFrame);
 await raf();await raf();
 const gl=canvas.getContext('webgl'),ext=gl.getExtension('EXT_disjoint_timer_query');
 if(canvas.dataset.tiles){
  for(let i=0;i<180&&canvas.dataset.tiles==='loading';i++)await raf();
  if(canvas.dataset.tiles!=='ready')throw Error('candidate unavailable');
 }
 const {width:w,height:h}=canvas,rect=canvas.getBoundingClientRect();
 const size={w,h,css:[rect.width,rect.height],scale:[w/rect.width,h/rect.height],dpr:devicePixelRatio};
 const z=splash?-45:-60,[l,r]=G.valley.riverBounds(z);
 const initial={...sim,x:indoor||street?0:field?11:city?42:splash?(l+r)/2:0,y:indoor?3:street?6:field?3:city?75:splash?2:8,z:scene==='small'?-10:scene==='hall'?-43:city||street?-72:z,ground:false,
  heading:0,speed:14,throttle:.72,pitch:splash?-.5:0,vy:splash?-12:0,mode:splash?'acro':'angle',elapsed:1.2};
 const pending=[],gpu=[],intervals=[],positions=[];
 let disjoint=false;
 function collect(){
  if(!ext)return;
  if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjoint=true;
  while(pending.length&&ext.getQueryObjectEXT(pending[0],ext.QUERY_RESULT_AVAILABLE_EXT)){
   const q=pending.shift();gpu.push(ext.getQueryObjectEXT(q,ext.QUERY_RESULT_EXT)/1e6);ext.deleteQueryEXT(q);
  }
 }
 const step=s=>G.step(s,{throttle:.72,pitch:splash?0:.12,roll:.035,yaw:0},1/60);
 const warm=structuredClone(initial);
 for(let i=0;i<10;i++){await raf();step(warm);render(warm,'chase',1/60)}
 const pixel=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 sync();
 for(let repeat=0;repeat<2;repeat++){
  const s=structuredClone(initial),times=[];
  let stamp=await raf();
  for(let i=0;i<count;i++){
   step(s);
   if(ext){const q=ext.createQueryEXT();pending.push(q);ext.beginQueryEXT(ext.TIME_ELAPSED_EXT,q)}
   render(s,'chase',1/60);
   if(ext)ext.endQueryEXT(ext.TIME_ELAPSED_EXT);
   const t=await raf();times.push(t-stamp);stamp=t;collect();
   if(canvas.width!==w||canvas.height!==h)throw Error('scale changed');
  }
  intervals.push(times);positions.push([s.x,s.y,s.z,s.inWater,s.crashed]);
  if(splash?!s.waterImpact:s.crashed)throw Error(scene+' unexpected trajectory '+JSON.stringify(positions));
  sync();
 }
 for(let i=0;pending.length&&i<30;i++){await raf();collect()}
 for(const q of pending)ext.deleteQueryEXT(q);
 const costs={},vertices={};
 if(probe){
  // Separate synchronized probes, never mixed into flight timings.
  const bind=gl.bindFramebuffer,draw=gl.drawArrays;
  let fbo=false,mode='full';
  gl.bindFramebuffer=function(target,obj){
   bind.call(gl,target,obj);fbo=!!obj;
   if(mode==='tiny'||(mode==='mirrorTiny'&&fbo)){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,1,1)}
   else gl.disable(gl.SCISSOR_TEST);
  };
  gl.drawArrays=function(type,start,n){
   const key=fbo?'mirror':'main';vertices[key]=(vertices[key]||0)+n;
   draw.call(gl,type,start,mode==='empty'?0:n);
  };
  try{
   const pose=structuredClone(initial);
   for(let i=0;i<25;i++)step(pose);
   for(let round=0;round<6;round++)for(mode of city?['full','tiny','empty']:['full','mirrorTiny','tiny','empty']){
    vertices.main=vertices.mirror=0;
    if(mode==='tiny'){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,1,1)}else gl.disable(gl.SCISSOR_TEST);
    const t=performance.now();render(pose,'chase',0);sync();
    if(round)(costs[mode]??=[]).push(performance.now()-t);
   }
  }finally{gl.disable(gl.SCISSOR_TEST);gl.bindFramebuffer=bind;gl.drawArrays=draw}
 }
 return {scene,tiles:canvas.dataset.tiles,size,intervals,positions,gpu:disjoint?[]:gpu,timer:!!ext,disjoint,costs,vertices,error:gl.getError()};
}
function stats(values){
 const a=values.flat().sort((x,y)=>x-y),p=q=>+a[Math.ceil(q*a.length)-1].toFixed(2);
 if(!a.length)return null;
 return {n:a.length,median:p(.5),p95:p(.95),p99:p(.99),max:p(1),over50:a.filter(x=>x>50).length,over500:a.filter(x=>x>500).length};
}
module.exports=async(ev,renderer)=>{
 const out=process.env.RC_PROFILE,rows=[];
 for(const scene of (process.env.RC_RIVER_PASS?['river','splash']:process.env.RC_ARCH_PASS?['street','roof','small','hall']:process.env.RC_FIELD_PASS?['field','river','splash','roof']:['river','splash','roof'])){
  const r=await ev('('+flight+')('+JSON.stringify(scene)+',72,'+(process.env.RC_PROBE==='1')+')');
  assert.equal(r.error,0);assert.deepEqual(...r.positions);
  r.rafStats=stats(r.intervals);r.gpuStats=stats(r.gpu);
  rows.push(r);console.log(scene,r.rafStats,r.gpuStats);
  fs.writeFileSync(out,JSON.stringify({renderer,rows},null,2));
 }
};
