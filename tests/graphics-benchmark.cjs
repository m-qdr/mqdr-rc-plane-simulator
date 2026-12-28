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
  const pair=process.env.RC_PAIR && require('./material-pair.cjs');
  const flightTest=!!pair||process.env.RC_FLIGHT==='1';
  const entry=pair?pair.fixture(root):process.env.RC_ENTRY;
  if(process.env.RC_TILES)await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
   addEventListener('load',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const gl=canvas.getContext('webgl');
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    window.c3First=performance.now();
   })))`});
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:pathToFileURL(path.resolve(entry||path.join(__dirname,'..','index.html'))).href});
  for(let i=0;i<40;i++){if(await ev('document.readyState==="complete" && !!window.RCGame'))break;await wait(100)}
  assert.equal(await ev('typeof navigator.getGamepads'),'function');
  assert.equal(await ev('isSecureContext'),true);
  // Isolate from any real HID device the host exposes on first activation.
  await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});pollDevices();$('controller').value='';$('controller').dispatchEvent(new Event('change'))");
  const scenes=[['field','breeze',6,2.4,-81,.42,.015,-.17],['city','ruby',-3,6,-85,.34,.04,.16],['small','moth',0,1.4,-10,.18,.045,.13],['hall','glider',0,6,-43,.22,0,.13],['china','dart',0,8,-60,0,0,0]];
  const levels=(process.env.RC_BENCH_LEVELS||'low,medium,high,ultra').split(',');
  const renderer=await ev(`(()=>{const gl=canvas.getContext('webgl'),ext=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),browser:navigator.userAgent,dpr:devicePixelRatio}})()`);
  console.log(renderer);
  if(process.env.RC_WATER_VIEWS){await require('./water-views.cjs')(ev,process.env.RC_WATER_VIEWS);assert.deepEqual(errors,[]);return;}
  if(process.env.RC_ARCH){await require('./architecture.cjs')(ev,process.env.RC_ARCH);assert.deepEqual(errors,[]);return;}
  if(process.env.RC_TILES){
   await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
   await require('../experiments/c3/capture.cjs')(ev,process.env.RC_TILES,process.env.RC_STATE);
   assert.deepEqual(errors,[]);return;
  }
  if(process.env.RC_PROFILE){await require("./flight-profile.cjs")(ev,renderer);assert.deepEqual(errors,[]);return;}
  const activation=pair?await pair.measure(ev,entry):null;
  if(pair)console.log(activation);
  const rows=[];
  for(const variant of pair?['A','B']:['default']){
   if(pair)await ev(`$('quality').value='medium';$('quality').onchange();render(sim,view,0);
     window.dropAtlas();window.bakedBytes=${variant==='B'?'Uint8Array.fromBase64(window.mask64)':'null'};void 0`);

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
      const flight=[];
      if(${flightTest}){
       for(let repeat=0;repeat<3;repeat++){
        const plane=structuredClone(sim),stamps=[];
        plane.speed=10;plane.throttle=.72;
        for(let j=0;j<10;j++){
         stamps.push(await new Promise(requestAnimationFrame));
         G.step(plane,{throttle:.72,pitch:.12,roll:.08,yaw:0},1/60);
         render(plane,'chase',1/60);
        }
        if(plane.crashed||plane.z===sim.z||canvas.width!==width||canvas.height!==height)throw Error('flight invalid '+plane.place);
        flight.push(stamps.slice(1).map((t,i)=>t-stamps[i]));
       }
      }
      return {width,height,readback,raf,flight,error:gl.getError(),screenshot,playing:running,sound:!!effects.context};
    })()`);
    assert.equal(report.error,0);assert.equal(report.playing,false);assert.equal(report.sound,false);
    const {screenshot,...metrics}=report;
    const stats=a=>{const b=a.flat().sort((x,y)=>x-y);return {median:+((b[(b.length-1)>>1]+b[b.length>>1])/2).toFixed(2),p95:+b[Math.ceil(b.length*.95)-1].toFixed(2)}};
    const row={place,quality,variant,flightStats:flightTest?stats(metrics.flight):null,...metrics,readbackStats:stats(metrics.readback),rafStats:stats(metrics.raf)};
    rows.push(row);console.log(place,quality,`${row.width}x${row.height}`,row.readbackStats,row.rafStats);
    if(pair&&variant==='B'){
     const a=rows.find(r=>r.place===place&&r.quality===quality);
     assert.deepEqual([a.width,a.height],[row.width,row.height]);
     assert.ok(fs.readFileSync(path.join(process.env.RC_BENCH_OUT,`${quality}-${place}.jpg`)).equals(Buffer.from(screenshot,'base64')),quality+' '+place+' JPEG mismatch');
    }else if(process.env.RC_BENCH_OUT){fs.mkdirSync(process.env.RC_BENCH_OUT,{recursive:true});fs.writeFileSync(path.join(process.env.RC_BENCH_OUT,`${quality}-${place}.jpg`),Buffer.from(screenshot,'base64'))}
   }
  }
  }
  assert.deepEqual(errors,[]);
  if(process.env.RC_BENCH_OUT)fs.writeFileSync(path.join(process.env.RC_BENCH_OUT,'metrics.json'),JSON.stringify({renderer,activation,date:new Date().toISOString(),rows},null,2));
 }finally{
  ws?.close();
  if(child.exitCode===null&&child.signalCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited}
  fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:150});
 }
})().catch(e=>{console.error(e);process.exitCode=1;child.kill()});
