(function(root){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const finite=(v,f=0)=>Number.isFinite(v)?v:f;
  const axis=(v,invert=false)=>{v=clamp(finite(v),-1,1);return (Math.abs(v)<.055?0:v)*(invert?-1:1)};
  const controls=(axes,map)=>({roll:axis(axes[map.roll.axis],map.roll.invert),pitch:axis(axes[map.pitch.axis],map.pitch.invert),yaw:axis(axes[map.yaw.axis],map.yaw.invert),throttle:Number.isFinite(axes[map.throttle.axis])?clamp((axis(axes[map.throttle.axis],map.throttle.invert)+1)/2,0,1):0});
  const defaults=()=>({roll:{axis:0,invert:false},pitch:{axis:1,invert:true},yaw:{axis:2,invert:false},throttle:{axis:3,invert:true}});
  const models={
    aqua:{span:1.1,half:2.65,stall:5,thrust:7,agility:.93,drag:.014,climb:6,trim:.28},
    glider:{span:2,half:3.9,stall:4.7,thrust:5.8,agility:.73,drag:.011,climb:5.6,trim:.2,sink:.24},
    breeze:{span:.8,half:2.75,stall:6, thrust:6, agility:1},
    dart:{span:1.2,half:1.95,stall:8, thrust:9, agility:1.55},
    ruby:{span:.48,half:2.18,stall:4.1,thrust:5.35,agility:1.28,drag:.017,climb:5.9,trim:.34},
    moth:{span:.4,half:2.45,stall:3.3, thrust:4.4, agility:.85, drag:.023, climb:5.5, trim:.45}
  };
  const colors={aqua:'#04b9ca',glider:'#0977aa',ruby:'#ff0925',dart:'#ff5135',moth:'#24d4bc',breeze:'#ffae19'};
  const ranges={weight:[75,130],thrust:[75,135],agility:[70,130],capacity:[50,175],drain:[60,150]};
  function validCopy(c){
    return !!c&&typeof c==='object'&&typeof c.base==='string'&&Object.hasOwn(models,c.base)&&
      typeof c.name==='string'&&c.name===c.name.trim()&&c.name.length>0&&c.name.length<=28&&
      typeof c.color==='string'&&/^#[a-f0-9]{6}$/i.test(c.color)&&
      Object.entries(ranges).every(([key,[min,max]])=>Number.isInteger(c[key])&&c[key]>=min&&c[key]<=max);
  }
  function customize(c){
    if(!validCopy(c))return null;
    const original=models[c.base],response=100/c.weight;
    return {...original,paint:parseInt(c.color.slice(1),16),response,
      thrust:original.thrust*(c.thrust/100)*(.5+.5*response),
      agility:original.agility*(c.agility/100),usage:c.drain/c.capacity};
  }
  const scale=model=>models[model].span/(2*models[model].half);
  const clearance=model=>.85*scale(model);
  const gliderHall={x:36,z:59,height:23,start:-49,observer:[35.4,-58.6],eye:[35,1.67,-58.1]};
  const smallHall={x:8,z:14,height:7,start:-10.5,observer:[7.35,-13.3],eye:[7,1.67,-12.9]};
  // Project the aircraft's local bounding box onto the three room axes.
  function confineRoom(s){
    const room=s.place==='small'?smallHall:gliderHall;
    const {sin,cos,abs}=Math,h=s.heading,b=s.bank,p=s.pitch;
    const wing=models[s.model].span/2,k=scale(s.model);
    const extent=(r,u,f)=>wing*abs(r*cos(b)-u*sin(b))+k*(.87*abs(u*cos(b)+r*sin(b))+1.81*abs(f));
    const x=room.x-extent(cos(h),-sin(h)*sin(p),sin(h)*cos(p));
    const z=room.z-extent(-sin(h),-cos(h)*sin(p),cos(h)*cos(p));
    const y=room.height-extent(0,cos(p),sin(p));
    const hit=abs(s.x)>=x||abs(s.z)>=z||s.y>=y;
    s.x=clamp(s.x,-x,x);s.z=clamp(s.z,-z,z);s.y=Math.min(s.y,y);
    return hit;
  }
  // World coordinates are shared with the renderer.
  const buildings=[];
  for(const side of [-1,1]) for(let row=0;row<4;row++) for(let i=-6;i<=6;i++)
    buildings.push({x:side*(42+row*48),z:i*46,w:22+4*(i*i%3),d:24,h:12+(i*i*13+row*17+side*7)%58});
  // Visible obstacles share a single immutable layout with the renderer.
  const hangars=Array.from({length:4},(_,i)=>({x:-30,z:-55+i*23,w:17,d:18,h:5,rise:2}));
  const homes=[];
  for(const side of [-1,1])for(let j=-6;j<=6;j++){
    homes.push({x:side*18,z:j*46,w:9,d:12,h:4+(j+6+(side>0?1:0))%3,rise:2.4});
  }
  const trees={field:[],city:[],lake:[]};
  function plant(place,x,z,i){
    const h=4.5+(i*17%13)*.38,r=h*.265;
    // Overlapping ellipsoids form an asymmetric crown.
    const lobes=[[0,.7,0,1,.30],[-.48,.55,.15,.74,.21],[.44,.58,-.22,.78,.24]]
      .map(([a,b,c,d,e])=>({x:x+a*r,y:b*h,z:z+c*r,r:d*r,ry:e*h}));
    trees[place].push({x,z,h,trunk:r*.12,lobes,tone:i%5});
  }
  for(let i=0;i<216;i++){
    const a=i*2.4,x=(79+i*31%54)*Math.cos(a),z=(196+i*47%58)*Math.sin(a);
    if(Math.abs(x)>103||x< -68||Math.abs(z)>235)plant('lake',x,z,i);
  }
  for(let i=0;i<270;i++){
    const x=(i%2?1:-1)*(19+i*83%220),z=i*157%505-252;
    if(x< -15&&x> -45&&z> -70&&z<30)continue;
    plant('field',x,z,i);
  }
  for(const side of [-1,1])for(let i=0;i<13;i++){
    for(const a of [-1,1])plant('city',side*14,(i-6)*46+a*11,i);
  }
  const lights=[];
  for(const a of [-1,1])for(let z=-100;z<=100;z+=20)lights.push({x:a*9,z,w:.4,d:.4,h:.55});
  // Fictional valley. Both mesh and hit tests use the same terraced rings.
  const peaks=[],pagodas=[],canes=[],falls=[];
  function peak(x,z,r,h,water=0){
    const rings=[[0,1],[.12,.89],[.39,.84],[.43,.76],[.73,.71],[.88,.6],[.96,.46],[1,.29]]
      .map(([y,w])=>({y:y*h,r:w*r*(water||!y?1:1-.28*y*(1+Math.cos(x+z)))}));
    peaks.push({x,z,r,h,rings});
    if(water)falls.push({x,z:z-r-1,h:h*.89,w:water,r});
  }
  peak(-17,-7,12,34,8);peak(29,40,16,54,11);peak(-21,105,18,69,13);
  peak(12,171,21,50,10);peak(-32,-149,17,43,9);
  for(const side of [-1,1])for(let i=-7;i<=8;i++){
    const n=i+8+side*3;
    peak(side===-1&&i===3?-68:side*(54+11*Math.cos(n*2)),i*32,15+6*Math.sin(n),46+24*Math.cos(n*4));
    peak(side*(108+18*Math.sin(n)),i*48,32+7*Math.sin(n*3),82+45*Math.sin(n*5));
  }
  for(let i=0;i<36;i++){
    const a=i*Math.PI/18,d=280+24*Math.cos(4*i);
    peak(d*Math.sin(a),d*Math.cos(a),34+9*Math.sin(i),101+49*Math.cos(i*7));
  }
  for(const [x,z,count] of [[16,-34,4],[-19,36,5],[15,92,3],[-21,-118,3],[36,157,6]]){
    const tiers=Array.from({length:count},(_,i)=>({y:1+i*4,r:5.2-i*.51}));
    pagodas.push({x,z,tiers,h:count*4+3});
  }
  // Fictional western ridge. Each span uses local along/across coordinates.
  const towers=[[-30,-125,18],[-20,-91,10],[-17,-56,14],[-35,-37,22],
    [-35,4,30],[-43,34,18],[-31,60,14],[-44,78,23],[-46,103,34],
    [-28,132,23],[-38,159,16]].map(([x,z,y])=>({x,z,y}));
  const spans=towers.slice(1).map((end,i)=>{
    const start=towers[i],dx=end.x-start.x,dz=end.z-start.z,len=Math.hypot(dx,dz);
    return {start,end,len,u:dx/len,v:dz/len,steps:Math.round(len/1.65)};
  });
  function wallHit(x,y,z,r){
    for(const t of towers){
      const dx=Math.abs(x-t.x),dz=Math.abs(z-t.z),d=Math.max(dx,dz);
      if(d>4+r||y>t.y+6.5+r)continue;
      if(y<=t.y+5.6+r)return true;
      if(d>=3.4-r&&Math.abs(Math.min(dx,dz)%1.8-.9)<.52+r)return true;
    }
    for(const {start:a,end:b,u,v,len,steps} of spans){
      const dx=x-a.x,dz=z-a.z,q=dx*u+dz*v;
      if(q<0||q>len)continue;
      const d=Math.abs(dx*v-dz*u),s=q/len,h=a.y+(b.y-a.y)*s;
      if(d>9+r||y>h+1.55+r)continue;
      if(y<=h-4+r&&d<=2.3+r+6.7*clamp(1-y/(h-4),0,1))return true;
      if(d<=2.3+r&&(y<=h+r||d>=1.86-r&&(y<=h+.77+r||
        Math.abs((s*steps)%1-.5)<.29+r*steps/len)))return true;
    }
    return false;
  }
  for(const side of [-1,1])for(let i=0;i<42;i++){
    const z=-108+i*5.6,x=side*(15+9*(1+Math.sin(i*2.7+side)));
    if(peaks.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+3)||pagodas.some(p=>Math.hypot(x-p.x,z-p.z)<8))continue;
    if(wallHit(x,0,z,2.5))continue;
    const [l,r]=river(z);
    if(x>l-3&&x<r+3)continue;
    for(let j=0;j<4;j++)canes.push({x:x+1.4*Math.sin(j*4),z:z+1.5*Math.cos(j*4),h:5+2*Math.sin(i+j*3)+j});
  }
  function valleyHit(x,y,z,r){
    if(wallHit(x,y,z,r))return true;
    for(const p of peaks){
      if(y>p.h+r||Math.abs(x-p.x)>p.r+r||Math.abs(z-p.z)>p.r+r)continue;
      const t=Math.max(0,y-r);
      for(let i=1;i<p.rings.length;i++){
        const a=p.rings[i-1],b=p.rings[i];
        if(t>b.y)continue;
        if(Math.hypot(x-p.x,z-p.z)<=r+a.r+(b.r-a.r)*(t-a.y)/(b.y-a.y))return true;
        break;
      }
    }
    for(const p of pagodas){
      const d=Math.max(Math.abs(x-p.x),Math.abs(z-p.z))-r;
      if(d<=5.4&&y<=1+r||d<.22&&y<=p.h+r)return true;
      for(const t of p.tiers){
        if(y<t.y-r||y>t.y+4+r)continue;
        if(d<t.r*.53||y>=t.y+2.2-r&&d<t.r)return true;
      }
    }
    return canes.some(b=>y<b.h+r&&Math.abs(x-b.x)<r+.13&&Math.hypot(x-b.x,z-b.z)<r+.13);
  }
  // A winding channel widens into a basin at each cascade.
  function river(z){
    const mid=4*Math.sin(z*.063)+1.5*Math.sin(z*.147),w=7.6+1.4*Math.cos(z*.09);
    let left=mid-w,right=mid+w;
    for(const f of falls){
      const u=Math.abs(z-f.z)/19;
      if(u>=1)continue;
      const k=(1-u*u)**2;
      if(f.x<0)left+=(f.x-f.w-left)*k;
      else right+=(f.x+f.w-right)*k;
    }
    return [left+.37*Math.sin(z*.83)+.17*Math.cos(z*1.71),
      right+.32*Math.cos(z*.61)-.19*Math.sin(z*1.3)];
  }
  function riverBounds(z){
    const i=Math.floor(z),u=z-i,[a,b]=river(i),[c,d]=river(i+1);
    return [a+u*(c-a),b+u*(d-b)];
  }
  const platform={x:0,z:-83,w:10,d:49,height:.35};
  const platformAt=(x,z)=>Math.abs(x-platform.x)<=platform.w/2&&Math.abs(z-platform.z)<=platform.d/2;
  const groundHeight=(place,x,z)=>place==='china'&&platformAt(x,z)?platform.height:0;
  const floorY=s=>clearance(s.model)+groundHeight(s.place,s.x,s.z);
  function waterAt(x,z){
    if(Math.abs(z)>400||platformAt(x,z))return false;
    const [a,b]=riverBounds(z);return x>a&&x<b;
  }
  // Cross section is shared by the rendered bed and crash physics. Shallow
  // shelves at the banks slope down to the deep channel and plunge pools.
  const channelDepth=z=>3.1+.65*Math.sin(z*.036)+falls.reduce((d,f)=>d+1.6*Math.exp(-(((z-f.z)/12)**2)),0);
  function crossDepth(u,z){return channelDepth(z)*Math.sin(Math.PI*clamp(u,0,1))**.8}
  function depthAt(x,z){
    if(!waterAt(x,z))return 0;
    const [a,b]=riverBounds(z);return crossDepth((x-a)/(b-a),z);
  }
  // Keep the rendered water sheet and its clearance tests on the same curve.
  const cascadePoint=({x,z,w,h,r},u,t)=>[x+(u-.5)*w*(.78+.37*t),h*(1-t),
    z+r*.54*Math.exp(-t*12)-t*1.25+.28*Math.sin(u*19+x),u,t];
  // Share the exact strip diagonals with WebGL. Only build this mesh in China.
  const curtains=new Map();
  function cascadeMesh(f){
    if(!curtains.has(f)){
      const rows=Array.from({length:17},(_,j)=>Array.from({length:25},(_,i)=>cascadePoint(f,i/24,j/16)));
      const faces=[];
      for(let j=0;j<16;j++)for(let i=0;i<24;i++){
        const a=rows[j][i],b=rows[j][i+1],c=rows[j+1][i+1],d=rows[j+1][i];
        faces.push([a,b,c],[a,c,d]);
      }
      curtains.set(f,faces);
    }
    return curtains.get(f);
  }
  // Triangles are single-valued in XY. Interpolate signed distances to
  // their planes along each swept segment and then reject outside hits.
  function pierce(a,b,c,p,q){
    const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-a[0],v=c[1]-a[1],det=x*v-u*y;
    const depth=r=>{
      const dx=r[0]-a[0],dy=r[1]-a[1];
      return (r[2]-a[2])*det-(dx*v-dy*u)*(b[2]-a[2])-(x*dy-y*dx)*(c[2]-a[2]);
    };
    const start=depth(p),end=depth(q);
    if(start===end||start*end>0)return;
    const t=start/(start-end),X=p[0]+t*(q[0]-p[0]),Y=p[1]+t*(q[1]-p[1]);
    const i=((X-a[0])*v-(Y-a[1])*u)/det,j=(x*(Y-a[1])-y*(X-a[0]))/det;
    if(i>=-1e-7&&j>=-1e-7&&i+j<=1.0000001)return [X,Y,p[2]+t*(q[2]-p[2])];
  }
  function crossCurtain(s,x,y,z,dt){
    const e=s.cascadeSpray;
    if(e&&s.elapsed-e.at>.86)s.cascadeSpray=null;
    if(s.crashed||s.ground||s.inWater||s.afloat)return;
    const speed=Math.hypot(s.x-x,s.y-y,s.z-z)/dt;
    if(speed<.3)return;
    const radius=models[s.model].span/2;
    const f=falls.find(f=>Math.abs(s.x-f.x)<f.w*.58+radius+3&&s.y<f.h+radius+3&&
      s.z>f.z-5-radius&&s.z<f.z+f.r*.54+radius+4);
    if(!f){s.inCurtain=false;return}
    const {right,forward}=basis(s.heading,s.pitch,s.bank),k=scale(s.model);
    const offset=(r,b)=>[s.x,s.y,s.z].map((p,i)=>p+r*right[i]+b*forward[i]);
    const left=offset(-radius,0),tip=offset(radius,0),nose=offset(0,1.3*k),tail=offset(0,-1.7*k);
    const probes=[[[x,y,z],[s.x,s.y,s.z]],[left,tip],[nose,tail]];
    for(const point of [left,tip,nose])probes.push([[point[0]+x-s.x,point[1]+y-s.y,point[2]+z-s.z],point]);
    const lo=Math.min(y,s.y)-radius,hi=Math.max(y,s.y)+radius;
    for(const [a,b,c] of cascadeMesh(f)){
      if(a[1]<lo||c[1]>hi)continue;
      for(const [p,q] of probes){
        const hit=pierce(a,b,c,p,q);
        if(!hit)continue;
        if(!s.inCurtain&&(!e||s.elapsed-e.at>.24)){
          s.cascadeSpray={at:s.elapsed,hit,size:clamp(.24+radius*.6+speed*.018,.35,1.45),
            dx:(s.x-x)/dt,dz:(s.z-z)/dt};
        }
        s.inCurtain=true;return;
      }
    }
    s.inCurtain=false;
  }
  const valley={cascadeMesh,cascadePoint,towers,spans,wallHit,peaks,pagodas,canes,falls,river,riverBounds,crossDepth,depthAt,waterAt,platform,platformAt,hit:valleyHit};
  // Piecewise linear shoreline shares the mesh's one-unit rows.
  function lakeRow(z){
    const t=Math.sqrt(Math.max(0,1-(z/155)**2)),mid=5*Math.sin(z*.044)*t;
    const w=t*(54+4*Math.sin(.09*z)+3*Math.cos(.053*z));
    return [mid-w,mid+w];
  }
  function lakeBounds(z){
    const i=Math.floor(z),b=lakeRow(i+1);
    return lakeRow(i).map((x,k)=>x+(b[k]-x)*(z-i));
  }
  const lake={river:lakeRow,riverBounds:lakeBounds,falls:[],
    waterAt(x,z){const [l,r]=lakeBounds(z);return x>l&&x<r},
    crossDepth(u,z){return 7*Math.max(0,1-(z/155)**2)*Math.sin(Math.PI*clamp(u,0,1))**.8},
    depthAt(x,z){const [l,r]=lakeBounds(z);return x>l&&x<r?lake.crossDepth((x-l)/(r-l),z):0}
  };
  const water=place=>place==='lake'?lake:place==='china'?valley:null;
  function outsideHit(s){
    const city=s.place==='city',r=models[s.model].span/2;
    if(s.place==='china')return valleyHit(s.x,s.y,s.z,r)||(platformAt(s.x,s.z)&&s.y<floorY(s)-1e-6);
    if(s.place==='field'&&s.y<windsock.height+r&&Math.hypot(s.x-windsock.x,s.z-windsock.z)<windsock.radius+r)return true;
    const near=(b,w=b.w,d=b.d)=>Math.abs(s.x-b.x)<w/2+r&&Math.abs(s.z-b.z)<d/2+r;
    if(s.place!=='lake'&&s.y<.55+r&&lights.some(b=>near(b)))return true;
    if(city&&buildings.some(b=>near(b)&&(s.y<b.h+r||s.y<b.h+2+r&&near(b,b.w*.6,b.d*.6))))return true;
    for(const b of s.place==='lake'?[]:city?homes:hangars){
      if(!near(b))continue;
      const roof=b.rise*(1-2*Math.max(0,Math.abs(s.x-b.x)-r)/b.w);
      if(s.y<b.h+roof+r)return true;
    }
    for(const tree of trees[s.place]){
      if(s.y>tree.h+r||Math.abs(s.x-tree.x)>5||Math.abs(s.z-tree.z)>5)continue;
      if(s.y<tree.h*.62+r&&Math.hypot(s.x-tree.x,s.z-tree.z)<tree.trunk+r)return true;
      for(const c of tree.lobes){
        if(((s.x-c.x)**2+(s.z-c.z)**2)/(c.r+r)**2+((s.y-c.y)/(c.ry+r))**2<=1)return true;
      }
    }
    return false;
  }
  const outdoors=place=>place==='lake'||place==='field'||place==='city'||place==='china';
  // Wind is a horizontal world-space vector; +Z is north. Direction is
  // selected once per flight unless the optional gradual veering is enabled.
  const windsock={x:12.8,z:-60,height:3.3,radius:.075,length:1.55};
  function windRandom(w){w.seed=(Math.imul(w.seed,1664525)+1013904223)>>>0;return w.seed/4294967296}
  const baseWind=level=>[0,1.5,3.8,7.5][level]??0;
  function configureWind(s,level,gusts=false,seed=0x5ca1ab1e,variable=false){
    const choice=[0,1,2,3].includes(level)&&outdoors(s.place)?level:0;
    const previous=s.windState, base=baseWind(choice);
    s.wind=choice;s.windGusts=choice===3&&!!gusts;s.windVariable=choice>0&&!!variable;
    const w=s.windState={level:choice,gusts:s.windGusts,variable:s.windVariable,seed:seed>>>0,dir:0,target:0,turnFrom:0,turnTime:0,turnDuration:0,change:0,gustWait:0,gustTime:0,gustDuration:0,gustPower:0,speed:base,gusting:false};
    w.dir=previous?.level?previous.dir:(windRandom(w)*2-1)*Math.PI;
    w.turnFrom=w.target=w.dir;
    w.change=3+windRandom(w)*5;w.gustWait=3.5+windRandom(w)*4;
    // Toggling direction must not interrupt an active gust or its envelope.
    if(previous?.level===choice&&previous.gusts&&w.gusts){
      for(const key of ['gustWait','gustTime','gustDuration','gustPower','speed','gusting'])w[key]=previous[key];
    }
    return w;
  }
  function windInfo(s){
    if(!outdoors(s.place)||!baseWind(s.wind))return {speed:0,dir:0,x:0,z:0,gusting:false};
    const w=s.windState?.level===s.wind?s.windState:null,dir=w?.dir??0,speed=w?.speed??baseWind(s.wind);
    return {speed,dir,x:Math.sin(dir)*speed,z:Math.cos(dir)*speed,gusting:!!w?.gusting};
  }
  function updateWind(s,dt){
    if(!outdoors(s.place)){if(s.wind||s.windState?.level)configureWind(s,0);return}
    let w=s.windState;
    if(!w||w.level!==s.wind||w.gusts!==!!s.windGusts||w.variable!==!!s.windVariable)w=configureWind(s,s.wind,s.windGusts,undefined,s.windVariable);
    if(!w.level)return;
    if(w.variable){
      if(w.turnDuration>0){
        w.turnTime=Math.min(w.turnDuration,w.turnTime+dt);
        const t=w.turnTime/w.turnDuration,ease=.5-.5*Math.cos(Math.PI*t);
        w.dir=w.turnFrom+(w.target-w.turnFrom)*ease;
        if(t===1){w.turnDuration=0;w.change=2+windRandom(w)*5}
      }else if((w.change-=dt)<=0){
        // Ease in and out over 12–20 seconds; no angular jump or reversal.
        w.turnFrom=w.dir;w.target=w.dir+(windRandom(w)<.5?-1:1)*(.52+windRandom(w)*1.22);
        w.turnTime=0;w.turnDuration=12+windRandom(w)*8;
      }
    }
    let extra=0;
    if(w.gusts){
      if(w.gustDuration>0){
        w.gustTime+=dt;
        if(w.gustTime>=w.gustDuration){w.gustDuration=0;w.gustWait=4+windRandom(w)*8}
        else extra=w.gustPower*Math.sin(Math.PI*w.gustTime/w.gustDuration)**2;
      }else if((w.gustWait-=dt)<=0){
        w.gustTime=0;w.gustDuration=3+windRandom(w)*3;
        w.gustPower=2+windRandom(w)*(20-baseWind(w.level)-2);
      }
    }
    w.gusting=extra>.15;
    w.speed=Math.min(20,baseWind(w.level)+extra);
  }
  const initial=(place='field',model='breeze',mode='angle')=>({
    place,model,mode,x:place==='lake'&&model!=='aqua'?84:0,afloat:place==='lake'&&model==='aqua',y:clearance(model)+groundHeight(place,0,-85),battery:100,finished:false,z:place==='small'?smallHall.start:place==='hall'?gliderHall.start:-85,heading:0,bank:0,pitch:0,
    weather:"clear",wind:0,windGusts:false,windVariable:false,windState:null,driftX:0,driftZ:0,updraft:0,groundSpeed:0,elapsed:0,inWater:false,skim:0,wake:[],waterImpact:null,surfaces:{roll:0,pitch:0,yaw:0},speed:0,throttle:0,ground:true,crashed:false,rollRate:0,pitchRate:0,yawRate:0,turn:0,vy:0,spin:0,stall:false
  });
  function collision(s){
    if(s.place==='small'||s.place==='hall')return confineRoom(s);
    return outsideHit(s);
  }
  function impact(s,obstacle){
    const velocity=s.speed*Math.cos(s.pitch)*(obstacle?-.35:.72);
    Object.assign(s,{afloat:false,crashed:true,ground:false,throttle:0,timeDown:0,
      vx:velocity*Math.sin(s.heading)+s.driftX*(obstacle?-.35:.72),vz:velocity*Math.cos(s.heading)+s.driftZ*(obstacle?-.35:.72),
      vy:obstacle?Math.min(-1,s.vy):Math.max(1.3,-s.vy*.32),
      rollRate:3+Math.abs(s.rollRate),pitchRate:-2.4});
  }
  function wingReach(s){
    // The amphibian's raised tips clear the water at a shallow bank.
    const k=scale(s.model);
    return Math.abs(Math.sin(s.bank))*models[s.model].span/2+(s.model==='aqua'?.09:.25)*k;
  }
  function waterContact(s){
    if(!water(s.place)?.waterAt(s.x,s.z))return false;
    return s.y<=Math.max(clearance(s.model),wingReach(s));
  }
  // Model-local wheel bottoms, or the aft planing surface of each float.
  // Dimensions match the game mesh in plane(). Glider has one central wheel.
  const gear={glider:[[0,.16]],aqua:[[-.61,-.76],[.61,-.76]],pair:[[-.42,.42],[.42,.42]]};
  const skimLimit=model=>.42*scale(model);
  function footprints(s){
    const world=water(s.place),k=scale(s.model),axes=basis(s.heading,s.pitch,s.bank);
    return (gear[s.model]||gear.pair).map(([a,b])=>{
      const offset=i=>k*(a*axes.right[i]-.85*axes.up[i]+b*axes.forward[i]);
      const x=s.x+offset(0),z=s.z+offset(2);
      return {x,z,dip:-(s.y+offset(1)),depth:world.depthAt(x,z)};
    });
  }
  const wakeLife=2.2;
  function trail(s,x,z,dt){
    const log=s.wake;
    while(log.length&&s.elapsed-log[0].at>wakeLife)log.shift();
    const dx=s.x-x,dz=s.z-z,length=Math.hypot(dx,dz),speed=length/dt;
    if(s.crashed||(!s.skim&&!s.afloat)||speed<.25){
      s.trailing=false;return;
    }
    const feet=footprints(s);
    const strength=clamp((speed-.25)/6,0,1);
    for(const f of feet){
      const load=s.afloat?1:clamp(f.dip/skimLimit(s.model),0,1);
      f.power=strength*Math.sqrt(load)*clamp(f.depth/.45,0,1);
    }
    // Record the accepted world displacement, including drift and turns.
    // Keep samples independent of render frequency and bounded in memory.
    const prior=log.at(-1),link=s.trailing&&prior&&s.elapsed-prior.at<.12;
    const sample={at:s.elapsed,feet,nx:dz/length,nz:-dx/length,speed:Math.min(24,speed),link:!!link};
    if(link&&prior.link&&log.length>1&&s.elapsed-log.at(-2).at<1/45)log.pop();
    log.push(sample);s.trailing=true;
  }
  function enterWater(s){
    if(s.inWater)return;
    s.skim=0;
    const energy=clamp(Math.hypot(s.speed,s.vy),.5,35);
    if(!s.crashed){
      const v=s.speed*Math.cos(s.pitch);
      Object.assign(s,{afloat:false,crashed:true,ground:false,throttle:0,timeDown:0,vx:v*Math.sin(s.heading)+s.driftX,vz:v*Math.cos(s.heading)+s.driftZ,rollRate:1.5,pitchRate:-.9});
    }
    Object.assign(s,{inWater:true,waterImpact:{x:s.x,z:s.z,at:s.elapsed,energy},vx:s.vx*.48,vz:s.vz*.48,vy:Math.min(-.25,s.vy*.45-energy*.045),ground:false});
  }
  function moveSolid(s,key,delta){
    const start=s[key],n=Math.max(1,Math.ceil(Math.abs(delta)/.12));
    for(let i=1;i<=n;i++){
      s[key]=start+delta*i/n;
      if(outsideHit(s)){s[key]=start+delta*(i-1)/n;return true}
    }
    return false;
  }
  function waterTumble(s,dt){
    const floor=clearance(s.model),depth=water(s.place).depthAt(s.x,s.z);
    if(depth<=0){s.inWater=false;return tumble(s,dt)}
    // Exponential drag and a damped buoyancy spring: immersion is limited by
    // the river bed, not the old flat land plane. Foam airframes resurface.
    const target=Math.max(floor-depth,-.055*models[s.model].span);
    s.vy+=(16*(target-s.y)-7*s.vy)*dt;
    s.y=Math.max(floor-depth,s.y+s.vy*dt);
    if(s.y===floor-depth&&s.vy<0)s.vy=0;
    const drag=Math.exp(-5.4*dt);
    s.vx*=drag;s.vz*=drag;
    if(moveSolid(s,'x',s.vx*dt))s.vx=0;
    if(moveSolid(s,'z',s.vz*dt))s.vz=0;
    s.y=Math.max(s.y,floor-water(s.place).depthAt(s.x,s.z));
    s.speed=Math.hypot(s.vx,s.vz);
    s.bank+=(.17-s.bank)*(1-Math.exp(-4.5*dt));s.pitch*=Math.exp(-4.5*dt);
    s.rollRate*=drag;s.pitchRate*=drag;s.timeDown+=dt;
    if(s.timeDown>2&&s.speed<.07&&Math.abs(target-s.y)<.045&&Math.abs(s.vy)<.08){Object.assign(s,{finished:true,speed:0,vy:0,ground:false})}
    return s;
  }
  function tumble(s,dt){
    if(s.inWater)return waterTumble(s,dt);
    const floor=floorY(s);
    const airborne=s.y>floor;
    s.timeDown+=dt;
    s.vy-=12*dt;
    let roof=false;
    if(outdoors(s.place)){
      // A flying collision is rolled back to the last clear sweep sample.
      // Resolve an already embedded spawn upward, then keep the wreck outside.
      if(outsideHit(s))for(let i=0;i<2000&&outsideHit(s);i++)s.y+=.12;
      roof=moveSolid(s,'y',s.vy*dt)&&s.vy<0;
      if(roof){
        if(s.vy<-.9)s.floorHit=-s.vy;s.vy=s.vy< -1?-s.vy*.26:0;
        if(s.place==='china'&&platformAt(s.x,s.z)&&s.y-floor<.13)s.y=floor;
      }
      if(waterContact(s)){enterWater(s);return s}
    }else s.y+=s.vy*dt;
    if(s.y<=floor){
      if(airborne&&s.vy<-.9)s.floorHit=-s.vy;
      s.y=floor;
      s.vy=s.vy< -1?-s.vy*.28:0;
    }
    const slide=s.y===floor||roof;
    const damping=Math.exp(-(slide?4:.65)*dt);
    s.vx*=damping;s.vz*=damping;
    if(outdoors(s.place)){
      if(moveSolid(s,'x',s.vx*dt))s.vx*=-.2;
      if(moveSolid(s,'z',s.vz*dt))s.vz*=-.2;
      if(waterContact(s)){enterWater(s);return s}
    }else{s.x+=s.vx*dt;s.z+=s.vz*dt}
    s.speed=Math.hypot(s.vx,s.vz);
    s.bank+=s.rollRate*dt;s.pitch+=s.pitchRate*dt;
    if(s.place==='small'||s.place==='hall')confineRoom(s);
    s.rollRate*=damping;s.pitchRate*=damping;
    if(slide){
      s.bank+=(.25-s.bank)*(1-Math.exp(-6*dt));
      s.pitch*=Math.exp(-6*dt);
      if(s.timeDown>1&&s.speed<.12&&!s.vy)Object.assign(s,{finished:true,speed:0,ground:true});
    }
    return s;
  }
  // Same local axes as the WebGL mesh, including inverted flight.
  function basis(h,p,b){
    const {sin:S,cos:C}=Math;
    const forward=[S(h)*C(p),S(p),C(h)*C(p)],r=[C(h),0,-S(h)],u=[-S(h)*S(p),C(p),-C(h)*S(p)];
    return {forward,right:r.map((v,i)=>v*C(b)-u[i]*S(b)),up:u.map((v,i)=>v*C(b)+r[i]*S(b))};
  }
  function localTurn(s,dt){
    const {forward,right,up}=basis(s.heading,s.pitch,s.bank);
    function rotate(a,b,angle){
      const c=Math.cos(angle),d=Math.sin(angle);
      for(let i=0;i<3;i++){
        const x=a[i],y=b[i];a[i]=c*x+d*y;b[i]=c*y-d*x;
      }
    }
    rotate(forward,up,s.pitchRate*dt);
    rotate(forward,right,s.yawRate*dt);
    rotate(up,right,s.rollRate*dt);
    // Keep the equivalent angle branch nearest the previous heading. At
    // vertical the heading is free, so retain it and recover roll by projection.
    const horizontal=Math.hypot(forward[0],forward[2]);
    let sign=1;
    if(horizontal>1e-9){
      const delta=Math.atan2(forward[0],forward[2])-s.heading;
      sign=Math.cos(delta)<0?-1:1;
      s.heading+=Math.atan2(sign*Math.sin(delta),sign*Math.cos(delta));
    }
    const across=v=>v[0]*Math.cos(s.heading)-v[2]*Math.sin(s.heading);
    s.pitch=Math.atan2(forward[1],horizontal*sign);
    s.bank=Math.atan2(across(up),across(right));
  }
  // Gameplay response, not a force solver. Size and relative loading affect
  // the transient; sustained wind aloft tends toward the full world vector.
  const susceptibility={glider:.68,moth:1.23,breeze:1,ruby:.98,dart:.8,aqua:.9};
  function airMotion(s,m,dt){
    if(!outdoors(s.place)||s.ground||!s.wind){
      const decay=outdoors(s.place)?Math.exp(-dt*(s.ground?6:3)):0;
      s.driftX*=decay;s.driftZ*=decay;s.updraft=0;
      return null;
    }
    const w=windInfo(s),height=Math.max(0,s.y-floorY(s));
    const response=clamp(susceptibility[s.model]*Math.sqrt(.8/m.span)*(m.response??1),.32,2);
    // A sheltered boundary layer makes liftoff progressive. Near touchdown
    // stronger damping bleeds off residual drift without teleporting sideways.
    const exposed=1-Math.exp(-height/1.8);
    const mix=1-Math.exp(-dt*(response*.87+1.7*(1-exposed)));
    s.driftX+=(w.x*exposed-s.driftX)*mix;
    s.driftZ+=(w.z*exposed-s.driftZ)*mix;
    // Broad lift bands in world space with a weaker sinking fringe. A moving
    // aircraft enters and leaves them even when wind direction stays fixed.
    const t=s.elapsed,x=s.x*.056,z=s.z*.047;
    const core=.5+.25*Math.sin(x+z*.62+.13*t)+.25*Math.cos(z-x*.46-.09*t);
    const strength=exposed*Math.min(1.6,w.speed/7.5);
    const lift=strength*(s.model==='glider'?2.25:.78)*Math.sqrt(m.response??1)*
      (core*core*core-.07)*clamp(s.speed/m.stall,0,1);
    s.updraft+=(lift-s.updraft)*(1-Math.exp(-dt*2));
    // Smooth bounded eddies, sampled in space and time, no per-frame RNG.
    const shake=strength*Math.sqrt(response);
    return {
      roll:shake*(.12*Math.sin(t*3.1+x)+.065*Math.sin(t*6.7-z)),
      pitch:shake*(.045*Math.sin(t*3.8+z)+.025*Math.sin(t*7.1+x)),
      heave:shake*(.18*Math.sin(t*2.1+x-z)+.09*Math.cos(t*4.7+z))
    };
  }
  function step(s,c,dt){
    dt=clamp(finite(dt),0,.05);
    const x=s.x,y=s.y,z=s.z;
    advance(s,c,dt);
    if(dt>0&&s.place==='china')crossCurtain(s,x,y,z,dt);
    if(dt>0&&water(s.place))trail(s,x,z,dt);
    // Measure the accepted displacement after swept collision checks. Project
    // on the horizontal nose direction, including inverted ACRO attitudes.
    const cp=Math.cos(s.pitch);
    if(s.finished||Math.abs(cp)<1e-6)s.groundSpeed=0;
    else if(dt>0)s.groundSpeed=Math.sign(cp)*((s.x-x)*Math.sin(s.heading)+(s.z-z)*Math.cos(s.heading))/dt;
    return s;
  }
  function advance(s,c,dt){
    s.floorHit=0;s.waterHit=0;s.skim=0;
    if(s.finished)return s;
    s.elapsed+=dt;
    updateWind(s,dt);
    for(const axis of ['roll','pitch','yaw']){
      const target=s.crashed?0:clamp(finite(c[axis]),-1,1);
      s.surfaces[axis]+=(target-s.surfaces[axis])*(1-Math.exp(-18*dt));
    }
    if(s.crashed)return tumble(s,dt);
    const m=s.custom??models[s.model],stick=k=>{
      const u=clamp(finite(c[k]),-1,1);
      return u*(.65+.35*u*u);
    };
    const follow=(key,target,k)=>s[key]+=(target-s[key])*(1-Math.exp(-dt*k));
    follow('throttle',clamp(finite(c.throttle),0,1),4);
    s.battery=Math.max(0,s.battery-dt*(.016+.54*s.throttle**2)*(m.usage??1));
    const power=(.75+.25*s.battery/100)*Math.min(1,s.battery/15);
    if(!s.battery)s.throttle=0;
    s.spin=(s.spin+s.throttle*power*dt*105)%(2*Math.PI);
    const authority=clamp(s.speed/m.stall,0,1);
    const acro=s.mode==='acro',roll=stick('roll'),pitch=stick('pitch');
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    // ANGLE closes the loop on attitude. ACRO tracks commanded rates.
    const gain=m.agility*authority;
    const air=airMotion(s,m,dt);
    const rollCmd=acro?roll*4*gain:wrap(roll*1.05-s.bank)*3*gain;
    const pitchCmd=acro?pitch*2.7*gain:wrap(pitch*.62-s.pitch)*3*gain;
    const response=12*(m.response??1);
    follow('rollRate',s.ground?0:rollCmd+(air?.roll??0),response);
    follow('pitchRate',pitchCmd+(air?.pitch??0)-(s.stall?.45:0),response);
    const local=acro&&!s.ground;
    if(local){
      follow('yawRate',stick('yaw')*.85*authority,5);
      localTurn(s,dt);
    }else{
      s.yawRate=0;
      s.bank=wrap(s.bank+s.rollRate*dt);
      s.pitch=wrap(s.pitch+s.pitchRate*dt);
    }
    if(s.ground)s.pitch=clamp(s.pitch,0,.24);
    const upright=Math.cos(s.bank)*Math.cos(s.pitch);
    const drag=(s.afloat?.42+.009*s.speed*s.speed:0)+(m.drag??.009)*s.speed*s.speed+.32+(s.ground?.55:Math.abs(Math.sin(s.bank))*.55);
    // In a near-level unpowered glide, trade height for forward motion.
    // No assist while climbing hard, inverted, on the ground or stalled.
    const glide=s.model==='glider'&&!s.ground&&upright>.94&&s.speed>=m.stall
      ?clamp((8.3-s.speed)*.83,0,1.12)*clamp(1-s.throttle*4,0,1)*clamp(1-Math.abs(s.pitch)*6,0,1):0;
    s.speed=clamp(s.speed+dt*(m.thrust*s.throttle*power+glide-drag-(s.ground?0:(m.climb??7)*Math.sin(s.pitch))),0,45);
    follow('turn',(local?0:stick('yaw')*.85*authority)+9.81*Math.sin(s.bank)*(local?Math.cos(s.pitch):1)/Math.max(.5,Math.abs(Math.cos(s.bank)))/Math.max(m.stall,s.speed),5);
    s.heading+=s.turn*dt;
    const x0=s.x,y0=s.y,z0=s.z;
    const travel=s.speed*Math.cos(s.pitch)*dt;
    s.x+=Math.sin(s.heading)*travel;
    s.x+=s.driftX*dt;
    s.z+=s.driftZ*dt;
    s.z+=Math.cos(s.heading)*travel;
    const wet=water(s.place)?.waterAt(s.x,s.z);
    // Amphibians taxi across a level shore, but still drop off the raised deck.
    if(s.ground&&s.model==='aqua'&&floorY(s)>=y0-1e-6)s.afloat=!!wet;
    // Rolling off the raised deck leaves the aircraft unsupported: it must
    // actually fall to the water surface instead of instantly splashing.
    if(s.ground&&!s.afloat&&water(s.place)&&(wet||floorY(s)<y0-1e-6))s.ground=false;
    if(s.ground&&s.speed>m.stall*1.17&&s.pitch>.075&&s.speed*Math.sin(s.pitch)>.45)s.ground=false;
    if(!s.ground){
      s.afloat=false;
      const lift=(s.speed/m.stall)**2;
      s.stall=lift<1;
      // The lightweight biplane is trimmed for level powered cruise.
      const trim=(m.trim??0)*Math.min(1,s.throttle*power/.55)*Math.min(1,lift);
      const sink=(m.sink??.45)-trim+4*Math.max(0,1-lift)+3*(1-upright);
      follow('vy',s.speed*Math.sin(s.pitch)*Math.min(1,lift)-sink-.36*glide+s.updraft+(air?.heave??0),3);
      s.y+=s.vy*dt;
      if(!wet&&s.y<=floorY(s)&&s.vy<=0){
        s.floorHit=-s.vy;
        s.y=floorY(s);
        if(s.vy < -2.6||Math.abs(s.bank)>.45||s.pitch<-.3||s.pitch>.48)impact(s,false);
        else Object.assign(s,{ground:true,vy:0,pitch:0,bank:0,rollRate:0,stall:false});
      }
    }
    // Sample fast passes so slim trunks and edge lights cannot be skipped.
    if(!s.crashed&&outdoors(s.place)){
      const x=s.x,y=s.y,z=s.z;
      const nearWater=water(s.place)&&Math.min(y,y0)<clearance(s.model)*2;
      const n=Math.ceil(Math.max(1,Math.hypot(x-x0,y-y0,z-z0)/.12,
        nearWater?4*Math.abs(y-y0)/skimLimit(s.model):0));
      for(let i=1;i<=n;i++){
        s.x=x0+(x-x0)*i/n;s.y=y0+(y-y0)*i/n;s.z=z0+(z-z0)*i/n;
        if(outsideHit(s)){
          s.x=x0+(x-x0)*(i-1)/n;s.y=y0+(y-y0)*(i-1)/n;s.z=z0+(z-z0)*(i-1)/n;
          impact(s,true);return s
        }
        if(s.model!=='aqua'&&water(s.place)&&s.y<=Math.max(wingReach(s),clearance(s.model)*2)){
          const pool=water(s.place);
          if(!pool.waterAt(s.x,s.z)){s.skim=0;continue}
          const limit=skimLimit(s.model),k=scale(s.model);
          // A wingtip, inverted canopy or steep nose can strike before a wheel.
          const hull=k*Math.max(.25,1.32*Math.abs(Math.sin(s.pitch)),upright<0?.58:0);
          const reach=Math.max(hull,wingReach(s));
          const bed=pool.depthAt(s.x,s.z);
          if(s.y<=reach||s.y<=clearance(s.model)-bed){
            s.y=Math.max(s.y,clearance(s.model)-bed);enterWater(s);return s
          }
          const feet=footprints(s);
          let dip=0;
          for(const f of feet)if(f.depth>0){
            if(f.dip>=Math.min(limit,f.depth)){enterWater(s);return s}
            dip=Math.max(dip,f.dip);
          }
          if(dip>0){
            // Each swept sample consumes only its fraction of dt. Do not
            // snap back to floor height or turn a skim into a ground roll.
            const load=dip/limit;
            s.speed*=Math.exp(-dt/n*(.28+1.8*load));
            if(s.vy<0)s.vy*=Math.exp(-dt/n*6*load*clamp(s.speed/m.stall,0,1));
            s.skim=dip;
          }else s.skim=0;
          continue;
        }
        if(waterContact(s)&&!(s.model==='aqua'&&s.ground)){
          if(s.model==='aqua'&&s.y>clearance(s.model)-skimLimit(s.model)&&s.vy>=-2.6&&Math.abs(s.bank)<.36&&s.pitch>=-.26&&s.pitch<=.48&&wingReach(s)<=clearance(s.model)){
            if(s.vy>0)continue;
            s.waterHit=-s.vy;
            Object.assign(s,{afloat:true,ground:true,y:clearance(s.model),vy:0,bank:0,pitch:0,rollRate:0,pitchRate:0,stall:false,
              waterImpact:{x:s.x,z:s.z,at:s.elapsed,energy:Math.min(5,s.speed*.18-s.vy)}});
            return s;
          }
          enterWater(s);return s
        }
      }
    }
    if(!s.crashed&&(collision(s)||Math.hypot(s.x,s.z)>1500||s.y>350))impact(s,true);
    return s;
  }
  const observerEye=place=>place==='small'?smallHall.eye:place==='hall'?gliderHall.eye:[12,1.75,-65];
  const missions=(()=>{
    const gate=(x,y,z,w,h)=>({x,y,z,w,h});
    const target=(z,w,d,water)=>({x:0,z,w,d,water});
    const list=[
      {id:'lift',title:'Первый взлёт',place:'field',model:'breeze',z:-85,par:5,
       brief:'Разгони «Бриз», подними нос и пройди ворота на высоте 2–10 м.',
       gates:[gate(0,6,-45,18,8)]},
      {id:'land',title:'Мягкая посадка',place:'field',model:'breeze',z:-85,par:6,air:true,
       brief:'Старт в воздухе. Пройди створ и мягко коснись размеченной полосы.',
       gates:[gate(0,4,-62,16,6)],zone:target(-15,14,52,false)},
      {id:'slalom',title:'Луговой слалом',place:'field',model:'breeze',z:-85,par:11,
       brief:'После взлёта пройди четыре створа по порядку. Сместись вправо, влево и снова вправо.',
       gates:[gate(0,4,-57,11,6),gate(4,4.5,-35,8,6),gate(-4,4.5,5,8,6),gate(5,5,45,8,6)]},
      {id:'lagoon',title:'Лазурная бухта',place:'lake',model:'aqua',z:-85,par:15,
       brief:'Взлети с воды, пройди три створа и приводнись в отмеченной зоне.',
       gates:[gate(0,5,-45,16,8),gate(0,6,0,13,8),gate(0,5,35,12,8)],zone:target(85,18,48,true)},
      {id:'shore',title:'На берег',place:'lake',model:'aqua',z:22,par:15,
       brief:'Взлети с озера. После третьих ворот снижайся к сухой полосе за берегом.',
       gates:[gate(0,5,62,13,7),gate(0,6,102,11,6),gate(0,5,137,10,6)],zone:target(193,13,50,false)},
      {id:'launch',title:'С полосы на воду',place:'lake',model:'aqua',z:-223,par:15,
       brief:'Старт с суши. Пройди четыре узких створа и мягко сядь на озеро.',
       gates:[gate(0,5,-183,11,7),gate(0,6,-153,10,6),gate(0,6,-128,9,5),gate(0,5,-103,8,5)],zone:target(-52,11,38,true)}
    ];
    function start(s,id){
      const task=list.find(t=>t.id===id);
      if(!task)return;
      const {model,place,z,gates,zone,air,par}=task;
      const fresh=initial(place,model,s.mode==='acro'?'acro':'angle');
      for(const k of Object.keys(s))delete s[k];
      Object.assign(s,fresh,{x:0,z,afloat:!!water(place)?.waterAt(0,z)});
      if(air)Object.assign(s,{y:5,speed:12,ground:false,throttle:.4});
      s.mission={id,gates,zone:zone||null,par,index:0,penalty:0,status:'active',hint:task.brief,
        score:0,clean:0,timePoints:0,airborne:!!air,landing:null};
      return s;
    }
    function update(s,prev){
      const m=s.mission;
      if(!m||m.status!=='active')return;
      const end=(hint,won=false)=>{
        m.status=won?'won':'lost';m.hint=hint;
        if(won){
          m.clean=Math.max(0,700-m.penalty);
          m.timePoints=Math.max(0,300-Math.ceil(Math.max(0,s.elapsed-m.par)*15));
          m.score=m.clean+m.timePoints;
        }
      };
      if(s.crashed||s.inWater)return end('Столкновение или жёсткая посадка');
      if(s.elapsed>=90||!s.battery)return end('Время или заряд закончились');
      if(!s.ground&&s.y>1)m.airborne=true;
      // Sweep the model centre through each gate plane in flight order.
      // Require both tips to clear the posts, including on a fast frame.
      let gate=m.gates[m.index];
      while(gate&&prev.z<gate.z&&s.z>=gate.z){
        const t=(gate.z-prev.z)/(s.z-prev.z);
        const dx=Math.abs(prev.x+t*(s.x-prev.x)-gate.x)+models[s.model].span/2;
        const dy=Math.abs(prev.y+t*(s.y-prev.y)-gate.y);
        if(!m.airborne||s.ground||dx>gate.w/2||dy>gate.h/2){
          m.penalty+=120;
          m.retry=true;
          break;
        }
        if(dx>gate.w*.4||dy>gate.h*.4)m.penalty+=30;
        m.retry=false;
        gate=m.gates[++m.index];
      }
      if(gate&&prev.z>=gate.z&&s.z<gate.z)m.retry=false;
      if(!gate&&!m.zone)return end('Трасса пройдена',true);
      if(s.ground&&m.airborne){
        if(gate)return end('Посадка до последнего створа');
        const z=m.zone;
        if(m.landing===null){
          if(prev.ground)return end('Требуется касание после полёта');
          if(Math.abs(s.x-z.x)>z.w/2||Math.abs(s.z-z.z)>z.d/2||!!s.afloat!==z.water)
            return end('Касание вне посадочной зоны');
          m.landing=s.elapsed;
          m.penalty+=Math.round(Math.max(0,(s.floorHit||s.waterHit||-prev.vy)-1)*80+Math.abs(prev.bank)*100+Math.abs(s.x-z.x)*60/z.w);
        }
        if(s.elapsed-m.landing>=.6)return end(z.water?'Приводнение выполнено':'Посадка выполнена',true);
        m.hint='Удерживай курс на пробеге';return;
      }
      if(m.landing!==null)return end('Повторный отрыв на пробеге');
      if(gate)m.hint=m.retry?'Пропуск −120 · вернись за створ и пройди вперёд':
        (m.airborne?'':'Взлети · ')+'Створ '+(m.index+1)+'/'+m.gates.length+' · '+Math.round(Math.hypot(gate.x-s.x,gate.z-s.z))+' м · высота '+gate.y+' м';
      else if(s.z>m.zone.z+m.zone.d/2)return end('Перелёт посадочной зоны');
      else m.hint=(m.zone.water?'Садись на воду':'Садись на полосу')+' · '+Math.round(Math.hypot(m.zone.x-s.x,m.zone.z-s.z))+' м';
    }
    return {list,start,update};
  })();
  const game={wakeLife,skimLimit,missions,water,lake,valley,colors,ranges,validCopy,customize,outdoors,basis,trees,homes,hangars,lights,observerEye,clamp,axis,controls,defaults,initial,step,buildings,models,scale,clearance,groundHeight,floorY,windsock,configureWind,windInfo,smallHall,gliderHall};
  if(typeof module==='object')module.exports=game;else root.RCGame=game;
})(globalThis);
