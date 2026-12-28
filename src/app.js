'use strict';
const G=RCGame,$=id=>document.getElementById(id);
const canvas=$('scene'),key=new Set();
const settingsKey='rcfield-preferences-v1';
const legacyKeys=['rcfield-axes-v1','rcfield-sound-v1','rcfield-keyboard-invert','rcfield-keyboard-selected'];
const invertKeys=$('keyboard-invert');
const views={chase:'Chase · сзади',fpv:'FPV · из кабины',los:'LOS · с земли'};
function unavailable(){
 $('storage-status').textContent='Хранилище недоступно. Настройки действуют до закрытия страницы.';
}
function readSetting(key){
 try{return JSON.parse(localStorage.getItem(key))}catch(err){
  if(!(err instanceof SyntaxError))unavailable();
  return null;
 }
}
const aux=[$('aux-pause'),$('aux-reset')],auxBindings=['',''];
const auxHint=$('aux-hint');
let latch=[],auxLearning=null;
const auxText=()=>{auxHint.textContent='Выбери АВТО и нажми кнопку или переведи переключатель пульта. Оси стиков не учитываются.'};
function auxValue(p,value){
 const n=Number(value.slice(1)),b=p.buttons?.[n];
 return !value?0:value[0]==='b'?(b?.pressed?1:b?.value??(b?0:undefined)):p.axes[n]*(value[0]==='-'?-1:1);
}
function auxSignals(p){
 const signals=new Map(),used=new Set(Object.values(input).map(a=>a.axis));
 // Prefer actual HID buttons if the device reports both button and axis.
 for(let i=0;i<Math.min(p.buttons?.length??0,32);i++)signals.set('b'+i,auxValue(p,'b'+i));
 for(let i=0;i<Math.min(p.axes.length,32);i++)if(!used.has(i)){
  for(const sign of ['+','-'])signals.set(sign+i,auxValue(p,sign+i));
 }
 return signals;
}
function cancelAuxLearn(message){
 if(!auxLearning)return;
 aux[auxLearning.index].value=auxBindings[auxLearning.index];auxLearning=null;latch=[];
 if(message)auxHint.textContent=message;else auxText();
}
function clearAux(){cancelAuxLearn();aux.forEach((a,i)=>a.value=auxBindings[i]='');latch=[];auxText()}
function commitAux(index,value){
 const other=1-index;
 if(value&&auxBindings[other]===value)aux[other].value=auxBindings[other]='';
 aux[index].value=auxBindings[index]=value;latch=[];save();
}
function startAuxLearn(index){
 const p=pads().find(i=>i.index===padIndex&&i.id===activeId);
 if(!p){aux[index].value=auxBindings[index];auxHint.textContent='Подключи и выбери пульт.';return}
 if(running)pause('Настройка AUX');
 auxLearning={index,id:p.id,pad:p.index,until:performance.now()+20000,held:new Map([...auxSignals(p)].map(([key,v])=>[key,v>.65]))};
 aux[index].value='auto';latch=[];
 auxHint.textContent='АВТО: нажми нужную кнопку или переведи переключатель. Ожидаю 20 с…';
}
for(const [index,select] of aux.entries()){
 select.add(new Option('Отключено',''));select.add(new Option('АВТО','auto'));
 for(let i=0;i<32;i++){
  select.add(new Option('Axis '+i+' +','+'+i));
  select.add(new Option('Axis '+i+' −','-'+i));
  select.add(new Option('Кнопка '+i,'b'+i));
 }
 select.onchange=()=>{
  const value=select.value;
  cancelAuxLearn();
  if(value==='auto')startAuxLearn(index);
  else{commitAux(index,value);auxText()}
 };
}
function pollAux(p){
 if(!p||document.hidden||!document.hasFocus()||$('hangar').open||$('releases').open){
  cancelAuxLearn('Автоопределение отменено. Выбери АВТО ещё раз.');latch=[];return;
 }
 if(auxLearning){
  const l=auxLearning;
  if(l.id!==p.id||l.pad!==p.index||performance.now()>=l.until){cancelAuxLearn('Автоопределение завершено без назначения. Попробуй ещё раз.');return}
  for(const [key,v] of auxSignals(p)){
   if(!Number.isFinite(v))continue;
   const was=l.held.get(key),active=v>(was?.32:key[0]==='b'?.65:.8);
   l.held.set(key,active);
   if(was===false&&active){
    if(auxBindings[1-l.index]===key){auxHint.textContent='Этот вход уже назначен. Нажми другую кнопку или переключатель.';continue}
    auxLearning=null;commitAux(l.index,key);
    auxHint.textContent='Назначено: '+aux[l.index].selectedOptions[0].textContent+'. Отпусти переключатель.';
    return;
   }
  }
  return; // Learning input must not trigger pause or reset.
 }
 const edges=auxBindings.map((value,i)=>{
  const was=latch[i],v=auxValue(p,value);
  latch[i]=Number.isFinite(v)?v>(was?.32:.65):undefined;
  return was===false&&latch[i]===true;
 });
 if(edges[1])reset();
 else if(edges[0])running?pause():play();
}
function loadSettings(){
 let data=readSetting(settingsKey);
 if(!data||typeof data!=='object'||Array.isArray(data)){
  const audio=readSetting(legacyKeys[1]);
  data={axes:readSetting(legacyKeys[0]),level:audio?.level,muted:audio?.muted,
   invert:readSetting(legacyKeys[2])};
  // v0.9 only recorded a keyboard flag. Never guess a joystick from false.
 }
 // Migrate the old signed left/right strengths to the new unsigned scale.
 if(data.windSchema!==2&&['-2','-1','0','1','2'].includes(data.wind))data.wind=String(Math.abs(Number(data.wind))===2?3:Math.abs(Number(data.wind)));
 for(const id of ['place','model','mode','quality','weather','wind']){
  const select=$(id);
  if(['weather','wind'].includes(id)&&!Array.from(select.options).some(o=>o.value===data[id])){
   select.selectedIndex=Math.floor(Math.random()*select.length);
   continue;
  }
  select.value=Array.from(select.options).some(o=>o.value===data[id])?data[id]:select.options[0].value;
 }
 aux.forEach((a,i)=>{a.value=Array.isArray(data.aux)&&typeof data.aux[i]==='string'?data.aux[i]:'';if(!a.value||a.value==='auto'||i&&a.value===aux[0].value)a.value='';auxBindings[i]=a.value});
 const axes=G.defaults();
 for(const name of Object.keys(axes)){
  const a=data.axes?.[name];
  if(Number.isInteger(a?.axis)&&a.axis>=0&&a.axis<32)axes[name].axis=a.axis;
  if(typeof a?.invert==='boolean')axes[name].invert=a.invert;
 }
 for(const [id,value] of [['fog-intensity',data.fogIntensity],['rain-intensity',data.rainIntensity]])$(id).value=['low','medium','high'].includes(value)?value:'medium';
 $('shadows').checked=data.shadows!==false;
 $('wind-gusts').checked=data.windGusts===true;
 $('wind-variable').checked=data.windVariable===true;
 invertKeys.checked=data.invert===true;
 $('touch-invert').checked=data.touchInvert===true;
 $('touch-mode').checked=typeof data.touch==='boolean'?data.touch:!data.device&&matchMedia('(pointer:coarse)').matches;
 return {axes,view:typeof data.view==='string'&&Object.hasOwn(views,data.view)?data.view:'chase',
  device:typeof data.device==='string'&&data.device.trim()&&data.device.length<=512?data.device:null,
  muted:data.muted===true,level:Number.isInteger(data.level)&&data.level>=0&&data.level<=100?data.level:35};
}
// Keep the user's fleet independent of preference resets.
const fleetKey='rcfield-fleet-v1',fleet=new Map();
const storedFleet=readSetting(fleetKey);
if(Array.isArray(storedFleet)){
 for(const entry of storedFleet){
  if(G.validCopy(entry)&&typeof entry.id==='string'&&/^copy-[a-z0-9-]{1,48}$/.test(entry.id))fleet.set(entry.id,entry);
 }
}
function populateFleet(){
 for(const opt of [...$('model').options])if(opt.value.startsWith('copy-'))opt.remove();
 for(const c of fleet.values())$('model').add(new Option(c.name+' · копия',c.id));
}
function selectedPlane(){
 const id=$('model').value,c=fleet.get(id);
 const plane=G.initial($('place').value,c?.base??id,$('mode').value);
 if(c)plane.custom=G.customize(c);
 return plane;
}
const tasks=G.missions.list,recordsKey='rcfield-results-v1';
const records={},storedRecords=readSetting(recordsKey);
let freeChoice=null;
tasks.forEach(({id,title},i)=>{
 const n=storedRecords?.[id];
 if(Number.isInteger(n)&&n>=0&&n<=1000)records[id]=n;
 $('mission').add(new Option((i+1)+' · '+title,id));
});
function task(){return tasks.find(t=>t.id===$('mission').value)}
function chooseTask(){
 const t=task();
 if(t&&!freeChoice)freeChoice={place:$('place').value,model:$('model').value};
 for(const id of ['place','model']){
  $(id).disabled=!!t;
  if(t)$(id).value=t[id];
  else if(freeChoice)$(id).value=freeChoice[id];
 }
 if(!t)freeChoice=null;
 $('garage').disabled=!!t;
 setup();
}
$('mission').onchange=chooseTask;
$('next').onclick=()=>{$('mission').selectedIndex++;chooseTask()};
$('exit-mission').onclick=()=>{$('mission').value='';chooseTask()};
function missionInfo(){
 const t=task(),m=sim.mission;
 $('lesson').hidden=$('exit-mission').hidden=!t;
 $('next').hidden=$('score').hidden=$('mission-hud').hidden=true;
 if(!t)return;
 const done=m.status!=='active',won=m.status==='won';
 const record=records[t.id]??'—';
 $('best').textContent='Рекорд '+record+' / 1000 · Пройдено '+Object.keys(records).length+' из '+tasks.length;
 $('lesson-brief').textContent=t.brief;
 document.querySelector('.eyebrow').textContent='МИССИЯ '+$('mission').selectedIndex+' / '+tasks.length+' · '+(t.place==='lake'?'ЧАЙКА':'БРИЗ');
 document.querySelector('.start h2').textContent=done?(won?'Выполнено':'Неудача'):t.title;
 document.querySelector('.start p:last-of-type').textContent=done?m.hint:t.brief+' Норматив '+t.par+' с.';
 $('score').hidden=false;
 $('score').textContent=done?(won?m.score+' / 1000 · Чистота '+m.clean+' + время '+m.timePoints:'0 / 1000')+' · '+sim.elapsed.toFixed(1)+' с · Рекорд '+record:'Рекорд '+record+' / 1000';
 if(done)$('start').textContent='Повторить';
 $('next').hidden=!won||t===tasks.at(-1);
}
function updateTask(prev){
 const m=sim.mission;
 G.missions.update(sim,prev);
 if(m.status!=='active'){
  if(m.status==='won'&&m.score>(records[m.id]??-1)){
   records[m.id]=m.score;
   try{localStorage.setItem(recordsKey,JSON.stringify(records))}catch{unavailable()}
  }
  pause(m.hint);return;
 }
 $('mission-hud').hidden=false;
 $('mission-clock').textContent=sim.elapsed.toFixed(1)+' с / '+m.par+' с · '+m.index+'/'+m.gates.length+' · Штраф '+m.penalty;
 $('objective').textContent=m.hint;
}
populateFleet();
const preferences=loadSettings();
let sim=selectedPlane(),input=preferences.axes,
 padIndex=null,running=false,view=preferences.view,keyboardThrottle=0,last=0;
const invertTouch=$('touch-invert'),touch=$('touch-mode'),sticks=$('sticks');
const virtual={throttle:0,yaw:0,roll:0,pitch:0};
const padsUI=['left-stick','right-stick'].map((id,index)=>{
 const el=$(id),x=index?'roll':'yaw',y=index?'pitch':'throttle';
 let owner=null;
 function drawKnob(){
  const height=index?virtual.pitch:virtual.throttle*2-1;
  el.style.setProperty('--x',50+38*virtual[x]+'%');
  el.style.setProperty('--y',50-38*height+'%');
 }
 function move(e){
  if(owner!==e.pointerId)return;
  const r=el.getBoundingClientRect();
  const axis=v=>G.clamp((v-.5)/.38,-1,1);
  virtual[x]=axis((e.clientX-r.left)/r.width);
  const up=axis(1-(e.clientY-r.top)/r.height);
  virtual[y]=index?up:(up+1)/2;
  drawKnob();
 }
 function release(cancel){
  const pid=owner;owner=null;
  if(pid!==null&&el.hasPointerCapture(pid))el.releasePointerCapture(pid);
  virtual[x]=0;
  if(index||cancel)virtual[y]=0;
  drawKnob();
 }
 el.onpointerdown=e=>{
  if(owner!==null||!running||!touch.checked||padIndex!==null||e.button!==0)return;
  e.preventDefault();el.setPointerCapture(e.pointerId);owner=e.pointerId;move(e);
 };
 el.onpointermove=move;
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{
  if(owner===e.pointerId)release(e.type!=='pointerup');
 };
 return release;
});
function clearSticks(){
 padsUI.forEach(release=>release(true));
 sticks.hidden=!running||!touch.checked||padIndex!==null;
}
invertTouch.onchange=()=>{controlHint();save()};
touch.onchange=()=>{
 preferredId=activeId=padIndex=null;$('controller').value='';keyboardThrottle=0;
 if(running)pause('Устройство изменено');
 refreshPitch();save();
};
let padUnavailable=false,preferredId=touch.checked?null:preferences.device,activeId=null;
function save(){
 // Persist only explicit preferences. Flight state and Gamepad indices are transient.
 const data={touchInvert:invertTouch.checked,touch:touch.checked,weather:$('weather').value,fogIntensity:$('fog-intensity').value,rainIntensity:$('rain-intensity').value,wind:$('wind').value,windSchema:2,windGusts:$('wind-gusts').checked,windVariable:$('wind-variable').checked,quality:$('quality').value,shadows:$('shadows').checked,place:$('place').value,model:$('model').value,mode:$('mode').value,view,
  aux:auxBindings.slice(),axes:input,invert:invertKeys.checked,device:preferredId,level:Number($('volume').value),
  muted:$('mute').getAttribute('aria-pressed')==='true'};
 if(freeChoice)Object.assign(data,freeChoice);
 try{localStorage.setItem(settingsKey,JSON.stringify(data))}catch{unavailable()}
}
function refreshPitch(){
 if(auxLearning&&(padIndex!==auxLearning.pad||activeId!==auxLearning.id))cancelAuxLearn('Устройство изменено.');
 latch=[];$('aux').hidden=padIndex===null;
 if(!running)clearSticks();
 const keyboard=padIndex===null&&!touch.checked;
 controlHint();deviceStatus();
 $('controller').options[0].text=touch.checked?'Экранные стики':'Клавиатура';
 for(const el of document.querySelectorAll('#axes select,#axes label,#defaults,#raw-panel,#use-keys'))el.hidden=padIndex===null;
 $('use-keys').hidden=keyboard;
 invertKeys.closest('label').hidden=!keyboard;
 $('pitch-keys').hidden=!keyboard;
 $('pitch-keys').textContent=invertKeys.checked?'↓ нос вверх · ↑ вниз':'↑ нос вверх · ↓ вниз';
}
function changeKeyboardPitch(value){
 if(padIndex===null)preferredId=null;
 invertKeys.checked=value;
 save();
 const hint=document.querySelector('.start p:last-of-type');
 hint.textContent=hint.textContent.replace(/[↑↓]/,value?'↓':'↑');
 refreshPitch();
 if(running&&padIndex===null)canvas.focus({preventScroll:true});
}
invertKeys.onchange=()=>changeKeyboardPitch(invertKeys.checked);
const names={roll:'Крен',pitch:'Тангаж',yaw:'Рыскание',throttle:'Газ'};

function buildAxes(){
 $('axes').replaceChildren();for(const k of Object.keys(input)){const el=document.createElement('div');el.className='axis';el.innerHTML='<div class="axis-top"><span class="axis-name">'+names[k]+'</span><select aria-label="Ось: '+names[k]+'"></select><label><input type="checkbox" aria-label="Инверсия: '+names[k]+'"> Инв.</label></div><div class="axis-track"><i></i></div><span class="axis-text">0%</span>';el.dataset.axis=k;
 const select=el.querySelector('select');for(let i=0;i<32;i++){const opt=document.createElement('option');opt.value=i;opt.textContent='Axis '+i;select.append(opt)}select.value=input[k].axis;select.onchange=()=>{input[k].axis=Number(select.value);save()};const inv=el.querySelector('input');inv.checked=input[k].invert;inv.onchange=()=>{
  if(padIndex===null)return;
  input[k].invert=inv.checked;save();
  if(running)canvas.focus({preventScroll:true});
 };$('axes').append(el)}
 refreshPitch();
}
buildAxes();$('defaults').onclick=()=>{input=G.defaults();clearAux();buildAxes();save()};
function pads(){
 try{
  const list=Array.from(navigator.getGamepads()).filter(p=>p&&p.connected!==false);
  padUnavailable=false;
  return list;
 }catch{padUnavailable=true;return []}
}
function deviceStatus(){
 const count=$('controller').options.length-1;
 const message=padUnavailable?'Gamepad API недоступен':padIndex!==null?'Геймпад · '+(activeId||'подключён'):
  count?'Доступно геймпадов: '+count:'Геймпад не подключён';
 $('connection').textContent=message;
 $('connection').classList.toggle('active',padIndex!==null);
 $('pad-status').textContent=padIndex!==null?'Подключён · '+(activeId||'Геймпад'):message;
}
let deviceSignature=null;
function pollDevices(){
 const list=pads(),sig=JSON.stringify([padUnavailable,list.map(p=>[p.index,p.id])]);
 if(sig===deviceSignature)return;
 deviceSignature=sig;
 const matches=preferredId?list.filter(p=>p.id===preferredId):[];
 if(padIndex!==null&&(!list.some(p=>p.index===padIndex&&p.id===activeId)||matches.length>1)){
  padIndex=null;activeId=null;keyboardThrottle=0;
  if(running)pause('Аппаратура отключилась или изменилась');
 }
 if(!running&&padIndex===null&&matches.length===1){
  padIndex=matches[0].index;activeId=preferredId;keyboardThrottle=0;
 }
 const sel=$('controller');sel.replaceChildren(new Option('Клавиатура',''));
 for(const p of list)sel.add(new Option(p.id||('Джойстик '+p.index),String(p.index)));
 sel.value=padIndex===null?'':String(padIndex);refreshPitch();
}
$('controller').onchange=e=>{
 const list=pads(),chosen=list.find(p=>String(p.index)===e.target.value);
 touch.checked=false;
 padIndex=chosen?.index??null;activeId=chosen?.id??null;
 preferredId=activeId?.trim()&&list.filter(p=>p.id===activeId).length===1?activeId:null;
 refreshPitch();keyboardThrottle=0;if(running)pause('Устройство изменено');save();
};
$('use-keys').onclick=()=>{
 $('controller').value='';
 $('controller').dispatchEvent(new Event('change'));
 $('controller').focus();
};
window.addEventListener('gamepadconnected',pollDevices);window.addEventListener('gamepaddisconnected',pollDevices);
const effects=createEffects($('volume'),$('mute'),$('level'),preferences,save);
for(const id of ['volume','mute'])$(id).addEventListener('pointerup',()=>{if(running)requestAnimationFrame(()=>canvas.focus({preventScroll:true}))});
function batteryStopped(){return sim.battery<=0&&sim.speed<=0&&sim.ground&&(!sim.crashed||sim.finished)}
function pause(msg='Пауза'){running=false;clearSticks();effects.setActive(false);const empty=!sim.mission&&batteryStopped();$('flight-start').hidden=empty;$('battery-end').hidden=!empty;$('overlay').hidden=false;$('start').textContent=sim.finished?'Начать заново':'Продолжить';$('game-state').textContent=empty?'АКБ разряжена':msg;$('pause').textContent='▶';key.clear();missionInfo()}
function play(){cancelAuxLearn();if((sim.mission&&sim.mission.status!=='active')||sim.finished||batteryStopped())reset();running=true;clearSticks();effects.setActive(true);last=0;$('overlay').hidden=true;$('pause').textContent='Ⅱ';$('game-state').textContent='В полёте';canvas.focus({preventScroll:true})}
function atmosphere(){
 const outside=!sim.mission&&G.outdoors(sim.place);
 $('outside').hidden=!outside;
 sim.weather=outside?$('weather').value:'clear';
 sim.fogDensity={low:.45,medium:1,high:2.2}[$('fog-intensity').value]??1;
 sim.rainDensity={low:.45,medium:1,high:1.5}[$('rain-intensity').value]??1;
 for(const name of ['fog','rain']){const visible=outside&&sim.weather===name;$(name+'-intensity-option').hidden=!visible;$(name+'-intensity').disabled=!visible}
 if(sim.weather==='rain')sim.storm??=createStorm(sim.elapsed);
 else sim.storm=null;
 const level=outside?Number($('wind').value):0,strong=level===3,gusts=strong&&$('wind-gusts').checked,variable=level>0&&$('wind-variable').checked;
 $('wind-variable-option').hidden=!level;$('wind-variable').disabled=!level;
 $('wind-gust-option').hidden=!strong;$('wind-gusts').disabled=!strong;
 $('wind-hud').hidden=!outside;
 if(!sim.windState||sim.wind!==level||sim.windGusts!==gusts||sim.windVariable!==variable)G.configureWind(sim,level,gusts,Math.floor(Math.random()*0x100000000),variable);
 renderWindHUD();
}
$('weather').onchange=$('fog-intensity').onchange=$('rain-intensity').onchange=$('wind').onchange=$('wind-gusts').onchange=$('wind-variable').onchange=()=>{
 atmosphere();save();
 if(running)canvas.focus({preventScroll:true});
};
function reset(){cancelAuxLearn();sim=selectedPlane();if(task())G.missions.start(sim,task().id);atmosphere();keyboardThrottle=sim.throttle;pause('Готов к полёту');$('start').textContent='Начать полёт'}
function camera(){
 view={chase:'fpv',fpv:'los',los:'chase'}[view];
 $('scene-camera').textContent=$('camera').textContent=views[view];save();
 if(running)canvas.focus({preventScroll:true});
}
function updateMode(){
 sim.mode=$('mode').value;
 document.querySelector('.scene-foot span').textContent=[$('place'),$('model')].map(el=>el.selectedOptions[0].textContent.split(' · ')[0]).join(' · ')+' · '+sim.mode.toUpperCase();
 $('mode-help').textContent={
  angle:'Стики задают крен и тангаж. Отпусти их для выравнивания.',
  acro:'Стики задают скорость вращения. Отпусти их для остановки вращения без выравнивания.'
 }[sim.mode];
 if(running)canvas.focus({preventScroll:true});
}
$('mode').onchange=()=>{updateMode();save()};
$('start').onclick=play;$('battery-reset').onclick=reset;$('reset').onclick=reset;$('camera').onclick=camera;$('pause').onclick=()=>running?pause():play();
window.addEventListener('keydown',e=>{if($('hangar').open||$('releases').open)return;const pitchArrow=running&&padIndex===null&&['ArrowUp','ArrowDown'].includes(e.code);
 const checkbox=e.target.type==='checkbox';
 if(/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)&&!(pitchArrow&&(checkbox||e.target.tagName==='BUTTON')))return;
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyC','KeyA','KeyD','KeyW','KeyS','KeyR'].includes(e.code)){e.preventDefault();if(!e.repeat&&e.code==='Space'){running?pause():play();return}if(!e.repeat&&e.code==='KeyC'){camera();return}if(!e.repeat&&e.code==='KeyR'){reset();return}key.add(e.code)}});
window.addEventListener('keyup',e=>key.delete(e.code));window.addEventListener('blur',()=>{key.clear();if(running)pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)pause()});
const pressed=k=>key.has(k)?1:0;
function getControls(dt){const p=pads().find(i=>i.index===padIndex&&i.id===activeId);
 pollAux(p);
 $('axis-info').textContent=p?'Доступно осей: '+p.axes.length+'. Двигай стиками и выбери соответствующую ось.':touch.checked?'Активны экранные стики.':'Настройки осей сохраняются в браузере. Подключи джойстик для проверки.';
 if(p){if($('raw-panel').open) $('raw-axes').textContent=Array.from(p.axes,(v,i)=>'Axis '+i+': '+(Number.isFinite(v)?v.toFixed(2):'—')).join('  ·  ');return G.controls(p.axes,input)}
 $('raw-axes').textContent='Нет данных';
 // Keep the knob under the finger. Only transform the outgoing touch command.
 if(touch.checked)return {...virtual,pitch:invertTouch.checked?-virtual.pitch:virtual.pitch};
 if(running)keyboardThrottle=G.clamp(keyboardThrottle+(pressed('KeyW')-pressed('KeyS'))*dt*.55,0,1);
 return {roll:pressed('ArrowRight')-pressed('ArrowLeft'),pitch:(pressed('ArrowUp')-pressed('ArrowDown'))*(invertKeys.checked?-1:1),yaw:pressed('KeyD')-pressed('KeyA'),throttle:keyboardThrottle};
}
function renderWindHUD(){
 const w=G.windInfo(sim),deg=(w.dir*180/Math.PI%360+360)%360;
 const direction=['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'][Math.round(deg/45)%8];
 const speed=w.speed.toFixed(1).replace('.',',');
 const shown=w.speed>0?direction+' · '+String(Math.round(deg)%360).padStart(3,'0')+'°':'Штиль';
 const arrow=$('wind-arrow');arrow.textContent=w.speed>0?'↑':'–';
 arrow.style.transform='rotate('+(w.speed>0?(w.dir-sim.heading)*180/Math.PI:0)+'deg)';
 $('wind-speed').textContent=speed;$('wind-direction').textContent=shown;
 $('wind-gust-now').hidden=!w.gusting;
 $('wind-hud').setAttribute('aria-label','Ветер '+speed+' м/с, '+shown+(w.gusting?', порыв':''));
}
function monitor(c){
 renderWindHUD();
 $('pitch-angle').textContent=Math.round(sim.pitch*180/Math.PI)+'°';
 $('battery').textContent=Math.ceil(sim.battery);
 $('battery').classList.toggle('low',sim.battery<=15);
 for(const k of Object.keys(input)){const el=document.querySelector('[data-axis="'+k+'"]');const v=c[k],i=el.querySelector('i');if(k==='throttle'){i.style.left='0%';i.style.width=100*v+'%'}else{i.style.left=(50+50*Math.min(0,v))+'%';i.style.width=Math.abs(v)*50+'%'}el.querySelector('.axis-text').textContent=Math.round(v*100)+'%'}$('speed').textContent=Math.round(Math.max(0,sim.speed)*3.6);$('ground-speed').textContent=Math.round(sim.groundSpeed*3.6);$('height').textContent=Math.max(0,Math.round(sim.y-G.clearance(sim.model)));$('power').textContent=Math.round(c.throttle*100)}
let W=0,H=0,dpr=1;
let resolutionFactor=1,slowFrames=0,fastFrames=0;
const qualityInfo=$('quality-info'),normalHint=qualityInfo.textContent;
function resize(){
 const r=canvas.getBoundingClientRect(),quality=$('quality').value;
 const native=window.devicePixelRatio||1;
 W=r.width;H=r.height;
 dpr=Math.min(2,native*({low:.7,medium:1,high:1.35,ultra:1.45}[quality]));
 let hint=normalHint;
 if(quality==='ultra'){
  const budget=Math.sqrt(3200000/Math.max(1,W*H));
  dpr=Math.min(dpr,budget,4096/Math.max(1,W,H))*resolutionFactor;
  hint='Улучшенные материалы и тени. Адаптивное разрешение · '+Math.round(W*dpr)+' × '+Math.round(H*dpr)+'.';
 }
 if(qualityInfo.textContent!==hint)qualityInfo.textContent=hint;
 const width=Math.max(1,Math.round(W*dpr)),height=Math.max(1,Math.round(H*dpr));
 if(canvas.width!==width)canvas.width=width;
 if(canvas.height!==height)canvas.height=height;
}
// Use raw frame intervals only for graphics. Keep the selected preset and physics clock.
function adaptResolution(ms){
 if(!running||$('quality').value!=='ultra'||ms<=0)return;
 slowFrames=ms>37?slowFrames+(ms>80?3:1):Math.max(0,slowFrames-2);
 fastFrames=ms<21?fastFrames+1:0;
 if(slowFrames<24&&fastFrames<240)return;
 const factor=G.clamp(resolutionFactor+(slowFrames>=24?-.15:.05),.55,1);
 slowFrames=fastFrames=0;
 if(factor!==resolutionFactor){resolutionFactor=factor;resize()}
}
new ResizeObserver(resize).observe(canvas);resize();
const viewport=canvas.closest('.view'),expand=$('expand');
const supported=()=>document.fullscreenEnabled&&viewport.requestFullscreen;
const expanded=()=>document.fullscreenElement===viewport||viewport.classList.contains('in-page');
function syncScreen(){
 const on=expanded();
 document.body.classList.toggle('expanded',on);
 expand.textContent=on?(document.fullscreenElement===viewport?'Выйти · Esc':'Свернуть во вкладке · Esc'):supported()?'⛶ На весь экран':'Развернуть во вкладке';
 expand.setAttribute('aria-pressed',String(on));
 $('scene-camera').hidden=!on;
 requestAnimationFrame(()=>{
  previous='';resize();
  (running?canvas:expand).focus({preventScroll:true});
 });
}
async function exitScreen(){
 if(document.fullscreenElement===viewport){
  try{await document.exitFullscreen()}catch{syncScreen()}
 }else{viewport.classList.remove('in-page');syncScreen()}
}
expand.onclick=async()=>{
 if(expanded())return exitScreen();
 if(supported()){
  try{await viewport.requestFullscreen();return}catch{}
 }
 viewport.classList.add('in-page');syncScreen();
};
$('scene-camera').onclick=camera;
document.addEventListener('fullscreenchange',syncScreen);
window.addEventListener('keydown',e=>{
 if(!$('releases').open&&e.key==='Escape'&&expanded()&&!e.repeat)exitScreen();
});
if(!supported())expand.textContent='Развернуть во вкладке';

let render;
try{render=createScene(canvas)}catch(err){
 document.querySelector('.start h2').textContent='Нужен WebGL';
 document.querySelector('.start p:last-of-type').textContent='Включи аппаратное ускорение в Chrome и перезапусти браузер.';
 $('start').disabled=true;
 throw err;
}
function setup(){
 $('garage').textContent=fleet.has($('model').value)?'Изменить или скопировать':'Настроить копию';
 reset();updateMode();$('scene-camera').textContent=$('camera').textContent=views[view];
 const title=id=>$(id).selectedOptions[0].textContent.split(' · ')[0];

 document.querySelector('.start h2').textContent=title('model');
 document.querySelector('.eyebrow').textContent=$('place').selectedOptions[0].textContent;
 controlHint();
}
function controlHint(){
 if(sim.mission){if(!running)missionInfo();return}
 $('touch-pitch-option').hidden=!touch.checked;
 $('touch-direction').textContent=invertTouch.checked?'Правый вниз поднимает нос.':'Правый вверх поднимает нос.';
 document.querySelector('.start p:last-of-type').textContent=(touch.checked?'Слева добавь газ, затем плавно '+(invertTouch.checked?'опусти':'подними')+' правый стик. ':'W — разгон, '+(invertKeys.checked?'↓':'↑')+' — поднять нос. ')+(sim.place==='lake'?'«Чайка» стартует на воде, остальные модели — на восточной полосе.':sim.place==='china'?'Держись над рекой. Впереди между скалами откроется проход.':sim.place==='small'?'Зал 28 × 16 м, потолок 7 м. Выбери «Мяту» или «Рубин» и начинай поворот сразу после взлёта.':sim.place==='hall'?'Ангар 72 × 118 м. Попробуй «Планер» и начни разворот до ворот.':'Для поворота плавно накрени самолёт.');
}
$('place').onchange=$('model').onchange=()=>{setup();save()};
$('clear-settings').onclick=()=>{
 if(task())$('exit-mission').click();
 pause();
 clearAux();
 for(const id of ['place','model','mode','quality','weather','wind'])$(id).selectedIndex=0;
 $('fog-intensity').value=$('rain-intensity').value='medium';$('shadows').checked=true;$('wind-gusts').checked=false;$('wind-variable').checked=false;resize();previous='';
 view='chase';padIndex=activeId=preferredId=null;deviceSignature=null;
 touch.checked=false;invertTouch.checked=false;invertKeys.checked=false;input=G.defaults();effects.reset();
 buildAxes();pollDevices();setup();
 try{
  for(const key of [...legacyKeys,settingsKey])localStorage.removeItem(key);
  $('storage-status').textContent='Настройки сброшены';
 }catch{unavailable()}
};
setup();save();
let previous='';
$('quality').onchange=$('shadows').onchange=()=>{
 resolutionFactor=1;slowFrames=fastFrames=0;
 previous='';resize();save();
 if(running)canvas.focus({preventScroll:true});
};
function draw(dt){
 const signature=[sim.mission?.id,sim.mission?.index,W,H,dpr,sim.place,sim.model,sim.x,sim.y,sim.z,sim.pitch,sim.bank,sim.heading,sim.spin,sim.custom?.paint,sim.weather,sim.fogDensity,sim.rainDensity,sim.wind,sim.windState?.dir,sim.windState?.speed,sim.elapsed,view].join('/');
 if(previous!==signature||running)render(sim,view,dt);
 previous=signature;
 if(running)$('game-state').textContent=sim.crashed?'Падение':!sim.battery?'АКБ разряжена':sim.afloat?'На воде':sim.skim?'Скольжение':sim.ground?'На земле':sim.stall?'Малая скорость':'В полёте';
}
function frame(t){
 if(last)adaptResolution(t-last);
 const dt=last?Math.min(.05,(t-last)/1000):0;last=t;
 pollDevices();const c=getControls(dt);
 if(running){
  const falling=sim.crashed;
  const prev=sim.mission&&{x:sim.x,y:sim.y,z:sim.z,ground:sim.ground,afloat:sim.afloat,vy:sim.vy,bank:sim.bank};
  G.step(sim,c,dt);
  sim.storm?.update(sim.elapsed,G.windInfo(sim));
  effects.update(sim,!falling&&sim.crashed,view);
  if(prev)updateTask(prev);
  else if(batteryStopped())pause('АКБ разряжена');
  else if(sim.finished)pause('Полёт окончен');
 }
 monitor(c);draw(dt);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Workshop drafts stay separate from the paused flight until saved.
{
 const dialog=$('hangar'),form=$('editor'),name=$('nickname'),paint=$('paint');
 const labels={weight:'Вес',thrust:'Тяга',agility:'Манёвренность',capacity:'Запас АКБ',drain:'Расход заряда'};
 const fields=Object.keys(labels);
 let base,current,preview;
 for(const k of fields){
  const [min,max]=G.ranges[k],row=document.createElement('label');
  row.innerHTML=labels[k]+' <output for="trait-'+k+'"></output><input type="range" id="trait-'+k+'" min="'+min+'" max="'+max+'">';
  $('traits').append(row);
  const slider=$('trait-'+k);
  slider.oninput=()=>row.querySelector('output').value=slider.value+'%';
 }
 function draft(){
  const c={base,name:name.value.trim(),color:paint.value};
  for(const k of fields)c[k]=Number($('trait-'+k).value);
  return c;
 }
 function showPaint(){
  const s=G.initial('field',base);
  s.heading=Number($('orbit').value)*Math.PI/180;
  s.custom=G.customize({...draft(),name:'preview'});
  preview??=createScene($('preview'));
  preview(s,'preview');
 }
 function fill(c){
  paint.value=c?.color??G.colors[base];
  for(const k of fields){
   const slider=$('trait-'+k);
   slider.value=c?.[k]??100;slider.oninput();
  }
  showPaint();
 }
 paint.oninput=$('orbit').oninput=showPaint;
 $('stock').onclick=()=>fill(null);
 $('garage').onclick=()=>{
  if(running)pause();
  current=fleet.get($('model').value);
  base=current?.base??$('model').value;
  const title=$('model').querySelector('option[value="'+base+'"]').textContent.split(' · ')[0];
  $('origin').textContent='Основа · '+title+' · '+Math.round(G.models[base].span*100)+' см';
  name.value=current?.name??title+' '+(fleet.size+1);
  $('copy-error').textContent='';
  $('apply-copy').textContent=current?'Сохранить изменения':'Создать копию';
  $('remove-copy').hidden=$('duplicate').hidden=!current;
  form.hidden=false;$('confirm-delete').hidden=true;
  dialog.showModal();fill(current);name.focus();name.select();
 };
 $('cancel-copy').onclick=()=>dialog.close();
 function commit(next,id){
  try{localStorage.setItem(fleetKey,JSON.stringify([...next.values()]))}
  catch{
   form.hidden=false;$('confirm-delete').hidden=true;
   $('copy-error').textContent='Не удалось сохранить. Проверь доступ к хранилищу и свободное место.';
   return;
  }
  fleet.clear();for(const [key,c] of next)fleet.set(key,c);
  populateFleet();$('model').value=id;dialog.close();setup();save();
 }
 function apply(asNew){
  const c=draft();
  if(!G.validCopy(c)){$('copy-error').textContent='Проверь имя и значения шкал.';return}
  c.id=asNew?'copy-'+crypto.randomUUID():current.id;
  if([...fleet.values()].some(other=>other.id!==c.id&&other.name===c.name)){
   if(!asNew){$('copy-error').textContent='Это имя уже занято.';return}
   let n=2;
   const stem=c.name.slice(0,20);
   while([...fleet.values()].some(other=>other.name===stem+' '+n))n++;
   c.name=stem+' '+n;
  }
  commit(new Map(fleet).set(c.id,c),c.id);
 }
 form.onsubmit=e=>{e.preventDefault();apply(!current)};
 $('duplicate').onclick=()=>apply(true);
 $('remove-copy').onclick=()=>{
  if(!current)return;
  $('delete-name').textContent='«'+current.name+'» будет удалена. Исходная модель останется.';
  form.hidden=true;$('confirm-delete').hidden=false;$('keep').focus();
 };
 $('keep').onclick=()=>{form.hidden=false;$('confirm-delete').hidden=true;$('remove-copy').focus()};
 $('erase').onclick=()=>{
  if(!current||$('confirm-delete').hidden||!dialog.open)return;
  const next=new Map(fleet);next.delete(current.id);commit(next,base);
 };
}


// Native modal keeps focus inside and leaves the flight paused on dismissal.
$('version').onclick=()=>{
 if(running)pause();
 else key.clear();
 $('releases').showModal();
 $('release-list').scrollTop=0;
};
$('close-releases').onclick=()=>$('releases').close();
$('releases').onclose=()=>$('version').focus({preventScroll:true});
