(function(root){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const finite=(v,f=0)=>Number.isFinite(v)?v:f;
  const axis=(v,invert=false)=>{v=clamp(finite(v),-1,1);return (Math.abs(v)<.055?0:v)*(invert?-1:1)};
  const controls=(axes,map)=>({roll:axis(axes[map.roll.axis],map.roll.invert),pitch:axis(axes[map.pitch.axis],map.pitch.invert),yaw:axis(axes[map.yaw.axis],map.yaw.invert),throttle:Number.isFinite(axes[map.throttle.axis])?clamp((axis(axes[map.throttle.axis],map.throttle.invert)+1)/2,0,1):0});
  const defaults=()=>({roll:{axis:0,invert:false},pitch:{axis:1,invert:true},yaw:{axis:2,invert:false},throttle:{axis:3,invert:true}});
  const models={
    breeze:{stall:6, thrust:6, agility:1},
    dart:{stall:8, thrust:9, agility:1.55},
    moth:{stall:3.3, thrust:3, agility:.85}
  };
  // World coordinates are shared with the renderer.
  const buildings=[];
  for(const side of [-1,1]) for(let row=0;row<4;row++) for(let i=-6;i<=6;i++)
    buildings.push({x:side*(42+row*48),z:i*46,w:22+4*(i*i%3),d:24,h:12+(i*i*13+row*17+side*7)%58});
  const initial=(place='field',model='breeze',mode='angle')=>({
    place,model,mode,x:0,y:.9,z:place==='hall'?-49:-85,heading:0,bank:0,pitch:0,
    speed:0,throttle:0,ground:true,crashed:false,rollRate:0,pitchRate:0,turn:0,vy:0,spin:0,stall:false
  });
  function collision(s){
    if(s.place==='hall')return Math.abs(s.x)>36||Math.abs(s.z)>59||s.y>23;
    return s.place==='city'&&buildings.some(b=>s.y<b.h+.7&&Math.abs(s.x-b.x)<b.w/2+1&&Math.abs(s.z-b.z)<b.d/2+1);
  }
  function step(s,c,dt){
    if(s.crashed)return s;
    dt=clamp(finite(dt),0,.05);
    const m=models[s.model],stick=k=>{
      const u=clamp(finite(c[k]),-1,1);
      return u*(.65+.35*u*u);
    };
    const follow=(key,target,k)=>s[key]+=(target-s[key])*(1-Math.exp(-dt*k));
    follow('throttle',clamp(finite(c.throttle),0,1),4);
    s.spin=(s.spin+s.throttle*dt*105)%(2*Math.PI);
    const authority=clamp(s.speed/m.stall,0,1);
    const acro=s.mode==='acro',roll=stick('roll'),pitch=stick('pitch');
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    // ANGLE closes the loop on attitude. ACRO tracks commanded rates.
    const gain=m.agility*authority;
    const rollCmd=acro?roll*4*gain:wrap(roll*1.05-s.bank)*3*gain;
    const pitchCmd=acro?pitch*2.7*gain:wrap(pitch*.62-s.pitch)*3*gain;
    follow('rollRate',s.ground?0:rollCmd,12);
    follow('pitchRate',pitchCmd-(s.stall?.45:0),12);
    s.bank=wrap(s.bank+s.rollRate*dt);
    s.pitch=wrap(s.pitch+s.pitchRate*dt);
    if(s.ground)s.pitch=clamp(s.pitch,0,.24);
    const upright=Math.cos(s.bank)*Math.cos(s.pitch);
    const drag=.009*s.speed*s.speed+.32+(s.ground?.55:Math.abs(Math.sin(s.bank))*.55);
    s.speed=clamp(s.speed+dt*(m.thrust*s.throttle-drag-(s.ground?0:7*Math.sin(s.pitch))),0,45);
    follow('turn',stick('yaw')*.85*authority+9.81*Math.sin(s.bank)/Math.max(.5,Math.abs(Math.cos(s.bank)))/Math.max(m.stall,s.speed),5);
    s.heading+=s.turn*dt;
    const travel=s.speed*Math.cos(s.pitch)*dt;
    s.x+=Math.sin(s.heading)*travel;
    s.z+=Math.cos(s.heading)*travel;
    if(s.ground&&s.speed>m.stall*1.17&&s.pitch>.075&&s.speed*Math.sin(s.pitch)>.45)s.ground=false;
    if(!s.ground){
      const lift=(s.speed/m.stall)**2;
      s.stall=lift<1;
      const sink=.45+4*Math.max(0,1-lift)+3*(1-upright);
      follow('vy',s.speed*Math.sin(s.pitch)*Math.min(1,lift)-sink,3);
      s.y+=s.vy*dt;
      if(s.y<=.9&&s.vy<=0){
        s.y=.9;
        if(s.vy < -2.6||Math.abs(s.bank)>.45||s.pitch<-.3||s.pitch>.48)s.crashed=true;
        else Object.assign(s,{ground:true,vy:0,pitch:0,bank:0,rollRate:0,stall:false});
      }
    }
    if(collision(s)||Math.hypot(s.x,s.z)>1500||s.y>350)s.crashed=true;
    if(s.crashed)s.speed=0;
    return s;
  }
  const game={clamp,axis,controls,defaults,initial,step,buildings,models};
  if(typeof module==='object')module.exports=game;else root.RCGame=game;
})(globalThis);
