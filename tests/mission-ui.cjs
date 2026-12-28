const assert=require('node:assert/strict');
module.exports=async(ev,cdp,wait)=>{
 async function shot(name){
  if(!process.env.RC_MISSION_SHOTS)return;
  const clip=await ev("(()=>{const {x,y,width,height}=canvas.getBoundingClientRect();return {x,y,width,height,scale:.6}})()");
  const {data}=await cdp('Page.captureScreenshot',{format:'jpeg',quality:90,clip});
  require('node:fs').writeFileSync(process.env.RC_MISSION_SHOTS+'-'+name+'.jpg',Buffer.from(data,'base64'));
 }
 const reload=async()=>{
  await cdp('Page.reload');await wait(500);
  for(let i=0;i<50;i++){if(await ev("!!window.RCGame&&document.readyState==='complete'"))return;await wait(100)}
  throw Error('mission reload');
 };
 await ev("localStorage.setItem(recordsKey,'{oops')");
 await reload();
 await ev("$('mode').value='acro';$('mode').dispatchEvent(new Event('change'));$('mission').value='lift';$('mission').dispatchEvent(new Event('change'))");
 assert.ok(await ev("!$('mode').disabled&&sim.mode==='acro'&&sim.mission.id==='lift'"));
 await ev("$('mode').value='angle';$('mode').dispatchEvent(new Event('change'))");
 assert.ok(await ev("sim.mode==='angle'&&sim.mission.id==='lift'"));
 await ev("$('mode').value='acro';$('mode').dispatchEvent(new Event('change'))");
 await ev("$('reset').click();$('start').click();$('pause').click()");
 assert.ok(await ev("sim.mode==='acro'&&!$('mode').disabled"));
 await ev("$('mission').value='lagoon';$('mission').dispatchEvent(new Event('change'))");
 assert.ok(await ev("sim.mode==='acro'&&sim.mission.id==='lagoon'"));
 await ev("$('exit-mission').click()");
 assert.ok(await ev("sim.mode==='acro'&&!sim.mission"));
 await reload();
 assert.ok(await ev("sim.mode==='acro'&&!sim.mission"));
 await ev("$('mode').value='angle';$('mode').dispatchEvent(new Event('change'));$('mission').value='lift';$('mission').dispatchEvent(new Event('change'));$('start').click()");
 const press=(type,code)=>cdp('Input.dispatchKeyEvent',{type,code,key:code==='KeyW'?'w':code});
 await press('keyDown','KeyW');await wait(400);
 await ev("$('pause').click()");
 const paused=await ev("sim.elapsed");await wait(160);assert.equal(await ev('sim.elapsed'),paused);
 await ev("$('start').click()");
 await press('keyDown','KeyW');await press('keyDown','ArrowUp');
 for(let i=0;i<140&&await ev('running&&sim.z< -70');i++)await wait(45);
 await press('keyUp','ArrowUp');await press('keyUp','KeyW');
 for(let i=0;i<110&&await ev('running');i++)await wait(45);
 await shot("score");
 const first=await ev("({status:sim.mission.status,score:sim.mission.score,x:sim.x,y:sim.y,z:sim.z,next:!$('next').hidden,shown:$('score').textContent})");
 assert.ok(first.status==='won'&&first.score>0&&first.next&&first.shown.includes(String(first.score)),JSON.stringify(first));
 await ev("$('start').click()");
 assert.ok(await ev("running&&sim.ground&&sim.mission.index===0&&!sim.mission.score"));
 // Re-enter the final approach with a slower time, using the normal frame loop.
 await ev("Object.assign(sim,{z:-45.1,y:6,ground:false,speed:10,elapsed:22})");
 await wait(220);
 assert.ok(await ev("sim.mission.status==='won'&&sim.mission.score<records.lift"));
 await ev("$('next').click()");
 assert.ok(await ev("sim.mission.id==='land'&&!sim.ground&&!running"));
 await ev("$('mission').value='lagoon';$('mission').dispatchEvent(new Event('change'));$('start').click()");
 await wait(170);await shot("lake");
 assert.ok(await ev("sim.afloat&&sim.model==='aqua'&&!sim.wind&&!$('mission-hud').hidden&&canvas.getContext('webgl').getError()===0"));
 await ev("$('pause').click();$('exit-mission').click()");
 assert.ok(await ev("!sim.mission&&!$('model').disabled&&$('mission-hud').hidden"));
 await reload();
 assert.equal(await ev("records.lift"),first.score);
 assert.ok(await ev("!running&&!sim.mission&&!sim.elapsed"));
 console.log('PASS mission UI, CDP keys, pause, win, retry, lower score, next, water, free, reload',first.score);
};
