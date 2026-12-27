const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=fs.mkdtempSync(path.join(__dirname,'rc-field-browser-'));
const chrome=process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
async function session(phase){
const child=spawn(chrome,[...process.env.RC_WINDOW?[]:['--headless=new'],'--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+root,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ws;
 try{
  let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(root,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{await wait(100)}}assert.ok(port,'Chrome started');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let id=0,pending=new Map(),errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text)});
  function cdp(method,params={}){return new Promise((resolve,reject)=>{let k=++id;pending.set(k,{resolve,reject});ws.send(JSON.stringify({id:k,method,params}))})}
  async function ev(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
  await cdp('Runtime.enable');await cdp('Page.enable');
  // Only stub device enumeration. All user input goes through Chrome.
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.padsForTest=[{id:'Mock USB',index:${phase?3:0},axes:[0,0,0,1]}];
    Object.defineProperty(navigator,'getGamepads',{value:()=>window.padsForTest});
  `});
  await cdp('Page.navigate',{url:pathToFileURL(path.join(__dirname,'index.html')).href});
  const el=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const read=(selector,prop='textContent')=>ev(el(selector)+'.'+prop);
  async function click(selector){
   const pt=await ev(`(()=>{const e=${el(selector)};e.scrollIntoView({block:'center',behavior:'instant'});
    const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
   for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,...pt,button:'left',clickCount:1});
  }
  async function press(code,down){
   const vk={ArrowUp:38,ArrowDown:40,KeyW:87,Enter:13,Home:36,End:35,Space:32,Tab:9,Escape:27}[code];
   await cdp('Input.dispatchKeyEvent',{type:down?'rawKeyDown':'keyUp',key:code==='KeyW'?'w':code,code,windowsVirtualKeyCode:vk});
  }
  async function tap(code){await press(code,true);await press(code,false)}
  const meter='[data-axis=pitch] .axis-text';
  async function until(expr){
   for(let i=0;i<140;i++){
    if(await ev(expr))return;
    await wait(100);
   }
   throw Error(expr+' '+await ev('document.activeElement.outerHTML.slice(0,80)'));
  }
  const angle='parseInt(document.querySelector("#pitch-angle").textContent)';
  const height='Number(document.querySelector("#height").textContent)';
  async function direction(code,sign){
   await press(code,true);
   await until(el(meter)+'.textContent==="'+sign*100+'%"');
   await until(angle+'*'+sign+'>=10');
   // Chase is mounted 0.18 rad below the aircraft's forward axis.
   // Verify the orientation submitted to WebGL independently of the HUD.
   const renderedPitch=await ev(`(()=>{
     const gl=document.querySelector('#scene').getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
     return Math.asin(gl.getUniform(p,gl.getUniformLocation(p,'forward'))[1])+.18;
   })()`);
   assert.ok(renderedPitch*sign>.12);
   console.log(await read('#mode','value'),code,await read(meter),await read('#pitch-angle'),await read('#height')+' m');
   await press(code,false);
   await until(el(meter)+'.textContent==="0%"');
  }
  async function start(inverted){
   await click('#start');
   await until('document.activeElement.id==="scene"');
   await press('KeyW',true);
   await until('Number(document.querySelector("#power").textContent)>=99');
   await press('KeyW',false);
   const up=inverted?'ArrowDown':'ArrowUp';
   await press(up,true);
   await until(height+'>=13');
   await press(up,false);
   await until('Math.abs('+angle+')<3');
  }
  async function acro(){
   for(let i=0;i<8&&await ev('document.activeElement.id!=="mode"');i++)await tap('Tab');
   await until('document.activeElement.id==="mode"');
   await cdp('Input.dispatchKeyEvent',{type:'char',text:'a',key:'a',code:'KeyA',windowsVirtualKeyCode:65});
   await until('document.querySelector("#mode").value==="acro"&&document.activeElement.id==="scene"');
  }
  async function select(selector,text){
   for(let i=0;i<48&&!await ev(el(selector)+'===document.activeElement');i++)await tap('Tab');
   assert.ok(await ev(el(selector)+'===document.activeElement'),selector);
   await cdp('Input.dispatchKeyEvent',{type:'char',text,key:text});
   await wait(120);
  }
  async function reload(){
   await cdp('Page.reload');await wait(600);
   await until('document.querySelector("#controller")?.options.length===2');
  }
  async function checkToggle(keyboard){
   const visible=await ev("Array.from(document.querySelectorAll('#keyboard-invert,[data-axis=pitch] input')).filter(e=>e.getClientRects().length).map(e=>e.id||'usb')");
   assert.deepEqual(visible,[keyboard?'keyboard-invert':'usb']);
  }
  async function restored(index){
   await checkToggle(false);
   assert.equal(await read('#controller','value'),index);
   assert.equal(await read('#model','value'),'ruby');
   assert.equal(await read('#mode','value'),'acro');
   assert.equal(await read('#place','value'),'small');
   assert.match(await read('#camera'),/LOS/);
   assert.equal(await read('#keyboard-invert','checked'),true);
   assert.equal(await read('[data-axis=roll] select','value'),'4');
   assert.equal(await read('[data-axis=roll] input','checked'),true);
   assert.equal(await read('[data-axis=pitch] input','checked'),false);
   assert.ok(await ev("!document.fullscreenElement&&!document.body.classList.contains('expanded')"));
   assert.equal(await read('#volume','value'),'100');
   assert.equal(await read('#mute','getAttribute("aria-pressed")'),'true');
   assert.ok(await ev("!running&&!effects.context&&sim.battery===100&&sim.speed===0&&sim.throttle===0&&!document.querySelector('#overlay').hidden"));
  }
  await until('document.querySelector("#controller")?.options.length===2');
  if(phase){
   await restored('3');
   await ev("window.padsForTest=[{id:'Other',index:3,axes:[]}]");
   await until('document.querySelector("#controller").value===""');
   await ev("window.padsForTest=[0,1].map(index=>({id:'Mock USB',index,axes:[]}))");
   await until('document.querySelector("#controller").options.length===3');
   assert.equal(await read('#controller','value'),'');
   await click('#clear-settings');
   assert.equal(await read('#keyboard-invert','checked'),false);
   assert.equal(await read('#volume','value'),'35');
   assert.equal(await read('#controller','value'),'');
   await ev(`localStorage.setItem('rcfield-keyboard-invert','true');
    localStorage.setItem('rcfield-sound-v1',JSON.stringify({level:24,muted:true}));
    localStorage.setItem('rcfield-axes-v1',JSON.stringify({roll:{axis:5,invert:true}}))`);
   await reload();
   assert.equal(await read('#keyboard-invert','checked'),true);
   assert.equal(await read('#volume','value'),'24');
   assert.equal(await read('[data-axis=roll] select','value'),'5');
   await ev(`localStorage.setItem('rcfield-preferences-v1',JSON.stringify({model:'gone',place:5,mode:'unknown',view:'constructor',axes:{pitch:{axis:64,invert:'no'}},level:-1,muted:1,invert:'true'}))`);
   await reload();
   assert.ok(await ev("sim.model==='breeze'&&sim.place==='field'&&sim.mode==='angle'&&view==='chase'&&input.pitch.axis===1&&input.pitch.invert===true&&!invertKeys.checked"));
   assert.equal(await read('#volume','value'),'35');
   await click('#clear-settings');
   await ev("localStorage.setItem('rcfield-preferences-v1','broken')");
   await reload();assert.equal(await read('#model','value'),'breeze');
   await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})"});
   await reload();await click('#keyboard-invert');await click('#start');
   assert.ok(await ev('running&&invertKeys.checked'));
   assert.deepEqual(errors,[]);
   console.log('PASS: new Chrome session, changed USB index, replacement, ambiguity, reset, migration, invalid and blocked storage');
   return;
  }
  assert.equal(await read('#controller','value'),'');
  await select('#controller','m');
  await until('document.querySelector("#controller")?.value==="0"');
  await checkToggle(false);await click('#use-keys');await checkToggle(true);
  assert.equal(await read('#controller','value'),'');
  if(process.env.RC_WINDOW){await cdp('Page.bringToFront');await wait(1000)}
  const dimensions="document.querySelector('#scene').width+'x'+document.querySelector('#scene').height";
  const original=await ev(dimensions);
  await ev(`window.fsLog=[];document.addEventListener('fullscreenchange',()=>fsLog.push(!!document.fullscreenElement))`);
  await click('#start');
  await click('#expand');
  await wait(1600);
  console.log(await ev("[fsLog,document.fullscreenEnabled,document.fullscreenElement?.className,document.querySelector('.view').className,document.querySelector('#expand').textContent,innerWidth,innerHeight]"));
  assert.ok(await ev("document.body.classList.contains('expanded')"));
  await until(dimensions+'!=='+JSON.stringify(original));
  assert.ok(await ev('running&&effects.context.state==="running"'));
  await click('#scene-camera');assert.match(await read('#scene-camera'),/FPV/);
  await click('#scene-camera');await click('#scene-camera');
  await tap('Escape');
  await until('!document.fullscreenElement&&document.activeElement.id==="scene"');
  await until(dimensions+'==='+JSON.stringify(original));
  await press('ArrowUp',true);await until(el(meter)+'.textContent==="100%"');await press('ArrowUp',false);
  if(process.env.RC_WINDOW)await wait(1800);
  await click('#expand');await until("document.body.classList.contains('expanded')");
  await click('#expand');await until("!document.body.classList.contains('expanded')");
  if(process.env.RC_WINDOW){
   await wait(2200);await click('#expand');await until('!!document.fullscreenElement');
   await wait(900);await ev('document.exitFullscreen()');
   await until("!document.body.classList.contains('expanded')&&document.activeElement.id==='scene'");
  }
  await click('#reset');
  console.log('PASS: camera, Escape, button exit, focus, dimensions. Native fullscreen transitions:',await ev('fsLog'));
  if(process.env.RC_WINDOW){assert.ok(await ev('fsLog.includes(true)&&fsLog.includes(false)'));return}
  await start(false);
  await direction('ArrowUp',1);await direction('ArrowDown',-1);
  await click('#keyboard-invert');
  await direction('ArrowDown',1);await direction('ArrowUp',-1);
  assert.equal(await ev('document.activeElement.id'),'scene');
  await click('#keyboard-invert');
  await direction('ArrowUp',1);
  await until('Math.abs('+angle+')<3');
  await acro();
  await direction('ArrowDown',-1);await direction('ArrowUp',1);
  await click('#keyboard-invert');
  await direction('ArrowUp',-1);await direction('ArrowDown',1);
  await click('#reset');
  assert.equal(await read('#keyboard-invert','checked'),true);
  await cdp('Page.reload');await wait(750);
  await until('document.querySelector("#controller")?.options.length===2');
  assert.equal(await read('#controller','value'),'');
  assert.equal(await read('#keyboard-invert','checked'),true);
  assert.equal(await read('#mode','value'),'acro');
  await select('#mode','a');
  await until('document.querySelector("#mode").value==="angle"');
  await start(true);
  await direction('ArrowDown',1);await direction('ArrowUp',-1);
  await until('Math.abs('+angle+')<3');await acro();
  await direction('ArrowDown',1);await direction('ArrowUp',-1);
  await click('#reset');
  await click('#start');
  for(let i=0;i<8&&await ev('document.activeElement.id!=="model"');i++)await tap('Tab');
  await until('document.activeElement.id==="model"');
  await cdp('Input.dispatchKeyEvent',{type:'char',text:'р',key:'р',code:'KeyH',windowsVirtualKeyCode:72});
  await until('document.querySelector("#model").value==="ruby"');
  assert.ok((await read('.start h2')).includes('Рубин'));
  await click('#start');
  for(const name of ['Chase','FPV','LOS','Chase']){
   await until(el('#camera')+'.textContent.includes("'+name+'")');
   await wait(220);
   const pixels=await cdp('Page.captureScreenshot',{format:'png'});
   assert.ok(pixels.data.length>5000);
   if(name==='Chase'&&await read('#mode','value')==='acro'){
    await press('KeyW',true);await until('Number(document.querySelector("#power").textContent)>=99');await press('KeyW',false);
    await until('Number(document.querySelector("#speed").textContent)>=23');
    await press('ArrowDown',true);await until(angle+'>=12');await press('ArrowDown',false);
    await until(height+'>=1');
   }
   if(name==='LOS'){await click('#camera');break}
   await click('#camera');
  }
  await click('#reset');
  console.log('PASS: Ruby selection, keyboard takeoff and Chase/FPV/LOS');
  assert.deepEqual(errors,[]);
  console.log('PASS: Chrome mouse and keys, pitch meter and attitude, ANGLE, ACRO, reset, reload');
  await select('#place','м');console.log('place',await read('#place','value'));
  await click('#camera');await click('#camera');
  await click('#volume');await tap('End');await click('#mute');
  await select('#controller','m');
  await select('[data-axis=roll] select','a');
  for(const text of 'xis 4')await cdp('Input.dispatchKeyEvent',{type:'char',text,key:text});
  console.log('axis chosen',await read('[data-axis=roll] select','value'));
  await click('[data-axis=roll] input');
  await click('[data-axis=pitch] input');
  assert.equal(await read('#keyboard-invert','checked'),true);
  await click('#start');await wait(300);
  await reload();await restored('0');
  assert.deepEqual(errors,[]);
  console.log('PASS: UI settings and reload');
 }finally{
  if(ws?.readyState===1)ws.send(JSON.stringify({id:999999,method:'Browser.close'}));
  for(let i=0;i<60&&child.exitCode===null;i++)await wait(80);
  ws?.close();if(child.exitCode===null)child.kill();
 }
}
(async()=>{
 try{
  await session(0);
  fs.rmSync(path.join(root,'DevToolsActivePort'),{force:true});
  if(!process.env.RC_WINDOW)await session(1);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
