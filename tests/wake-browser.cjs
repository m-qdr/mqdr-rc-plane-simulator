const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=async ev=>{
 const results=await ev(`(async()=>{
  const set=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new Event('change'))};
  const raf=()=>new Promise(requestAnimationFrame);
  const gl=canvas.getContext('webgl'),images={},rows=[];
  set('model','aqua');set('wind','0');set('weather','clear');
  for(const place of ['lake','china'])for(const quality of ['low','medium','high','ultra']){
   set('place',place);set('quality',quality);await raf();await raf();
   const s=G.initial(place,'aqua'),z=-49,[l,r]=G.water(place).riverBounds(z);
   Object.assign(s,{z,x:(l+r)/2,afloat:true,y:G.clearance('aqua'),speed:6,throttle:.38});
   for(let i=0;i<65;i++)G.step(s,{throttle:.38},1/60);
   if(!s.afloat||s.crashed||!s.wake.length)throw Error('no float contact');
   const w=canvas.width,h=canvas.height;
   const pose={...s,x:s.x,z:s.z-3.4,y:5,ground:false,afloat:false,pitch:-1.35};
   function pixels(wake){
    render({...pose,wake},'fpv',0);
    const p=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;
   }
   const off=pixels([]);
   function diff(log){
    const p=pixels(log);let sum=0;
    for(let i=0;i<p.length;i+=4)sum+=Math.abs(p[i]-off[i]);
    return sum;
   }
   const aged=t=>s.wake.map(a=>({...a,at:a.at-t}));
   const full=diff(s.wake);
   if(quality==='high'){
    images[place]=canvas.toDataURL('image/jpeg',.9).split(',')[1];
    render(s,'chase',0);images[place+'-chase']=canvas.toDataURL('image/jpeg',.9).split(',')[1];
   }
   const sides=[0,1].map(j=>diff(s.wake.map(a=>({...a,feet:[a.feet[j]]}))));
   const late=diff(aged(1.85)),gone=diff(aged(2.25));
   if(gl.getError()||Math.min(...sides)<100||full<=late||!late||gone)throw Error(JSON.stringify({place,quality,sides,full,late,gone}));
   if(quality==='high'){
    const wheels=Object.assign(G.initial(place,'breeze'),{x:(l+r)/2,z,ground:false,
      speed:11,y:G.clearance('breeze')-.25*G.skimLimit('breeze'),vy:-.1});
    for(let i=0;i<5;i++)G.step(wheels,{throttle:.8},1/60);
    const frame=wake=>{render({...wheels,wake},'chase',0);return canvas.toDataURL('image/jpeg',.92)};
    const skim=frame(wheels.wake);
    if(!wheels.skim||skim===frame([]))throw Error('wheel track invisible');
    if(place==='lake')images.skim=skim.split(',')[1];
    for(let i=0;i<60;i++)G.step(wheels,{throttle:1,pitch:.58},1/60);
    if(wheels.crashed||wheels.skim||wheels.trailing)throw Error('skim recovery');
   }
   const times=[];let t=await raf();
   for(let i=0;i<48;i++){
    G.step(s,{throttle:.4,yaw:.06},1/60);render(s,'chase',1/60);
    const now=await raf();if(i>=4)times.push(now-t);t=now;
   }
   times.sort((a,b)=>a-b);
   rows.push([place,quality,w,h,Math.round(times[21]*10)/10,Math.round(times[41]*10)/10,full,late]);
   if(gl.getError())throw Error('GL');
  }
  for(const f of G.valley.falls){
   const [x,y,z]=G.valley.cascadePoint(f,.5,.5);
   const s=Object.assign(G.initial('china'),{x,y,z:z-1,ground:false,speed:35});
   G.step(s,{},.05);
   if(s.crashed||!s.cascadeSpray)throw Error('missed waterfall '+x);
   const shot=(age,spray)=>{
    render({...s,elapsed:s.elapsed+age,cascadeSpray:spray},'chase',0);
    return canvas.toDataURL('image/jpeg',.92);
   };
   const visible=shot(.18,s.cascadeSpray);
   if(x===-17)images.curtain=visible.split(',')[1];
   const absent=shot(.18,null),late=shot(.9,s.cascadeSpray),ended=shot(.9,null),error=gl.getError();
   if(visible===absent||late!==ended||error)throw Error(JSON.stringify({x,missing:visible===absent,expired:late===ended,error,e:s.cascadeSpray}));
  }
  return {rows,images};
 })()`);
 assert.equal(results.rows.length,8);console.log(results.rows);
 if(process.env.RC_WAKE_SHOTS)for(const [k,v] of Object.entries(results.images))
  fs.writeFileSync(process.env.RC_WAKE_SHOTS+'-'+k+'.jpg',Buffer.from(v,'base64'));
};
