'use strict';
const G=RCGame,$=id=>document.getElementById(id);
const canvas=$('scene'),key=new Set();
let sim=G.initial($('place').value,$('model').value,$('mode').value),input=G.defaults(),padIndex=null,running=false,view="chase",keyboardThrottle=0,last=0;
let stored;try{stored=JSON.parse(localStorage.getItem('rcfield-axes-v1'))}catch{}
if(stored)for(const k of Object.keys(input)){let a=stored[k];if(a&&Number.isInteger(a.axis)&&a.axis>=0&&a.axis<32&&typeof a.invert==='boolean')input[k]=a}
const invertKeys=$('keyboard-invert');
let keyboardSelected=false;
try{
 invertKeys.checked=localStorage.getItem('rcfield-keyboard-invert')==='true';
 keyboardSelected=localStorage.getItem('rcfield-keyboard-selected')==='true';
}catch{}
function preferKeyboard(value){
 keyboardSelected=value;
 try{localStorage.setItem('rcfield-keyboard-selected',String(value))}catch{}
}
function refreshPitch(){
 const group=document.querySelector('[data-axis="pitch"]');
 const keyboard=padIndex===null;
 group.querySelector('select').hidden=keyboard;
 const toggle=group.querySelector('input');
 toggle.checked=keyboard?invertKeys.checked:input.pitch.invert;
 toggle.setAttribute('aria-label',keyboard?'Инверсия тангажа клавиатуры':'Инверсия тангажа USB');
 toggle.nextSibling.textContent=keyboard?' Инв. ↑/↓':' Инв. USB';
 $('pitch-keys').textContent=invertKeys.checked?'↓ нос вверх · ↑ вниз':'↑ нос вверх · ↓ вниз';
 $('use-keys').hidden=keyboard;
}
function changeKeyboardPitch(value){
 if(padIndex===null)preferKeyboard(true);
 invertKeys.checked=value;
 try{localStorage.setItem('rcfield-keyboard-invert',String(value))}catch{}
 const hint=document.querySelector('.start p:last-of-type');
 hint.textContent=hint.textContent.replace(/[↑↓]/,value?'↓':'↑');
 refreshPitch();
 if(running&&padIndex===null)canvas.focus({preventScroll:true});
}
invertKeys.onchange=()=>changeKeyboardPitch(invertKeys.checked);
const names={roll:'Крен',pitch:'Тангаж',yaw:'Рыскание',throttle:'Газ'};
function save(){try{localStorage.setItem('rcfield-axes-v1',JSON.stringify(input))}catch{}}
function buildAxes(){
 $('axes').replaceChildren();for(const k of Object.keys(input)){const el=document.createElement('div');el.className='axis';el.innerHTML='<div class="axis-top"><span class="axis-name">'+names[k]+'</span><select aria-label="Ось: '+names[k]+'"></select><label><input type="checkbox" aria-label="Инверсия: '+names[k]+'"> Инв.</label></div><div class="axis-track"><i></i></div><span class="axis-text">0%</span>';el.dataset.axis=k;
 const select=el.querySelector('select');for(let i=0;i<32;i++){const opt=document.createElement('option');opt.value=i;opt.textContent='Axis '+i;select.append(opt)}select.value=input[k].axis;select.onchange=()=>{input[k].axis=Number(select.value);save()};const inv=el.querySelector('input');inv.checked=input[k].invert;inv.onchange=()=>{
  if(k==='pitch'&&padIndex===null)return changeKeyboardPitch(inv.checked);
  input[k].invert=inv.checked;save();
  if(running)canvas.focus({preventScroll:true});
 };$('axes').append(el)}
 refreshPitch();
}
buildAxes();$('defaults').onclick=()=>{input=G.defaults();buildAxes();save()};
function pads(){try{return Array.from(navigator.getGamepads?.()||[]).filter(Boolean)}catch{return []}}
let deviceSignature='';
function pollDevices(){
 const list=pads(),sig=list.map(p=>p.index+':'+p.id).join('|');if(sig===deviceSignature)return;deviceSignature=sig;
 if(padIndex!==null&&!list.some(p=>p.index===padIndex)){padIndex=null;keyboardThrottle=0;if(running)pause('Аппаратура отключилась')}
 if(!running&&!keyboardSelected&&padIndex===null&&list.length===1){padIndex=list[0].index;keyboardThrottle=0;}
 const sel=$('controller');sel.replaceChildren(new Option('Клавиатура',''));for(const p of list)sel.add(new Option(p.id||('Джойстик '+p.index),String(p.index)));sel.value=padIndex===null?'':String(padIndex);refreshPitch();
}
$('controller').onchange=e=>{padIndex=e.target.value===''?null:Number(e.target.value);preferKeyboard(padIndex===null);refreshPitch();keyboardThrottle=0;if(running)pause('Устройство изменено')};
$('use-keys').onclick=()=>{
 $('controller').value='';
 $('controller').dispatchEvent(new Event('change'));
 $('controller').focus();
};
window.addEventListener('gamepadconnected',pollDevices);window.addEventListener('gamepaddisconnected',pollDevices);
const effects=createEffects($('volume'),$('mute'),$('level'));
for(const id of ['volume','mute'])$(id).addEventListener('pointerup',()=>{if(running)requestAnimationFrame(()=>canvas.focus({preventScroll:true}))});
function pause(msg='Пауза'){running=false;effects.setActive(false);$('overlay').hidden=false;$('start').textContent=sim.finished?'Начать заново':'Продолжить';$('game-state').textContent=msg;$('pause').textContent='▶';key.clear()}
function play(){if(sim.finished)reset();running=true;effects.setActive(true);last=0;$('overlay').hidden=true;$('pause').textContent='Ⅱ';$('game-state').textContent='В полёте';canvas.focus({preventScroll:true})}
function reset(){sim=G.initial($('place').value,$('model').value,$('mode').value);keyboardThrottle=0;pause('Готов к полёту');$('start').textContent='Начать полёт'}
const views={chase:'Chase · сзади',fpv:'FPV · из кабины',los:'LOS · с земли'};
function camera(){
 view={chase:'fpv',fpv:'los',los:'chase'}[view];
 $('camera').textContent=views[view];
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
$('mode').onchange=updateMode;
$('start').onclick=play;$('reset').onclick=reset;$('camera').onclick=camera;$('pause').onclick=()=>running?pause():play();
window.addEventListener('keydown',e=>{const pitchArrow=running&&padIndex===null&&['ArrowUp','ArrowDown'].includes(e.code);
 const checkbox=e.target.type==='checkbox';
 if(/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)&&!(pitchArrow&&(checkbox||e.target.tagName==='BUTTON')))return;
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyC','KeyA','KeyD','KeyW','KeyS','KeyR'].includes(e.code)){e.preventDefault();if(!e.repeat&&e.code==='Space'){running?pause():play();return}if(!e.repeat&&e.code==='KeyC'){camera();return}if(!e.repeat&&e.code==='KeyR'){reset();return}key.add(e.code)}});
window.addEventListener('keyup',e=>key.delete(e.code));window.addEventListener('blur',()=>{key.clear();if(running)pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)pause()});
const pressed=k=>key.has(k)?1:0;
function getControls(dt){const p=pads().find(i=>i.index===padIndex);
 $('connection').textContent=p?'USB · '+(p.id||'Джойстик'):'Аппаратура не подключена';$('connection').classList.toggle('active',!!p);
 $('axis-info').textContent=p?'Доступно осей: '+p.axes.length+'. Двигай стиками и выбери соответствующую ось.':'Настройки осей сохраняются в браузере. Подключи джойстик для проверки.';
 if(p){if($('raw-panel').open) $('raw-axes').textContent=Array.from(p.axes,(v,i)=>'Axis '+i+': '+(Number.isFinite(v)?v.toFixed(2):'—')).join('  ·  ');return G.controls(p.axes,input)}
 $('raw-axes').textContent='Нет данных';
 if(running)keyboardThrottle=G.clamp(keyboardThrottle+(pressed('KeyW')-pressed('KeyS'))*dt*.55,0,1);
 return {roll:pressed('ArrowRight')-pressed('ArrowLeft'),pitch:(pressed('ArrowUp')-pressed('ArrowDown'))*(invertKeys.checked?-1:1),yaw:pressed('KeyD')-pressed('KeyA'),throttle:keyboardThrottle};
}
function monitor(c){
 $('pitch-angle').textContent=Math.round(sim.pitch*180/Math.PI)+'°';
 $('battery').textContent=Math.ceil(sim.battery);
 $('battery').classList.toggle('low',sim.battery<=15);
 for(const k of Object.keys(input)){const el=document.querySelector('[data-axis="'+k+'"]');const v=c[k],i=el.querySelector('i');if(k==='throttle'){i.style.left='0%';i.style.width=100*v+'%'}else{i.style.left=(50+50*Math.min(0,v))+'%';i.style.width=Math.abs(v)*50+'%'}el.querySelector('.axis-text').textContent=Math.round(v*100)+'%'}$('speed').textContent=Math.round(sim.speed*3.6);$('height').textContent=Math.max(0,Math.round(sim.y-G.clearance(sim.model)));$('power').textContent=Math.round(c.throttle*100)}
let W=0,H=0,dpr=1;
function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=r.width;H=r.height;canvas.width=Math.max(1,Math.round(W*dpr));canvas.height=Math.max(1,Math.round(H*dpr));}
new ResizeObserver(resize).observe(canvas);resize();
let render;
try{render=createScene(canvas)}catch(err){
 document.querySelector('.start h2').textContent='Нужен WebGL';
 document.querySelector('.start p:last-of-type').textContent='Включи аппаратное ускорение в Chrome и перезапусти браузер.';
 $('start').disabled=true;
 throw err;
}
function setup(){
 reset();updateMode();view='chase';$('camera').textContent=views[view];
 const title=id=>$(id).selectedOptions[0].textContent.split(' · ')[0];

 document.querySelector('.start h2').textContent=title('model');
 document.querySelector('.eyebrow').textContent=$('place').selectedOptions[0].textContent;
 document.querySelector('.start p:last-of-type').textContent='W — разгон, '+(invertKeys.checked?'↓':'↑')+' — поднять нос. '+(sim.place==='small'?'Зал 28 × 16 м, потолок 7 м. Выбери «Мяту» и начинай поворот сразу после взлёта.':sim.place==='hall'?'Для зала выбери «Мяту». После взлёта снизь газ и начни разворот.':'Для поворота плавно накрени самолёт.');
}
$('place').onchange=$('model').onchange=setup;
setup();
let previous='';
function draw(dt){
 const signature=[W,H,dpr,sim.place,sim.model,sim.x,sim.y,sim.z,sim.pitch,sim.bank,sim.heading,sim.spin,view].join('/');
 if(previous!==signature||running)render(sim,view,dt);
 previous=signature;
 if(running)$('game-state').textContent=sim.crashed?'Падение':!sim.battery?'АКБ разряжена':sim.ground?'На земле':sim.stall?'Малая скорость':'В полёте';
}
function frame(t){let dt=last?Math.min(.05,(t-last)/1000):0;last=t;pollDevices();let c=getControls(dt);if(running){const falling=sim.crashed;G.step(sim,c,dt);effects.update(sim,!falling&&sim.crashed,view);if(sim.finished)pause('Полёт окончен')}monitor(c);draw(dt);requestAnimationFrame(frame)}
requestAnimationFrame(frame);
