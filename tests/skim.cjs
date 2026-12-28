const assert=require('node:assert/strict');
module.exports=g=>{
 const run=(s,n,c={},dt=1/60)=>{for(let i=0;i<n;i++)g.step(s,c,dt);return s};
 for(const place of ['lake','china']){
  const w=g.water(place),z=-45,[l,r]=w.riverBounds(z),x=(l+r)/2;
  function flight(model,fraction){
   return Object.assign(g.initial(place,model),{ground:false,afloat:false,x,z,speed:11,vy:-.1,y:g.clearance(model)-fraction*g.skimLimit(model)});
  }
  for(const model of Object.keys(g.models).filter(m=>m!=='aqua')){
   const s=flight(model,.25),dry=flight(model,-2);
   run(s,4,{throttle:.8});run(dry,4,{throttle:.8});
   assert.ok(s.skim>0&&!s.crashed&&!s.ground&&s.speed<dry.speed&&s.y<g.clearance(model));
   assert.ok(s.wake.length>=2&&s.wake[0].feet.length===(model==='glider'?1:2));
   run(s,45,{throttle:.8,pitch:.5});
   assert.ok(!s.skim&&!s.crashed&&s.y>g.clearance(model)&&!s.trailing,model);
   const shallow=flight(model,.98),deep=flight(model,1.02);
   run(shallow,1,{},.001);run(deep,1,{},.001);
   assert.ok(!shallow.crashed&&deep.inWater&&deep.crashed&&deep.waterImpact);
  }
  const boat=Object.assign(g.initial(place,'aqua'),{x,z,afloat:true,speed:6});
  run(boat,20,{throttle:.65,yaw:.3});
  const last=boat.wake.at(-1);
  assert.ok(last.link&&last.feet.length===2&&last.feet.every(f=>f.power>0));
  assert.ok(Math.abs(last.feet[1].x-last.feet[0].x)>.22);
  assert.ok(last.nz<0&&last.nx>0);
  const bad=flight('aqua',1.2);run(bad,1,{},.001);assert.ok(bad.crashed);
 }
 const s=g.initial('lake','aqua');
 run(s,120);assert.equal(s.wake.length,0);
 g.configureWind(s,3,true,123,true);
 run(s,150,{throttle:1,pitch:.6});assert.ok(!s.ground&&!s.trailing&&s.wake.length);
 run(s,150,{throttle:.7,pitch:.12});assert.equal(s.wake.length,0);
 const land=g.initial('lake','breeze');run(land,85,{throttle:1});assert.equal(land.wake.length,0);
 for(const f of g.valley.falls){
  const [x,y,z]=g.valley.cascadePoint(f,.5,.5);
  const flight=offset=>Object.assign(g.initial('china'),{x:x+offset,y,z:z-1,ground:false,speed:35});
  const hit=flight(0),miss=flight(f.w*.58+1);
  run(hit,1,{},.05);run(miss,1,{},.05);
  assert.ok(hit.cascadeSpray&&!hit.crashed&&!hit.waterImpact&&!miss.cascadeSpray);
  assert.ok(Math.abs(hit.cascadeSpray.hit[1]-y)<.1);
  hit.heading=Math.PI;run(hit,60,{});
  assert.ok(!hit.cascadeSpray&&!hit.crashed);
 }
 console.log('PASS: all five curtains, near misses, spray expiry');
 console.log('PASS: wheel skim, drag, recovery, scale thresholds, twin floats, steering, dry ground, wake expiry');
};
