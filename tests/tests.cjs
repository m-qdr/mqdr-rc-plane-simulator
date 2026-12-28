const assert=require('node:assert/strict'),g=require(process.argv[2]?require('node:path').resolve(process.argv[2]):'../src/game.js');
let m=g.defaults();
assert.equal(g.controls([],m).throttle,0);
assert.equal(g.controls([.5,-.4,.2,-1],m).throttle,1);
assert.equal(g.controls([0,0,0,1],m).throttle,0);
assert.equal(g.axis(.01),0);
assert.equal(g.axis(3),1);
assert.equal(g.axis(NaN),0);
let s=g.initial();
for(let i=0;i<600;i++)g.step(s,{throttle:1,pitch:.6},1/60);
assert.ok(s.y>1&&!s.ground&&s.speed>8);
let heading=s.heading;for(let i=0;i<60;i++)g.step(s,{throttle:.6,roll:.5},1/60);
assert.ok(s.heading>heading);
for(let i=0;i<20;i++)g.step(s,{throttle:Infinity,roll:NaN},.01);
assert.ok(Object.values(s).filter(v=>typeof v==='number').every(Number.isFinite));
console.log('PASS: input, inversion, dead zone, missing axes, takeoff, turn, finite state');

for(const model in g.models){
 const a=g.initial('hall',model);
 for(let i=0;i<240;i++)g.step(a,{throttle:1,pitch:.4},1/60);
 assert.ok(!a.crashed&&!a.ground&&a.y>g.clearance(model),model);
 const power=a.throttle;
 g.step(a,{},.01);
 assert.ok(a.throttle<power&&a.throttle>.8);
}
const slow=Object.assign(g.initial(),{ground:false,speed:3,y:9});
g.step(slow,{},.05);
assert.ok(slow.stall&&slow.vy<0);
for(const vy of [-1,-4]){
 const a=Object.assign(g.initial(),{ground:false,speed:10,y:g.clearance("breeze")+.01,vy});
 g.step(a,{},.03);
 assert.equal(a.crashed,vy===-4);
 assert.equal(a.ground,vy===-1);
}
for(const [place,pos] of [['hall',{x:37}],['hall',{y:24,ground:false}],['city',{x:g.buildings[0].x,z:g.buildings[0].z}]]){
 const a=Object.assign(g.initial(place),pos);
 g.step(a,{},.02);
 assert.ok(a.crashed);
 assert.equal(g.step(a,{throttle:1},.05).speed,0);
}
console.log('PASS: all aircraft, throttle lag, stall, landing, hall and city collisions');

function airborne(mode){
 return Object.assign(g.initial('field','breeze',mode),{ground:false,y:90,speed:19,bank:.6,pitch:.2});
}
function fly(a,input,n){
 for(let i=0;i<n;i++)g.step(a,{throttle:.85,...input},1/60);
 assert.ok(!a.crashed);
}
const a=airborne('angle'),b=airborne('acro');
fly(a,{},120);fly(b,{},120);
assert.ok(Math.abs(a.bank)+Math.abs(a.pitch)<.01);
assert.ok(Math.abs(b.bank-.6)+Math.abs(b.pitch-.2)<1e-8);
fly(a,{roll:1},120);
assert.ok(Math.abs(a.bank-1.05)<.01);
for(const [stick,angle] of [['roll','bank'],['pitch','pitch']]){
 const ac=airborne('acro');
 ac.bank=0; // isolate a single complete loop or roll for the Euler readout
 let rotation=0;
 for(let i=0;i<165;i++){
  const prev=ac[angle];
  fly(ac,{[stick]:1},1);
  const diff=ac[angle]-prev;
  rotation+=Math.atan2(Math.sin(diff),Math.cos(diff));
 }
 assert.ok(rotation>2*Math.PI,stick);
 fly(ac,{},60);
 const held=ac[angle];
 fly(ac,{},30);
 assert.ok(Math.abs(ac[angle]-held)<.001);
 ac.mode='angle';fly(ac,{},150);
 assert.ok(Math.abs(ac[angle])<.01);
}
// For banked loops, measure the actual change in aircraft coordinates.
// Remove the game's separate bank-induced heading drift before projection.
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
for(const pitch of [0,89.99,90,90.01,135,179.9,180,-179.9,-90,360]){
 for(const bank of [-2.9,-.6,0,.6,2.9])for(const sign of [-1,1]){
  for(const control of ['yaw','pitch','roll']){
   const s=Object.assign(airborne('acro'),{bank,pitch:pitch*Math.PI/180});
   const prev=g.basis(s.heading,s.pitch,s.bank);
   fly(s,{[control]:sign},1);
   const current=g.basis(s.heading-s.turn/60,s.pitch,s.bank);
   const change=dot(control==='pitch'?prev.up:prev.right,control==='roll'?current.up:current.forward);
   assert.ok(change*sign>.001,[pitch,bank,control,change].join(' '));
  }
 }
}
const tilted=airborne('acro');
let swept=0;
for(let i=0;i<165;i++){
 const prev=g.basis(tilted.heading,tilted.pitch,tilted.bank);
 fly(tilted,{pitch:1},1);
 const current=g.basis(tilted.heading-tilted.turn/60,tilted.pitch,tilted.bank);
 swept+=Math.atan2(dot(current.forward,prev.up),dot(current.forward,prev.forward));
}
assert.ok(swept>Math.PI*2);
tilted.mode='angle';fly(tilted,{},180);
assert.ok(Math.abs(tilted.pitch)+Math.abs(tilted.bank)<.01);
console.log('PASS: ANGLE targets and recovery, ACRO neutral and full rolls/loops');

const sizes=['moth','ruby','breeze','dart','glider'];
assert.deepEqual(sizes.map(k=>Math.round(g.scale(k)*2*g.models[k].half*100)),[40,48,80,120,200]);
const speeds=sizes.map(k=>{
 const a=g.initial('field',k);
 fly(a,{throttle:1},120);return a.speed;
});
assert.ok(speeds[0]<speeds[1]&&speeds[1]<speeds[2]&&speeds[2]<speeds[3]);
const full=g.initial(),idle=g.initial(),low=g.initial();
low.battery=10;
for(const a of [full,idle,low])fly(a,{throttle:a===idle?0:1},180);
assert.ok(full.battery<idle.battery&&low.speed<full.speed);
low.battery=.001;fly(low,{throttle:1},60);
assert.equal(low.battery,0);assert.equal(low.throttle,0);
const fall=Object.assign(g.initial('hall'),{ground:false,y:8,z:58.9,speed:12});
g.step(fall,{},.03);
assert.ok(fall.crashed&&!fall.finished);
let bounce=false,slide=false;
for(let i=0;i<360&&!fall.finished;i++){
 g.step(fall,{throttle:1},1/60);
 if(fall.vy>0)bounce=true;
 if(fall.y===g.clearance(fall.model)&&fall.speed>0)slide=true;
}
assert.ok(bounce&&slide&&fall.finished&&fall.bank!==0&&fall.z<58.9);
assert.equal(g.initial().battery,100);
console.log('PASS: span, power, battery drain, depletion, rebound, slide and stop');

assert.equal(g.initial('hall').z,-49);
assert.deepEqual(g.smallHall.observer,[7.35,-13.3]);
assert.deepEqual(g.smallHall.eye,[7,1.67,-12.9]);
for(const model of sizes){
 const start=g.initial('small',model);
 assert.equal(start.z,-10.5);
 g.step(start,{},.01);
 assert.ok(!start.crashed);
 for(const [axis,limit] of [['x',8-g.models[model].span/2],['z',14-1.81*g.scale(model)],['y',7-.87*g.scale(model)]]){
  for(const sign of axis==='y'?[1]:[-1,1]){
   const a=Object.assign(g.initial('small',model),{y:2,z:0,ground:false,[axis]:sign*(limit-.01)});
   g.step(a,{},0);assert.ok(!a.crashed);
   a[axis]=sign*(limit+.01);
   g.step(a,{},0);assert.ok(a.crashed);assert.equal(a[axis],sign*limit);
   for(let i=0;i<200&&!a.finished;i++){
    g.step(a,{},.025);
    assert.ok(Math.abs(a.x)<8&&Math.abs(a.z)<14&&a.y<7);
   }
   assert.ok(a.finished);
  }
 }
}
for(const model of Object.keys(g.models)){
 const k=g.scale(model);
 for(const [axis,limit] of [['x',36-g.models[model].span/2],['z',59-1.81*k],['y',23-.87*k]]){
  for(const sign of axis==='y'?[1]:[-1,1]){
   const a=Object.assign(g.initial('hall',model),{ground:false,y:2,[axis]:sign*(limit-.005)});
   g.step(a,{},0);assert.ok(!a.crashed);
   a[axis]+=sign*.01;g.step(a,{},0);assert.ok(a.crashed);
   assert.equal(a[axis],sign*limit);
   for(let i=0;i<300&&!a.finished;i++){
    g.step(a,{},.025);
    assert.ok(Math.abs(a.x)<36&&Math.abs(a.z)<59&&a.y<23);
   }
   assert.ok(a.finished);
  }
 }
}
const verticalWing=Object.assign(g.initial('hall','glider'),{bank:Math.PI/2,ground:false,y:22.01});
g.step(verticalWing,{},0);assert.ok(verticalWing.crashed&&verticalWing.y===22);
const indoor=g.initial('small','moth');
fly(indoor,{throttle:1,pitch:.5},210);
assert.ok(!indoor.ground&&indoor.y>g.clearance('moth'));
console.log('PASS: both halls, start, corner, wing clearance, ceiling and indoor takeoff');

for(const throttle of [.7,1]){
 const mint=g.initial('field','moth');
 for(let i=1;i<=245;i++)g.step(mint,{throttle:Math.min(throttle,i/110),pitch:1},1/60);
 assert.ok(!mint.ground&&!mint.stall&&mint.y>1);
 fly(mint,{throttle},180);
 const cruise=mint.y;
 fly(mint,{throttle},210);
 assert.ok(Math.abs(mint.y-cruise)<.05&&!mint.stall);
 const speed=mint.speed;
 fly(mint,{throttle:0},90);
 assert.ok(mint.speed<speed&&mint.y<cruise);
}
const wall=Object.assign(g.initial('small','moth'),{ground:false,y:4,z:13.8,speed:8});
g.step(wall,{},.04);
assert.ok(wall.crashed&&!wall.floorHit);
let hits=0;
for(let i=0;i<360;i++){
 g.step(wall,{},1/60);
 if(wall.floorHit){
  hits++;
  assert.equal(wall.y,g.clearance('moth'));
 }
}
assert.ok(wall.finished&&hits>=1&&hits<=3&&!wall.floorHit);
console.log('PASS: Moth throttle ramp, powered cruise, coast and discrete floor contacts');

function obstacle(place,x,y,z,expected=true){
 const s=Object.assign(g.initial(place,'moth'),{x,y,z,ground:false});
 g.step(s,{},0);
 assert.equal(s.crashed,expected,JSON.stringify({place,x,y,z}));
}
for(const scene of ['field','city']){
 const tree=g.trees[scene][0];
 obstacle(scene,tree.x,.8,tree.z);
 for(const c of tree.lobes)obstacle(scene,c.x+c.r*.75,c.y,c.z);
 obstacle(scene,tree.x,tree.h+.6,tree.z,false);
 const fast=Object.assign(g.initial(scene,'moth'),{x:tree.x,y:1,z:tree.z-1,speed:45,ground:false});
 g.step(fast,{},.05);assert.ok(fast.crashed);
 const light=g.lights[0];obstacle(scene,light.x,.34,light.z);
 const b=scene==='city'?g.homes[0]:g.hangars[0];
 obstacle(scene,b.x,2,b.z);obstacle(scene,b.x,b.h+b.rise-.1,b.z);
 obstacle(scene,b.x,b.h+b.rise+.6,b.z,false);
}
const tower=g.buildings[0];
obstacle('city',tower.x,tower.h+1,tower.z);
obstacle('city',tower.x,tower.h+3,tower.z,false);
const coast=model=>{
 const s=Object.assign(g.initial('field',model),{ground:false,speed:16,y:30});
 fly(s,{throttle:0},180);
 return s.y;
};
assert.ok(coast('glider')>coast('breeze'));
console.log('PASS: trunks, canopy lobes, fast crossing, lights, hangars, homes, rooflines and gliding');
for(const model of Object.keys(g.models)){
 const s=g.initial('field',model);
 g.step(s,{pitch:1,roll:-1,yaw:1},.05);
 assert.ok(s.surfaces.pitch>0&&s.surfaces.pitch<1&&s.surfaces.roll<0&&s.surfaces.yaw>0);
 for(let i=0;i<20;i++)g.step(s,{},.05);
 assert.ok(Math.abs(s.surfaces.roll)<1e-6);
}
for(const place of ['field','city','china','hall','small']){
 const drift=dir=>{
  const s=Object.assign(g.initial(place),{ground:false,y:3,speed:10});
  g.configureWind(s,dir===0?0:1,false,123);
  s.windState.dir=dir;
  g.step(s,{},.05);return s.x;
 };
 assert.equal(drift(0),0);
 assert.equal(drift(Math.PI/2)>0&&drift(-Math.PI/2)<0,['field','city','china'].includes(place));
}
for(const base of Object.keys(g.models)){
 const copy={base,name:'Тест',color:'#abcd01',weight:100,thrust:100,capacity:100,drain:100,agility:100};
 const run=edits=>{
  const s=g.initial('field',base);
  s.custom=g.customize({...copy,...edits});
  for(let i=0;i<22;i++)g.step(s,{throttle:1},.05);
  return s;
 };
 const normal=run({});
 assert.equal(normal.custom.paint,0xabcd01);
 assert.equal(normal.custom.thrust,g.models[base].thrust);
 assert.ok(run({weight:130}).speed<normal.speed&&run({thrust:135}).speed>normal.speed);
 assert.ok(run({capacity:150}).battery>normal.battery&&run({drain:140}).battery<normal.battery);
 assert.ok(run({agility:120}).custom.agility>normal.custom.agility);
 for(const bad of [{base:'constructor'},{weight:-2},{capacity:0},{color:'red'},{name:''},{drain:'80'}])
  assert.equal(g.customize({...copy,...bad}),null);
}
console.log('PASS: five immutable bases, custom traits, paint and invalid settings');
{
 const v=g.valley;
 assert.ok(g.outdoors('china'));
 for(const p of v.peaks)assert.ok(v.hit(p.x,p.h*.65,p.z,.2));
 for(const p of v.pagodas){
  assert.ok(v.hit(p.x+4,3.6,p.z,.2));
  assert.ok(!v.hit(p.x+4,1.8,p.z,.2));
 }
 for(const b of v.canes)assert.ok(v.hit(b.x,2,b.z,.2));
 for(let z=-95;z<=140;z++)assert.ok(!v.hit(0,4,z,1));
 const b=v.canes[0],s=Object.assign(g.initial('china','moth'),{ground:false,x:b.x,z:b.z-1,y:2,speed:44});
 g.step(s,{},.05);assert.ok(s.crashed);
 console.log('PASS: China valley passage, spires, pagodas, eaves and swept bamboo contact');
}
{
 const v=g.valley;
 assert.ok(v.falls.length>=3);
 for(const f of v.falls)assert.ok(v.waterAt(f.x,f.z));
 for(const b of v.canes)assert.ok(!v.waterAt(b.x,b.z));
 const s=g.initial('china');
 assert.ok(!v.waterAt(s.x,s.z));
 assert.equal(s.y,g.clearance(s.model)+v.platform.height);
 s.z=-48;g.step(s,{},.016);assert.ok(!s.ground&&!s.inWater);
 for(let i=0;i<120&&!s.inWater;i++)g.step(s,{},1/60);
 assert.ok(s.crashed&&s.inWater);
 for(const model of Object.keys(g.models)){
  const flight=g.initial('china',model);
  for(let i=0;i<350&&flight.ground&&!flight.crashed;i++)g.step(flight,{throttle:1,pitch:.6},1/60);
  assert.ok(!flight.crashed&&!flight.ground&&flight.z< -58.5);
 }
 console.log('PASS: five takeoffs, dry bamboo, plunge pools and river contact');
}
{
 const {spans,towers,wallHit}=g.valley;
 for(const tower of towers){
  assert.ok(wallHit(tower.x,tower.y+3,tower.z,.2));
  assert.ok(!wallHit(tower.x,tower.y+7,tower.z,.2));
 }
 for(const {start:a,end:b,u,v,len,steps} of spans){
  const at=(q,w,h)=>wallHit(a.x+q*len*u+w*v,a.y+q*(b.y-a.y)+h,a.z+q*len*v-w*u,.1);
  const tooth=(Math.floor(steps/2)+.5)/steps;
  assert.ok(at(.5,0,-.2)&&!at(.5,0,.7));
  assert.ok(at(.5,-2,.5)&&at(tooth,2,1.2)&&!at(tooth,2,2));
  assert.ok(!at(tooth-.5/steps,2,1.2));
 }
 const s=Object.assign(g.initial('china','moth'),{x:-16,z:-73.5,y:12.46,ground:false,speed:44,heading:-Math.PI/2});
 g.step(s,{},.05);assert.ok(s.crashed);
 console.log('PASS: wall spans, tower caps, parapet gaps and swept contact');
}
{
 const {falls,spans,towers,cascadePoint,waterAt}=g.valley;
 assert.equal(falls.length,5);
 for(const f of falls){
  let gap=Infinity;
  for(let i=0;i<=64;i++)for(let j=0;j<=64;j++){
   const [x,y,z]=cascadePoint(f,i/64,j/64);
   // Use the full 9-unit ridge footprint even at parapet height.
   for(const {start:a,len,u,v} of spans){
    const q=Math.max(0,Math.min(len,(x-a.x)*u+(z-a.z)*v));
    gap=Math.min(gap,Math.hypot(x-a.x-u*q,z-a.z-v*q)-9);
   }
   for(const t of towers)gap=Math.min(gap,Math.max(Math.abs(x-t.x),Math.abs(z-t.z))-4);
   if(j===64)assert.ok(y===0&&waterAt(x,z));
  }
  console.log('cascade',f.x,f.z,'ridge clearance',gap.toFixed(2));
  assert.ok(gap>2);
 }
}

// Regression: a collision must not leave the wreck falling through a solid roof.
for(const [place,x,z,top] of [
 ['city',g.buildings[0].x,g.buildings[0].z,g.buildings[0].h+2],
 ['city',g.homes[0].x,g.homes[0].z,g.homes[0].h+g.homes[0].rise],
 ['field',g.hangars[0].x,g.hangars[0].z,g.hangars[0].h+g.hangars[0].rise],
 ['field',g.trees.field[0].x,g.trees.field[0].z,g.trees.field[0].h],
 ['china',g.valley.peaks[0].x,g.valley.peaks[0].z,g.valley.peaks[0].h]
]){
 const s=Object.assign(g.initial(place,'moth'),{x,z,y:top+1,vy:-9,ground:false});
 let hit=false,min=Infinity;
 for(let i=0;i<420&&!s.finished;i++){
  g.step(s,{},1/60);
  if(s.crashed){hit=true;min=Math.min(min,s.y)}
 }
 assert.ok(hit&&s.finished&&min>=top-.08&&s.y>=top-.08,JSON.stringify({place,x,z,top,min,s}));
}
{
 const v=g.valley,z=-45,[l,r]=v.riverBounds(z),x=(l+r)/2;
 assert.ok(v.depthAt(x,z)>2&&v.depthAt(l+.03,z)<.2&&v.depthAt(l-.03,z)===0);
 const s=Object.assign(g.initial('china','breeze'),{x,z,y:2,ground:false,vy:-12,speed:14,heading:0,mode:'acro',pitch:-.5});
 let entrySpeed,min=Infinity;
 for(let i=0;i<480&&!s.finished;i++){
  g.step(s,{},1/60);
  if(s.inWater){entrySpeed??=s.speed;min=Math.min(min,s.y);assert.ok(s.y>=g.clearance(s.model)-v.depthAt(s.x,s.z)-1e-8)}
 }
 assert.ok(s.crashed&&s.inWater&&s.finished&&s.waterImpact.energy>3&&entrySpeed>0&&min<0&&s.speed===0&&!s.ground&&Math.abs(s.y)<.2,JSON.stringify({min,s}));
 const runway=g.initial('china');assert.equal(v.depthAt(runway.x,runway.z),0);
}
console.log('PASS: closed roof and canopy wreck support, swept descent, river bathymetry, impact, buoyancy and drag');

{
 const p=g.valley.platform,s=g.initial('china','breeze');
 assert.ok(p.height>0&&p.height<.5);
 const floor=g.clearance(s.model)+p.height;
 assert.equal(s.y,floor);
 for(let i=0;i<60;i++)g.step(s,{},1/60);
 assert.equal(s.y,floor);assert.ok(s.ground&&!s.crashed);
 Object.assign(s,{ground:false,y:floor+.15,vy:-.8,speed:0});
 for(let i=0;i<60&&!s.ground&&!s.crashed;i++)g.step(s,{},1/60);
 assert.ok(s.ground&&!s.crashed);assert.equal(s.y,floor);
 const roll=Object.assign(g.initial('china','breeze'),{z:p.z+p.d/2-.06,speed:5});
 g.step(roll,{},.05);assert.ok(!roll.ground&&!roll.inWater&&!roll.crashed);
 for(let i=0;i<120&&!roll.inWater;i++)g.step(roll,{},1/60);
 assert.ok(roll.inWater&&roll.crashed);
}
console.log('PASS: raised platform spawn, landing and falling off the deck into the water');

{
 const s=g.initial('field');g.configureWind(s,3,true,8347,true);
 let previous=g.windInfo(s),turn=0,maxSpeed=0,gustCount=0,peaks=new Set();
 for(let i=0;i<6000;i++){
  g.step(s,{},.05);const w=g.windInfo(s);
  const delta=Math.abs(Math.atan2(Math.sin(w.dir-previous.dir),Math.cos(w.dir-previous.dir)));
  assert.ok(delta<.012,'smooth direction');
  assert.ok(Math.abs(w.speed-previous.speed)<.66,'smooth gust envelope');
  assert.ok(Math.abs(Math.hypot(w.x,w.z)-w.speed)<1e-8);
  assert.ok(w.speed<=20&&w.speed>=7.5);
  if(s.windState.gustDuration)peaks.add(s.windState.gustPower);
  turn+=delta;maxSpeed=Math.max(maxSpeed,w.speed);gustCount+=w.gusting;previous=w;
 }
 assert.ok(turn>2&&maxSpeed>18&&maxSpeed<=20&&gustCount>0&&peaks.size>5);
 for(const [level,gusts,speed] of [[1,true,1.5],[2,true,3.8],[3,false,7.5],[0,true,0]]){
  g.configureWind(s,level,gusts,123,false);const dir=g.windInfo(s).dir;
  for(let i=0;i<800;i++){g.step(s,{},.05);const w=g.windInfo(s);assert.equal(w.speed,speed);assert.equal(w.dir,dir);assert.ok(!w.gusting)}
 }
 const fixed=g.initial('field');g.configureWind(fixed,3,true,8347,false);const dir=g.windInfo(fixed).dir;
 for(let i=0;i<1200;i++){g.step(fixed,{},.05);assert.equal(g.windInfo(fixed).dir,dir)}
 g.configureWind(fixed,3,true,23,true);assert.equal(g.windInfo(fixed).dir,dir);
 for(let i=0;i<800;i++)g.step(fixed,{},.05);const changed=g.windInfo(fixed).dir;assert.notEqual(changed,dir);
 g.configureWind(fixed,3,true,12,false);assert.equal(g.windInfo(fixed).dir,changed);
 for(let i=0;i<400;i++){g.step(fixed,{},.05);assert.equal(g.windInfo(fixed).dir,changed)}
 const indoor=g.initial('hall');g.configureWind(indoor,3,true,1,true);assert.deepEqual(g.windInfo(indoor),{speed:0,dir:0,x:0,z:0,gusting:false});
 const a=Object.assign(g.initial('field'),{ground:false,y:70,speed:14}),b={...a,surfaces:{...a.surfaces}};
 g.configureWind(a,2,false,1);a.windState.dir=0;g.configureWind(b,0);
 g.step(a,{},.05);g.step(b,{},.05);assert.ok(Math.abs(a.x-b.x)<.001&&a.z>b.z&&a.z-b.z<.02);
 const mast=Object.assign(g.initial('field','moth'),{x:g.windsock.x,z:g.windsock.z,y:2,ground:false});g.step(mast,{},0);assert.ok(mast.crashed);
}
console.log('PASS: smooth random wind vector, optional gusts, calm/indoor exclusion and windsock mast collision');

{
 const sea=(props={})=>Object.assign(g.initial('lake','aqua'),props);
 const run=(s,n,input)=>{for(let i=0;i<n;i++)g.step(s,input,1/60);return s};
 assert.ok(g.lake.depthAt(0,0)>6&&g.lake.depthAt(0,156)===0);
 assert.equal(g.lake.depthAt(g.lake.riverBounds(47.34)[0],47.34),0);
 for(const x of [0,84]){
  const s=sea({x,afloat:x===0});
  run(s,50,{throttle:.8});
  assert.ok(s.ground&&s.speed>1&&s.afloat===(x===0));
  run(s,110,{throttle:1,pitch:.55});
  assert.ok(s.y>1&&!s.ground&&!s.afloat&&!s.crashed);
  const landing=sea({x,afloat:false,ground:false,y:.3,speed:9,vy:-.65});
  run(landing,40,{});
  assert.ok(landing.ground&&!landing.crashed&&landing.afloat===(x===0));
  run(landing,110,{throttle:1,pitch:.5});
  assert.ok(!landing.ground&&!landing.crashed&&landing.y>1);
 }
 for(const sign of [1,-1]){
  const s=sea({z:155-sign,heading:sign===1?0:Math.PI,afloat:sign===1,speed:4});
  run(s,30,{throttle:.55});
  assert.ok(s.ground&&!s.crashed&&s.afloat===(sign===-1));
 }
 for(const model of ['aqua','breeze']){
  const hard=sea({model,y:.4,ground:false,afloat:false,vy:-9,speed:8});
  run(hard,15,{});
  assert.ok(hard.inWater&&hard.crashed&&!hard.afloat);
  run(hard,500,{});
  assert.ok(hard.finished);
 }
 const wet=sea({place:'china',z:-45,ground:false,afloat:false,y:.25,speed:8,vy:-.5});
 run(wet,20,{});
 assert.ok(wet.afloat&&!wet.crashed);
 console.log('PASS: amphibian, taxi, shoreline, both takeoffs, landings, impact and river');
}
for(const dt of [1/20,1/60]){
 for(const sign of [1,-1]){
  const x=57-sign*14*dt*.74;
  const s=Object.assign(g.initial('lake','aqua'),{x,z:0,speed:14,heading:sign*Math.PI/2,afloat:sign===1});
  g.step(s,{},dt);
  assert.ok(Math.abs(s.x-x-sign*s.speed*dt)<1e-6&&s.afloat===(sign===-1)&&!s.waterImpact&&!s.crashed);
 }
}
for(const vy of [-2.58,-2.65]){
 const s=Object.assign(g.initial('lake','aqua'),{y:g.clearance('aqua')+.0001,ground:false,afloat:false,vy,speed:9,bank:.25});
 g.step(s,{},.001);
 assert.equal(s.crashed,vy < -2.6);assert.equal(s.afloat,!s.crashed);
}
require('./missions.cjs')(g);

require('./wind-motion.cjs')(g);
require('./skim.cjs')(g);
