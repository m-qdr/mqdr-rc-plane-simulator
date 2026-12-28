// Isolated opt-in fixture. Run npm run build first. Never modify the Pages artifact.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{transformSync}=require('esbuild');
process.chdir(path.resolve(__dirname,'../..'));
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const images=['grass','stone'].map(k=>'data:image/webp;base64,'+fs.readFileSync(path.join(__dirname,k+'.webp')).toString('base64'));
const pack='window.c3Tiles='+JSON.stringify(images)+';',asset='tiles-'+hash(pack)+'.js';
let code=fs.readFileSync('src/renderer.js','utf8');
function patch(from,to){assert(code.includes(from),from);code=code.replace(from,()=>to)}
patch("function createScene(canvas){",`const tileURL=new URL('${asset}',document.currentScript.src);
function createScene(canvas){`);
patch('uniform sampler2D grain,','uniform float loaded; uniform sampler2D grassMap,stoneMap; uniform sampler2D grain,');
patch('       c*=1.+nearFade*(1.01*(blade-.5)+(.55+.2*extra)*(tuft-.5));',`       c*=1.+nearFade*(1.01*(blade-.5)+(.55+.2*extra)*(tuft-.5));
       if(loaded>.5&&dist<42.&&eye.y+ray.y>=-.001){
         vec3 meadowTile=texture2D(grassMap,p*.162).rgb;
         vec3 dry=texture2D(grassMap,mat2(.064,.053,-.053,.064)*p).rgb;
         vec3 stems=mix(meadowTile,dry,.29+.21*(a.r-.5));
         vec3 tone=vec3(.38,.26,.58)+stems*vec3(1.65,1.36,2.16);
         vec3 albedo=c*tone+.15*(stems-vec3(.38,.51,.19));
         c=mix(c,albedo,.87*(1.-smoothstep(12.,42.,dist)));
       }`);
patch('       c+=vec3(.17,.16,.09)*smoothstep(.56,.76,beds.r);',`       c+=vec3(.17,.16,.09)*smoothstep(.56,.76,beds.r);
       if(loaded>.5&&detail>1.5&&dist<130.){
         vec2 u=vec2(p.x+.34*p.z,p.y)*.078;
         vec2 v=vec2(p.z-.34*p.x,p.y)*.043;
         vec3 stone=mix(texture2D(stoneMap,u).rgb,texture2D(stoneMap,v).rgb,.28+.38*rock.r);
         c=mix(c,c*(.13+1.55*stone)+.25*(stone-.43),1.-smoothstep(48.,130.,dist));
       }`);
patch(' let tracker;',` let tracker,requested=false;
 async function tiles(){
  requested=true;
  canvas.dataset.tiles='loading';
  const start=performance.now(),textures=[];
  try{
   await new Promise((ok,no)=>{
    const script=document.createElement('script');
    script.onload=()=>{script.remove();ok()};script.onerror=no;
    script.src=tileURL;document.head.append(script);
   });
   const decoded=await Promise.all(window.c3Tiles.map(async src=>{
    const im=new Image();im.src=src;await im.decode();
    if(im.width!==512||im.height!==512)throw Error('tile size');
    return im;
   }));
   if(decoded.length!==2)throw Error('tile count');
   const upload=performance.now();
   for(const [i,im] of decoded.entries()){
    const tex=gl.createTexture();textures.push(tex);
    gl.activeTexture(gl.TEXTURE4+i);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    if(gl.getError()!==gl.NO_ERROR)throw Error('upload');
   }
   gl.uniform1i(uniform('grassMap'),4);gl.uniform1i(uniform('stoneMap'),5);
   gl.uniform1f(uniform('loaded'),1);
   canvas.dataset.tiles='ready';
   canvas.dataset.loadMs=upload-start;canvas.dataset.submitMs=performance.now()-upload;
   previous='';
  }catch(e){
   textures.forEach(t=>gl.deleteTexture(t));canvas.dataset.tiles='fallback';
  }finally{gl.activeTexture(gl.TEXTURE0)}
 }`);
patch("if(quality==='high'||quality==='ultra')buildMaterials();",`if(quality==='high'||quality==='ultra'){
    buildMaterials();
    if(!requested&&RCGame.outdoors(s.place))void tiles();
   }`);
for(const compact of [false,true]){
 const out=compact?'.c3/dist':'.c3/source',dir=compact?out:out+'/src';
 fs.mkdirSync(dir,{recursive:true});
 for(const file of ['game.js','style.css','app.js','sound.js'])fs.copyFileSync((compact?'dist/':'src/')+file,dir+'/'+file);
 const js=compact?transformSync(code,{minify:true,charset:'utf8'}).code:code;
 let page=fs.readFileSync(compact?'dist/index.html':'index.html','utf8');
 if(compact)page=page.replace(/renderer\.js\?v=[a-f0-9]+/,'renderer.js?v='+hash(js));
 fs.writeFileSync(dir+'/renderer.js',js);fs.writeFileSync(dir+'/'+asset,pack);
 fs.writeFileSync(out+'/index.html',page);
}
console.log(asset,pack.length,require('node:zlib').gzipSync(pack).length);
