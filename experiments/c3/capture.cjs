const fs=require('node:fs'),assert=require('node:assert/strict');
async function capture(expected){
 const gl=canvas.getContext('webgl'),pixel=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 const set=(key,v)=>{$(key).value=v;$(key).dispatchEvent(new Event('change'))};
 const wait=()=>new Promise(requestAnimationFrame);
 const report={first:window.c3First,frames:{}};
 set('weather','clear');set('wind','0');set('place','field');set('model','breeze');
 for(const q of ['low','medium']){
  set('quality',q);await wait();await wait();sync();
  if(canvas.dataset.tiles||window.c3Tiles)throw Error('eager loading');
 }
 const start=performance.now();set('quality','high');await wait();await wait();sync();
 report.high=performance.now()-start;
 while(canvas.dataset.tiles==='loading'&&performance.now()-start<4500)await wait();
 if((canvas.dataset.tiles||'base')!==expected)throw Error('state '+canvas.dataset.tiles);
 await wait();sync();report.ready=performance.now()-start;
 report.dataset={...canvas.dataset};
 if(expected==='ready'){
  report.edges=[];
  for(const src of window.c3Tiles){
   const im=new Image();im.src=src;await im.decode();
   const t=document.createElement('canvas');t.width=t.height=512;
   const ctx=t.getContext('2d');ctx.drawImage(im,0,0);
   const data=ctx.getImageData(0,0,512,512).data;
   for(const axis of [0,1]){
    const at=(x,y,k)=>data[4*(axis?512*x+y:512*y+x)+k];
    const diffs=[];
    for(let x=0;x<512;x++){
     let sum=0;
     for(let y=0;y<512;y++)for(let k=0;k<3;k++)sum+=Math.abs(at(x,y,k)-at((x+1)%512,y,k));
     diffs.push(sum/1536);
    }
    const edge=diffs.pop();report.edges.push({edge,mean:diffs.reduce((a,b)=>a+b)/511,p95:diffs.sort((a,b)=>a-b)[485]});
   }
  }
 }
 for(const [key,place,x,y,z,heading,pitch,bank,view] of [
  ['field','field',6,2.4,-81,.42,.015,-.17,'chase'],
  ['grass','field',14,.78,-85,.09,-.73,0,'fpv'],
  ['china','china',0,8,-60,0,0,0,'chase'],
  ['cliff','china',-2,11,-9,-1.55,0,0,'fpv']]){
  set('place',place);set('model',place==='china'?'dart':'breeze');await wait();
  const pose={...sim,x,y,z,heading,pitch,bank,ground:false,elapsed:1.2};
  render(pose,view,0);sync();
  report.frames[key]=canvas.toDataURL('image/jpeg',.94).split(',')[1];
 }
 report.error=gl.getError();return report;
}
module.exports=async(ev,out,state)=>{
 const {frames,...report}=await ev('('+capture+')('+JSON.stringify(state)+')');
 assert.equal(report.error,0);assert.ok(report.first);
 for(const [key,image] of Object.entries(frames))fs.writeFileSync(out+'-'+key+'.jpg',Buffer.from(image,'base64'));
 console.log(report);fs.writeFileSync(out+'.json',JSON.stringify(report,null,2));
};
