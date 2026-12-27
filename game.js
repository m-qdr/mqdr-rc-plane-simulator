(function(root){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const finite=(v,f=0)=>Number.isFinite(v)?v:f;
  const axis=(v,invert=false)=>{v=clamp(finite(v),-1,1);return (Math.abs(v)<.055?0:v)*(invert?-1:1)};
  const controls=(axes,map)=>({roll:axis(axes[map.roll.axis],map.roll.invert),pitch:axis(axes[map.pitch.axis],map.pitch.invert),yaw:axis(axes[map.yaw.axis],map.yaw.invert),throttle:Number.isFinite(axes[map.throttle.axis])?clamp((axis(axes[map.throttle.axis],map.throttle.invert)+1)/2,0,1):0});
  const defaults=()=>({roll:{axis:0,invert:false},pitch:{axis:1,invert:true},yaw:{axis:2,invert:false},throttle:{axis:3,invert:true}});
  const initial=()=>({x:0,y:.9,z:-85,heading:0,bank:0,pitch:0,speed:0,throttle:0,ground:true,crashed:false});
  function step(s,c,dt){
    if(s.crashed)return s;
    dt=clamp(finite(dt),0,.05);
    const throttle=clamp(finite(c.throttle),0,1),roll=clamp(finite(c.roll),-1,1),pitch=clamp(finite(c.pitch),-1,1),yaw=clamp(finite(c.yaw),-1,1);
    s.throttle=throttle;
    s.bank+=(roll*.88-s.bank)*Math.min(1,dt*3.5);
    s.pitch+=(pitch*.55-s.pitch)*Math.min(1,dt*3.4);
    s.speed=clamp(s.speed+((throttle*36)-s.speed)*dt*(s.ground?0.48:.28),0,42);
    s.heading+=(yaw*.65+Math.sin(s.bank)*.95)*(s.ground?.45:1)*dt;
    s.x+=Math.sin(s.heading)*s.speed*dt;s.z+=Math.cos(s.heading)*s.speed*dt;
    if(s.ground){s.y=.9;if(s.speed>8&&s.pitch>.05){s.ground=false;s.y=1.1;}}
    else{s.y+=(Math.sin(s.pitch)*s.speed-(s.speed<7?2.5:.25))*dt;if(s.y<=.9){s.y=.9;if(s.speed>18||Math.abs(s.bank)>.55||s.pitch<-.35){s.crashed=true;s.speed=0}else{s.ground=true;s.pitch=0;}}}
    if(Math.hypot(s.x,s.z)>1500||s.y>350){s.crashed=true;s.speed=0}
    return s;
  }
  const game={clamp,axis,controls,defaults,initial,step};
  if(typeof module==='object')module.exports=game;else root.RCGame=game;
})(globalThis);
