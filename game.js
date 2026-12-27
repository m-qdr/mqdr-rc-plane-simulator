(function(root){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const finite=(v,f=0)=>Number.isFinite(v)?v:f;
  const axis=(v,invert=false)=>{v=clamp(finite(v),-1,1);return (Math.abs(v)<.055?0:v)*(invert?-1:1)};
  const controls=(axes,map)=>({roll:axis(axes[map.roll.axis],map.roll.invert),pitch:axis(axes[map.pitch.axis],map.pitch.invert),yaw:axis(axes[map.yaw.axis],map.yaw.invert),throttle:Number.isFinite(axes[map.throttle.axis])?clamp((axis(axes[map.throttle.axis],map.throttle.invert)+1)/2,0,1):0});
  const defaults=()=>({roll:{axis:0,invert:false},pitch:{axis:1,invert:true},yaw:{axis:2,invert:false},throttle:{axis:3,invert:true}});
  const models={
    breeze:{span:.8,half:2.75,stall:6, thrust:6, agility:1},
    dart:{span:1.2,half:1.95,stall:8, thrust:9, agility:1.55},
    ruby:{span:.48,half:2.18,stall:4.1,thrust:5.35,agility:1.28,drag:.017,climb:5.9,trim:.34},
    moth:{span:.4,half:2.45,stall:3.3, thrust:4.4, agility:.85, drag:.023, climb:5.5, trim:.45}
  };
  const scale=model=>models[model].span/(2*models[model].half);
  const clearance=model=>.85*scale(model);
  const smallHall={x:8,z:14,height:7,start:-10.5,observer:[7.35,-13.3],eye:[7,1.67,-12.9]};
  // Project the aircraft's local bounding box onto the three room axes.
  function confineSmall(s){
    const {sin,cos,abs}=Math,h=s.heading,b=s.bank,p=s.pitch;
    const wing=models[s.model].span/2,k=scale(s.model);
    const extent=(r,u,f)=>wing*abs(r*cos(b)-u*sin(b))+k*(.87*abs(u*cos(b)+r*sin(b))+1.81*abs(f));
    const x=smallHall.x-extent(cos(h),-sin(h)*sin(p),sin(h)*cos(p));
    const z=smallHall.z-extent(-sin(h),-cos(h)*sin(p),cos(h)*cos(p));
    const y=smallHall.height-extent(0,cos(p),sin(p));
    const hit=abs(s.x)>=x||abs(s.z)>=z||s.y>=y;
    s.x=clamp(s.x,-x,x);s.z=clamp(s.z,-z,z);s.y=Math.min(s.y,y);
    return hit;
  }
  // World coordinates are shared with the renderer.
  const buildings=[];
  for(const side of [-1,1]) for(let row=0;row<4;row++) for(let i=-6;i<=6;i++)
    buildings.push({x:side*(42+row*48),z:i*46,w:22+4*(i*i%3),d:24,h:12+(i*i*13+row*17+side*7)%58});
  const initial=(place='field',model='breeze',mode='angle')=>({
    place,model,mode,x:0,y:clearance(model),battery:100,finished:false,z:place==='small'?smallHall.start:place==='hall'?-49:-85,heading:0,bank:0,pitch:0,
    speed:0,throttle:0,ground:true,crashed:false,rollRate:0,pitchRate:0,turn:0,vy:0,spin:0,stall:false
  });
  function collision(s){
    if(s.place==='small')return confineSmall(s);
    if(s.place==='hall')return Math.abs(s.x)>36||Math.abs(s.z)>59||s.y>23;
    return s.place==='city'&&buildings.some(b=>s.y<b.h+.7&&Math.abs(s.x-b.x)<b.w/2+1&&Math.abs(s.z-b.z)<b.d/2+1);
  }
  function impact(s,obstacle){
    const velocity=s.speed*Math.cos(s.pitch)*(obstacle?-.35:.72);
    Object.assign(s,{crashed:true,ground:false,throttle:0,timeDown:0,
      vx:velocity*Math.sin(s.heading),vz:velocity*Math.cos(s.heading),
      vy:obstacle?Math.min(-1,s.vy):Math.max(1.3,-s.vy*.32),
      rollRate:3+Math.abs(s.rollRate),pitchRate:-2.4});
  }
  function tumble(s,dt){
    const floor=clearance(s.model);
    const airborne=s.y>floor;
    s.timeDown+=dt;
    s.vy-=12*dt;
    s.y+=s.vy*dt;
    if(s.y<=floor){
      if(airborne&&s.vy<-.9)s.floorHit=-s.vy;
      s.y=floor;
      s.vy=s.vy< -1?-s.vy*.28:0;
    }
    const slide=s.y===floor;
    const damping=Math.exp(-(slide?4:.65)*dt);
    s.vx*=damping;s.vz*=damping;
    s.x+=s.vx*dt;s.z+=s.vz*dt;
    if(s.place==='hall'){
      s.x=clamp(s.x,-36,36);s.z=clamp(s.z,-59,59);
    }
    s.speed=Math.hypot(s.vx,s.vz);
    s.bank+=s.rollRate*dt;s.pitch+=s.pitchRate*dt;
    if(s.place==='small')confineSmall(s);
    s.rollRate*=damping;s.pitchRate*=damping;
    if(slide){
      s.bank+=(.25-s.bank)*(1-Math.exp(-6*dt));
      s.pitch*=Math.exp(-6*dt);
      if(s.timeDown>1&&s.speed<.12&&!s.vy)Object.assign(s,{finished:true,speed:0,ground:true});
    }
    return s;
  }
  function step(s,c,dt){
    s.floorHit=0;
    if(s.finished)return s;
    dt=clamp(finite(dt),0,.05);
    if(s.crashed)return tumble(s,dt);
    const m=models[s.model],stick=k=>{
      const u=clamp(finite(c[k]),-1,1);
      return u*(.65+.35*u*u);
    };
    const follow=(key,target,k)=>s[key]+=(target-s[key])*(1-Math.exp(-dt*k));
    follow('throttle',clamp(finite(c.throttle),0,1),4);
    s.battery=Math.max(0,s.battery-dt*(.016+.54*s.throttle**2));
    const power=(.75+.25*s.battery/100)*Math.min(1,s.battery/15);
    if(!s.battery)s.throttle=0;
    s.spin=(s.spin+s.throttle*power*dt*105)%(2*Math.PI);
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
    const drag=(m.drag??.009)*s.speed*s.speed+.32+(s.ground?.55:Math.abs(Math.sin(s.bank))*.55);
    s.speed=clamp(s.speed+dt*(m.thrust*s.throttle*power-drag-(s.ground?0:(m.climb??7)*Math.sin(s.pitch))),0,45);
    follow('turn',stick('yaw')*.85*authority+9.81*Math.sin(s.bank)/Math.max(.5,Math.abs(Math.cos(s.bank)))/Math.max(m.stall,s.speed),5);
    s.heading+=s.turn*dt;
    const travel=s.speed*Math.cos(s.pitch)*dt;
    s.x+=Math.sin(s.heading)*travel;
    s.z+=Math.cos(s.heading)*travel;
    if(s.ground&&s.speed>m.stall*1.17&&s.pitch>.075&&s.speed*Math.sin(s.pitch)>.45)s.ground=false;
    if(!s.ground){
      const lift=(s.speed/m.stall)**2;
      s.stall=lift<1;
      // The lightweight biplane is trimmed for level powered cruise.
      const trim=(m.trim??0)*Math.min(1,s.throttle*power/.55)*Math.min(1,lift);
      const sink=.45-trim+4*Math.max(0,1-lift)+3*(1-upright);
      follow('vy',s.speed*Math.sin(s.pitch)*Math.min(1,lift)-sink,3);
      s.y+=s.vy*dt;
      if(s.y<=clearance(s.model)&&s.vy<=0){
        s.floorHit=-s.vy;
        s.y=clearance(s.model);
        if(s.vy < -2.6||Math.abs(s.bank)>.45||s.pitch<-.3||s.pitch>.48)impact(s,false);
        else Object.assign(s,{ground:true,vy:0,pitch:0,bank:0,rollRate:0,stall:false});
      }
    }
    if(!s.crashed&&(collision(s)||Math.hypot(s.x,s.z)>1500||s.y>350))impact(s,true);
    return s;
  }
  const observerEye=place=>place==='small'?smallHall.eye:place==='hall'?[35.4,1.67,-58.35]:[12,1.75,-65];
  const game={observerEye,clamp,axis,controls,defaults,initial,step,buildings,models,scale,clearance,smallHall};
  if(typeof module==='object')module.exports=game;else root.RCGame=game;
})(globalThis);
