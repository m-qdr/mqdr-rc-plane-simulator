const assert=require('node:assert/strict');
module.exports=g=>{
 const airborne=(model,dir,mode='angle',place='field')=>{
  const s=Object.assign(g.initial(place,model,mode),{x:0,y:35,speed:12,ground:false,afloat:false});
  g.configureWind(s,3,false,123);s.windState.dir=dir;return s;
 };
 const run=(s,n,c={},dt=1/60)=>{for(let i=0;i<n;i++)g.step(s,c,dt);return s};
 const drift=(model,weight=100)=>{
  const s=airborne(model,Math.PI/2);
  s.custom=g.customize({base:model,name:'test',color:'#ff0000',weight,agility:100,thrust:100,capacity:100,drain:100});
  assert.ok(s.custom);return run(s,60,{throttle:.45}).driftX;
 };
 assert.ok(drift('moth')>drift('breeze')&&drift('breeze')>drift('glider'));
 for(const model of Object.keys(g.models)){
  assert.ok(drift(model,75)>drift(model,130));
  const s=g.initial(model==='aqua'?'lake':'field',model);
  g.configureWind(s,3,false,123);s.windState.dir=Math.PI/2;
  for(let i=0;s.ground&&i<300;i++)g.step(s,{pitch:.52,throttle:1},1/60);
  assert.ok(!s.ground&&!s.crashed&&s.x===0);
  run(s,1,{pitch:.32,throttle:.76});assert.ok(Math.abs(s.x)<.001);
  run(s,59,{pitch:.32,throttle:.76});assert.ok(s.x>.01&&s.x<1&&!s.crashed);
 }
 const head=airborne('glider',Math.PI);
 run(head,300);assert.ok(head.groundSpeed>0&&head.speed>head.groundSpeed);
 run(head,600);assert.ok(head.groundSpeed<0&&head.speed>6&&!head.stall);
 const tail=airborne('glider',0);
 run(tail,300);const bottom=tail.y;
 run(tail,300);assert.ok(tail.y>bottom+1&&tail.groundSpeed>tail.speed);
 const calm=airborne('glider',0);g.configureWind(calm,0);
 run(calm,600);assert.ok(calm.y<35&&calm.y>25&&!calm.stall&&!calm.driftX&&!calm.updraft&&!calm.bank);
 for(const mode of ['angle','acro'])for(const model of ['aqua','glider','breeze','moth']){
  const s=airborne(model,Math.PI,mode);
  const w=g.configureWind(s,3,true,23,false);
  Object.assign(w,{gustTime:0,gustDuration:4,gustPower:12.5});
  let peak=0,bank=0;
  for(let i=0;i<120;i++){
   const x=s.x,z=s.z,last=s.driftZ;
   g.step(s,{throttle:.4},1/30);
   peak=Math.max(peak,w.speed);bank=Math.max(bank,Math.abs(s.bank));
   const along=30*((s.x-x)*Math.sin(s.heading)+(s.z-z)*Math.cos(s.heading));
   assert.ok(Math.abs(along-s.groundSpeed)<1e-7&&!s.crashed);
   assert.ok(Math.abs(s.driftZ-last)<1&&w.dir===Math.PI);
  }
  assert.ok(peak>19.99&&peak<=20&&bank>.001&&bank<.35);
 }
 for(const place of ['field','lake']){
  const s=airborne('aqua',Math.PI/2,'angle',place);
  Object.assign(s,{y:1,vy:-1,speed:9,pitch:-.13});
  run(s,160,{pitch:-.17});
  assert.ok(!s.crashed&&s.ground&&s.afloat===(place==='lake')&&Math.abs(s.driftX)<.01);
 }
 const inverted=airborne('dart',0,'acro');g.configureWind(inverted,0);inverted.pitch=Math.PI;
 run(inverted,1);assert.ok(inverted.z< -85&&inverted.groundSpeed>11);
 console.log('PASS: signed travel, lift, loading, liftoff, fixed 20 m/s gust, ANGLE/ACRO, land and water');
};
