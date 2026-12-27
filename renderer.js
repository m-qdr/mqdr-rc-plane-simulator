'use strict';
// Left-handed world, +Z down the runway. One static mesh and one aircraft batch.
function createScene(canvas){
 const gl=canvas.getContext('webgl',{antialias:true,alpha:false});
 if(!gl)throw Error('WebGL недоступен');
 const program=gl.createProgram();
 function shader(type,src){
  const sh=gl.createShader(type);
  gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
  gl.attachShader(program,sh);
 }
 shader(gl.VERTEX_SHADER,`
 attribute vec3 pos,color;
 uniform vec3 eye,right,up,forward;
 uniform vec2 scale;
 varying vec3 tint;
 void main(){
   vec3 v=pos-eye;
   float z=dot(v,forward);
   gl_Position=vec4(vec2(dot(v,right),dot(v,up))*scale,1.00002*z-.16,z);
   tint=color;
   if(length(pos.xz)>2000. && pos.y!=0.)tint=vec3(-1.,v.y/length(v),0.);
 }`);
 shader(gl.FRAGMENT_SHADER,`
 precision mediump float;
 varying vec3 tint;
 void main(){
   float d=1./gl_FragCoord.w;
   if(tint.r<0.){
     gl_FragColor=vec4(mix(vec3(.85,.91,.92),vec3(.18,.57,.93),smoothstep(-.05,.48,tint.g)),1.);
     return;
   }
   gl_FragColor=vec4(mix(tint,vec3(.85,.91,.92),smoothstep(50.,720.,d)),1.);
 }`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
 const uniform=k=>gl.getUniformLocation(program,k);
 const xyz=(k,v)=>gl.uniform3fv(uniform(k),v);
 const terrain=gl.createBuffer(),craft=gl.createBuffer();
 let data=[],place,count,transform=(x,y,z)=>[x,y,z];
 function upload(buffer,usage){
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),usage);
  const n=data.length/6;data=[];return n;
 }
 function draw(buffer,n,start=0){
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  ['pos','color'].forEach((key,i)=>{
   const a=gl.getAttribLocation(program,key);
   gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12);
  });
  gl.drawArrays(gl.TRIANGLES,start,n);
 }
 function face(col,light,...points){
  const c=[16,8,0].map(n=>((col>>n)&255)*light/255);
  for(let i=2;i<points.length;i++)for(const p of [points[0],points[i-1],points[i]])data.push(...transform(...p),...c);
 }
 function rect(x,y,z,w,d,c){
  w/=2;d/=2;
  face(c,1,[x-w,y,z-d],[x+w,y,z-d],[x+w,y,z+d],[x-w,y,z+d]);
 }
 function box(x,y,z,w,h,d,c){
  rect(x,y+h,z,w,d,c);rect(x,y,z,w,d,c&0xeeeeee);
  w/=2;d/=2;
  for(const a of [-1,1]){
   const X=x+a*w,Z=z+a*d;
   face(c,.75+a*.12,[X,y,z-d],[X,y+h,z-d],[X,y+h,z+d],[X,y,z+d]);
   face(c,.82-a*.1,[x-w,y,Z],[x+w,y,Z],[x+w,y+h,Z],[x-w,y+h,Z]);
  }
 }
 const white=0xfff9df,ink=0x203447;
 // Ground decoration is painted in submission order on the same plane.
 const markings=gl.createBuffer();
 let decals=[],markCount,observerStart,observerEnd;
 function mark(x,z,w,d,color){
  const solids=data;
  data=decals;rect(x,0,z,w,d,color);data=solids;
 }
 function compactCourt(){
  const {x,z,height}=RCGame.smallHall;
  rect(0,height,0,2*x,2*z,0xece7da);
  for(let i=-27;i<28;i+=2)mark(0,i*.5,2*x,.5,0xeabc88);
  for(const a of [-1,1]){
   // Wall faces are exactly at the shared interior dimensions.
   box(a*(x+.1),0,0,.2,height,2*z,0xaed8d9);
   box(0,0,a*(z+.1),2*x,height,.2,0xe5e7dc);
   box(a*(x-.006),0,0,.012,1.25,2*z,0x22777f);
   box(0,0,a*(z-.006),2*x,1.25,.012,0x216c76);
   for(let i=-10;i<=10;i+=4){
    box(a*(x-.015),3.1,i,.03,2.3,3.2,0xefffff);
    box(a*(x-.035),3.1,i,.04,2.3,.07,0x537585);
    rect(a*3.5,height-.015,i,2.3,.42,white);
   }
   // Double doors and a regulation-sized visual reference for the court.
   box(a*5.3,0,a*(z-.026),1.8,2.12,.052,0x425469);
   box(a*5.3,0,a*(z-.06),.035,2.12,.02,0xa5bcc5);
   box(0,2.9,a*(z-.035),1.8,1.05,.07,white);
   box(0,3.05,a*(z-.08),.63,.045,.03,0xe76033);
   mark(0,a*10.6,4.2,4.8,0x369997);
   mark(a*7,0,.06,26,white);
   mark(0,a*13,14,.06,white);
   mark(a*4.5,0,.05,18,0xb5462c);
   mark(0,a*9,9,.05,0xb5462c);
   mark(0,a*3,9,.05,0xb5462c);
  }
  mark(0,0,14,.06,white);
  for(let i=0;i<160;i++){
   const t=i*Math.PI/80;
   mark(1.65*Math.cos(t),1.65*Math.sin(t),.068,.068,white);
  }
 }
 function world(){
  const hall=place==='hall'||place==='small',city=place==='city';
  rect(0,0,0,6200,6200,hall?0xe5ac70:city?0x789688:0x91b967);
  if(!hall){
   // A faceted sky dome extends past the play area.
   for(let i=0;i<48;i++){
    const sky=(k,y)=>[2100*Math.sin(k*Math.PI/24),y,2100*Math.cos(k*Math.PI/24)];
    face(0x71c4ef,1,sky(i,-500),sky(i+1,-500),sky(i+1,3500),sky(i,3500));
   }
  }
  if(hall){
   observerStart=data.length/6;
   // Spectator stands just behind the LOS eye in the corner.
   const [x,z]=place==='small'?RCGame.smallHall.observer:[35.8,-58.8];
   for(const side of [-1,1]){
    box(x+side*.12,0,z,.16,.82,.21,ink);
    box(x+side*.26,.88,z,.14,.52,.19,0xe45b37);
   }
   box(x,.76,z,.43,.72,.29,0xff7742);
   box(x,1.48,z,.3,.32,.28,0xf1be90);
   box(x,1.76,z,.34,.1,.42,ink);
   box(x,1.02,z+.22,.4,.21,.14,ink);
   observerEnd=data.length/6;
   if(place==='small')return compactCourt();
   rect(0,24,0,76,122,0xaec5cd);
   for(let z=-60;z<60;z+=4)mark(0,z,76,2,0xeab77d);
   for(const a of [-1,1]){
    box(a*38,0,0,1,24,122,0x457087);box(0,0,a*61,76,24,1,0x406179);
    for(let i=-30;i<=30;i+=10)box(i,9,a*60.4,8,10,.3,0xe3fbff);
    for(let z=-55;z<=55;z+=10){
     box(a*37.4,8,z,.3,12,8,0xd4f3fc);
     box(a*17,23,z,16,.4,1,white);
     box(0,22.7,z+3,76,.6,.5,ink);
    }
    mark(a*21,0,.26,90,white);mark(0,a*45,42,.26,white);
    mark(0,a*38,15,14,0x268e98);
    box(0,0,a*60,75,4,.6,0xe96b44);
   }
   mark(0,0,42,.28,white);
   for(const a of [-1,1]){
    mark(0,a*51,28,.26,white);
    mark(a*14,0,.26,102,white);
    for(let i=0;i<96;i++){
     const angle=i*Math.PI/48;
     mark(5*Math.cos(angle),a*39+5*Math.sin(angle),.39,.39,white);
    }
   }
   for(let i=0;i<80;i++)mark(8*Math.cos(i*.07854),8*Math.sin(i*.07854),.7,.7,white);
   return;
  }
  for(let i=0;i<52;i++){
   const t=i*.121,x=465*Math.sin(t),z=465*Math.cos(t);
   for(let j=0;j<8;j++){
    const p=k=>[x+109*Math.sin(k*.7854),0,z+109*Math.cos(k*.7854)];
    face(0x779da3,.8+.04*j,p(j),p(j+1),[x,54+43*Math.sin(i*7),z]);
   }
  }
  if(city){
   for(let i=-6;i<=6;i++)mark(0,i*46+23,460,13,0x445462);
   for(const b of RCGame.buildings){
    const {x,z,w,d,h}=b;
    box(x,0,z,w,h,d,[0x76acbf,0xe0aa84,0x8296ae,0xcacccd][h%4]);
    box(x,h,z,w*.6,2,d*.6,ink);
    for(let y=4;y<h-2;y+=5)box(x,y,z,w+.14,2,d+.14,0x335570);
    for(let dx=-9;dx<=9;dx+=4)box(x+dx,0,z,.55,h,d+.24,0xb7cdd0);
    for(let dz=-9;dz<=9;dz+=4)box(x,0,z+dz,w+.24,h,.55,0xb7cdd0);
   }
  }else{
   for(let i=-20;i<=20;i++)mark(i*27,0,13,800,0x99bf70);
   for(let i=0;i<350;i++){
    const x=(i%2?1:-1)*(26+(i*83%220)),z=i*157%505-252;
    box(x,0,z,.6,3,.6,0x755b49);
    for(let j=0;j<7;j++){
     const p=k=>[x+3*Math.sin(k*.8976),2,z+3*Math.cos(k*.8976)];
     face(0x38765b,.65+j*.083,p(j),p(j+1),[x,7+i%6,z]);
    }
    mark(x-2,z,6,3,0x659556);
   }
   for(let i=0;i<4;i++)box(-30,0,-55+i*23,17,6,18,0xd9dfd9);
  }
  mark(0,0,16,city?590:225,0x495766);
  for(let z=city?-280:-100;z<= (city?280:100);z+=10)mark(0,z,.32,5,white);
  for(const a of [-1,1]){
   mark(a*7,0,.18,220,white);
   for(let z=-100;z<=100;z+=20)box(a*9,0,z,.4,.55,.4,0xff963c);
   for(let i=1;i<6;i++)mark(a*i,-75,.55,6,white);
  }
 }
 function basis(h,p,b){
  const {sin:S,cos:C}=Math;
  const forward=[S(h)*C(p),S(p),C(h)*C(p)],r=[C(h),0,-S(h)],u=[-S(h)*S(p),C(p),-C(h)*S(p)];
  return {forward,right:r.map((v,i)=>v*C(b)-u[i]*S(b)),up:u.map((v,i)=>v*C(b)+r[i]*S(b))};
 }
 // Rotate the whole camera rig in the aircraft frame. No Euler interpolation
 // or world-up cross product, even when the nose points straight up.
 function chase(s,{forward,up,right}){
  const back=Math.min(3.3,1.72+Math.max(0,canvas.height/canvas.width-1)*1.6);
  const origin=[s.x,s.y,s.z];
  const offset=forward.map((v,i)=>.61*up[i]-back*v);
  const eye=origin.map((v,i)=>v+offset[i]);
  const c=Math.cos(.18),sn=Math.sin(.18);
  const cam={right,forward:forward.map((v,i)=>c*v-sn*up[i]),
   up:up.map((v,i)=>c*v+sn*forward[i])};

  // Ease the boom against nearby surfaces without delaying aircraft rotation.
  const limit=(i,sign,boundary)=>{
   const distance=boundary-sign*eye[i];
   if(distance<.18)eye[i]=sign*(boundary-.18*Math.exp((distance-.18)/.18));
  };
  limit(1,-1,-.09);
  if(place==='small'||place==='hall'){
   const room=place==='small'?RCGame.smallHall:{x:37.25,z:59.7,height:22.7};
   for(const sign of [-1,1]){
    limit(0,sign,room.x-.15);limit(2,sign,room.z-.15);
   }
   limit(1,1,room.height-.15);
  }
  // Clip the segment to the first building face, including shallow roof passes.
  function block(x,z,w,d,h){
   const center=[x,h/2,z],half=[w/2+.26,h/2+.16,d/2+.26];
   let enter=0,exit=1;
   for(let i=0;i<3;i++){
    const delta=eye[i]-origin[i],mid=center[i]-origin[i];
    if(Math.abs(delta)<1e-8){if(Math.abs(mid)>half[i])return;continue}
    const t=mid/delta,r=half[i]/Math.abs(delta);
    enter=Math.max(enter,t-r);exit=Math.min(exit,t+r);
    if(enter>exit)return;
   }
   if(enter>0)for(let i=0;i<3;i++)eye[i]=origin[i]+enter*(eye[i]-origin[i]);
  }
  if(place==='city')for(const {x,z,w,d,h} of RCGame.buildings){
   if(Math.abs(x-s.x)>w/2+4||Math.abs(z-s.z)>d/2+4)continue;
   block(x,z,w,d,h);block(x,z,w*.6,d*.6,h+2);
  }
  if(place==='field')for(let i=0;i<4;i++)block(-30,-55+i*23,17,18,6);

  // Correct framing after obstruction by the shortest rotation between
  // the ideal and constrained boom vectors, preserving the local roll.
  const unit=a=>{const n=Math.hypot(...a);return a.map(v=>v/n)};
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const actual=eye.map((v,i)=>v-origin[i]);
  // As the available space tends to zero, ease back to the model axes.
  // The positive bias keeps the shortest rotation defined at contact.
  const a=unit(offset),gap=Math.hypot(...actual);
  const along=a.reduce((sum,v,i)=>sum+v*actual[i],0);
  const bias=Math.max(.32*Math.max(0,1-gap/.65)**2,.04-along);
  const b=unit(actual.map((v,i)=>v+bias*a[i])),axis=cross(a,b);
  const denom=1+a.reduce((sum,v,i)=>sum+v*b[i],0);
  for(const k of Object.keys(cam)){
   const first=cross(axis,cam[k]),second=cross(axis,first);
   cam[k]=cam[k].map((v,i)=>v+first[i]+second[i]/denom);
  }
  return {cam,eye};
 }
 function plane(s,axes){
  const ruby=s.model==='ruby',dart=s.model==='dart',moth=s.model==='moth';
  const paint=ruby?0xff0925:dart?0xff5135:moth?0x24d4bc:0xffae19;
  const span=RCGame.models[s.model].half,k=RCGame.scale(s.model);
  transform=(x,y,z)=>[s.x+k*(x*axes.right[0]+z*axes.forward[0])-.21*s.y,0,s.z+k*(x*axes.right[2]+z*axes.forward[2])];
  rect(0,0,0,.34,3,0x303d48);
  rect(0,0,-1.38,1.8,.32,0x303d48);
  for(const a of [-1,1])face(0x303d48,1,[0,0,.7],[a*span,0,dart?-.15:.51],[a*span,0,dart?-.68:0],[0,0,-.36]);
  const shadowCount=data.length/6;
  transform=(x,y,z)=>[s.x,s.y,s.z].map((v,i)=>v+k*(x*axes.right[i]+y*axes.up[i]+z*axes.forward[i]));
  // Tapered hull with a raised glass canopy.
  for(const a of [-1,1]){
   face(paint,a>0?.68:.88,[a*.09,-.09,-1.7],[a*.25,-.25,1.13],[a*.25,.22,1.13],[a*.09,.11,-1.7]);
   face(ruby?paint:white,.95,[0,.15,-1.7],[a*.09,.11,-1.7],[a*.25,.22,1.13],[0,.28,1.13]);
   face(0x335574,.95,[0,.58,.02],[a*.22,.2,-.63],[a*.22,.2,.77]);
   face(0x78b5cb,.87,[0,.58,.02],[0,.23,-.76],[a*.22,.2,-.63]);
   const sweep=dart?.85:.19;
   const bands=ruby?[[0,.56,paint],[.56,.61,white],[.61,.69,paint],[.69,.74,white],[.74,.9,paint],[.9,1,ink]]:
    [[0,.66,white],[.66,.74,ink],[.74,.81,white],[.81,1,paint]];
   for(const y of moth?[0,.69]:[0]){
    const edge=(u,k)=>ruby?[a*u*span,-.09+.08*u+.14*Math.max(0,u-.9)*10,.78-.56*u*u-k*(1.35-.92*u*u)]:[a*u*span,y+u*.16,.7-u*sweep-k*(1.06-u*.53)];
    for(const [l,r,c] of bands){
     face(c,1,edge(l,0),edge(r,0),edge(r,1),edge(l,1));
     face(c,.7,edge(l,1),edge(r,1),edge(r,1).map((v,i)=>i===1?v-.065:v),edge(l,1).map((v,i)=>i===1?v-.065:v));
    }
   }
   if(moth)box(a*1.65,.08,0,.05,.7,.05,ink);
   face(paint,1,[0,.1,-1.05],[a*.98,.15,-1.46],[a*.82,.15,-1.81],[0,.1,-1.75]);
   box(a*.42,-.71,.42,.055,.65,.055,ink);
   box(a*.42,-.85,.42,.14,.32,.34,ink);
   face(paint,.89,[a*.045,.1,-1.72],[a*.045,.86,-1.66],[a*.045,.76,-1.42],[a*.045,.1,-.93]);
  }
  box(0,.15,-1.69,.105,.7,.06,paint);
  box(0,.54,-1.69,.11,.11,.07,ink);
  box(0,-.21,1.1,.48,.44,.2,ruby?paint:ink);
  const blade=(r,k)=>[r*Math.sin(s.spin)+k*Math.cos(s.spin),r*Math.cos(s.spin)-k*Math.sin(s.spin),1.35];
  face(ink,1,blade(-.76,-.045),blade(.76,-.045),blade(.76,.045),blade(-.76,.045));
  transform=(x,y,z)=>[x,y,z];
  return shadowCount;
 }
 let tracker;
 return function render(s,view='chase',dt=0){
  const fpv=view==='fpv';
  if(place!==s.place){place=s.place;world();count=upload(terrain,gl.STATIC_DRAW);
   data=decals;markCount=upload(markings,gl.STATIC_DRAW);decals=[];
  }
  const axes=basis(s.heading,s.pitch,s.bank);
  let {cam,eye}=view==='chase'?chase(s,axes):
   {cam:axes,eye:[s.x,s.y+.55*RCGame.scale(s.model),s.z]};
  if(fpv&&place==='hall'){
   eye[0]=RCGame.clamp(eye[0],-37,37);eye[2]=RCGame.clamp(eye[2],-60,60);eye[1]=Math.min(22.5,eye[1]);
  }
  if(fpv&&place==='small'){
   const {x,z,height}=RCGame.smallHall;
   eye[0]=RCGame.clamp(eye[0],.15-x,x-.15);
   eye[2]=RCGame.clamp(eye[2],.15-z,z-.15);
   eye[1]=Math.min(height-.15,eye[1]);
  }
  const zoom=1.55;
  if(view==='los'){
   eye.splice(0,3,...RCGame.observerEye(place));
   const dx=s.x-eye[0],dy=s.y-eye[1],dz=s.z-eye[2];
   const yaw=Math.atan2(dx,dz),pitch=Math.atan2(dy,Math.hypot(dx,dz));
   if(tracker?.target!==s)tracker={target:s,yaw,pitch};
   const k=1-Math.exp(-12*dt),delta=yaw-tracker.yaw;
   tracker.yaw+=k*Math.atan2(Math.sin(delta),Math.cos(delta));
   tracker.pitch+=k*(pitch-tracker.pitch);
   cam=basis(tracker.yaw,tracker.pitch,0);

  }else tracker=null;
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clearColor(.44,.77,.94,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  xyz('eye',eye);for(const k in cam)xyz(k,cam[k]);
  gl.uniform2f(uniform('scale'),zoom*canvas.height/canvas.width,zoom);
  // First quad owns ground depth. Paint decals and shadow before any solids.
  const shadow=plane(s,axes),total=upload(craft,gl.DYNAMIC_DRAW);
  draw(terrain,6);
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);
  draw(markings,markCount);
  draw(craft,shadow);
  gl.depthMask(true);gl.enable(gl.DEPTH_TEST);
  if((place==='hall'||place==='small')&&view==='los'){
   draw(terrain,observerStart-6,6);
   draw(terrain,count-observerEnd,observerEnd);
  }else draw(terrain,count-6,6);
  if(!fpv)draw(craft,total-shadow,shadow);
 };
}
