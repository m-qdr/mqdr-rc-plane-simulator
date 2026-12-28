// Test-only source fixture. Production and dist never depend on the baked map.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gzipSync}=require('node:zlib');
exports.fixture=root=>{
 const dir=path.join(root,'fixture'),project=path.resolve(__dirname,'..');
 fs.cpSync(path.join(project,'src'),path.join(dir,'src'),{recursive:true});
 fs.copyFileSync(path.join(project,'index.html'),path.join(dir,'index.html'));
 const file=path.join(dir,'src/renderer.js'),src=fs.readFileSync(file,'utf8');
 const start=src.indexOf('const size=512,rgba='),end=src.indexOf('atlas=gl.createTexture()',start);
 assert(start>0&&end>start);
 const generator='()=>{'+src.slice(start,end)+'return rgba}';
 const hook=`const size=512,t=performance.now();
 const rgba=window.bakedBytes||(${generator})();
 window.mapBytes=rgba;
 const u=performance.now();
 window.generateMs=u-t;
 window.dropAtlas=()=>{gl.deleteTexture(atlas);atlas=null};
 `;
 fs.writeFileSync(file,src.slice(0,start)+hook+src.slice(end).replace("gl.uniform1i(uniform('materials'),2);gl.activeTexture(gl.TEXTURE0);","$&window.submitMs=performance.now()-u;"));
 return path.join(dir,'index.html');
};
exports.measure=async(ev,entry)=>{
 const activate=async baked=>ev(`(async()=>{
  const gl=canvas.getContext('webgl'),pixel=new Uint8Array(4);
  const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
  $('quality').value='medium';$('quality').onchange();render(sim,view,0);sync();
  window.dropAtlas?.();window.bakedBytes=null;
  let load=0,decode=0;
  const t=performance.now();
  if(${baked}){
   window.mask64=null;
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.onload=()=>{script.remove();resolve()};script.onerror=()=>reject(Error('mask load'));
    script.src='mask.js';document.head.append(script);
   });
   const d=performance.now();load=d-t;
   window.bakedBytes=Uint8Array.fromBase64(window.mask64);
   decode=performance.now()-d;
  }
  $('quality').value='high';$('quality').onchange();render(sim,view,0);sync();
  const total=performance.now()-t;
  if(!window.reference)window.reference=window.mapBytes;
  if(window.mapBytes.length!==1048576||window.mapBytes.some((v,i)=>v!==window.reference[i]))throw Error('RGBA mismatch');
  return {load,decode,generate:window.generateMs,submit:window.submitMs,total};
 })()`);
 const A=[await activate(false)],B=[];
 const bytes=Buffer.from(await ev('window.reference.toBase64()'),'base64');
 const script=Buffer.from('window.mask64="'+bytes.toString('base64')+'";');
 fs.writeFileSync(path.join(path.dirname(entry),'mask.js'),script);
 B.push(await activate(true));
 for(const b of [true,false,false,true,true,false]) (b?B:A).push(await activate(b));
 return {A,B,bytes:bytes.length,gzip:gzipSync(bytes).length,script:script.length,scriptGzip:gzipSync(script).length};
};
