const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=fs.mkdtempSync(path.join(__dirname,'rc-field-browser-'));
const chrome=process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const child=spawn(chrome,['--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+root,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ws;
(async()=>{
 try{
  let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(root,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{await wait(100)}}assert.ok(port,'Chrome started');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let id=0,pending=new Map(),errors=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text)});
  function cdp(method,params={}){return new Promise((resolve,reject)=>{let k=++id;pending.set(k,{resolve,reject});ws.send(JSON.stringify({id:k,method,params}))})}
  async function ev(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:pathToFileURL(path.join(__dirname,'index.html')).href});
  for(let i=0;i<40;i++){if(await ev('document.readyState==="complete" && !!window.RCGame'))break;await wait(100)}
  assert.equal(await ev('typeof navigator.getGamepads'),'function');
  assert.equal(await ev('isSecureContext'),true);
  const frames=new Set();
  for(const [place,model] of [['hall','moth'],['city','dart'],['field','breeze']]){
    await ev(`$('place').value="${place}";$('model').value="${model}";$('place').dispatchEvent(new Event('change'))`);
    assert.equal(await ev('sim.place+"/"+sim.model'),place+'/'+model);
    await ev("$('start').click()");
    await wait(350);
    const pixels=await ev(`(()=>{
      render(sim,false);
      const gl=canvas.getContext('webgl'),bytes=new Uint8Array(4),samples=[];
      for(let x=1;x<16;x++)for(let y=1;y<12;y++){
        gl.readPixels(canvas.width*x/16,canvas.height*y/12,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        samples.push(bytes.join(','));
      }
      return [gl.getError(),new Set(samples).size,samples.join('|')];
    })()`);
    assert.equal(pixels[0],0);assert.ok(pixels[1]>7,place+' scene has detail');
    frames.add(pixels[2]);
    await ev("$('reset').click()");
  }
  assert.equal(frames.size,3);
  console.log('PASS Chrome: three distinct WebGL scenes and aircraft selections');
  await ev('document.getElementById("start").click()');assert.equal(await ev('document.getElementById("overlay").hidden'),true);
  assert.equal(await ev('document.activeElement.id'),'scene');
  await ev('window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyW",bubbles:true}))');await wait(700);
  assert.ok(Number(await ev('document.getElementById("power").textContent'))>0);
  await ev('window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyW"}));document.getElementById("camera").click()');
  assert.match(await ev('document.getElementById("camera").textContent'),/FPV/);
  await ev('document.getElementById("reset").click()');assert.equal(await ev('document.getElementById("overlay").hidden'),false);
  await ev('window.mockPad={id:"Mock USB Joystick",index:0,axes:[.5,-.4,.2,-1]};Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[window.mockPad]})');await wait(250);
  assert.equal(await ev('document.getElementById("controller").value'),'0');
  assert.equal(await ev('document.getElementById("power").textContent'),'100');
  await ev('document.getElementById("start").click()');await wait(200);
  await ev('window.mockPad=null');await wait(200);assert.equal(await ev('document.getElementById("overlay").hidden'),false);
  assert.match(await ev('document.getElementById("game-state").textContent'),/отключилась/);
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await wait(200);
  assert.ok(await ev('document.documentElement.scrollWidth <= innerWidth+1'));
  assert.deepEqual(errors,[]);
  console.log('PASS Chrome: local secure context, Gamepad API, keyboard, camera, mock USB pad, disconnect, mobile width and no JS exceptions');
 }finally{ws?.close();child.kill();await wait(400);fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1;child.kill()});
