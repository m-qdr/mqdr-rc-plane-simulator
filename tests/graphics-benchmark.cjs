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
  let id=0,pending=new Map(),errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)});
  function cdp(method,params={}){return new Promise((resolve,reject)=>{let k=++id;pending.set(k,{resolve,reject});ws.send(JSON.stringify({id:k,method,params}))})}
  async function ev(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:pathToFileURL(path.resolve(process.env.RC_ENTRY||path.join(__dirname,'..','index.html'))).href});
  for(let i=0;i<40;i++){if(await ev('document.readyState==="complete" && !!window.RCGame'))break;await wait(100)}
  assert.equal(await ev('typeof navigator.getGamepads'),'function');
  assert.equal(await ev('isSecureContext'),true);
  // Isolate from any real HID device the host exposes on first activation.
  await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});pollDevices();$('controller').value='';$('controller').dispatchEvent(new Event('change'))");
  const scenes=[['field','breeze',6,2.4,-81,.42,.015,-.17],['city','ruby',-3,6,-85,.34,.04,.16],['small','moth',0,1.4,-10,.18,.045,.13],['hall','glider',0,6,-43,.22,0,.13],['china','dart',0,8,-60,0,0,0]];
  const levels=(process.env.RC_BENCH_LEVELS||'low,medium,high,ultra').split(',');
  const renderer=await ev(`(()=>{const gl=canvas.getContext('webgl'),ext=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),browser:navigator.userAgent,dpr:devicePixelRatio}})()`);
  console.log(renderer);
  const rows=[];
  for(const quality of levels){
   assert.ok(['low','medium','high','ultra'].includes(quality));
   for(const scene of scenes){
    const [place,model,x,y,z,heading,pitch,bank]=scene;
    const report=await ev(`(async()=>{
      $('weather').value='clear';$('wind').value='0';$('shadows').checked=true;
      $('quality').value='${quality}';$('quality').dispatchEvent(new Event('change'));
      $('model').value='${model}';$('place').value='${place}';$('place').dispatchEvent(new Event('change'));
      $('overlay').hidden=true;Object.assign(sim,${JSON.stringify({x,y,z,heading,pitch,bank,ground:false,elapsed:1.2})});
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      // Independent, paused scene: no physics/audio/adaptive scaling or competing render.
      const sample={...sim},gl=canvas.getContext('webgl'),pixel=new Uint8Array(4);
      const width=canvas.width,height=canvas.height;
      const run=()=>{render(sample,'chase',0);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)};
      for(let j=0;j<4;j++)run();
      const screenshot=canvas.toDataURL('image/jpeg',.91).split(',')[1],readback=[],raf=[];
      for(let repeat=0;repeat<3;repeat++){
       const samples=[];
       for(let j=0;j<8;j++){sample.z=${z}+j*.025;sample.elapsed=1.2+j*.025;const start=performance.now();run();samples.push(performance.now()-start)}
       readback.push(samples);
       const stamps=[];
       for(let j=0;j<10;j++){stamps.push(await new Promise(requestAnimationFrame));sample.z=${z}+j*.025;sample.elapsed=1.2+j*.025;render(sample,'chase',0)}
       raf.push(stamps.slice(1).map((t,i)=>t-stamps[i]));
      }
      return {width,height,readback,raf,error:gl.getError(),screenshot,playing:running,sound:!!effects.context};
    })()`);
    assert.equal(report.error,0);assert.equal(report.playing,false);assert.equal(report.sound,false);
    const {screenshot,...metrics}=report;
    const stats=a=>{const b=a.flat().sort((x,y)=>x-y);return {median:+((b[(b.length-1)>>1]+b[b.length>>1])/2).toFixed(2),p95:+b[Math.ceil(b.length*.95)-1].toFixed(2)}};
    const row={place,quality,...metrics,readbackStats:stats(metrics.readback),rafStats:stats(metrics.raf)};
    rows.push(row);console.log(place,quality,`${row.width}x${row.height}`,row.readbackStats,row.rafStats);
    if(process.env.RC_BENCH_OUT){fs.mkdirSync(process.env.RC_BENCH_OUT,{recursive:true});fs.writeFileSync(path.join(process.env.RC_BENCH_OUT,`${quality}-${place}.jpg`),Buffer.from(screenshot,'base64'))}
   }
  }
  assert.deepEqual(errors,[]);
  if(process.env.RC_BENCH_OUT)fs.writeFileSync(path.join(process.env.RC_BENCH_OUT,'metrics.json'),JSON.stringify({renderer,date:new Date().toISOString(),rows},null,2));
 }finally{
  ws?.close();
  if(child.exitCode===null&&child.signalCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited}
  fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:150});
 }
})().catch(e=>{console.error(e);process.exitCode=1;child.kill()});
