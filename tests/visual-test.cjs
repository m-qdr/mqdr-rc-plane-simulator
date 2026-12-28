const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=fs.mkdtempSync(path.join(__dirname,'rc-field-browser-'));
const chrome=process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const child=spawn(chrome,['--headless=new',...(process.env.RC_TEST_AUDIO==='1'?[]:['--mute-audio']),...(process.env.RC_TEST_GPU==='auto'?[]:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+root,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ws;
(async()=>{
 try{
  let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(root,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{await wait(100)}}assert.ok(port,'Chrome started');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let id=0,pending=new Map(),errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text)});
  function cdp(method,params={}){return new Promise((resolve,reject)=>{let k=++id;pending.set(k,{resolve,reject});ws.send(JSON.stringify({id:k,method,params}))})}
  async function ev(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:pathToFileURL(path.resolve(process.env.RC_ENTRY||path.join(__dirname,'..','index.html'))).href});
  for(let i=0;i<40;i++){if(await ev('document.readyState==="complete" && !!window.RCGame'))break;await wait(100)}
  assert.equal(await ev('typeof navigator.getGamepads'),'function');
  assert.equal(await ev('isSecureContext'),true);
  // Isolate from any real HID device the host exposes on first activation.
  await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});pollDevices();$('controller').value='';$('controller').dispatchEvent(new Event('change'))");
  assert.ok(await ev('!effects.context'));

  const tag='after';
  for(const [place,model,x,y,z,h,p,b] of [
   ['field','glider',1,6,-83,-.18,.12,-.29],
   ['city','dart',0,5,-86,.09,.04,.16],
   ['small','ruby',0,.95,-10,.28,.06,.18],
   ['hall','moth',1,3,-48,-.17,.02,-.32],
   ['runway','breeze',0,.124,-85,0,0,0]
  ]){
   await ev(`$('place').value='${place==='runway'?'field':place}';$('model').value='${model}';$('quality').value='high';$('quality').dispatchEvent(new Event('change'));$('place').dispatchEvent(new Event('change'));$('overlay').hidden=true;Object.assign(sim,{x:${x},y:${y},z:${z},heading:${h},pitch:${p},bank:${b},speed:12,ground:false});`);
   await wait(500);
   const clip=await ev("(()=>{const {x,y,width,height}=document.querySelector('.view').getBoundingClientRect();return {x,y,width,height,scale:.85}})()");
   const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:90,clip});
   fs.writeFileSync('comparisons/'+tag+'-'+place+'.jpg',Buffer.from(shot.data,'base64'));
   console.log(place,shot.data.length);
  }
  assert.deepEqual(errors,[]);
 }finally{ws?.close();child.kill();await wait(400);fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1;child.kill()});
