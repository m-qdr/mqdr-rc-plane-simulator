// Repeatable short comparisons. Pass a previous game.js as argv[2] to replay.
const g=require(process.argv[2]?require('node:path').resolve(process.argv[2]):'../src/game.js');
for(const model of ['moth','breeze','aqua','glider']){
 const s=g.initial(model==='aqua'?'lake':'field',model);
 g.configureWind(s,3,false,123);s.windState.dir=Math.PI/2;
 for(let i=0;i<300&&s.ground;i++)g.step(s,{throttle:1,pitch:.52},1/60);
 const x=s.x,offsets=[];
 for(let i=1;i<=120;i++){
  g.step(s,{throttle:.76,pitch:.32},1/60);
  if([1,30,60,120].includes(i))offsets.push((s.x-x).toFixed(4));
 }
 console.log(model,'crosswind Δx, m',...offsets);
}
for(const angle of [Math.PI,0]){
 const s=Object.assign(g.initial('field','glider'),{ground:false,y:35,speed:12});
 g.configureWind(s,3,false,123);s.windState.dir=angle;
 for(let i=1;i<=900;i++){
  const z=s.z;
  g.step(s,{},1/60);
  if([60,300,600,900].includes(i))console.log(angle?'head':'tail',i/60,'s air / Δz per s / altitude',...[s.speed,(s.z-z)*60,s.y].map(n=>n.toFixed(2)));
 }
}
