const assert=require('node:assert/strict'),g=require('./game.js');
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
 assert.ok(!a.crashed&&!a.ground&&a.y>1,model);
 const power=a.throttle;
 g.step(a,{},.01);
 assert.ok(a.throttle<power&&a.throttle>.8);
}
const slow=Object.assign(g.initial(),{ground:false,speed:3,y:9});
g.step(slow,{},.05);
assert.ok(slow.stall&&slow.vy<0);
for(const vy of [-1,-4]){
 const a=Object.assign(g.initial(),{ground:false,speed:10,y:.91,vy});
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

const angles=['assist','sport','manual'].map(mode=>{
 const a=Object.assign(g.initial('field','breeze',mode),{ground:false,y:40,speed:15,bank:.6,pitch:.2});
 for(let i=0;i<60;i++)g.step(a,{throttle:.6},1/60);
 return a;
});
for(const k of ['bank','pitch'])assert.ok(angles[0][k]<angles[1][k]&&angles[1][k]<angles[2][k]);
assert.equal(angles[2].bank,.6);
assert.equal(angles[2].pitch,.2);
console.log('PASS: neutral-stick assistance levels');
