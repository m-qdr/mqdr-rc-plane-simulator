// Original neutral reflectance tiles. Only offline regeneration needs libwebp.
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
process.chdir(__dirname);
const n=512,pixels=Buffer.alloc(n*n*3);
let seed=89341;
const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const lut=Float32Array.from({length:n*n},random);
const hash=(x,y)=>lut[(x&511)+512*(y&511)];
const mix=(a,b,t)=>a+(b-a)*t, smooth=x=>x*x*(3-2*x);
function noise(x,y,w,h=w){
 x*=w;y*=h;
 const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
 const at=(a,b)=>hash((a&(w-1))+w,(b&(h-1))+h);
 return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v)-.5;
}
function fbm(x,y,k){
 let a=0;
 for(let f=k;f<=256;f*=2)a+=noise(x,y,f)*(k/f)**.62;
 return a;
}
function paint(i,j,r,g,b,a=1){
 const k=3*((i&511)+512*(j&511));
 for(const [d,c] of [r,g,b].entries())pixels[k+d]=Math.round(Math.max(0,Math.min(255,mix(pixels[k+d],c,a))));
}
function encode(name){
 const ppm=Buffer.concat([Buffer.from('P6\n512 512\n255\n'),pixels]);
 execFileSync('cwebp',['-quiet','-q','87','-m','6','-o',name+'.webp','--','-'],{input:ppm});
}
for(let j=0;j<n;j++)for(let i=0;i<n;i++){
 const a=fbm(i/n,j/n,8)*42+random()*25;
 paint(i,j,55+a,72+a,31+a*.75);
}
// Rosettes of tapered blades, windrows, dry stems and tiny clover leaves.
for(let k=0;k<15300;k++){
 const x=random()*n,y=random()*n,lean=5*noise(x/n,y/n,8)+random()*2;
 const dry=noise(x/n,y/n,4)+.57*random(),b=fbm(x/n,y/n,16)*36;
 for(let j=0;j<5;j++){
  const angle=lean+3*(random()-.5),len=3+random()*13;
  const tone=35+b+random()*90,straw=dry>.64||random()<.05;
  const r=tone+(straw?55:-8),g=tone+(straw?37:30),blue=tone*.43+6;
  for(let t=0;t<len;t+=.65){
   const f=t/len,dx=Math.sin(angle)*t,dy=Math.cos(angle)*t+f*f*3;
   paint(Math.floor(x+dx),Math.floor(y+dy),r,g,blue,.93-.26*f);
   if(f<.54)paint(Math.floor(x+dx+1),Math.floor(y+dy),r,g,blue,.48);
  }
 }
 if(k>12000&&random()<.09)for(let j=0;j<3;j++){
  const u=x+2*Math.cos(j*2.094),v=y+2*Math.sin(j*2.094);
  for(let a=-1;a<=1;a++)for(let d=-1;d<=1;d++)if(a*a+d*d<2)paint(u+a,v+d,127+b,163+b,63,.85);
 }
}
encode('grass');
// Tilted strata broken by warped periodic Voronoi joints. No baked normals.
function slab(u,v,w,h){
 const x=u*w,y=v*h;let first=9,second=9,shade=0;
 for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++){
  const p=i&(w-1),q=j&(h-1);
  const dx=x-i-.12-.76*hash(p+40,q+23),dy=y-j-.12-.76*hash(p+70,q+35);
  const d=dx*dx+dy*dy;
  if(d<first){second=first;first=d;shade=hash(p+5,q+73)-.5}
  else if(d<second)second=d;
 }
 return [Math.sqrt(second)-Math.sqrt(first),shade];
}
for(let j=0;j<n;j++)for(let i=0;i<n;i++){
 const x=i/n,y=j/n,grit=fbm(x,y,64),warp=fbm(x,y,4);
 const u=x+.054*warp+.018*grit,v=y+.021*fbm(x+.4,y,8)+.025*Math.sin(6.283185307*x)+.006*grit;
 const [edge,shade]=slab(u,v,4,8),[vein,chip]=slab(u,v,16,32);
 const layer=noise(u,v,4,64),rust=fbm(u,v,8);
 const a=137+45*shade+24*chip+44*grit+36*warp+layer*37+22*(random()-.5)
   -73*Math.exp(-edge*19)-35*Math.exp(-vein*33)+32*Math.exp(-Math.abs(layer-.24)*60);
 paint(i,j,a+9+rust*25,a+5+rust*7,a-3-rust*14);
}
encode('stone');
