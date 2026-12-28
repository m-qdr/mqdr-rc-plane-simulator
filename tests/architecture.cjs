// Repeatable game and detail views, with the same lighting and aircraft pose.
const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async(ev,dir)=>{
 const views=[
  ['city','city','ruby',-3,6,-85,.34,.04,.16],
  ['front','city','ruby',20,10,-53,1.17,.08,0,'fpv'],
  ['roof','city','ruby',19,44,-64,.92,-.54,0,'fpv'],
  ['street','city','ruby',5,1.3,-66,.29,-.24,0,'fpv'],
  ['small','small','moth',0,1.4,-10,.18,.045,.13],
  ['court','small','moth',3,2,-6,1.04,.02,0,'fpv'],
  ['hall','hall','glider',0,6,-43,.22,0,.13],
  ['bay','hall','glider',22,6,-37,.93,.21,0,'fpv']
 ];
 for(const [id,place,model,x,y,z,heading,pitch,bank,view='chase'] of views){
  const result=await ev(`(async()=>{
   for(const [key,v] of Object.entries(${JSON.stringify({weather:'clear',wind:'0',quality:'high',model,place})})){
    $(key).value=v;$(key).dispatchEvent(new Event('change'));
   }
   await new Promise(requestAnimationFrame);
   const pose={...sim,...${JSON.stringify({x,y,z,heading,pitch,bank,ground:false,elapsed:1.2})}};
   const draw=()=>{render(pose,'${view}',0);return canvas.toDataURL('image/jpeg',.93)};
   const frame=draw();await new Promise(requestAnimationFrame);
   return {frame,stable:frame===draw(),error:canvas.getContext('webgl').getError()};
  })()`);
  assert.equal(result.error,0);assert.ok(result.stable,id);
  fs.writeFileSync(dir+'-'+id+'.jpg',Buffer.from(result.frame.split(',')[1],'base64'));
 }
};
