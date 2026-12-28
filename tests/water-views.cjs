const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async(ev,prefix)=>{
 const frames=await ev(`(async()=>{
  for(const [key,value] of Object.entries({quality:'ultra',model:'dart',place:'china',weather:'clear',wind:'0'})){
   $(key).value=value;$(key).dispatchEvent(new Event('change'));
  }
  await new Promise(requestAnimationFrame);
  const frames={},gl=canvas.getContext('webgl');
  function shot(id,s,view='chase'){
   render(s,view,0);frames[id]=canvas.toDataURL('image/jpeg',.93).split(',')[1];
   if(gl.getError())throw Error(id);
  }
  const base={...sim,x:-2,y:8,z:-60,ground:false,heading:0,elapsed:1.2};
  shot('river',{...base});
  shot('skim',{...base,y:.24,z:-45});
  shot('shore',{...base,x:2.35,y:1.7,z:-46,heading:1.47,pitch:-.53},'fpv');
  shot('falls',{...base,x:-10,y:3,z:-32,heading:-.55,pitch:-.14},'fpv');
  const s={...base,y:2,z:-45,vy:-12,speed:14,mode:'acro',pitch:-.5};
  for(let i=0;i<180&&!s.inWater;i++)G.step(s,{},1/60);
  if(!s.inWater)throw Error('no impact');
  for(let i=1;i<=170;i++){
   G.step(s,{},1/60);
   if([13,48,108,170].includes(i))shot('impact'+i,{...s});
  }
  return frames;
 })()`);
 assert.equal(Object.keys(frames).length,8);
 for(const [k,v] of Object.entries(frames))fs.writeFileSync(prefix+'-'+k+'.jpg',Buffer.from(v,'base64'));
};
