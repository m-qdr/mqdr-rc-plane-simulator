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
  if(process.argv.includes('--weather-intensity-only')){
   const report=await ev(`(()=>{
    const select=(key,value)=>{$(key).value=value;$(key).dispatchEvent(new Event('change'))};
    const shown=name=>!$(name+'-intensity-option').hidden&&!$(name+'-intensity').disabled;
    select('place','field');select('quality','high');select('weather','clear');
    Object.assign(sim,{y:6,pitch:0,bank:0,heading:0,ground:false});
    const gl=canvas.getContext('webgl'),sample=()=>{render(sim,'fpv',1);const data=new Uint8Array(64*4);gl.readPixels(Math.floor(canvas.width*.42),Math.floor(canvas.height*.74),64,1,gl.RGBA,gl.UNSIGNED_BYTE,data);return data};
    const clear=sample();if(shown('fog')||shown('rain'))throw Error('Clear options');
    select('weather','fog');if(!shown('fog')||shown('rain'))throw Error('Fog options');
    const fog=[];
    for(const level of ['low','medium','high']){
     select('fog-intensity',level);const pixels=sample();
     fog.push(pixels.reduce((sum,n,i)=>sum+Math.abs(n-clear[i]),0)/pixels.length);
    }
    select('weather','rain');if(shown('fog')||!shown('rain'))throw Error('Rain options');
    const storm=sim.storm,lines=storm.lines;let count,verts;
    storm.lines=function(eye,n){count=n;const result=lines.call(this,eye,n);verts=result.length;return result};
    const rain=[];
    for(const level of ['low','medium','high']){
     select('rain-intensity',level);sample();rain.push([count,verts]);
    }
    select('quality','low');sample();const lowQuality=count;
    select('place','hall');const indoors=!shown('fog')&&!shown('rain')&&sim.weather==='clear';
    select('place','field');select('weather','fog');const independent=$('fog-intensity').value==='high'&&$('rain-intensity').value==='high';
    return {fog,rain,lowQuality,indoors,independent,error:gl.getError()};
   })()`);
   assert.ok(report.fog[0]<report.fog[1]&&report.fog[1]<report.fog[2],JSON.stringify(report));
   assert.deepEqual(report.rain.map(r=>r[0]),[2700,6000,9000]);
   assert.ok(report.rain[0][1]<report.rain[1][1]&&report.rain[1][1]<report.rain[2][1]);
   assert.ok(report.lowQuality===4500&&report.indoors&&report.independent&&!report.error);
   await cdp('Page.reload');await wait(800);
   assert.ok(await ev("$('fog-intensity').value==='high'&&$('rain-intensity').value==='high'&&sim.fogDensity===2.2&&!$('fog-intensity-option').hidden&&$('rain-intensity-option').hidden"));
   assert.deepEqual(errors,[]);console.log('PASS weather intensity, fog visibility, rain particle density, indoor exclusion, persistence',report);return;
  }
  if(process.argv.includes('--storm-only')){
   await cdp('Runtime.evaluate',{expression:'effects.setActive(true)',userGesture:true});
   await require('./storm.cjs')(ev);
   assert.deepEqual(errors,[]);
   return;
  }
  if(process.argv.includes('--aux-only')){
   await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});
   assert.ok(await ev(`(async()=>{
    const p={id:'AUX',index:0,connected:true,axes:[0,0,0,0,1,0],buttons:[{pressed:true}]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[p]});pollDevices();
    const select=(k,v)=>{$(k).value=v;$(k).dispatchEvent(new Event('change'))};
    select('controller','0');
    const tick=async()=>{for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)};
    select('aux-pause','auto');await tick();
    if($('aux-pause').value!=='auto')throw Error('Held inputs learned without movement');
    p.axes[0]=1;p.axes[5]=.4;await tick();
    if($('aux-pause').value!=='auto')throw Error('Stick or noise learned');
    p.axes[0]=0;p.axes[5]=0;p.axes[4]=0;await tick();p.axes[4]=1;await tick();
    if($('aux-pause').value!=='+4'||running)throw Error('Positive AUX axis learning');
    select('aux-reset','auto');p.axes[4]=0;await tick();p.axes[4]=1;await tick();
    if($('aux-reset').value!=='auto'||$('aux-pause').value!=='+4')throw Error('Duplicate learned');
    p.axes[5]=-1;await tick();
    if($('aux-reset').value!=='-5'||running)throw Error('Negative AUX axis learning');
    select('aux-reset','auto');p.buttons[0].pressed=false;await tick();p.buttons[0].pressed=true;await tick();
    if($('aux-reset').value!=='b0'||running)throw Error('Button learning');
    select('aux-reset','auto');auxLearning.until=performance.now()-1;await tick();
    if($('aux-reset').value!=='b0'||auxLearning)throw Error('Timeout changed assignment');
    select('aux-pause','auto');p.connected=false;await tick();
    if($('aux-pause').value!=='+4'||auxLearning)throw Error('Disconnect changed assignment');
    p.connected=true;await tick();select('controller','0');
    p.buttons[0].pressed=false;await tick();
    $('start').click();await tick();if(!running||$('aux').hidden)throw Error("Unexpected AUX edge");
    p.axes[4]=0;await tick();p.axes[4]=1;await tick();if(running)throw Error("Unexpected AUX edge");
    p.axes[4]=0;await tick();p.axes[4]=1;await tick();if(!running)throw Error("Unexpected AUX edge");
    p.buttons[0].pressed=true;await tick();if(running||sim.elapsed)throw Error("Unexpected AUX edge");
    $('start').click();await tick();return running;
   })()`));
   await cdp('Page.reload');await wait(900);
   assert.ok(await ev("$('aux-pause').value==='+4'&&$('aux-reset').value==='b0'"));
   assert.deepEqual(errors,[]);console.log('PASS AUX auto learning: held inputs, mapped axes, noise, both signs, button, duplicates, timeout, disconnect, edges and reload');return;
  }
  if(process.argv.includes('--missions-only')){await require('./mission-ui.cjs')(ev,cdp,wait);assert.deepEqual(errors,[]);return;}
  if(process.argv.includes('--lake-only')){await require('./lake.cjs')(ev);assert.deepEqual(errors,[]);return;}
  if(process.argv.includes('--wind-only')){
   const travel=await ev(`(async()=>{
    const select=(k,v)=>{$(k).value=v;$(k).dispatchEvent(new Event('change'))};
    select('place','field');select('model','glider');select('wind','3');
    const frame=()=>new Promise(requestAnimationFrame);
    const speeds=[];
    for(const dir of [Math.PI,0]){
     $('reset').click();Object.assign(sim,{ground:false,y:35,speed:12});
     G.configureWind(sim,3,false,123);sim.windState.dir=dir;
     for(let i=0;i<899;i++)G.step(sim,{},1/60);
     const z=sim.z;G.step(sim,{},1/60);
     await frame();await frame();
     speeds.push([sim.speed,(sim.z-z)*60,sim.groundSpeed,Number($('speed').textContent),Number($('ground-speed').textContent)]);
    }
    select('model','breeze');
    return speeds;
   })()`);
   const [head,tail]=travel;
   assert.ok(head[0]>6&&head[1]<0&&head[2]<0&&head[3]===Math.round(head[0]*3.6)&&head[4]===Math.round(head[2]*3.6)&&head[4]<0,JSON.stringify(head));
   assert.ok(tail[2]>tail[0]&&tail[3]===Math.round(tail[0]*3.6)&&tail[4]===Math.round(tail[2]*3.6),JSON.stringify(tail));
   console.log('PASS airspeed and signed ground HUD',travel);
   const check=await ev(`(()=>{
    const select=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new Event('change'))};
    select('place','field');select('weather','clear');select('wind','3');
    if([...$('wind').options].map(o=>o.value).join(',')!=='0,1,2,3')throw Error('wind levels');
    $('wind-variable').checked=true;$('wind-variable').dispatchEvent(new Event('change'));
    $('wind-gusts').checked=true;$('wind-gusts').dispatchEvent(new Event('change'));
    select('quality','high');$('overlay').hidden=true;
    G.configureWind(sim,3,true,8347,true);
    for(let i=0;i<600&&!G.windInfo(sim).gusting;i++)G.step(sim,{},.05);
    renderWindHUD();const w=G.windInfo(sim),gust=!$('wind-gust-now').hidden&&w.speed>7.5&&w.speed<=20;
    const visible=!$('wind-hud').hidden&&!$('wind-gust-option').hidden;
    const W=G.windsock;Object.assign(sim,{x:W.x-5,y:2.5,z:W.z-6,heading:Math.atan2(5,6),pitch:0,bank:0,ground:false});
    const gl=canvas.getContext('webgl');render(sim,'fpv',0);
    const a=canvas.toDataURL();sim.windState.dir+=Math.PI;render(sim,'fpv',0);const b=canvas.toDataURL();
    renderWindHUD();const different=a!==b;
    const speed=$('wind-speed').textContent,arrow=$('wind-arrow').style.transform;
    const data=JSON.parse(localStorage.getItem(settingsKey)),saved=data.windGusts&&data.windVariable&&data.windSchema===2;
    return {visible,gust,different,speed,arrow,saved,error:gl.getError()};
   })()`);
   assert.ok(check.visible&&check.gust&&check.different&&check.saved&&check.error===0,JSON.stringify(check));
   assert.ok(check.arrow.includes('rotate')&&parseFloat(check.speed.replace(',','.'))>=7.6);
   if(process.argv.includes('--save-wind')){const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:92});fs.writeFileSync('comparisons/wind-hud.jpg',Buffer.from(shot.data,'base64'))}
   await ev("$('wind').value='1';$('wind').dispatchEvent(new Event('change'))");assert.ok(await ev("$('wind-gust-option').hidden&&$('wind-gusts').disabled&&!sim.windGusts"));
   await ev("$('wind').value='2';$('wind').dispatchEvent(new Event('change'))");assert.ok(await ev("!sim.windGusts&&sim.windVariable&&G.windInfo(sim).speed===3.8"));
   await ev("$('wind').value='3';$('wind').dispatchEvent(new Event('change'))");assert.ok(await ev("sim.windGusts&&sim.windVariable&&!$('wind-gust-option').hidden"));
   assert.ok(await ev(`(()=>{const d=G.windInfo(sim).dir;$('wind-variable').checked=false;$('wind-variable').dispatchEvent(new Event('change'));for(let i=0;i<800;i++)G.step(sim,{},.05);return !sim.windVariable&&G.windInfo(sim).dir===d})()`));
   await ev("$('wind-variable').checked=true;$('wind-variable').dispatchEvent(new Event('change'))");
   await ev("$('place').value='hall';$('place').dispatchEvent(new Event('change'))");assert.ok(await ev("$('wind-hud').hidden&&!G.windInfo(sim).speed&&$('outside').hidden"));
   await ev("$('place').value='field';$('place').dispatchEvent(new Event('change'))");
   await cdp('Emulation.setDeviceMetricsOverride',{width:360,height:620,deviceScaleFactor:1,mobile:true});
   assert.ok(await ev("$('wind-hud').checkVisibility()&&$('wind-hud').getBoundingClientRect().right<=360&&document.documentElement.scrollWidth<=360"));
   for(const width of [320,360,390]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:620,deviceScaleFactor:1,mobile:true});await wait(100);
    const layout=await ev(`(()=>{const h=document.querySelector('.hud').getBoundingClientRect(),p=$('pause').getBoundingClientRect(),w=$('wind-hud').getBoundingClientRect();return {hudRight:h.right,pauseLeft:p.left,hudBottom:h.bottom,windTop:w.top,cells:[...document.querySelectorAll('.hud>div')].map(e=>[e.scrollWidth,e.clientWidth]),scroll:document.documentElement.scrollWidth}})()`);
    assert.ok(layout.hudRight<=layout.pauseLeft&&layout.hudBottom<=layout.windTop&&layout.cells.every(([s,c])=>s<=c+1)&&layout.scroll<=width,'mobile HUD '+width+': '+JSON.stringify(layout));
   }
   await cdp('Emulation.setDeviceMetricsOverride',{width:360,height:620,deviceScaleFactor:1,mobile:true});
   await cdp('Page.reload');await wait(800);
   assert.ok(await ev("$('wind-gusts').checked&&$('wind-variable').checked&&sim.windGusts&&sim.windVariable&&sim.wind===3&&!$('wind-hud').hidden"));
   await ev("(()=>{const d=JSON.parse(localStorage.getItem(settingsKey));delete d.windSchema;d.wind='-2';localStorage.setItem(settingsKey,JSON.stringify(d))})()");
   await cdp('Page.reload');await wait(800);
   assert.ok(await ev("sim.wind===3&&$('wind').value==='3'"));
   assert.deepEqual(errors,[]);console.log('PASS: wind HUD, gusts, variable direction, animated windsock, option gating, migration, indoors, reload and mobile layout');return;
  }
  if(process.argv.includes('--platform-only')){
   const check=await ev(`(()=>{
    $('quality').value='high';$('quality').dispatchEvent(new Event('change'));
    $('place').value='china';$('place').dispatchEvent(new Event('change'));
    $('weather').value='clear';$('weather').dispatchEvent(new Event('change'));$('overlay').hidden=true;
    const P=G.valley.platform,floor=G.clearance(sim.model)+P.height;
    const spawn=sim.ground&&Math.abs(sim.y-floor)<1e-8;
    render(sim,'chase',0);
    const start=canvas.toDataURL('image/jpeg',.9).split(',')[1];
    const takingOff=Object.assign(G.initial('china',sim.model),{z:P.z+P.d/2-.06,speed:5});
    G.step(takingOff,{},.05);const unsupported=!takingOff.inWater&&!takingOff.ground;
    for(let i=0;i<120&&!takingOff.inWater;i++)G.step(takingOff,{},1/60);
    const gl=canvas.getContext('webgl');
    Object.assign(sim,{x:6,z:-52,y:2,ground:false,heading:Math.PI,pitch:-.08,bank:0});
    render(sim,'fpv',0);
    return {spawn,unsupported,splash:takingOff.inWater&&takingOff.crashed,error:gl.getError(),start,edge:canvas.toDataURL('image/jpeg',.9).split(',')[1]};
   })()`);
   assert.ok(check.spawn&&check.unsupported&&check.splash&&check.error===0);
   assert.ok(check.start.length>10000&&check.edge.length>10000&&check.start!==check.edge);
   if(process.argv.includes('--save-platform'))for(const k of ['start','edge'])fs.writeFileSync('comparisons/platform-raised-'+k+'.jpg',Buffer.from(check[k],'base64'));
   assert.deepEqual(errors,[]);console.log('PASS: raised platform in Chrome, spawn and actual water entry off the edge');return;
  }
  if(process.argv.includes('--wake-only')){await require('./wake-browser.cjs')(ev);assert.deepEqual(errors,[]);return;}
  if(process.argv.includes('--water-only')){
   for(const place of ['china','lake']){
    const water=await ev(`((place)=>{
     $('quality').value='high';$('quality').dispatchEvent(new Event('change'));
     $('model').value=place==='lake'?'aqua':'breeze';$('place').value=place;$('place').dispatchEvent(new Event('change'));
     $('weather').value='clear';$('weather').dispatchEvent(new Event('change'));$('overlay').hidden=true;
     const z=-45,[l,r]=G.water(place).riverBounds(z);
     Object.assign(sim,{x:(l+r)/2,y:2,z,ground:false,vy:-12,speed:14,heading:0,mode:'acro',pitch:-.5});
     const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
     for(let i=0;i<180&&!sim.inWater;i++)G.step(sim,{},1/60);
     if(!sim.inWater)return {hit:false};
     for(let i=0;i<15;i++)G.step(sim,{},1/60);
     render(sim,'chase',0);
     const withSplash=canvas.toDataURL('image/jpeg',.9);
     const reflected=gl.getUniform(p,gl.getUniformLocation(p,'reflectionEnabled'));
     const saved=sim.waterImpact;sim.waterImpact=null;render(sim,'chase',0);
     const withoutSplash=canvas.toDataURL('image/jpeg',.9);sim.waterImpact=saved;
     const late={...sim,elapsed:saved.at+2.71};
     render(late,'chase',0);const faded=canvas.toDataURL();
     render({...late,waterImpact:null},'chase',0);
     const settled=faded===canvas.toDataURL();
     const low={...sim,x:-2,y:.24,z:-45,heading:0,pitch:0,bank:0,ground:false,inWater:false,crashed:false,waterImpact:null};
     render(low,'chase',0);const full=canvas.toDataURL();
     // Isolate only the reflected aircraft. Leave the main view unchanged.
     const draw=gl.drawArrays,layer=gl.getUniformLocation(p,'layer');
     try{
      gl.drawArrays=function(...args){
       if(gl.getParameter(gl.FRAMEBUFFER_BINDING)&&gl.getUniform(p,layer)===3)return;
       return draw.apply(gl,args);
      };
      render({...low},'chase',0);
     }finally{gl.drawArrays=draw}
     const aircraft=full!==canvas.toDataURL();
     return {hit:true,settled,aircraft,depth:G.water(place).depthAt(sim.x,sim.z),reflected,visible:withSplash!==withoutSplash,error:gl.getError(),screenshot:withSplash.split(',')[1]};
    })("${place}")`);
    assert.ok(water.hit&&water.aircraft&&water.settled&&water.depth>2&&water.reflected===1&&water.visible&&water.error===0,JSON.stringify({...water,screenshot:undefined}));
    if(place==='china'&&process.argv.includes('--save-water'))fs.writeFileSync('comparisons/water-impact.jpg',Buffer.from(water.screenshot,'base64'));
    await ev("for(let i=0;i<480&&!sim.finished;i++)G.step(sim,{},1/60);render(sim,'chase',0)");
    assert.ok(await ev("sim.inWater&&sim.finished&&sim.speed===0&&Math.abs(sim.y)<.2&&canvas.getContext('webgl').getError()===0"));
   }
   assert.deepEqual(errors,[]);console.log('PASS: river and lake impact, visible spray/ripples, actual reflected scene, float and stop');return;
  }
  if(process.argv.includes('--graphics-only')){
   assert.deepEqual(errors,[]);
   const baseline=process.argv.includes('--baseline');
   const levels=baseline?['high']:['low','medium','high','ultra'];
   const scenes=[
    ['field','breeze',6,2.4,-81,.42,.015,-.17],
    ['city','ruby',-3,6,-85,.34,.04,.16],
    ['small','moth',0,1.4,-10,.18,.045,.13],
    ['hall','glider',0,6,-43,.22,0,.13],
    ['china','dart',0,8,-60,0,0,0]
   ];
   await ev(`window.sheet=document.createElement('canvas');sheet.width=600;sheet.height=5*380;
    $('graphics').open=true;$('weather').value='clear';$('wind').value='0';$('overlay').hidden=true;`);
   for(const quality of levels){
    const times=[];
    for(const [row,scene] of scenes.entries()){
     const [place,model,x,y,z,heading,pitch,bank]=scene;
     const report=await ev(`(async()=>{
      $('quality').value='${quality}';$('quality').dispatchEvent(new Event('change'));
      $('model').value='${model}';$('place').value='${place}';$('place').dispatchEvent(new Event('change'));
      $('overlay').hidden=true;
      Object.assign(sim,${JSON.stringify({x,y,z,heading,pitch,bank,ground:false,elapsed:1.2})});
      await new Promise(requestAnimationFrame);
      const ctx=sheet.getContext('2d'),gl=canvas.getContext('webgl');
      render(sim,'chase',0);
      const h=600*canvas.height/canvas.width;
      ctx.drawImage(canvas,0,(h-380)/2*canvas.width/600,canvas.width,380*canvas.width/600,0,${row*380},600,380);
      const samples=new Uint8Array(4);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,samples);
      const start=performance.now();
      for(let j=0;j<3;j++){
       sim.z+=.025;sim.elapsed+=.025;render(sim,'chase',.025);
       gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,samples);
      }
      return [gl.getError(),Math.round((performance.now()-start)/3),canvas.width,$('quality').value];
     })()`);
     assert.equal(report[0],0);assert.equal(report[3],quality);times.push(report[1]);
    }
    console.log(quality,'ms/frame measured with readback',times);
    const jpeg=await ev("sheet.toDataURL('image/jpeg',.93).split(',')[1]");
    assert.ok(jpeg.length>50000);
    if(process.argv.includes('--save-sheet'))fs.writeFileSync('comparisons/'+(baseline?'v018-':'v019-')+quality+'.jpg',Buffer.from(jpeg,'base64'));
   }
   if(!baseline){
    const origin=await ev('performance.timeOrigin');await cdp('Page.reload');
    for(let i=0;i<100;i++){await wait(100);if(await ev(`performance.timeOrigin!==${origin}&&document.readyState==='complete'&&!!window.RCGame`))break}
    assert.equal(await ev("$('quality').value"),'ultra');
    assert.ok(await ev(`(()=>{
     const width=canvas.width;
     $('start').click();
     for(let i=0;i<40;i++)adaptResolution(100);
     const reduced=canvas.width;
     for(let i=0;i<240;i++)adaptResolution(16);
     $('pause').click();
     return reduced<canvas.width&&canvas.width<width&&$('quality').value==='ultra'&&
       JSON.parse(localStorage.getItem(settingsKey)).quality==='ultra';
    })()`),'adaptive resolution backs off and recovers without changing preference');
   }
   assert.deepEqual(errors,[]);return;
  }
  if(process.argv.includes('--battery-reset-only')){
   assert.equal(await ev("$('github-link').href"),'https://github.com/m-qdr/mqdr-rc-plane-simulator');
   assert.ok(await ev("$('github-link').target==='_blank'&&$('github-link').rel.includes('noopener')&&!$('battery-end').checkVisibility()"));
   await ev("$('quality').value='low';$('quality').dispatchEvent(new Event('change'));$('start').click();Object.assign(sim,{battery:10,speed:0,ground:true})");
   await wait(300);assert.ok(await ev("running&&$('battery-end').hidden"),'charged stationary plane can fly');
   await ev("Object.assign(sim,{battery:0,speed:0,y:15,ground:false,vy:0})");
   await wait(300);assert.ok(await ev("running&&$('battery-end').hidden"),'empty battery in air can glide');
   await ev("Object.assign(sim,{battery:0,speed:3,y:G.clearance(sim.model),ground:true,vy:0})");
   await wait(200);assert.ok(await ev("running&&$('battery-end').hidden"),'coasting continues');
   await ev("sim.speed=0");
   for(let i=0;i<30&&await ev('running');i++)await wait(100);
   assert.ok(await ev("!running&&!$('overlay').hidden&&!$('battery-end').hidden&&$('flight-start').hidden&&$('battery-reset').checkVisibility()&&$('battery').textContent==='0'"));
   await cdp('Emulation.setDeviceMetricsOverride',{width:360,height:620,deviceScaleFactor:1,mobile:true});
   assert.ok(await ev("document.documentElement.scrollWidth<=360&&$('battery-reset').checkVisibility()"),'mobile layout');
   await clickUI('#battery-reset');await wait(200);
   assert.ok(await ev("!running&&sim.battery===100&&sim.speed===0&&$('battery-end').hidden&&!$('flight-start').hidden&&$('start').textContent==='Начать полёт'"));
   await clickUI('#start');await wait(200);assert.ok(await ev('running&&sim.battery>0'));
   assert.deepEqual(errors,[]);console.log('PASS: battery glide, coast, stopped overlay, mobile reset, new flight and GitHub link');return;
  }
  if(process.argv.includes('--releases-only')){
   const versions=fs.readFileSync(path.join(__dirname,'..','CHANGELOG.md'),'utf8').split(/\r?\n/).filter(v=>v.startsWith('## ')).map(v=>v.slice(3));
   const tap=async(code,key,vk)=>{
    for(const type of ['rawKeyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk});
   };
   await clickUI('#start');await wait(180);
   await clickUI('#version');await wait(150);
   assert.ok(await ev("$('releases').open&&!running&&document.activeElement.id==='close-releases'"));
   assert.equal(await ev("$('version').textContent"),versions[0]);
   assert.deepEqual(await ev("Array.from(document.querySelectorAll('#release-list h3'),el=>el.textContent)"),versions);
   const before=await ev('[sim.elapsed,view,sim.battery]');
   await tap('KeyC','c',67);await tap('KeyR','r',82);await tap('KeyW','w',87);
   assert.deepEqual(await ev('[sim.elapsed,view,sim.battery]'),before);
   await tap('Escape','Escape',27);await wait(180);
   assert.ok(await ev("!$('releases').open&&!running&&document.activeElement.id==='version'"));
   await cdp('Emulation.setDeviceMetricsOverride',{width:360,height:620,deviceScaleFactor:1,mobile:true});
   await ev("$('touch-mode').click()");await clickUI('#start');await wait(200);
   assert.ok(await ev("!sticks.hidden&&running"));
   await clickUI('#version');await wait(150);
   assert.ok(await ev("sticks.hidden&&!running&&$('releases').open&&$('releases').scrollWidth<=$('releases').clientWidth"));
   await tap('Tab','Tab',9);
   assert.equal(await ev('document.activeElement.id'),'release-list');
   await tap('End','End',35);
   for(let i=0;i<40&&!await ev("$('release-list').scrollTop>0");i++)await wait(100);
   assert.ok(await ev("$('release-list').scrollTop>0&&$('close-releases').getBoundingClientRect().top>=0"));
   await clickUI('#close-releases');await wait(150);
   assert.ok(await ev("!$('releases').open&&document.activeElement.id==='version'"));
   await clickUI('#version');assert.equal(await ev("$('release-list').scrollTop"),0);
   assert.deepEqual(errors,[]);
   console.log('PASS: release list, pause, hotkeys, Escape, focus, mobile scroll and sticks');return;
  }
  if(process.argv.includes('--wall-only')){
   await ev(`$('place').value='china';$('weather').value='clear';$('wind').value='0';
    $('place').dispatchEvent(new Event('change'));$('overlay').hidden=true;
    Object.assign(sim,{x:-10,y:21,z:-85,heading:-.39,pitch:-.04,bank:0,ground:false})`);
   for(const level of ['low','medium','high','ultra']){
    await ev(`$('quality').value='${level}';$('quality').dispatchEvent(new Event('change'))`);
    await ev('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    const clip=await ev("(()=>{const {x,y,width,height}=canvas.getBoundingClientRect();return {x,y,width,height,scale:.93}})()");
    const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:93,clip});
    assert.ok(shot.data.length>12000);
    if(level==='high'&&process.argv.includes('--save-wall'))fs.writeFileSync('comparisons/great-wall.jpg',Buffer.from(shot.data,'base64'));
    assert.ok(await ev(`G.valley.towers.every(t=>{
      const s=Object.assign(G.initial('china'),{x:t.x,y:t.y+2,z:t.z,ground:false});
      return G.step(s,{},0).crashed;
    })&&canvas.getContext('webgl').getError()===0`));
   }
   for(const [label,x,y,z,heading] of [['basin',-2,19,-41,-.8],['north',-4,25,59,-.75]]){
    await ev(`Object.assign(sim,{x:${x},y:${y},z:${z},heading:${heading},pitch:-.23});render(sim,'chase',0)`);
    await ev('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    const clip=await ev("(()=>{const {x,y,width,height}=canvas.getBoundingClientRect();return {x,y,width,height,scale:.8}})()");
    const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:93,clip});
    assert.ok(shot.data.length>12000);
    if(process.argv.includes('--save-wall'))fs.writeFileSync('comparisons/great-wall-'+label+'.jpg',Buffer.from(shot.data,'base64'));
   }
   assert.deepEqual(errors,[]);console.log('PASS: Great Wall views and tower collisions');return;
  }
  if(process.argv.includes('--china-only')){
   await ev("$('place').focus()");
   await cdp('Input.dispatchKeyEvent',{type:'char',text:'д',key:'д'});
   await ev("$('weather').value='clear';$('wind').value='0';$('weather').dispatchEvent(new Event('change'))");
   const origin=await ev('performance.timeOrigin');
   await cdp('Page.reload');
   for(let i=0;i<100;i++){
    await wait(100);
    if(await ev(`performance.timeOrigin!==${origin}&&document.readyState==='complete'&&typeof sim==='object'`))break;
   }
   assert.ok(await ev("sim.place==='china'&&!$('outside').hidden&&sim.weather==='clear'"));
   await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});$('overlay').hidden=true;Object.assign(sim,{z:-60,y:8,ground:false})");
   for(const quality of ['low','medium','high','ultra']){
    await ev(`$('quality').value='${quality}';$('quality').dispatchEvent(new Event('change'))`);
    const frames=new Set();
    for(const camera of ['chase','fpv','los']){
     await ev(`if(view!=='${camera}')$('camera').click()`);
     assert.equal(await ev('view'),camera);
     await ev("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
     const clip=await ev("(()=>{const {x,y,width,height}=canvas.getBoundingClientRect();return {x,y,width,height,scale:.8}})()");
     const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:90,clip});
     assert.ok(shot.data.length>8000);frames.add(shot.data);
     if(quality==='high'&&process.argv.includes('--save-china'))
      fs.writeFileSync('comparisons/china-'+camera+'.jpg',Buffer.from(shot.data,'base64'));
     assert.equal(await ev("canvas.getContext('webgl').getError()"),0);
    }
    assert.equal(frames.size,3);
    const motion=await ev(`(async()=>{
     const gl=canvas.getContext('webgl'),times=[];
     const w=canvas.width,h=canvas.height;
     const a=new Uint8Array(w*h*4),b=new Uint8Array(a.length);
     function sample(t,buf){
      sim.elapsed=t;render(sim,'chase',0);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
     }
     sample(0,a);sample(.35,b);
     let falls=0,water=0;
     for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
      const i=4*(y*w+x);
      if(Math.abs(a[i]-b[i])<5)continue;
      if(y>h*.47&&x<w*.41)falls++;
      if(y<h*.3)water++;
     }
     sample(.35,a);
     const stable=a.every((c,i)=>c===b[i]);
     let start=performance.now();
     for(let i=0;i<9;i++){
      await new Promise(requestAnimationFrame);
      sim.elapsed+=.04;render(sim,'chase',0);
      const t=performance.now();times.push(Math.round(t-start));start=t;
     }
     return {falls,water,stable,times};
    })()`);
    console.log('water samples / frame intervals (ms)',motion);
    assert.ok(motion.falls>30&&motion.water>30&&motion.stable);
    console.log('PASS: China reload, Chase/FPV/LOS',quality);
   }
   assert.deepEqual(errors,[]);return;
  }
  if(process.argv.includes('--hangar-only')){
   await ev("$('place').value='hall';$('model').value='glider';$('place').dispatchEvent(new Event('change'))");
   await cdp('Page.reload');await wait(1100);
   assert.ok(await ev("sim.place==='hall'&&sim.model==='glider'&&$('outside').hidden&&!sim.wind&&$('place').selectedOptions[0].textContent==='Ангар для планеров'"));
   await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});$('overlay').hidden=true;Object.assign(sim,{z:-43,y:6,heading:.22,bank:.13,ground:false})");
   for(const quality of ['low','medium','high','ultra']){
    await ev(`$('quality').value='${quality}';$('quality').dispatchEvent(new Event('change'))`);
    const frames=new Set();
    for(const camera of ['chase','fpv','los']){
     await ev(`if(view!=='${camera}')$('camera').click()`);
     assert.equal(await ev('view'),camera);
     await ev("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
     const clip=await ev("(()=>{const {x,y,width,height}=canvas.getBoundingClientRect();return {x,y,width,height,scale:.78}})()");
     const shot=await cdp('Page.captureScreenshot',{format:'jpeg',quality:90,clip});
     assert.ok(shot.data.length>8000);frames.add(shot.data);
     if(quality==='high'&&process.argv.includes('--save-hangar'))
      fs.writeFileSync('comparisons/hangar-'+camera+'.jpg',Buffer.from(shot.data,'base64'));
     assert.equal(await ev("canvas.getContext('webgl').getError()"),0);
    }
    assert.equal(frames.size,3);
    console.log('PASS: hangar reload, Chase/FPV/LOS',quality);
   }
   assert.deepEqual(errors,[]);return;
  }
  if(process.argv.includes('--weather-only')){
   if(process.env.RC_ENTRY){
    const urls=await ev("[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(el=>el.src||el.href)");
    assert.equal(urls.length,5);
    for(const url of urls){
     const file=require('node:url').fileURLToPath(url);
     const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
     assert.equal(new URL(url).search,'?v='+digest.slice(0,16));
    }
   }
   // Read the composited page, including overlays, without calling render().
   const select=async(id,value)=>ev(`(()=>{const el=$('${id}');el.value='${value}';el.dispatchEvent(new Event('change',{bubbles:true}))})()`);
   const settle=()=>ev('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
   async function frame(){
    await settle();
    const clip=await ev(`(()=>{const r=canvas.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:.4}})()`);
    const {data}=await cdp('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:true});
    return ev(`(async()=>{
      const img=new Image();img.src='data:image/png;base64,${data}';await img.decode();
      const c=document.createElement('canvas');c.width=100;c.height=100;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,100,100);
      return [[10,12,80,15],[5,29,90,24]].map(rect=>Array.from(ctx.getImageData(...rect).data));
    })()`);
   }
   const diff=(a,b)=>a.map((row,i)=>+(row.reduce((sum,n,j)=>sum+Math.abs(n-b[i][j]),0)/row.length).toFixed(2));
   for(const quality of ['low','medium','high','ultra']){
    await select('quality',quality);
    for(const place of ['field','china','city']){
     await select('place',place);
     await select('weather','clear');
     const clear=await frame(),frames=[clear];
     for(const sky of ['cloud','rain','fog']){
      // Move through the real native select with Chrome keyboard input.
      await ev("$('weather').focus({preventScroll:true})");
      const letter={cloud:'о',rain:'д',fog:'т'}[sky];
      await cdp('Input.dispatchKeyEvent',{type:'char',text:letter,key:letter});
      await ev("$('weather').blur()");
      const pixels=await frame(),delta=diff(clear,pixels);
      console.log(quality,place,sky,'sky/horizon',delta);
      assert.equal(await ev('sim.weather'),sky);
      assert.ok(delta.every(d=>d>1),'visible weather did not change');
      assert.ok(frames.every(f=>diff(f,pixels).some(d=>d>1)),'indistinguishable presets');
      frames.push(pixels);
     }
    }
   }
   await cdp('Page.reload');await wait(1100);
   assert.deepEqual(await ev("[$('weather').value,sim.weather,sim.place]"),['fog','fog','city']);
   const fog=await frame();await select('weather','clear');assert.ok(diff(fog,await frame()).every(d=>d>1));
   for(const hall of ['hall','small']){
    await select('place',hall);const indoor=await frame();await select('weather','rain');
    assert.ok(await ev("$('outside').hidden&&sim.weather==='clear'&&!sim.wind"));
    assert.ok(diff(indoor,await frame()).every(d=>d<.5));
    await select('weather','clear');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS: composited weather, all quality levels, reload and both halls');
   return;
  }
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await ev("$('touch-mode').click();$('start').click();canvas.scrollIntoView({block:'start'})");
  await wait(200);
  const points=await ev(`[...document.querySelectorAll('.stick')].map((el,id)=>{
   const r=el.getBoundingClientRect();
   return {id:id+1,x:r.x+r.width*.7,y:r.y+r.height*.28}
  })`);
  const fingers=(type,touchPoints)=>cdp('Input.dispatchTouchEvent',{type,touchPoints});
  const down=points.map(p=>({...p}));
  down[1].y+=await ev("$('right-stick').getBoundingClientRect().height*.44");
  async function sweep(sign){
   await fingers('touchStart',points);
   const up=await ev('getControls(0)');
   assert.ok(up.pitch*sign>.4&&up.roll>.4&&up.throttle>.7&&up.yaw>.4);
   await fingers('touchMove',down);
   const moved=await ev('getControls(0)');
   assert.ok(moved.pitch*sign<-.4&&await ev('virtual.pitch<0'));
   for(const axis of ['roll','throttle','yaw'])assert.equal(moved[axis],up[axis]);
   await fingers('touchEnd',[]);
   assert.ok(await ev('virtual.throttle>.7&&!getControls(0).pitch&&!virtual.roll&&!virtual.yaw'));
  }
  assert.ok(await ev("!invertTouch.checked&&!$('touch-pitch-option').hidden"));
  await sweep(1);
  await clickUI('#touch-invert');
  assert.ok(await ev("invertTouch.checked&&!invertKeys.checked&&input.pitch.invert"));
  await ev("canvas.scrollIntoView({block:'start'})");
  await sweep(-1);
  await fingers('touchStart',points);
  await fingers('touchCancel',[]);
  assert.ok(await ev('Object.values(virtual).every(v=>v===0)'));
  await fingers('touchStart',points);
  await ev("window.dispatchEvent(new Event('blur'))");
  await fingers('touchEnd',[]);
  assert.ok(await ev('!running&&sticks.hidden&&Object.values(virtual).every(v=>v===0)'));
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cdp('Emulation.clearDeviceMetricsOverride');
  await cdp('Page.reload');await wait(1000);
  assert.ok(await ev("touch.checked&&invertTouch.checked&&sticks.hidden&&!virtual.throttle&&!invertKeys.checked&&input.pitch.invert"));
  await ev("$('touch-mode').click();Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]})");
  console.log('PASS Chrome: independent touch pitch up/down, multitouch, throttle hold, cancel, blur and reload');
  assert.ok(await ev(`(()=>{
   const bt={id:'Bluetooth Gamepad',connected:true,index:4,axes:[-.6,.7,.1,1]};
   Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[null,bt]});
   pollDevices();$('touch-mode').click();
   if(!touch.checked||padIndex!==null)return false;
   $('controller').value='4';$('controller').dispatchEvent(new Event('change'));
   $('start').click();
   const ok=!touch.checked&&sticks.hidden&&getControls(0).roll<0&&getControls(0).pitch<0&&
    $('connection').textContent.includes(bt.id)&&JSON.parse(localStorage.getItem(settingsKey)).device===bt.id;
   bt.connected=false;pollDevices();
   const stopped=!running&&padIndex===null&&$('pad-status').textContent.includes('не подключён');
   $('use-keys').click();$('reset').click();
   return ok&&stopped;
  })()`));
  console.log('PASS Chrome: simulated system Bluetooth gamepad selection, axes, preference, disconnect');
  if(process.argv.includes('--touch-only'))return;
  await ev("$('model').value='ruby';$('model').dispatchEvent(new Event('change'))");
  await clickUI('#garage');
  assert.ok(await ev("$('hangar').open&&$('remove-copy').hidden"));
  assert.ok(await ev(`(()=>{
   const color=value=>{
    $('paint').value=value;$('paint').dispatchEvent(new Event('input'));
    return $('preview').toDataURL();
   };
   return color('#cc2288')!==color('#12ffee')&&$('preview').getContext('webgl').getError()===0;
  })()`),'live paint preview');
  await ev("$('nickname').value='   '");
  await clickUI('#apply-copy');
  assert.ok(await ev("$('hangar').open&&$('copy-error').textContent.length>0"));
  await ev("$('nickname').value='Тест Рубин';$('trait-weight').value='85';$('trait-capacity').value='175'");
  await clickUI('#apply-copy');
  assert.ok(await ev("!$('hangar').open&&sim.model==='ruby'&&sim.custom.paint===0x12ffee&&sim.custom.usage<1"));
  await cdp('Page.reload');await wait(1050);
  await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]})");
  assert.ok(await ev("sim.custom.paint===0x12ffee&&sim.custom.response>1&&$('model').options.length===7"));
  await clickUI('#start');
  await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',code:'KeyW',key:'w'});await wait(2000);
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});
  assert.ok(await ev('running&&sim.speed>0&&sim.battery<100'));
  await clickUI('#garage');
  await ev("$('trait-agility').value='120'");
  await clickUI('#apply-copy');
  assert.ok(await ev("sim.custom.agility>G.models.ruby.agility"));
  await clickUI('#garage');await clickUI('#duplicate');
  assert.equal(await ev("$('model').options.length"),8);
  await clickUI('#garage');await clickUI('#remove-copy');await clickUI('#keep');
  assert.equal(await ev("$('model').options.length"),8);
  await clickUI('#remove-copy');await clickUI('#erase');
  await ev("$('model').value=[...fleet.keys()][0];$('model').dispatchEvent(new Event('change'))");
  await clickUI('#garage');await clickUI('#remove-copy');await clickUI('#erase');
  assert.ok(await ev("$('model').options.length===6&&$('model').value==='ruby'&&!sim.custom&&JSON.parse(localStorage.getItem(fleetKey)).length===0"));
  await ev("$('model').value='breeze';$('model').dispatchEvent(new Event('change'));scrollTo(0,0)");
  assert.deepEqual(errors,[]);
  console.log('PASS Chrome: live preview, validation, persistence, custom flight, editing, copy and confirmed deletion');
  if(process.argv.includes('--garage-only'))return;

  assert.equal(await ev(`(()=>{
    const gl=document.querySelector('canvas').getContext('webgl'),upload=gl.bufferData;
    let mesh,aircraftBuffer;
    gl.bufferData=function(target,data,usage){
      // Field also uploads a small animated windsock. Inspect only the
      // aircraft buffer, which is submitted first in the scene render.
      if(usage===gl.DYNAMIC_DRAW){
        const buffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        if(!aircraftBuffer)aircraftBuffer=buffer;
        if(buffer===aircraftBuffer)mesh=data.slice();
      }
      return upload.call(this,target,data,usage);
    };
    try{
      for(const model of Object.keys(G.models)){
        const s=G.initial('field',model);
        render(s,'chase');
        const neutral=mesh;
        for(const axis of ['pitch','yaw','roll']){
          s.surfaces[axis]=1;render(s,'chase');s.surfaces[axis]=0;
          if(!mesh.every(Number.isFinite)||!mesh.some((v,i)=>v!==neutral[i]))return false;
        }
      }
      return true;
    }finally{gl.bufferData=upload;render(sim,view)}
  })()`),true,'all control surfaces move in WebGL');
  const climate=await ev("[sim.weather,sim.wind]");
  assert.deepEqual(await ev("((d)=>[d.weather,+d.wind])(JSON.parse(localStorage.getItem(settingsKey)))"),climate);
  assert.equal(await ev(`(()=>{
    const select=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new Event('change'))};
    for(const place of ['city','field']){
      select('place',place);select('wind','3');
      const frames=new Set();
      for(const sky of ['clear','cloud','fog','rain']){
        select('weather',sky);render(sim,view);frames.add(canvas.toDataURL('image/jpeg',.4));
      }
      sim.elapsed+=.05;render(sim,view);frames.add(canvas.toDataURL('image/jpeg',.4));
      if(frames.size!==5)return false;
    }
    for(const place of ['hall','small']){
      select('place',place);
      if(!$('outside').hidden||sim.wind||sim.weather!=='clear')return false;
    }
    select('place','field');return sim.weather==='rain'&&sim.wind===3;
  })()`),true);
  await cdp('Page.reload');await wait(650);
  for(let i=0;i<60&&!await ev('!!window.RCGame && document.readyState==="complete"');i++)await wait(100);
  assert.deepEqual(await ev('[sim.weather,sim.wind]'),['rain',3]);
  await ev("Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});$('wind').value='0';$('weather').value='clear';$('weather').dispatchEvent(new Event('change'))");
  console.log('PASS Chrome: weather frames, rain motion, indoor exclusion and persistence');
  // Use Chrome key events, then compare nose/wing motion in the pre-step FPV frame.
  for(const [code,control] of [['KeyD','yaw'],['ArrowUp','pitch'],['ArrowRight','roll']]){
   await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:code==='KeyD'?'d':code,code});
   const samples=await ev(`(()=>{
    const gl=canvas.getContext('webgl'),program=gl.getParameter(gl.CURRENT_PROGRAM);
    const vec=k=>gl.getUniform(program,gl.getUniformLocation(program,k));
    const result=[],control='${control}',command=getControls(0);
    for(const deg of [0,85,91,135,179,180,-179,-135,-91,-85,360]){
      const a=Object.assign(G.initial('field','breeze','acro'),{ground:false,y:75,speed:18,pitch:deg*Math.PI/180});
      render(a,'fpv');
      const ref=vec(control==='pitch'?'up':'right');
      G.step(a,command,1/60);render(a,'fpv');
      const moved=vec(control==='roll'?'up':'forward');
      result.push(+moved.reduce((v,x,i)=>v+x*ref[i],0).toFixed(6));
    }
    render(sim,view);
    return result;
   })()`);
   await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:code==='KeyD'?'d':code,code});
   console.log('ACRO local input',control,samples.join(' '));
   assert.ok(samples.every(v=>v>0&&Math.abs(v-samples[0])<.00001),control+' polarity');
  }
  assert.ok(await ev('!effects.context'));
  const point=await ev("(()=>{const b=$('start').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()");
  for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  async function state(expected){
   for(let i=0;i<30;i++){
    if(await ev('effects.context?.state')===expected)return;
    await wait(60);
   }
   assert.equal(await ev('effects.context?.state'),expected);
  }
  await state('running');
  await ev(`keyboardThrottle=.8;$('volume').value=23;$('volume').dispatchEvent(new Event('input'));
    window.scopeNode=effects.context.createAnalyser();effects.output.disconnect();effects.output.connect(scopeNode).connect(effects.context.destination)`);
  await wait(350);
  assert.ok(await ev('Math.abs(effects.output.gain.value-.23)<.01'));
  let audible=false;
  for(let i=0;i<30&&!audible;i++){
    await wait(80);
    audible=await ev('(()=>{const a=new Float32Array(2048);scopeNode.getFloatTimeDomainData(a);return a.some(x=>Math.abs(x)>.001)})()');
  }
  assert.ok(audible);
  await ev("$('mute').click()");await state('suspended');
  assert.ok(await ev("effects.output.gain.value===0&&JSON.parse(localStorage.getItem('rcfield-preferences-v1')).muted"));
  await ev("$('mute').click()");await state('running');
  await ev("$('pause').click()");await state('suspended');
  await ev("$('start').click()");await state('running');
  await ev("window.dispatchEvent(new Event('blur'))");await state('suspended');
  await ev("$('start').click()");await state('running');
  await ev("$('reset').click()");await state('suspended');
  assert.equal(await ev("JSON.parse(localStorage.getItem('rcfield-preferences-v1')).level"),23);
  console.log('PASS Chrome: gesture, audio signal, gain, mute, storage, pause, blur, reset');
  async function pitchKeys(){
    return ev(`['ArrowUp','ArrowDown'].map(code=>{
      window.dispatchEvent(new KeyboardEvent('keydown',{code}));
      const pitch=getControls(0).pitch;
      window.dispatchEvent(new KeyboardEvent('keyup',{code}));
      return pitch;
    })`);
  }
  assert.deepEqual(await pitchKeys(),[1,-1]);
  await ev("$('keyboard-invert').click()");
  assert.deepEqual(await pitchKeys(),[-1,1]);
  assert.equal(await ev("String(JSON.parse(localStorage.getItem('rcfield-preferences-v1')).invert)"),'true');
  console.log('PASS Chrome: keyboard pitch mapping in both directions');
  // Render the same engine graph at full output gain, independent of the
  // machine's speakers or system volume. Measure settled 250 ms windows.
  const pitches=[];
  for(const model of ['moth','ruby','breeze','dart','glider']){
    const stats=await ev(`(async()=>{
      const rate=48000,block=rate*.65;
      const stages=[[0,0],[.16,6],[.5,14],[1,30],[1,30,'fpv'],[1,30,'los',2],[1,30,'los',85],[1,30,'los',2],[0,30],[1,30],[0,12,'chase',0,true],[0,0]];
      const ctx=new OfflineAudioContext(1,stages.length*block,rate);
      const engine=createEngine(ctx,ctx.destination);
      stages.forEach(([throttle,speed,view='chase',distance=0,impact=false],i)=>{
        engine.update({model:'${model}',place:'field',x:12,y:1.75,z:-65+distance,throttle,speed,crashed:impact},impact,view,i*block/rate);
      });
      const pcm=(await ctx.startRendering()).getChannelData(0);
      let peak=0;
      for(const x of pcm)peak=Math.max(peak,Math.abs(x));
      const rms=stages.map((_,i)=>{
        let energy=0;
        for(let j=(i+1)*block-12000;j<(i+1)*block;j++)energy+=pcm[j]**2;
        return Math.sqrt(energy/12000);
      });
      // Find the dominant blade frequency, plus energy at its first overtone.
      function power(f){
        let a=0,b=0;
        for(let j=0;j<12000;j++){
          const v=pcm[4*block-12000+j],p=2*Math.PI*j*f/rate;
          a+=v*Math.sin(p);b+=v*Math.cos(p);
        }
        return Math.hypot(a,b)/12000;
      }
      let pitch=0,best=0;
      for(let f=100;f<=400;f+=2){
        const p=power(f);
        if(p>best){pitch=f;best=p}
      }
      return {peak,rms,pitch,harmonic:power(2*pitch)/best};
    })()`);
    const {peak,rms:r,pitch,harmonic}=stats;
    console.log(model,'peak',peak.toFixed(3),'RMS',r.map(n=>n.toFixed(4)).join(' '),'blade Hz',pitch,'overtone',harmonic.toFixed(2));
    assert.ok(peak<.98&&r[0]===0&&r[1]>.001&&r[1]<r[2]&&r[2]<r[3]);
    assert.ok(harmonic>.12&&Math.abs(r[4]/r[3]-1)<.12);
    assert.ok(r[5]>r[6]*4&&r[7]>r[6]*4);
    assert.ok(r[8]<.001&&r[11]<.00001);
    pitches.push(pitch);
  }
  assert.equal(new Set(pitches).size,5);
  const knocks=await ev(`(async()=>{
    const c=new OfflineAudioContext(1,48000,48000),engine=createEngine(c,c.destination);
    const m=G.initial('field','moth');
    for(const [t,floorHit] of [[0,1],[.3,7],[.6,0]])engine.update({...m,floorHit},false,'chase',t);
    const pcm=(await c.startRendering()).getChannelData(0);
    return [0,.3,.6].map(t=>pcm.slice(t*48000,t*48000+12000).reduce((p,v)=>Math.max(p,Math.abs(v)),0));
  })()`);
  assert.ok(knocks[0]>0&&knocks[1]>knocks[0]*2&&knocks[1]<1&&knocks[2]===0);
  console.log('PASS Chrome: soft/hard floor knocks then silence',knocks);
  const mint=await ev(`(()=>{
    $('place').value='field';$('model').value='moth';$('model').dispatchEvent(new Event('change'));
    $('start').click();
    const press=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
    const advance=n=>{for(let i=0;i<n;i++)G.step(sim,getControls(1/60),1/60);render(sim,'chase')};
    press('KeyW',true);press('ArrowDown',true); // keyboard inversion is enabled
    advance(240);
    const takeoff=sim.y;
    press('KeyW',false);press('ArrowDown',false);
    advance(180);const cruise=sim.y;
    advance(240);const held=sim.y,fast=sim.speed;
    press('KeyS',true);advance(150);press('KeyS',false);
    const out={takeoff,cruise,held,fast,slow:sim.speed,flying:!sim.crashed&&!sim.ground};
    $('reset').click();
    return out;
  })()`);
  console.log('Chrome Moth keyboard flight',mint);
  assert.ok(mint.takeoff>1&&mint.flying&&Math.abs(mint.held-mint.cruise)<.05&&mint.slow<mint.fast);
  // Quality is visual only. Capture output and check identical physical contacts.
  const originalWidth=await ev('canvas.width');
  for(const [place,quality,model] of [['field','high','glider'],['city','medium','ruby'],['china','low','glider'],['hall','low','dart'],['small','medium','moth']]){
   await ev(`$('model').value='${model}';$('place').value='${place}';$('place').dispatchEvent(new Event('change'));
    $('quality').value='${quality}';$('quality').dispatchEvent(new Event('change'));$('start').click();`);
   await wait(300);
   const timing=await ev(`(async()=>{
    const stamps=[];
    for(let i=0;i<14;i++)stamps.push(await new Promise(requestAnimationFrame));
    const gl=canvas.getContext('webgl');
    return {width:canvas.width,error:gl.getError(),intervals:stamps.slice(1).map((v,i)=>Math.round(v-stamps[i]))};
   })()`);
   assert.equal(timing.error,0);assert.ok(timing.intervals.every(n=>n>0));
   if(quality==='low')assert.ok(timing.width<originalWidth);
   console.log('Chrome frames (ms)',place,quality,timing.intervals.join(','));
   if(process.env.RC_PREVIEW){
    const shot=await cdp('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync('v11-'+place+'.png',Buffer.from(shot.data,'base64'));
   }
   assert.ok(await ev(`['field','city','china'].every(p=>{
     if(p==='china'){
       const t=G.valley.canes[0],s=Object.assign(G.initial(p),{x:t.x,y:1,z:t.z,ground:false});
       return G.step(s,{},0).crashed;
     }
     const t=G.trees[p][0],s=Object.assign(G.initial(p),{x:t.x,y:1,z:t.z,ground:false});
     return G.step(s,{},0).crashed;
   })`));
   await ev("$('reset').click()");
  }
  await ev("$('graphics').open=true");
  async function clickUI(selector){
   const pos=await ev(`(()=>{const e=document.querySelector('${selector}');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,...pos,button:'left',clickCount:1});
  }
  await clickUI('#shadows');
  await ev("$('quality').value='low';$('quality').dispatchEvent(new Event('change'))");
  await cdp('Page.reload');await wait(850);
  assert.ok(await ev("!$('shadows').checked&&$('quality').value==='low'&&canvas.width<"+originalWidth));
  await ev(`Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});
   $('shadows').click();$('quality').value='medium';$('quality').dispatchEvent(new Event('change'))`);
  await clickUI('#start');await wait(200);
  await ev("$('reset').click()");
  console.log('PASS Chrome: graphics options survive reload');
  const frames=new Set();
  for(const [place,model,quality='medium'] of [['hall','moth','low'],['hall','moth','high'],['hall','moth'],['small','moth'],['city','dart'],['field','breeze']]){
    await ev(`$('quality').value="${quality}";$('quality').dispatchEvent(new Event('change'))`);
    await ev(`$('place').value="${place}";$('model').value="${model}";$('place').dispatchEvent(new Event('change'))`);
    assert.equal(await ev('sim.place+"/"+sim.model'),place+'/'+model);
    await ev("$('start').click()");
    await wait(350);
    const pixels=await ev(`(()=>{
      render(sim,view);
      const gl=canvas.getContext('webgl'),bytes=new Uint8Array(4),samples=[];
      for(let x=1;x<16;x++)for(let y=1;y<12;y++){
        gl.readPixels(canvas.width*x/16,canvas.height*y/12,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        samples.push(bytes.join(','));
      }
      return [gl.getError(),new Set(samples).size,samples.join('|')];
    })()`);
    assert.equal(pixels[0],0);assert.ok(pixels[1]>7,place+' scene has detail');
    // Sample consecutive real animation frames during a straight ground roll.
    const report=await ev(`(async()=>{
      const gl=canvas.getContext('webgl'),w=canvas.width,h=canvas.height;
      const buf=new Uint8Array(w*h*4),results=[];
      const older=new Uint8Array(w*h),prior=new Uint8Array(w*h);
      // In the compact court a 5 cm stripe crosses a pixel in a single
      // slow software frame at 5 m/s. Limit travel to under half its width.
      sim.speed=sim.place==='small'?.4:5;keyboardThrottle=.35;
      for(let i=0;i<12;i++){
        await new Promise(requestAnimationFrame);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
        let shadow=0,ground=0,flashes=0;
        for(let y=0;y<h*.4;y+=2)for(let x=0;x<w;x+=2){
          const j=4*(y*w+x);
          if(buf[j]===48&&buf[j+1]===61&&buf[j+2]===72)shadow++;
          if(buf[j]>0)ground++;
          // Count abrupt bright-dark-bright reversals in the near ground.
          const k=y*w+x;
          if(i>1&&Math.abs(buf[j]-older[k])<4&&Math.abs(buf[j]-prior[k])>36)flashes++;
          older[k]=prior[k];prior[k]=buf[j];
        }
        results.push([sim.z,shadow,ground,gl.getError(),flashes]);
      }
      return results;
    })()`);
    console.log(place,quality,'shadow samples',report.map(r=>r[1]).join(','),'peak reversal fraction',Math.max(...report.map(r=>r[4]/r[2])));
    assert.ok(report.at(-1)[0]>report[0][0]);
    assert.ok(report.every(r=>r[1]>50&&r[2]>1000&&!r[3]&&r[4]<.005*r[2]));
    const shadows=report.map(r=>r[1]);
    assert.ok(Math.min(...shadows)>.95*Math.max(...shadows));
    if(place==='small'){
      // Track the same painted court points as they move across the screen.
      const checked=await ev(`(async()=>{
        const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
        const uniform=k=>gl.getUniform(p,gl.getUniformLocation(p,k));
        const w=canvas.width,h=canvas.height,buf=new Uint8Array(w*h*4);
        const seen=new Map();let repeats=0,changes=0;
        sim.speed=5;
        for(let i=0;i<12;i++){
          await new Promise(requestAnimationFrame);
          render(sim,view);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
          const eye=uniform('eye'),scale=uniform('scale');
          for(const x of [-.8,-.55,.55,.8])for(const z of [-9.5,-9.25,-9,-8.75,-8.5,-8.35]){
            const dot=k=>uniform(k).reduce((sum,c,j)=>sum+c*([x,0,z][j]-eye[j]),0);
            const depth=dot('forward');
            const u=Math.floor(w/2*(1+scale[0]*dot('right')/depth));
            const v=Math.floor(h/2*(1+scale[1]*dot('up')/depth));
            if(depth<.1||u<1||u>=w-1||v<1||v>=h-1)continue;
            const id=x+','+z,red=buf[4*(v*w+u)];
            if(seen.has(id)){
              repeats++;
              if(Math.abs(red-seen.get(id))>36)changes++;
            }
            seen.set(id,red);
          }
        }
        return {repeats,changes};
      })()`);
      console.log('Small hall moving court samples',checked);
      assert.ok(checked.repeats>30&&checked.changes===0);
    }
    for(const mode of ['acro','angle']){
      await ev(`$('mode').value='${mode}';$('mode').dispatchEvent(new Event('change'))`);
      assert.equal(await ev('running && sim.mode'),mode);
      assert.ok((await ev("document.querySelector('.scene-foot span').textContent")).endsWith(mode.toUpperCase()));
      assert.ok((await ev("$('mode-help').textContent")).includes(mode==='acro'?'вращения':'выравнивания'));
    }
    await ev("$('camera').click()");
    assert.equal(await ev('view'),'fpv');
    await ev("window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyC'}))");
    assert.equal(await ev('view'),'los');
    const eyes=await ev(`(async()=>{
      const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM),out=[];
      for(let i=0;i<6;i++){
        await new Promise(requestAnimationFrame);
        out.push(['eye','forward','scale'].map(k=>Array.from(gl.getUniform(p,gl.getUniformLocation(p,k)))));
      }
      return out;
    })()`);
    assert.ok(eyes.every(r=>String(r[0])===String(eyes[0][0])));
    assert.ok(eyes.every(r=>String(r[2])===String(eyes[0][2])&&Math.abs(r[2][1]-1.55)<1e-5));
    if(place==='small'){
      assert.ok(eyes[0][0].every((v,i)=>Math.abs(v-[7,1.67,-12.9][i])<.001));
      assert.ok(await ev("document.querySelector('.scene-foot span').textContent.includes('Малый зал')"));
    }
    if(place==='hall')assert.ok(eyes[0][0][0]>34&&eyes[0][0][2]<-57);
    assert.notDeepEqual(eyes[0][1],eyes.at(-1)[1]);
    await ev("$('camera').click()");
    assert.equal(await ev('view'),'chase');
    if(quality==='medium')frames.add(pixels[2]);
    await ev("$('reset').click()");
  }
  // Drive the real ACRO integrator at fixed time steps. Read the WebGL camera
  // after every rendered step, including both sides of the signed angle wrap.
  for(const [control,angle] of [['pitch','pitch'],['roll','bank']]){
    const run=await ev(`(async()=>{
      const s=Object.assign(G.initial('field','breeze','acro'),{ground:false,y:90,speed:19});
      const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
      const vec=k=>Array.from(gl.getUniform(p,gl.getUniformLocation(p,k)));
      const samples=[];
      for(let i=0;i<170;i++){
        G.step(s,{throttle:.85,${control}:1},1/60);
        render(s,'chase',1/60);
        const eye=vec('eye'),origin=[s.x,s.y,s.z];
        samples.push([s.${angle},vec('forward'),vec('up'),vec('right'),eye.map((v,j)=>v-origin[j])]);
        if(i%12===0||Math.abs(s.${angle})>3)await new Promise(requestAnimationFrame);
      }
      return samples;
    })()`);
    const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
    const wrap=run.findIndex(r=>r[0]<0);
    assert.ok(wrap>3&&run[wrap-1][0]>3&&run[wrap][0]<-3);
    assert.ok(run.slice(wrap).some(r=>r[0]>0));
    assert.ok(run[wrap][2][1]<-.9);
    assert.ok(run[wrap][4][1]<-.25);
    const lag=run.map(([target,f,u,r])=>{
      const actual=control==='pitch'?Math.atan2(f[1],u[1])+.18:Math.atan2(-r[1],u[1]/Math.cos(.18));
      return Math.atan2(Math.sin(target-actual),Math.cos(target-actual));
    });
    assert.ok(lag[wrap]>.05&&lag.every(a=>Math.abs(a)<.31),'bounded lag around the full turn');
    for(let i=1;i<run.length;i++){
      const [,f,u,r,boom]=run[i];
      assert.ok(Math.abs(dot(f,u))+Math.abs(dot(r,u))+Math.abs(dot(f,r))<.00001);
      assert.ok(Math.abs(Math.hypot(...boom)-Math.hypot(1.72,.61))<.151);
      assert.ok(dot(boom,f)<-1.63);
      for(let j=1;j<=3;j++)assert.ok(dot(run[i-1][j],run[i][j])>.995);
    }
    console.log('PASS Chrome: Chase',control,'up.y near wrap',run.slice(wrap-2,wrap+3).map(r=>r[2][1].toFixed(3)));
  }
  assert.ok(await ev(`(()=>{
    const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
    const eye=()=>gl.getUniform(p,gl.getUniformLocation(p,'eye'));
    const a=Object.assign(G.initial('small'),{x:7.2,y:.24,z:-13});
    for(let i=0;i<36;i++){
      a.pitch=i*Math.PI/18;a.bank=2*a.pitch;
      render(a,'chase',1/60);
      const [x,y,z]=eye();
      if(!(y>.08&&y<7&&Math.abs(x)<8&&Math.abs(z)<14))return false;
    }
    const b=G.buildings[0],s=Object.assign(G.initial('city'),{x:b.x,y:4,z:b.z+b.d/2+1.2});
    render(s,'chase');
    return eye()[2]>b.z+b.d/2;
  })()`));
  const response=await ev(`(()=>{
    const gl=canvas.getContext('webgl'),p=gl.getParameter(gl.CURRENT_PROGRAM);
    const vec=k=>gl.getUniform(p,gl.getUniformLocation(p,k));
    const s=Object.assign(G.initial('field'),{ground:false,y:12});
    const frame=()=>{render(s,'chase',1/60);return s.z-vec('eye')[2]-1.72};
    frame();s.z+=.6;
    const fast=frame(),half=frame();
    for(let i=0;i<24;i++)frame();
    const settled=frame();
    s.bank=.45;frame();
    const delay=s.bank-Math.asin(-vec('right')[1]);
    for(let i=0;i<36;i++)frame();
    return {fast,half,settled,delay,end:s.bank-Math.asin(-vec('right')[1])};
  })()`);
  console.log('Chase response',response);
  assert.ok(response.fast>.06&&response.fast<.15&&response.half<response.fast&&Math.abs(response.settled)<.001);
  assert.ok(response.delay>.1&&response.delay<.24&&Math.abs(response.end)<.001);
  // Enter both modes from the actual selector with the same airborne state.
  for(const mode of ['acro','angle']){
    const bank=await ev(`(async()=>{
      $('start').click();
      Object.assign(sim,{ground:false,y:70,speed:18,bank:.75});
      $('mode').value='${mode}';$('mode').dispatchEvent(new Event('change'));
      for(let i=0;i<14;i++)await new Promise(requestAnimationFrame);
      const result=sim.bank;
      $('reset').click();
      if(sim.mode!=='${mode}')throw Error('mode reset');
      return result;
    })()`);
    assert.ok(mode==='acro'?Math.abs(bank-.75)<.001:bank<.7);
  }
  console.log('PASS Chrome: airborne ACRO holds bank, ANGLE levels, reset retains mode');
  const impactPeak=await ev(`(async()=>{
    $('start').click();Object.assign(sim,{battery:9,ground:false,y:.13,vy:-5,speed:9});
    for(let i=0;i<12;i++){
      await new Promise(requestAnimationFrame);
      if(effects.floor.gain.value>0)return effects.floor.gain.value;
    }
    return 0;
  })()`);
  assert.ok(impactPeak>0);
  await wait(300);
  assert.ok(await ev("sim.crashed&&!sim.finished&&running&&sim.bank!==0&&$('battery').textContent==='9'"));
  for(let i=0;i<100&&await ev('running');i++)await wait(100);
  await state("suspended");
  assert.ok(await ev("sim.finished&&!running&&!$('overlay').hidden"));
  await ev("$('start').click()");
  await wait(200);
  assert.ok(await ev("!sim.crashed&&$('battery').textContent==='100'"));
  await ev("$('reset').click()");
  console.log('PASS Chrome: crash animation, battery HUD and restart');
  assert.equal(frames.size,4);
  console.log('PASS Chrome: four distinct WebGL scenes and aircraft selections');
  await ev('document.getElementById("start").click()');assert.equal(await ev('document.getElementById("overlay").hidden'),true);
  assert.equal(await ev('document.activeElement.id'),'scene');
  await ev('window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyW",bubbles:true}))');await wait(700);
  assert.ok(Number(await ev('document.getElementById("power").textContent'))>0);
  await ev('window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyW"}));document.getElementById("camera").click()');
  assert.match(await ev('document.getElementById("camera").textContent'),/FPV/);
  await ev('document.getElementById("reset").click()');assert.equal(await ev('document.getElementById("overlay").hidden'),false);
  await ev('window.mockPad={id:"Mock USB Joystick",index:0,axes:[.5,-.4,.2,-1]};Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[window.mockPad]})');await wait(250);
  assert.equal(await ev('document.getElementById("controller").value'),'');
  await ev("$('controller').value='0';$('controller').dispatchEvent(new Event('change'))");
  assert.deepEqual(await pitchKeys(),[.4,.4]);
  await ev("document.querySelector('[data-axis=pitch] input').click()");
  assert.deepEqual(await pitchKeys(),[-.4,-.4]);
  assert.equal(await ev('invertKeys.checked'),true);
  await ev("document.querySelector('[data-axis=pitch] input').click()");
  assert.deepEqual(await pitchKeys(),[.4,.4]);
  assert.equal(await ev('input.pitch.invert'),true);
  console.log('PASS Chrome: USB pitch independent from keyboard inversion');
  assert.equal(await ev('document.getElementById("controller").value'),'0');
  await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  assert.equal(await ev('document.getElementById("power").textContent'),'100');
  await ev('document.getElementById("start").click()');await wait(200);
  await ev('window.mockPad=null');await wait(200);assert.equal(await ev('document.getElementById("overlay").hidden'),false);
  assert.match(await ev('document.getElementById("game-state").textContent'),/отключилась/);
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await wait(200);
  assert.ok(await ev('document.documentElement.scrollWidth <= innerWidth+1'));
  await ev("$('mute').click()");
  await cdp('Page.reload');
  await wait(700);
  assert.ok(await ev("invertKeys.checked&&$('volume').value==='23'&&$('mute').getAttribute('aria-pressed')==='true'&&!effects.context"));
  assert.deepEqual(errors,[]);
  console.log('PASS Chrome: local secure context, Gamepad API, keyboard, camera, mock USB pad, disconnect, mobile width and no JS exceptions');
 }finally{
  ws?.close();
  if(child.exitCode===null&&child.signalCode===null){
   const exited=new Promise(resolve=>child.once('exit',resolve));
   child.kill();await exited;
  }
  fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:150});
 }
})().catch(e=>{console.error(e);process.exitCode=1;child.kill()});
