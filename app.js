'use strict';
const G=RCGame,$=id=>document.getElementById(id);
const canvas=$('scene'),ctx=canvas.getContext('2d'),key=new Set();
let sim=G.initial(),input=G.defaults(),padIndex=null,running=false,fpv=false,keyboardThrottle=0,last=0;
let stored;try{stored=JSON.parse(localStorage.getItem('rcfield-axes-v1'))}catch{}
if(stored)for(const k of Object.keys(input)){let a=stored[k];if(a&&Number.isInteger(a.axis)&&a.axis>=0&&a.axis<32&&typeof a.invert==='boolean')input[k]=a}
const names={roll:'Крен',pitch:'Тангаж',yaw:'Рыскание',throttle:'Газ'};
function save(){try{localStorage.setItem('rcfield-axes-v1',JSON.stringify(input))}catch{}}
function buildAxes(){
 $('axes').replaceChildren();for(const k of Object.keys(input)){const el=document.createElement('div');el.className='axis';el.innerHTML='<div class="axis-top"><span class="axis-name">'+names[k]+'</span><select aria-label="Ось: '+names[k]+'"></select><label><input type="checkbox" aria-label="Инверсия: '+names[k]+'"> Инв.</label></div><div class="axis-track"><i></i></div><span class="axis-text">0%</span>';el.dataset.axis=k;
 const select=el.querySelector('select');for(let i=0;i<32;i++){const opt=document.createElement('option');opt.value=i;opt.textContent='Axis '+i;select.append(opt)}select.value=input[k].axis;select.onchange=()=>{input[k].axis=Number(select.value);save()};const inv=el.querySelector('input');inv.checked=input[k].invert;inv.onchange=()=>{input[k].invert=inv.checked;save()};$('axes').append(el)}
}
buildAxes();$('defaults').onclick=()=>{input=G.defaults();buildAxes();save()};
function pads(){try{return Array.from(navigator.getGamepads?.()||[]).filter(Boolean)}catch{return []}}
let deviceSignature='';
function pollDevices(){
 const list=pads(),sig=list.map(p=>p.index+':'+p.id).join('|');if(sig===deviceSignature)return;deviceSignature=sig;
 if(padIndex!==null&&!list.some(p=>p.index===padIndex)){padIndex=null;keyboardThrottle=0;if(running)pause('Аппаратура отключилась')}
 if(padIndex===null&&list.length===1){padIndex=list[0].index;keyboardThrottle=0;}
 const sel=$('controller');sel.replaceChildren(new Option('Клавиатура',''));for(const p of list)sel.add(new Option(p.id||('Джойстик '+p.index),String(p.index)));sel.value=padIndex===null?'':String(padIndex);
}
$('controller').onchange=e=>{padIndex=e.target.value===''?null:Number(e.target.value);keyboardThrottle=0;if(running)pause('Устройство изменено')};
window.addEventListener('gamepadconnected',pollDevices);window.addEventListener('gamepaddisconnected',pollDevices);
function pause(msg='Пауза'){running=false;$('overlay').hidden=false;$('start').textContent=sim.crashed?'Начать заново':'Продолжить';$('game-state').textContent=msg;$('pause').textContent='▶';key.clear()}
function play(){if(sim.crashed)sim=G.initial();running=true;last=0;$('overlay').hidden=true;$('pause').textContent='Ⅱ';$('game-state').textContent='В полёте';canvas.focus({preventScroll:true})}
function reset(){sim=G.initial();keyboardThrottle=0;pause('Готов к полёту');$('start').textContent='Начать полёт'}
function camera(){fpv=!fpv;$('camera').textContent=fpv?'Вид: FPV':'Вид: сзади'}
$('start').onclick=play;$('reset').onclick=reset;$('camera').onclick=camera;$('pause').onclick=()=>running?pause():play();
window.addEventListener('keydown',e=>{if(/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName))return;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyC','KeyA','KeyD','KeyW','KeyS','KeyR'].includes(e.code)){e.preventDefault();if(!e.repeat&&e.code==='Space'){running?pause():play();return}if(!e.repeat&&e.code==='KeyC'){camera();return}if(!e.repeat&&e.code==='KeyR'){reset();return}key.add(e.code)}});
window.addEventListener('keyup',e=>key.delete(e.code));window.addEventListener('blur',()=>{key.clear();if(running)pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)pause()});
const pressed=k=>key.has(k)?1:0;
function getControls(dt){const p=pads().find(i=>i.index===padIndex);
 $('connection').textContent=p?'USB · '+(p.id||'Джойстик'):'Аппаратура не подключена';$('connection').classList.toggle('active',!!p);
 $('axis-info').textContent=p?'Доступно осей: '+p.axes.length+'. Двигай стиками и выбери соответствующую ось.':'Настройки осей сохраняются в браузере. Подключи джойстик для проверки.';
 if(p){if($('raw-panel').open) $('raw-axes').textContent=Array.from(p.axes,(v,i)=>'Axis '+i+': '+(Number.isFinite(v)?v.toFixed(2):'—')).join('  ·  ');return G.controls(p.axes,input)}
 $('raw-axes').textContent='Нет данных';
 if(running)keyboardThrottle=G.clamp(keyboardThrottle+(pressed('KeyW')-pressed('KeyS'))*dt*.55,0,1);
 return {roll:pressed('ArrowRight')-pressed('ArrowLeft'),pitch:pressed('ArrowUp')-pressed('ArrowDown'),yaw:pressed('KeyD')-pressed('KeyA'),throttle:keyboardThrottle};
}
function monitor(c){for(const k of Object.keys(input)){const el=document.querySelector('[data-axis="'+k+'"]');const v=c[k],i=el.querySelector('i');if(k==='throttle'){i.style.left='0%';i.style.width=100*v+'%'}else{i.style.left=(50+50*Math.min(0,v))+'%';i.style.width=Math.abs(v)*50+'%'}el.querySelector('.axis-text').textContent=Math.round(v*100)+'%'}$('speed').textContent=Math.round(sim.speed*3.6);$('height').textContent=Math.max(0,Math.round(sim.y-.9));$('power').textContent=Math.round(c.throttle*100)}
let W=0,H=0,dpr=1;
function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=r.width;H=r.height;canvas.width=Math.max(1,Math.round(W*dpr));canvas.height=Math.max(1,Math.round(H*dpr));ctx.setTransform(dpr,0,0,dpr,0,0)}
new ResizeObserver(resize).observe(canvas);resize();
function draw(){
 if(!W||!H)return;const s=sim,cs=Math.cos(s.heading),sn=Math.sin(s.heading),cx=s.x-sn*(fpv?-1:14),cz=s.z-cs*(fpv?-1:14),cy=s.y+(fpv?.3:5.2);
 const pitch=fpv?s.pitch:-.16,cp=Math.cos(pitch),sp=Math.sin(pitch),f=Math.min(W,H)*.92,hor=H*.49;
 const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#487eac');sky.addColorStop(.52,'#b7d9de');sky.addColorStop(1,'#86a398');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 const horizon=hor+f*Math.tan(pitch);ctx.fillStyle='#77946f';ctx.fillRect(0,horizon,W,H-horizon);
 const project=(x,y,z)=>{let dx=x-cx,dy=y-cy,dz=z-cz,h=dx*cs-dz*sn,v=dx*sn+dz*cs,iy=dy*cp-v*sp,depth=dy*sp+v*cp;if(depth<.1)return null;return{x:W/2+h*f/depth,y:hor-iy*f/depth,d:depth}};
 const poly=(verts,fill,stroke)=>{const a=verts.map(p=>project(...p));if(a.some(p=>!p))return;ctx.beginPath();a.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}};
 const line=(a,b)=>{let p=project(...a),q=project(...b);if(p&&q){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke()}};
 // Hand-drawn field, distant ridgeline and runway. No maps or real coordinates.
 ctx.fillStyle='#66877c';ctx.beginPath();ctx.moveTo(0,horizon);for(let i=0;i<=30;i++)ctx.lineTo(i*W/30,horizon-12-19*Math.abs(Math.sin(i*.68+s.heading*.4))-9*Math.sin(i*.3));ctx.lineTo(W,horizon);ctx.closePath();ctx.fill();
 ctx.lineWidth=.7;ctx.strokeStyle='#e2edbc36';const x0=Math.floor(s.x/20)*20,z0=Math.floor(s.z/20)*20;
 for(let i=-16;i<=16;i++)for(let j=-16;j<16;j++){line([x0+i*20,0,z0+j*20],[x0+i*20,0,z0+(j+1)*20]);line([x0+j*20,0,z0+i*20],[x0+(j+1)*20,0,z0+i*20])}
 for(let z=155;z>=-100;z-=5){poly([[-5,.035,z],[5,.035,z],[5,.035,z-5],[-5,.035,z-5]],'#525d60');if(z%15===5)poly([[-.16,.045,z],[.16,.045,z],[.16,.045,z-5],[-.16,.045,z-5]],'#f6f0d7');for(const sign of [-1,1])poly([[sign*4.65,.045,z],[sign*4.83,.045,z],[sign*4.83,.045,z-5],[sign*4.65,.045,z-5]],'#e5ddbd')}
 for(let i=0;i<36;i++){const x=((i*83)%390)-195,z=((i*131)%500)-170;if(Math.abs(x)<20)continue;const p=project(x,0,z),q=project(x,3.8,z);if(!p||!q||p.d<3)continue;const radius=Math.min(50,f*1.6/p.d);ctx.fillStyle='#344d3f';ctx.fillRect(p.x-radius*.13,q.y,radius*.26,p.y-q.y);ctx.beginPath();ctx.ellipse(q.x,q.y,radius*.8,radius,0,0,Math.PI*2);ctx.fillStyle=i%2?'#456348':'#547350';ctx.fill()}
 if(!fpv){const p=project(s.x,s.y,s.z);if(p){const scale=Math.min(1.7,Math.max(.7,H/580));ctx.save();ctx.translate(p.x,p.y);ctx.rotate(s.bank);ctx.scale(scale,scale);ctx.shadowColor='#18222266';ctx.shadowBlur=10;ctx.fillStyle='#e9eee5';ctx.beginPath();ctx.moveTo(-92,0);ctx.lineTo(-80,-9);ctx.lineTo(-15,-12);ctx.lineTo(-8,-27);ctx.lineTo(8,-27);ctx.lineTo(15,-12);ctx.lineTo(80,-9);ctx.lineTo(92,0);ctx.lineTo(15,9);ctx.lineTo(8,21);ctx.lineTo(-8,21);ctx.lineTo(-15,9);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#d5ec6e';ctx.fillRect(-75,-7,11,9);ctx.fillRect(64,-7,11,9);ctx.fillStyle='#23343a';ctx.beginPath();ctx.ellipse(0,-14,7,12,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#e9eee5';ctx.beginPath();ctx.moveTo(-26,12);ctx.lineTo(26,12);ctx.lineTo(18,16);ctx.lineTo(-18,16);ctx.closePath();ctx.fill();ctx.restore()}}
 else{ctx.strokeStyle='#f9fff3aa';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(W/2-26,H/2);ctx.lineTo(W/2-8,H/2);ctx.moveTo(W/2+8,H/2);ctx.lineTo(W/2+26,H/2);ctx.moveTo(W/2,H/2-8);ctx.lineTo(W/2,H/2+8);ctx.stroke()}
}
function frame(t){let dt=last?Math.min(.05,(t-last)/1000):0;last=t;pollDevices();let c=getControls(dt);if(running){G.step(sim,c,dt);if(sim.crashed)pause('Полёт окончен')}monitor(c);draw();requestAnimationFrame(frame)}
requestAnimationFrame(frame);
