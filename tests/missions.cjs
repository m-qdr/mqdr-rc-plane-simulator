const assert=require('node:assert/strict');
module.exports=g=>{
 const {list,start,update}=g.missions;
 for(const {id,z,zone,model,place} of list){
  const s=g.initial();
  start(s,id);
  assert.equal(s.model,model);assert.equal(s.place,place);
  const m=s.mission;
  for(let i=0;i<5400&&m.status==='active';i++){
   const d=s.z-z,prev={...s},turn=id==='slalom';
   const c={
    throttle:id==='land'?.29:d<17?.95:d<115?.55:.23,
    pitch:id==='land'?-.115:d<28?.46:turn?.08:d<115?.035:-.22,
    yaw:turn?(d<20?0:d<33?.4:d<68?-.4:d<110?.4:0):0
   };
   g.step(s,c,1/60);update(s,prev);
  }
  assert.equal(m.status,'won',id+' '+m.hint+' at '+[s.x,s.y,s.z,s.elapsed]);
  assert.equal(m.index,m.gates.length);assert.ok(m.score>0&&m.score<=1000);
  if(zone)assert.ok(s.ground&&!!s.afloat===zone.water);
  const score=m.score;s.crashed=true;update(s,s);assert.equal(m.score,score);
 }
 const s=g.initial();start(s,'lift');
 Object.assign(s,{ground:false,y:6,z:-40,x:16});update(s,{...s,z:-50});
 assert.equal(s.mission.penalty,120);assert.equal(s.mission.index,0);
 s.z=-50;s.x=0;update(s,{...s,z:-40});assert.equal(s.mission.index,0);
 s.z=-40;s.elapsed=10;update(s,{...s,z:-50});assert.equal(s.mission.score,805);
 start(s,'land');s.crashed=true;update(s,s);assert.equal(s.mission.status,'lost');
 start(s,'land');s.ground=true;update(s,s);assert.equal(s.mission.status,'lost');
 start(s,'slalom');
 const cross=(i,y)=>{
  const a=s.mission.gates[i];
  Object.assign(s,{x:a.x,y:y??a.y,z:a.z+3,ground:false});
  update(s,{...s,z:a.z-3});
 };
 cross(1);cross(0,30);assert.equal(s.mission.index,0);
 cross(0);cross(0);cross(2);assert.equal(s.mission.index,1);
 cross(1);cross(2);assert.equal(s.mission.index,3);
 s.crashed=true;cross(3);assert.equal(s.mission.status,'lost');
 for(const [x,afloat] of [[50,false],[0,true]]){
  start(s,'land');cross(0);
  Object.assign(s,{x,z:s.mission.zone.z,ground:true,afloat});
  update(s,{...s,ground:false});assert.equal(s.mission.status,'lost');
 }
 start(s,'lift');s.z=-40;update(s,{...s,z:-55});assert.equal(s.mission.index,0);
 console.log('PASS: six complete mission flights, directional gates, penalties, timing and failure');
};
