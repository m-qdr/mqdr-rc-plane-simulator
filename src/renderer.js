'use strict';
// Left-handed world, +Z down the runway. One static mesh and one aircraft batch.
function createScene(canvas){
 const gl=canvas.getContext('webgl',{antialias:true,alpha:false});
 if(!gl)throw Error('WebGL недоступен');
 const program=gl.createProgram();
 const normals=!!gl.getExtension('OES_standard_derivatives');
 function shader(type,src){
  const sh=gl.createShader(type);
  gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
  gl.attachShader(program,sh);
 }
 shader(gl.VERTEX_SHADER,`
 attribute vec3 pos,color;
 uniform vec3 eye,right,up,forward;
 uniform vec2 scale,offset;
 varying highp vec3 tint,ray;
 void main(){
   vec3 v=pos-eye+vec3(offset.x,0.,offset.y);ray=v;
   float z=dot(v,forward);
   gl_Position=vec4(vec2(dot(v,right),dot(v,up))*scale,1.00002*z-.16,z);
   tint=color;
   if((length(pos.xz)>2000. && pos.y!=0.)||pos.y>3000.)tint=vec3(-1.,v.y/length(v),0.);
 }`);
 shader(gl.FRAGMENT_SHADER,`
 ${normals?'#extension GL_OES_standard_derivatives : enable\n#define HAS_NORMALS':''}
 precision highp float;
 varying highp vec3 tint,ray;
 uniform sampler2D grain,occlusion,materials,reflectionMap;
 uniform vec2 sceneSize;
 uniform float reflecting,reflectionEnabled,splashFade;
 uniform vec3 eye;
 uniform mat3 modelAxes;
 uniform vec3 modelCenter;
 uniform float weather,ticks,jade,fogDensity,rainDensity;
 uniform float layer,indoor,detail,castEnabled,opacity,urban;
 // Integrate exponential density along the sightline. The horizontal
 // limit avoids division by zero and cancellation at grazing angles.
 vec3 groundFog(vec3 c,float endHeight,float distanceAlongRay){
   float a=max(0.,eye.y)/6.,b=max(0.,endHeight)/6.;
   float span=abs(b-a);
   float mean=span<.001?exp(-.5*(a+b)):exp(-min(a,b))*(1.-exp(-span))/span;
   float depth=.058*fogDensity*max(0.,distanceAlongRay-1.)*mean;
   return mix(c,vec3(.77,.82,.85),1.-exp(-depth));
 }
 vec3 skyColor(vec3 v){
   float sun=max(0.,dot(v,normalize(vec3(.42,.24,1.))));
   vec3 base=mix(vec3(1.,.83,.63),vec3(.18,.56,.85),smoothstep(-.04,.36,v.y));
   base=mix(base,vec3(.055,.21,.54),smoothstep(.22,.91,v.y));
   vec2 uv=v.xz/(max(.02,v.y)+.055)*.112+vec2(.23,.34);
   vec3 n=texture2D(grain,uv).rgb;
   float billow=n.r*.79+n.g*.21;
   float cover=smoothstep(.45,.566,billow)*smoothstep(.005,.14,v.y);
   vec3 cloud=mix(vec3(.63,.71,.83),vec3(1.,.985,.934),smoothstep(.47,.66,billow+.065*n.b));
   cloud+=vec3(.25,.16,.07)*smoothstep(.46,.51,billow)*(1.-smoothstep(.51,.56,billow));
   if(detail>1.5){
     vec3 wisps=texture2D(grain,uv*3.7+vec2(.16,.29)).rgb;
     float billows=billow+.12*(wisps.r-.5);
     cover=smoothstep(.432,.555,billows)*smoothstep(.0,.13,v.y);
     cloud=mix(vec3(.48,.61,.75),vec3(1.,.98,.88),smoothstep(.39,.72,billows+.14*wisps.g));
     cloud+=vec3(.19,.14,.08)*(1.-smoothstep(0.,.052,abs(billows-.503)));
     if(detail>2.5){
       vec2 veil=uv*vec2(1.7,6.4);
       float ice=smoothstep(.47,.71,texture2D(grain,veil).r)*smoothstep(.07,.55,v.y);
       base=mix(base,vec3(.9,.96,1.),ice*.39);
     }
   }
   base=mix(base,cloud,cover*.94);
   if(weather>.5&&weather<2.5){
     vec3 overcast=mix(vec3(.49,.58,.69),vec3(.94,.96,1.),smoothstep(.31,.65,billow));
     return mix(vec3(.78,.83,.89),overcast,smoothstep(0.,.16,v.y))*(weather>1.5?1.-.32*rainDensity:1.);
   }
   base+=vec3(.37,.19,.048)*pow(sun,27.)+vec3(.6,.47,.29)*pow(sun,370.)+vec3(.7)*smoothstep(.9994,.9996,sun);
   if(weather>2.5)return groundFog(base,eye.y+360.*v.y,360.);
   return base;
 }
 vec3 surface(vec3 c,vec2 p,float dist){
   vec3 a=texture2D(grain,p*.23).rgb;
   if(indoor>2.){
     // Sealed concrete, soft bands of daylight and reflected roof strips.
     vec2 q=abs(fract(p/6.)-.5);
     float fade=1.-smoothstep(6.,31.,dist);
     float joint=smoothstep(.493,.5,max(q.x,q.y));
     float patch=texture2D(grain,p*.037).r;
     float sun=abs(fract((p.y+.43*p.x)/10.)-.5);
     float shaft=(1.-smoothstep(.26,.4,sun))*smoothstep(-26.,17.,p.x);
     float glint=pow(max(0.,dot(normalize(ray),normalize(vec3(.34,-.15,1.)))),20.);
     c*=.87+.19*patch+fade*(.12*(a.b-.5)-.19*joint);
     c+=vec3(.31,.235,.145)*shaft+vec3(.14,.18,.21)*glint;
   }else if(indoor>.5){
     vec2 tile=p*vec2(.39,4.);
     tile.x+=floor(tile.y)*.319;
     float board=texture2D(grain,(floor(tile)+.5)/256.).b;
     vec2 f=abs(fract(tile)-.5);
     float seams=smoothstep(.454,.499,max(f.y,f.x*.93));
     float wood=texture2D(grain,p*vec2(.12,2.9)).r;
     c*=1.+(.17*(board-.5)+.24*(wood-.5)-.105*seams)*(1.-smoothstep(3.,19.,dist));
     float window=abs(fract((p.y+p.x*.39)*(.25/indoor))-.5);
     float beam=(1.-smoothstep(.24,.39,window))*(1.-smoothstep(.27,.33,abs(p.x)/(19.*indoor)));
     c*=.86+.19*beam;
     c+=vec3(.19,.16,.11)*pow(max(0.,dot(normalize(ray),normalize(vec3(-.32,-.19,1.)))),16.);
   }else if(c.g>c.b*1.16&&c.g>c.r*.89){
     float patch=texture2D(grain,p*.018).r;
     c*=.76+.36*patch+.43*(a.g-.5)+.20*(a.b-.5);
     c+=vec3(.04,.022,0.)*a.r;
   }else{
     float grit=texture2D(grain,p*1.3).b;
     c*=.94+.22*(a.r-.5)+.28*(grit-.5)+.12*(a.b-.5);
     c+=vec3(.15,.115,.08)*pow(max(0.,dot(normalize(ray),normalize(vec3(.42,-.22,1.)))),18.);
   }
   if(detail>1.5&&dist<75.){
     float nearFade=1.-smoothstep(12.,55.,dist);
     float extra=step(2.5,detail);

     if(indoor>2.){
       vec2 cell=floor(p/6.);
       float slab=texture2D(grain,(mod(cell,256.)+.5)/256.).b;
       float pores=texture2D(materials,p/5.2).g;
       vec2 q=p/6.;
       float joint=1.-smoothstep(.001,.006,min(abs(fract(q.x+.5)-.5),abs(fract(q.y+.5)-.5)));
       c*=.94+.1*slab+nearFade*(.55*(pores-.5)-.16*joint+.11*(a.g-.5));
       float pane=abs(fract((p.y+p.x*.43)*.3)-.5);
       float mullion=1.-smoothstep(.005,.041,pane);
       c*=1.-mullion*.19*smoothstep(-12.,18.,p.x);
       float strip=1.-smoothstep(.01,.125,abs(fract((p.x-p.y*.05)/16.)-.5));
       c+=vec3(.14,.165,.18)*strip*(.55+extra*.45)*smoothstep(1.,9.,dist);
     }else if(indoor>.5||jade>.5&&c.r>c.g*1.19&&c.b<c.g){
       float fibres=texture2D(materials,p*vec2(.16,.33)).b;
       vec2 board=p*vec2(.39,4.);
       board.x+=floor(board.y)*.319;
       float wax=texture2D(grain,(floor(board)+.5)/256.).g;
       c*=1.+nearFade*(vec3(.46,.65,.83)*(fibres-.5)+vec3(.13,.22,.32)*(wax-.5));
       if(indoor>.5){
        float pane=abs(fract((p.y+.39*p.x)*.25)-.5);
        float glow=1.-smoothstep(.22,.34,pane);
        float frame=1.-smoothstep(.008,.028,pane);
        c*=.89+.12*glow-.12*frame;
        c+=vec3(.13,.16,.18)*glow*smoothstep(2.,12.,dist);
        c*=.78+.22*smoothstep(0.,1.65,min(8.-abs(p.x),14.-abs(p.y)));
       }
     }else if(c.g>c.b*1.16&&c.g>c.r*.89){
       float blade=texture2D(materials,p*.25).r;
       float tuft=texture2D(materials,mat2(.08,.06,-.06,.08)*p).r;
       float meadow=texture2D(grain,p*.032).r;
       float cut=.5+.5*sin((p.x+p.y*.28)*1.37);
       // Cool damp hollows and sun-bleached seed heads on the higher patches.
       c*=mix(vec3(.57,.79,.86),vec3(1.04,.95,.66),smoothstep(.24,.76,meadow))*(.92+.12*cut);
       c+=vec3(.23,.15,.055)*smoothstep(.54,.81,meadow+.08*(a.r-.5));
       c*=1.+nearFade*(1.01*(blade-.5)+(.55+.2*extra)*(tuft-.5));
     }else{
       float aggregate=texture2D(materials,p/5.).g;
       float wear=texture2D(grain,p*vec2(.25,.032)).r;
       float track=abs(abs(p.x)-2.1);
       float lanes=(1.-smoothstep(.17,.62,track))*(1.-smoothstep(7.,8.,abs(p.x)));
       if(c.r<.43&&c.g<.49){
        c*=.94+(.68+.18*extra)*(aggregate-.5)*nearFade+.35*(wear-.5)-.15*lanes;
        float wet=weather==2.?.22:.035;
        c+=vec3(.68,.82,.98)*wet*smoothstep(.28,.75,wear);
       }else{
        c*=1.-nearFade*(.28*max(0.,.47-aggregate)+.11*smoothstep(.62,.85,wear));
       }
     }
   }
   if(urban>.5&&detail>1.5&&dist<55.){
     float fade=1.-smoothstep(9.,55.,dist);
     float lateral=abs(p.x);
     if(lateral>8.&&lateral<12.&&c.r>.46&&c.b<.87){
       vec2 grid=vec2(lateral-8.,p.y)*vec2(2.,1.);
       float cell=texture2D(grain,(floor(grid)+.5)/256.).b;
       vec2 joint=abs(fract(grid)-.5);
       float gap=smoothstep(.468,.499,max(joint.x,joint.y));
       c*=1.+fade*(.14*(cell-.5)-.28*gap-.14*step(lateral,8.25));
     }else if(lateral<8.&&c.r<.48){
       float strip=abs(lateral-3.6);
       float edge=smoothstep(7.38,7.52,lateral);
       float film=texture2D(grain,p*vec2(.32,.017)).r;
       c*=1.+fade*(.12*(film-.5)-.17*edge-.15*(1.-smoothstep(.01,.048,strip)));
       c+=vec3(.055,.066,.08)*fade*(1.-smoothstep(.22,.89,strip))*(1.-film);
     }
   }
   if(indoor<.5&&castEnabled>.5){
     float occlusionValue=texture2D(occlusion,p/640.+.5).a;
     c*=mix(vec3(1.),vec3(.47,.57,.71),occlusionValue);
   }
   return c;
 }
 uniform vec3 lightning;
 vec3 stormSky(vec3 v){
   vec3 c=skyColor(v);
   if(lightning.z<=0.)return c;
   // Distant discharge behind the clouds, fading into the horizon.
   float h=clamp(v.y,0.,.61);
   vec2 axis=lightning.xy;
   vec2 dir=normalize(v.xz+vec2(.00001));
   float facing=max(0.,dot(dir,axis));
   float dx=dot(dir,vec2(-axis.y,axis.x));
   float bend=.023*sin(h*29.)+.01*sin(h*78.)+.005*sin(h*163.)+.002*sin(h*383.);
   float arc=(1.-smoothstep(.0004,.004,abs(dx-bend)))*smoothstep(.01,.12,v.y)*(1.-smoothstep(.42,.61,v.y));
   float glow=pow(facing,9.)*max(0.,1.-abs(v.y-.4));
   return c+vec3(.76,.87,1.)*lightning.z*(.06+.21*glow+.56*arc*facing);
 }
 void main(){
   if(layer==6.){
     // G runs from -1 to +1 across the two diverging arms. The wave
     // fronts behind the source bow inward between the Kelvin cusps.
     vec2 world=(eye+ray).xz;
     vec2 grainWave=texture2D(grain,world*.61+vec2(.04,-.05)*ticks).rg;
     float side=abs(tint.g);
     float d=side+.14*(grainWave.r-.5)+.026*sin(tint.b*11.+ticks*3.+tint.g);
     float rim=1.-smoothstep(.026,.165,abs(d-.79));
     float trough=1.-smoothstep(.02,.15,abs(d-.62));
     float phase=tint.b*7.7+side*side*3.8+grainWave.g*2.7-ticks*2.4;
     float arc=smoothstep(.34,.96,cos(phase))*(1.-smoothstep(.5,.91,side));
     float foam=rim*(.2+.78*grainWave.g)+arc*.35;
     float strength=(foam+trough*.26)*(1.-smoothstep(.89,1.,side));
     vec3 crest=mix(vec3(.025,.18,.22),vec3(.87,.98,.95),smoothstep(.0,.42,foam));
     gl_FragColor=vec4(crest,tint.r*strength);return;
   }
   if(layer==5.){gl_FragColor=vec4(.8,.9,1.,tint.r);return;}
   if(layer==2.){gl_FragColor=vec4(tint,opacity);return;}
   vec3 v=normalize(ray);
   float dist=1./gl_FragCoord.w;
   if(tint.r<0.){
     gl_FragColor=vec4(stormSky(v),1.);
     return;
   }
   // Solid meshes carry a small material ID above the red channel.
   float mat=floor((tint.r+1.)*.125);
   vec3 c=tint-vec3(8.*mat,0.,0.);
   vec3 p=eye+ray;
   if(reflecting>.5&&p.y<-.01)discard;
   float alpha=1.;
   // Special valley meshes encode a material number and UVs in the colour slot.
   if(jade>.5&&tint.r>1.9&&mat<.5){
     vec2 uv=tint.gb;
     if(tint.r>5.5){
       float d=length(uv*2.-1.);
       gl_FragColor=vec4(.8,.96,1.,splashFade*(1.-smoothstep(.26,1.,d))*.82);return;
     }else if(tint.r>4.5){
       vec2 q=uv*2.-1.;
       vec3 spray=texture2D(grain,q*.51+p.xz*.39+vec2(.0,ticks*.18)).rgb;
       float d=length(q)+.26*(spray.r-.5)+.08*spray.g;
       float wake=1.-smoothstep(.02,.16,abs(d-.76));
       float froth=(1.-smoothstep(.15,.73,d))*.85+wake;
       float bubbles=smoothstep(.28,.73,spray.g+.26*spray.r);
       vec3 tintFoam=mix(vec3(.06,.31,.34),vec3(.88,.97,.93),bubbles);
       gl_FragColor=vec4(tintFoam,splashFade*splashFade*froth*(.24+.64*bubbles)*(1.-smoothstep(.84,1.,length(q))));return;
     }else if(tint.r>3.5){
       float swirl=texture2D(grain,uv*.56+vec2(ticks*.06,-ticks*.14)).r;
       float cloud=1.-smoothstep(.12,1.,length(uv*2.-1.)+.46*(.5-swirl));
       gl_FragColor=vec4(.88,1.,.99,cloud*(.12+.47*swirl));return;
     }else if(tint.r>2.5){
       vec2 flow=vec2(p.x*.44,p.y*.042+ticks*.64);
       vec3 foam=texture2D(grain,flow).rgb;
       float streak=texture2D(grain,flow*vec2(3.9,1.7)+vec2(0.,ticks*.24)).g;
       float core=smoothstep(.32,.89,foam.r+.29*streak);
       alpha=mix(.18+.27*core,1.,smoothstep(.25,4.,dist));
       c=mix(vec3(.18,.64,.71),vec3(.94,1.,1.),core);
       c+=.13*streak+.24*smoothstep(.85,1.,uv.y);
       c+=.13*sin(uv.x*34.+foam.g)*foam.r;
       if(detail>1.5){
         float strands=texture2D(grain,flow*vec2(1.84,.38)+vec2(.05*foam.r,ticks*.51)).g;
         float veil=smoothstep(.15,.71,strands)*smoothstep(.0,.13,min(uv.x,1.-uv.x));
         c=mix(c*vec3(.65,.89,.97),vec3(.94,1.,.99),veil*.77);
         c+=vec3(.23,.21,.15)*smoothstep(.72,.99,uv.y+.08*foam.b);
       }
     }else{
       vec2 flow=p.xz+vec2(.14*sin(p.z*3.+ticks*2.),ticks*.81);
       vec3 ripple=texture2D(grain,flow*vec2(.21,.78)).rgb;
       float reflected=texture2D(grain,(flow+vec2(ripple.g*.95,.08*ripple.b))*vec2(.069,.029)).r;
       float shore=smoothstep(.79,1.,abs(uv.x*2.-1.));
       float depth=detail>1.5?uv.y:uv.y*pow(max(0.,sin(uv.x*3.14159265)),.8);
       float light=pow(max(0.,dot(v,normalize(vec3(.38,-.18,1.)))),18.);
       c=mix(vec3(.025,.31,.37),vec3(.29,.78,.71),.52*ripple.r+.47*shore);
       c+=vec3(.78,.89,.88)*smoothstep(.66,.82,ripple.g)*(.18+.9*light);
       c=mix(c,vec3(.035,.175,.18),smoothstep(.43,.72,reflected)*.63);
       c+=vec3(.41,.69,.75)*smoothstep(.5,.92,ripple.b)*(.22+light);
       c+=.12*shore+.17*light;
       c=mix(c,vec3(.28,.65,.56),shore*.58);
       // Depth-dependent absorption exposes the real bed at the shallow shelves.
       c=mix(c,vec3(.018,.19,.245),.36*smoothstep(.4,4.4,depth));
       alpha=mix(.12,.96,1.-exp(-depth*.91));
       if(detail>1.5){
         // Stylized sky reflection breaks across the current at grazing angles.
         float grazing=pow(1.-clamp(abs(v.y),0.,1.),3.);
         vec2 uvWave=p.xz*vec2(.062,.37)+vec2(ticks*.08,-ticks*.22);
         float crest=texture2D(grain,uvWave+.09*ripple.rg).g;
         float sun=smoothstep(.48,.77,crest+.12*(ripple.b-.5));
         c=mix(c,vec3(.64,.86,.91),grazing*(.21+.46*sun));
         c+=vec3(1.,.91,.71)*sun*sun*(.055+.42*light);
         if(reflectionEnabled>.5){
           vec2 shear=vec2(reflected-.5,crest-.5);
           vec2 rippleNormal=(ripple.rg-.5)*vec2(.016,.021)+shear*vec2(.031,.056);
           vec2 screen=clamp(gl_FragCoord.xy/sceneSize+rippleNormal*(.35+.65*grazing),vec2(.002),vec2(.998));
           vec3 mirrored=texture2D(reflectionMap,screen).rgb;
           float fresnel=.27+.65*grazing;
           c=mix(c,mirrored,fresnel*(1.-shore*.6));
           alpha=max(alpha,.55*grazing);
         }
         float boil=clamp((tint.r-2.)*2.5,0.,1.);
         float froth=smoothstep(.39,.96,boil*.72+.39*crest+.41*ripple.r);
         c=mix(c,vec3(.84,.97,.93),froth*min(1.,boil*3.));
         if(detail>2.5){
           float lace=texture2D(grain,uvWave*2.1+vec2(.2,ticks*.34)).g;
           c+=vec3(.68,.86,.86)*smoothstep(.68,.87,lace)*(.14+.18*shore);
         }
       }
       if(castEnabled>.5)c*=1.-.39*texture2D(occlusion,p.xz/640.+.5).a;
     }
   }else if(layer==1.&&jade>.5&&p.y<-.001&&detail>1.5){
     // Submerged gravel must not inherit grass, wood or road detail by hue.
     float gravel=texture2D(materials,p.xz*.37).g;
     float sand=texture2D(grain,p.xz*.49).r;
     c*=.94+.67*(gravel-.5)+.42*(sand-.5);
   }else if(layer==1.&&(detail>0.||indoor>2.))c=surface(c,p.xz,dist);

   #ifdef HAS_NORMALS
   if(layer==3.||layer==0.){
     vec3 normal=normalize(cross(dFdx(ray),dFdy(ray)));
     if(dot(normal,v)>0.)normal=-normal;
     vec3 key=normalize(vec3(.42,.84,1.));
     float facing=max(dot(normal,key),0.);
     vec3 bounce=mix(vec3(.71,.78,.9),vec3(1.03,1.,.94),normal.y*.5+.5);
     if(layer==3.){
       float gloss=pow(max(0.,dot(reflect(v,normal),key)),23.);
       float rim=pow(1.-clamp(dot(-v,normal),0.,1.),3.);
       c=c*bounce*(.85+.3*facing)+vec3(1.,.88,.62)*(.3*gloss+.09*rim);
       if(detail>1.5&&tint.r<1.9){
         // Paint, wing ribs and cockpit reflections follow the local mesh.
         vec3 local=(p-modelCenter)*modelAxes;
         float span=abs(local.x);
         float rib=abs(fract(span*3.4)-.5);
         float taper=smoothstep(.32,.53,span);
         float clearcoat=pow(max(0.,dot(reflect(v,normal),normalize(vec3(-.4,.87,.4)))),14.);
         c*=1.-.12*taper*(1.-smoothstep(.006,.045,rib));
         c+=vec3(.14,.21,.26)*clearcoat+vec3(.1,.13,.16)*rim;
         if(detail>2.5){
           float edge=smoothstep(.34,.38,span)*(1.-smoothstep(.44,.47,span));
           c=mix(c,vec3(.12,.18,.21),edge*.72);
           float polish=pow(max(0.,dot(reflect(v,normal),normalize(vec3(.2,.94,-.15)))),32.);
           c+=vec3(.34,.29,.22)*polish;
         }
         if(span<.24&&local.y>.2&&c.b>c.r*1.18){
           float sky=smoothstep(-.1,.52,reflect(v,normal).y);
           c=mix(c,vec3(.55,.86,1.),sky*.52+rim*.34);
         }
       }
     }else if(indoor<.5){
       c*=bounce*(.84+.29*facing);
     }
   }
   #endif
   if(layer==0.&&(tint.r<1.9||mat>.5)){
     if(detail>1.5&&mat>.5&&dist<110.){
       float fine=1.-smoothstep(25.,110.,dist);
       vec2 wall=vec2(p.x+p.z,p.y);
       if(mat<1.5){
         // Fluted roof tiles, a restrained highlight on their curved edges.
         float tile=texture2D(materials,p.xz*.14).a;
         c*=1.+(1.23*(tile-.5)+.21*(texture2D(grain,p.xz*.08).r-.5))*fine;
         c+=vec3(.1,.15,.19)*smoothstep(.52,.81,tile)*fine;
       }else if(urban>.5&&abs(p.x)>25.&&(mat<2.5||abs(mat-8.)<.25)){
         // Align glass, inset frames and blinds with the 5-unit storeys.
         vec2 bay=vec2(wall.x*.5,(p.y-4.)*.2);
         vec2 f=fract(bay)*vec2(1.,2.5);
         float room=texture2D(grain,(floor(bay)+.5)/256.).b;
         float rim=min(min(f.x,1.-f.x),min(f.y,1.-f.y));
         float light=smoothstep(-.27,.34,v.y+.12*(room-.5));
         vec3 sky=mix(vec3(.095,.18,.24),vec3(.64,.83,.91),light);
         float blind=smoothstep(.47,.51,f.y-.63*room);
         vec3 inside=mat>7.?vec3(1.,.72,.39):vec3(.19,.31,.38);
         inside*=.46+.35*room+.4*blind;
         vec3 pane=mix(inside,sky,mat>7.?.27:.48+.27*room);
         pane+=vec3(.12,.14,.14)*smoothstep(.38,.66,texture2D(grain,wall*.015+v.xy*.28).r);
         pane*=.67+.33*smoothstep(.025,.21,1.-f.y);
         pane=mix(vec3(.08,.13,.17),pane,smoothstep(.013,.037,rim));
         pane+=vec3(.17,.19,.2)*(1.-smoothstep(.0,.019,abs(f.y-.044)));
         c=mix(c,pane,fine);
       }else if(mat<2.5){
         vec2 pane=wall*vec2(.56,.52);
         float mullion=1.-smoothstep(.018,.056,abs(fract(pane.x)-.5));
         float room=texture2D(grain,(floor(pane)+.5)/256.).b;
         float light=smoothstep(-.19,.45,v.y);
         float reflection=texture2D(grain,wall*.026+v.xy*.27).r;
         c=mix(c*.78,vec3(.59,.83,.98),.17+light*.54);
         c+=vec3(.16,.185,.19)*smoothstep(.4,.68,reflection);
         if(detail>2.5&&room>.81)c=mix(c,vec3(.97,.72,.42),.6*fine);
         c*=1.-fine*(mullion*.53+.24*(room-.5));
       }else if(mat<3.5){
         float bark=texture2D(materials,wall.yx*vec2(.2,.62)).b;
         c*=1.+.86*(bark-.5)*fine;
         c+=vec3(.09,.06,.01)*smoothstep(.56,.75,bark);
       }else if(mat<4.5){
         float leaf=texture2D(materials,(p.xz+vec2(.42,.79)*p.y)*.17).r;
         float volume=texture2D(grain,(p.xz+p.y)*.14).r;
         c*=mix(vec3(.47,.64,.76),vec3(1.19,1.12,.89),smoothstep(.24,.74,volume));
         c*=1.+fine*(leaf-.49)*1.2;
         c+=vec3(.22,.16,.025)*smoothstep(.55,.8,volume+.17*(leaf-.5));
       }else if(mat>9.5||abs(mat-6.)<.25){
         // Roof membranes. Use the same tower grid and footprint as the mesh.
         float row=floor(p.z/46.+.5);
         vec2 uv=vec2(mod(abs(p.x)-42.+24.,48.)-24.,p.z-row*46.);
         vec2 extent=vec2(11.+2.*mod(row*row,3.),12.);
         vec2 slab=uv/vec2(1.5,3.);
         vec2 joint=abs(fract(slab)-.5);
         float noise=texture2D(grain,(floor(slab)+.5)/256.).b;
         c*=1.+fine*(.13*(noise-.5)-.21*smoothstep(.47,.5,max(joint.x,joint.y)));
         if(mat<9.){
           vec2 gap=abs(uv)-extent*.6;
           float ao=1.-smoothstep(0.,1.65,length(max(gap,vec2(0.))));
           vec2 sun=vec2(1.,2.34);
           // Swept rectangle: the two axes plus the shadow's side normal.
           vec2 axis=normalize(vec2(sun.y,-sun.x));
           vec2 delta=uv+sun*.5;
           vec2 q=abs(delta)-extent*.6-sun*.5;
           float side=abs(dot(delta,axis))-dot(extent*.6,abs(axis));
           float shade=1.-smoothstep(-.12,.38,max(side,max(q.x,q.y)));
           c*=1.-.32*ao*castEnabled;
           c*=mix(vec3(1.),vec3(.58,.67,.79),castEnabled*shade);
         }else extent*=.6;
         float edge=min(extent.x-abs(uv.x),extent.y-abs(uv.y));
         c*=1.-fine*.26*(1.-smoothstep(.06,.22,edge));
       }else if(abs(mat-9.)<.25){
         float vent=abs(fract(wall.x*.5)-.5);
         float rib=.5+.5*cos(p.y*44.)*(1.-smoothstep(16.,48.,dist));
         c*=1.+fine*(.4*(rib-.5)- .29*smoothstep(.43,.49,vent));
       }else if(abs(mat-7.)<.25){
         // Frosted clerestories with a soft horizon and recessed glazing bars.
         bool large=indoor>2.;
         float height=large?fract((p.y-8.)*.2):clamp((p.y-3.1)/2.3,0.,1.);
         float side=abs(p.x)>(large?35.:7.8)?p.z:p.x;
         vec2 pane=vec2(side*(large?.66:1.),height*(large?3.:2.));
         float room=texture2D(grain,(floor(pane)+.5)/256.).b;
         vec2 edge=abs(fract(pane)-.5);
         float frame=smoothstep(.465,.497,max(edge.x,edge.y));
         vec3 light=mix(vec3(.39,.63,.72),vec3(.80,.89,.95),smoothstep(-.28,.68,v.y+height*.38));
         light+=vec3(.085,.065,.035)*smoothstep(.31,.92,room);
         c=mix(c,light*(large?.84:.95)*(.77+.23*smoothstep(.0,.16,height))*(1.-.53*frame),fine);
       }else{
         float grit=texture2D(materials,wall*.14).g;
         vec2 seam=abs(fract(wall/vec2(2.5,2.5))-.5);
         c*=1.+fine*((grit-.5)*.18-.12*smoothstep(.476,.5,max(seam.x,seam.y)));
         c*=.72+.28*smoothstep(0.,2.,p.y);
         if(indoor>.5){
           float side=abs(p.x)>(indoor>2.?35.:7.8)?p.z:p.x;
           float arch=abs(fract(side/(indoor>2.?10.:4.))-.5);
           float rafter=1.-smoothstep(.0,.15,arch);
           float ceiling=indoor>2.?23.:7.;
           float bounce=smoothstep(.0,1.8,ceiling-p.y)*smoothstep(.0,1.4,p.y);
           c*=vec3(.66,.73,.82)+vec3(.33,.28,.21)*bounce;
           c*=1.-fine*.23*rafter;
           c+=vec3(.16,.135,.08)*bounce*smoothstep(.12,.48,arch);
         }else if(urban>.5&&abs(p.x)>25.){
           float band=mod(p.y-1.,5.);
           c*=1.-fine*.27*(1.-smoothstep(.0,.52,3.-band))*step(band,3.);
         }
       }
     }
     if(jade>.5&&p.x< -8.&&tint.r>tint.g&&tint.g>tint.b&&abs(tint.r-tint.b)<.17&&dist<90.){
       vec2 brick=vec2((p.x+p.z)*.95,p.y*2.4);
       brick.x+=floor(brick.y)*.5;
       vec2 edge=abs(fract(brick)-.5);
       float seam=smoothstep(.44,.49,max(edge.x,edge.y));
       float shade=texture2D(grain,(floor(brick)+.5)/256.).b;
       c*=1.+(.22*(shade-.5)-.32*seam)*(1.-smoothstep(15.,65.,dist));
     }
     if(mat<.5&&jade>.5&&detail>.5&&tint.g>tint.r&&tint.b>tint.r&&p.y>1.&&dist<155.){
       // Offset the beds and vertical weathering independently. No shared
       // diagonal projection that stretches an entire cliff into stripes.
       vec2 uv=p.xz+vec2(.31,-.19)*p.y;
       vec3 rock=texture2D(grain,uv*.037).rgb;
       vec2 cut=vec2(dot(p.xz,vec2(.4,.27)),p.y+.95*rock.r);
       vec2 beds=texture2D(grain,cut*vec2(.045,.087)).rg;
       float fissure=1.-smoothstep(.012,.09,abs(rock.g-.48));
       float moss=smoothstep(.46,.72,rock.r+.22*(beds.r-.5));
       c=mix(c*vec3(1.16,1.02,.97),c*vec3(.67,.95,.58),moss);
       c*=.76+.43*beds.r+.39*(beds.g-.5)-.19*fissure+.22*(rock.b-.5);
       c+=vec3(.17,.16,.09)*smoothstep(.56,.76,beds.r);
     }
     if(detail>1.5&&jade<.5&&indoor<.5&&length(p.xz)>280.){
       vec2 crags=texture2D(grain,(p.xz+p.y*vec2(.45,-.3))*.013).rg;
       c*=.77+.44*crags.r+.31*(crags.g-.5);
       c+=vec3(.18,.19,.2)*smoothstep(68.,127.,p.y+45.*(crags.r-.5));
     }
     float light=clamp(.56+p.y*.028,.54,1.);
     c*=mix(vec3(.75,.83,.98),vec3(1.1,1.035,.94),light);
     if(indoor>2.){
       c*=.89+.11*smoothstep(0.,5.,p.y);
       if(c.b>.7&&c.g>.62&&abs(mat-7.)>.25)c+=vec3(.13,.16,.19);
       c=mix(c,vec3(.65,.78,.85),.18*smoothstep(10.,125.,dist));
     }else if(indoor>.5){
       if(c.b>.73&&c.b>c.r*1.04&&abs(mat-7.)>.25)c+=vec3(.09,.12,.14);
       c*=.82+.11*smoothstep(.0,3.,p.y);
     }else{
       if(p.y<71.&&abs(p.x)<220.&&c.b>c.r*1.28&&c.b>c.g*1.08&&p.y>1.){
         float reflection=texture2D(grain,vec2(p.x+p.z,p.y)*.025).r;
         c+=vec3(.19,.22,.23)*smoothstep(.35,.7,reflection)*smoothstep(.0,18.,p.y);
       }
       c*=.81+.19*smoothstep(.0,2.2,p.y);
     }
   }
   if(indoor<.5){
     float mist=1.-exp(-max(0.,dist-10.)*.0025);
     if(detail>1.5&&weather<.5&&layer==0.){
       float sunward=max(0.,dot(v,normalize(vec3(.42,.24,1.))));
       c+=vec3(.145,.086,.033)*sunward*sunward*smoothstep(2.,60.,dist);
     }
     if(detail>1.5&&jade<.5){
       mist=1.-exp(-max(0.,dist-12.)*(.00245+.00145*exp(-abs(p.y)*.06)));
       c+=vec3(.12,.064,.023)*pow(max(0.,dot(v,normalize(vec3(.42,.24,1.)))),12.)*smoothstep(6.,105.,dist);
     }
     vec3 haze=mix(vec3(.61,.75,.87),vec3(1.,.83,.62),pow(max(0.,dot(v,normalize(vec3(.42,.24,1.)))),9.));
     if(jade>.5){
       float veil=.0065+.011*exp(-abs(p.y-9.)*.14);
       c=mix(c,vec3(.71,.86,.82),1.-exp(-max(0.,dist-15.)*veil));
     }
     if(weather>2.5)c=groundFog(mix(c,haze,mist),p.y,length(ray));
     else if(weather>.5){
       float light=weather>1.5?1.-.32*rainDensity:1.;
       c=mix(c*vec3(.84,.91,1.)*light,vec3(.78,.83,.89)*light,1.-exp(-dist*(weather>1.5?.014*rainDensity:.005)));
     }else c=mix(c,haze,mist);
     c+=vec3(.045,.055,.07)*lightning.z;
   }
   gl_FragColor=vec4(c,alpha);
 }`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
 const uniforms=new Map();
 const uniform=k=>{if(!uniforms.has(k))uniforms.set(k,gl.getUniformLocation(program,k));return uniforms.get(k)};
 const xyz=(k,v)=>gl.uniform3fv(uniform(k),v);
 // Packed seamless cloud, grain and grit fields. Mipmaps filter distant detail.
 // Four seamless maps share one mip chain. Stroke masks are generated
 // once, only when a detailed preset is requested. No external assets.
 let atlas;
 function buildMaterials(){
  if(atlas)return;
  const size=512,rgba=new Uint8Array(size*size*4);
  let seed=1937;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const tile=document.createElement('canvas');tile.width=tile.height=size;
  const g=tile.getContext('2d',{willReadFrequently:true});
  function reset(){g.fillStyle='#808080';g.fillRect(0,0,size,size)}
  function channel(k){
   const pixels=g.getImageData(0,0,size,size).data;
   for(let i=0;i<pixels.length;i+=4)rgba[i+k]=pixels[i];
   reset();
  }
  function stroke(points,width,tone){
   g.lineWidth=width;g.strokeStyle='rgb('+tone+',0,0)';
   g.beginPath();
   for(const dx of [-size,0,size])for(const dy of [-size,0,size]){
    const [x,y]=points[0];g.moveTo(x+dx,y+dy);
    for(let j=1;j<points.length;j++)g.lineTo(points[j][0]+dx,points[j][1]+dy);
   }
   g.stroke();
  }
  reset();
  // Fan-shaped grass clumps with sunlit tips.
  for(let j=0;j<2200;j++){
   const x=rnd()*size,y=rnd()*size,lean=8*rnd()-4;
   for(let i=-2;i<=2;i++){
    const h=4+rnd()*12;
    const width=.9+rnd(),tone=Math.round(35+rnd()*197);
    const tip=[x+lean+i*3,y-h],mid=[x+i*1.8,y-h*.6];
    stroke([[x,y],mid,tip],width,tone);
    if(i===0)stroke([[x+.7,y-1],[mid[0]+.7,mid[1]],tip],.76,232);
   }
  }
  channel(0);
  // Fractured aggregate: forked seams plus scattered chips.
  for(let j=0;j<19;j++){
   let x=rnd()*size,y=rnd()*size,a=rnd()*6;
   for(let i=0;i<22;i++){
    a+=rnd()*1.9-.95;
    const u=x+Math.cos(a)*9,v=y+Math.sin(a)*9;
    stroke([[x,y],[u,v]],1.25,44);
    if(rnd()<.26)stroke([[u,v],[u+Math.sin(a)*18,v-Math.cos(a)*18]],.72,78);
    x=u;y=v;
   }
  }
  for(let i=0;i<24000;i++){
   g.fillStyle=rnd()>.55?'#bbb':'#555';g.fillRect(rnd()*size,rnd()*size,1+rnd(),1.3);
  }
  channel(1);
  // Wood fibres bend around knots. Wrap both axes through periodic distance.
  const knots=Array.from({length:9},()=>[rnd()*size,rnd()*size]);
  const wrap=d=>d-size*Math.round(d/size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   let w=y+2.4*Math.sin(x*Math.PI/128+y*Math.PI/256),grain=0;
   for(const [u,v] of knots){
    const dx=wrap(x-u),dy=wrap(y-v);
    if(Math.abs(dx)>90||Math.abs(dy)>42)continue;
    const r=dx*dx/760+dy*dy/98;
    w+=dy*1.8*Math.exp(-r*.65);grain-=85*Math.exp(-r*8);
   }
   const k=4*(y*size+x);
   rgba[k+2]=Math.max(0,128+grain+32*Math.sin(w*Math.PI/4)+17*Math.sin(w*Math.PI/1.6)+31*(rnd()-.5));
   // Staggered ceramic courses with bevelled edges and rounded flutes.
   const row=y>>5,t=(x+row*16)%32,b=y%32;
   const kiln=13*Math.sin((row*13+Math.floor(t/8)*4)*Math.PI/8);
   rgba[k+3]=Math.max(0,132+kiln+37*Math.cos(t*.19635)-75*(b<3)-42*(t<2)+34*(b>28)+18*(rnd()-.5));
  }
  atlas=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,atlas);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');
  if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(2,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.uniform1i(uniform('materials'),2);gl.activeTexture(gl.TEXTURE0);
 }
 function buildNoise(){
  let seed=821;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const size=256,bytes=new Uint8Array(size*size*4);
  const fields=Array.from({length:7},(_,i)=>{
   const n=4<<i,grid=Float32Array.from({length:n*n},random);
   return (x,y)=>{
    x*=n/size;y*=n/size;
    const X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y;
    const mix=(a,b,f)=>a+(b-a)*f*f*(3-2*f);
    const row=j=>mix(grid[j*n+X],grid[j*n+(X+1)%n],u);
    return mix(row(Y),row((Y+1)%n),v);
   };
  });
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=(y*size+x)*4;
   const f=fields.map(fn=>fn(x,y));
   bytes[i]=255*(.43*f[0]+.25*f[1]+.15*f[2]+.09*f[3]+.05*f[4]+.03*f[5]);
   bytes[i+1]=255*(.5*f[3]+.3*f[4]+.2*f[5]);
   bytes[i+2]=255*f[6];bytes[i+3]=255;
  }
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 }
 buildNoise();
 const layer=uniform('layer');
 const terrain=gl.createBuffer(),craft=gl.createBuffer(),sockBuffer=gl.createBuffer();
 let quality,shadows,skyEnd,groundCount;
 let data=[],place,count,transform=(x,y,z)=>[x,y,z];
 function upload(buffer,usage){
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),usage);
  const n=data.length/6;data=[];return n;
 }
 const attributes=['pos','color'].map(key=>gl.getAttribLocation(program,key));
 let attributeBuffer;
 const rainBuffer=gl.createBuffer();
 function draw(buffer,n,start=0,mode=gl.TRIANGLES){
  if(!n)return;
  if(attributeBuffer!==buffer){
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   attributes.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12)});
   attributeBuffer=buffer;
  }
  gl.drawArrays(mode,start,n);
 }
 function face(col,light,...points){
  const c=[16,8,0].map(n=>((col>>n)&255)*light/255);
  c[0]+=8*(col>>>24);
  for(let i=2;i<points.length;i++)for(const p of [points[0],points[i-1],points[i]])data.push(...transform(...p),...c);
 }
 function rect(x,y,z,w,d,c){
  w/=2;d/=2;
  face(c,1,[x-w,y,z-d],[x+w,y,z-d],[x+w,y,z+d],[x-w,y,z+d]);
 }
 function box(x,y,z,w,h,d,c,top=c,bottom=true){
  rect(x,y+h,z,w,d,top);
  if(bottom)rect(x,y,z,w,d,c&0xeeeeee);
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
 function mark(x,z,w,d,color,y=0){
  const solids=data;
  data=decals;rect(x,y,z,w,d,color);data=solids;
 }
 // Flat-shaded rings for tapered trunks, canopy clusters and aircraft details.
 function oval(x,y,z,r,h,d,color,n=8){
  const ring=(i,t)=>[x+r*Math.cos(i*2*Math.PI/n)*Math.cos(t),y+h*Math.sin(t),z+d*Math.sin(i*2*Math.PI/n)*Math.cos(t)];
  for(let i=0;i<n;i++){
   const light=.84+.14*Math.cos(i*2*Math.PI/n-.6);
   const a=ring(i,-.34),b=ring(i+1,-.34),c=ring(i,.55),e=ring(i+1,.55);
   face(color,light*.68,[x,y-h,z],a,b);
   face(color,light,a,b,e,c);
   face(color,light*1.14,c,e,[x,y+h,z]);
  }
 }
 // Bake projected silhouettes once per location. Mipmap filtering keeps
 // long shadows stable when viewed at shallow angles.
 const mask=gl.createTexture();
 gl.uniform1i(uniform('occlusion'),1);gl.uniform1i(uniform('reflectionMap'),0);
 function bakeShadows(){
  const outdoors=place==='china'?[]:RCGame.trees[place];
  const size=outdoors&&shadows?(quality==='ultra'&&gl.getParameter(gl.MAX_TEXTURE_SIZE)>=2048?2048:1024):1;
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=size;
  const g=sheet.getContext('2d');
  g.translate(size/2,size/2);g.scale(size/640,size/640);
  if(outdoors&&shadows){
   if(place==='china'){
    for(const {start:a,end:b} of RCGame.valley.spans){
     g.lineWidth=9;g.beginPath();g.moveTo(a.x,a.z);g.lineTo(b.x,b.z);g.stroke();
    }
    for(const p of RCGame.valley.peaks){
     g.beginPath();g.lineWidth=p.r*1.4;g.lineCap='round';g.moveTo(p.x,p.z);g.lineTo(p.x-p.h*.28,p.z-p.h*.49);g.stroke();
    }
    for(const b of RCGame.valley.canes){
     g.beginPath();g.lineWidth=.64;g.moveTo(b.x,b.z);g.lineTo(b.x-b.h*.34,b.z-b.h*.65);g.stroke();
    }
   }
   const blocks=place==='lake'?[]:place==='china'?RCGame.valley.pagodas.map(p=>({...p,w:10,d:10})):place==='field'?RCGame.hangars:[...RCGame.buildings,...RCGame.homes];
   for(const {x,z,h,w,d} of blocks){
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2,u=h*.5,v=h*1.17;
    g.beginPath();g.moveTo(l,b);g.lineTo(l-u,b-v);g.lineTo(l-u,a-v);
    g.lineTo(r-u,a-v);g.lineTo(r,a);g.lineTo(r,b);g.fill();
   }
   for(const tree of outdoors){
    if(quality==='high'||quality==='ultra'){
     const r=tree.h*.43;
     const shade=g.createRadialGradient(tree.x,tree.z,0,tree.x,tree.z,r);
     shade.addColorStop(0,'rgba(0,0,0,.94)');shade.addColorStop(.48,'rgba(0,0,0,.44)');
     shade.addColorStop(1,'transparent');
     g.fillStyle=shade;g.fillRect(tree.x-r,tree.z-r,r*2,r*2);g.fillStyle='#000';
    }
    g.beginPath();g.lineWidth=tree.trunk*2;
    g.moveTo(tree.x,tree.z);g.lineTo(tree.x-tree.h*.29,tree.z-tree.h*.69);g.stroke();
    for(const {x,y,z,r,ry} of tree.lobes){
     g.beginPath();g.ellipse(x-y*.5,z-y*1.17,r,Math.hypot(r,ry),-.4,0,Math.PI*2);g.fill();
    }
   }
  }
  const soft=document.createElement('canvas');
  soft.width=soft.height=size;
  const ctx=soft.getContext('2d');
  ctx.filter=size===2048?'blur(2.6px)':'blur(1px)';ctx.drawImage(sheet,0,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mask);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,soft);
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
 }
 function courtRing(z,radius,width){
  const solids=data;data=decals;
  const p=(i,r)=>[r*Math.sin(i*Math.PI/80),0,z+r*Math.cos(i*Math.PI/80)];
  for(let i=0;i<160;i++)face(white,1,p(i,radius),p(i+1,radius),p(i+1,radius-width),p(i,radius-width));
  data=solids;
 }
 // Folded leaf whorls. Every vertex stays inside the gameplay ellipsoid.
 function crown(c,color,n,fir,seed){
  const bands=fir?[-1,-.57,-.31,-.13,.15,.31,.52,.61,1]:[-1,-.66,-.31,.09,.48,.79,1];
  let prev;
  for(let k=0;k<bands.length;k++){
   const row=[],tip=k===0||k===bands.length-1;
   for(let i=0;i<n;i++){
    const t=i*2*Math.PI/n+seed+(k%2)*.23;
    const ripple=Math.sin(t*5+seed+k)*.52+Math.sin(t*3-k)*.48;
    const y=bands[k]+(tip?0:.086*ripple);
    const radius=c.r*Math.sqrt(Math.max(0,1-y*y))*(fir&&k%2===0?.61:.94+.06*ripple)*(fir&&y>0?1-.63*y:1);
    row.push([c.x+radius*Math.cos(t),c.y+y*c.ry,c.z+radius*Math.sin(t)]);
   }
   if(prev)for(let i=0;i<n;i++){
    const j=(i+1)%n,t=(i+.5)*2*Math.PI/n+seed;
    const light=.86+.24*bands[k]+.19*Math.cos(t-1.12)+.085*Math.sin(t*5-k);
    if(k>1)face(color,light,prev[i],prev[j],row[j]);
    if(!tip)face(color,light*.97,prev[i],row[j],row[i]);
   }
   prev=row;
  }
 }
 // Continuous mountain chains outside the playable area. Share the skyline
 // between adjacent facets and vary the snow line separately from the crest.
 function ranges(){
  const count=quality==='ultra'?640:420;
  for(let band=0;band<3;band++){
   const radius=[505,415,310][band],height=[111,65,28][band];
   const ridge=i=>{
    const t=(i%count)*2*Math.PI/count,a=t+band*2.1;
    const fold=Math.sin(a*21)+.55*Math.cos(a*36)+.29*Math.sin(a*74)+.18*Math.cos(a*169);
    const top=height*(.85+.22*Math.sin(7*a)+.17*Math.cos(12*a)+.14*fold);
    const line=Math.min(top,93+6*Math.sin(a*24)+8*Math.sin(a*83)+5*Math.cos(a*147));
    return [0,.43*line,line,top].map((y,k)=>{
     const r=radius-(top-y)*.73+fold*(2+3*y/top);
     return [r*Math.sin(t),y,r*Math.cos(t)];
    });
   };
   let left=ridge(0);
   for(let i=1;i<=count;i++){
    const right=ridge(i);
    const slope=(left[3][1]-right[3][1])*count/(radius*6.28);
    for(let j=0;j<3;j++){
     const tint=j===2?0xfff7e8:[0x445978,0x34556a,0x27574f][band];
     const light=.88+.23*Math.tanh(slope)+.08*j;
     face(tint,light,left[j],right[j],right[j+1],left[j+1]);
    }
    left=right;
   }
  }
 }
 function tree({x,z,h,trunk,lobes,tone}){
  const palette=[0x6d9b48,0x297a67,0xb7b43e,0x519754,0xe58d34];
  const n=quality==='ultra'?12:quality==='low'?4:(quality==='high'||quality==='ultra')?9:6;
  box(x,0,z,trunk*1.8,h*.62,trunk*1.8,0x383533d);
  for(const [i,c] of lobes.entries()){
   if(i&&quality!=='low'){
    const w=trunk*.66;
    face(0x67432f,1,[x-w,h*.19,z],[x+w,h*.19,z],[c.x+w,c.y,c.z],[c.x-w,c.y,c.z]);
   }
   const color=palette[tone]|0x4000000;
   if((quality==='high'||quality==='ultra')&&Math.abs(x)<100){
    crown(c,color,n+2,tone===1||tone===3,x+z*.78+i);
   }else if(tone===1||tone===3){
    // Scalloped fir tiers use the same crown envelopes as broadleaf trees.
    for(let tier=0;tier<2;tier++)for(let j=0;j<n;j++){
     const base=c.y+c.ry*(tier*.6-.59);
     const edge=k=>[c.x+c.r*(1-tier*.19)*Math.sin(k*2*Math.PI/n),base+.05*(k%2),c.z+c.r*(1-tier*.19)*Math.cos(k*2*Math.PI/n)];
     face(color,.67+.24*Math.cos(j*2*Math.PI/n)+tier*.1,edge(j),edge(j+1),[c.x,c.y+c.ry*(.53+tier*.47),c.z]);
    }
   }else{
    oval(c.x,c.y,c.z,c.r,c.ry,c.r,color,n);
   }
  }
 }
 function cottage({x,z,w,d,h,rise},hangar=false){
  const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,top=h+rise;
  const plaster=hangar?0xe1dfc9:[0xf4cc92,0xe9ebdb,0xe59672][h%3];
  const roof=hangar?0x3d6271:[0x35536a,0xb4513c,0x78444a][h%3];
  box(x,0,z,w,h,d,plaster|0x5000000);
  for(const sign of [-1,1]){
   const X=x+sign*w/2,Z=z+sign*d/2;
   face(plaster,.9,[a,h,Z],[b,h,Z],[x,top,Z]);
   face(roof|0x1000000,sign>0?1:.73,[X,h,l],[X,h,r],[x,top,r],[x,top,l]);
   box(x,0,Z+sign*.04,1.45,2.5,.08,ink);
   if(!hangar){
    box(x,2.5,Z+sign*.1,1.92,.13,.23,white);
    const trim=h===5?0x1a7684:0xd65b34;
    for(const dx of [-2.8,2.8]){
     box(x+dx,2.89,Z+sign*.14,2.05,.18,.31,trim);
     box(x+dx,1.3,Z+sign*.132,.065,1.58,.08,white);
     if(h>4)box(x+dx,h-1.65,Z+sign*.06,1.35,1.1,.12,0x38647a);
    }
    box(x,0,Z+sign*.07,w,.32,.14,0x394c5a);
    box(x,.9,Z+sign*.09,.99,1.3,.055,0x6891a9);
    box(x,h-.48,Z+sign*.06,1,.85,.12,ink);
    for(const dx of [-2.8,2.8])box(x+dx,1.15,Z+sign*.08,1.8,.15,.2,white);
   }
   for(const dx of [-2.8,2.8])box(x+dx,1.3,Z+sign*.05,1.48,1.55,.11,0x25487a3);
   if(hangar){
    box(X+sign*.05,0,z,.11,4.5,12,0x536c7b);
    box(X+sign*.07,4.55,z,.2,.28,d,0xe87139);
    for(let j=-5;j<=5;j++)box(X+sign*.13,.03,z+j,.055,2.69,.07,0x34495b);
    for(let j=-4;j<=4;j+=2)box(X+sign*.12,2.8,z+j,.05,1,1.65,0xb3e6ed);
   }else{
    for(let j=-4;j<=4;j+=2){
     box(X+sign*.05,1.25,z+j,.11,1.7,1.4,0x2416680);
     if(quality!=='low')box(X+sign*.13,1.18,z+j,.21,.12,1.56,white);
    }
   }
   if((quality==='high'||quality==='ultra'))for(let j=-4;j<=4;j++)box(X+sign*.04,h-.3,z+j,.14,.15,.12,ink);
  }
  box(x,top-.04,z,.18,.1,d,roof);
 }
 function road(){
  for(let i=-6;i<=6;i++){
   const z=i*46+23;
   mark(0,z,460,15,0xbbc6bd);mark(0,z,460,12,0x46515d);
   for(let x=-220;x<=220;x+=10)mark(x,z,4,.16,0xf2d598);
  }
  for(const a of [-1,1]){
   mark(a*10,0,4,590,0xc1c9c0);
   for(let j=-6;j<=6;j++){
    const z=j*46;
    mark(a*10,z,4,29,0xd6d4c6);
    mark(a*10,z,4,2,0x969e99);
    for(let i=-4;i<=4;i++)mark(a*(10+i*.37),z+17,.19,2.7,white);
   }
  }
 }
 function compactCourt(){
  const {x,z,height}=RCGame.smallHall;
  rect(0,height,0,2*x,2*z,0xece7da);
  for(let i=-27;i<28;i+=2)mark(0,i*.5,2*x,.5,0xeabc88);
  for(const a of [-1,1]){
   // Wall faces are exactly at the shared interior dimensions.
   box(a*(x+.1),0,0,.2,height,2*z,0x5aed8d9);
   box(0,0,a*(z+.1),2*x,height,.2,0x5e5e7dc);
   box(a*(x-.006),0,0,.012,1.25,2*z,0x22777f);
   box(0,0,a*(z-.006),2*x,1.25,.012,0x216c76);
   for(let i=-10;i<=10;i+=4){
    box(a*(x-.015),3.1,i,.03,2.3,3.2,quality==='low'||quality==='medium'?0xefffff:0x7efffff);
    box(a*(x-.035),3.1,i,.04,2.3,.07,0x537585);
    rect(a*3.5,height-.015,i,2.3,.42,white);
   }
   if(quality!=='low'){
    for(let j=-6;j<=6;j+=3){
     box(j,4.59,a*13.85,2.87,.07,.1,ink);
     box(j,5.34,a*13.82,.065,.94,.055,0x567785);
    }
    for(let j=-10;j<=10;j+=4){
     box(a*7.945,3.03,j,.08,.08,3.34,ink);
     box(a*7.944,4.73,j,.074,.066,3.2,0x557083);
    }
    box(0,1.26,a*13.95,15.92,.09,.07,0xf7ae40);
    box(a*7.955,1.26,0,.08,.09,27.9,0xf7ae40);
    for(const b of [-1,1]){
     box(b*3.1,2.1,a*13.93,1.16,2.1,.07,b===a?0xb3442a:0x165761);
     box(b*3.1,2.26,a*13.878,1.15,.12,.045,0xf2b143);
     box(b*3.1,3.14,a*13.867,.47,.47,.04,white);
    }
    for(const b of [-1,1]){
     box(.39*b,3.07,a*13.904,.046,.44,.025,0xda512f);
     box(0,3.27+b*.22,a*13.902,.82,.048,.026,0xda512f);
    }
    if(quality==='ultra'){
     for(let j=-13;j<=13;j++){
      box(a*7.97,.065,j,.05,1.12,.025,0x1b5964);
      box(j*.54,.065,a*13.97,.018,1.12,.05,0x1c555d);
     }
     for(let j=-6;j<=6;j+=3)box(j,5.96,a*13.84,2.7,.06,.07,ink);
    }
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
  courtRing(0,1.65,.065);
 }
 function gliderHangar(){
  const {x:X,z:Z,height:H}=RCGame.gliderHall;
  const steel=0x213c50,blue=0x126379,amber=0xffae38,windowTag=quality==='high'||quality==='ultra'?0x7000000:0,glass=windowTag|0xbceaff;
  // A continuous grid at the flight ceiling, with open trusses above it.
  rect(0,H+3.4,0,2*X+2,2*Z+2,0x536d80);
  for(let z=-55;z<=55;z+=10){
   box(0,H,z,2*X,.27,.38,steel);
   box(0,H+2.94,z,2*X,.22,.34,steel);
   for(let i=0;i<18;i++){
    const x=-X+i*4,y=H+(i%2?3:.17),v=H+(i%2?.17:3);
    for(const a of [-1,1])face(0x446478,a>0?.78:1,
     [x,y,z+a*.09],[x+4,v,z+a*.09],[x+4,v+.25,z+a*.09],[x,y+.25,z+a*.09]);
   }
   for(const x of [-24,-8,8,24]){
    box(x,H,z+.42,5,.12,.32,0xfff3cb);
    rect(x,H+3.28,z,3.7,9.45,glass);
   }
  }
  for(let x=-30;x<=30;x+=6)box(x,H+.32,0,.14,.16,2*Z,steel);
  for(const a of [-1,1]){
   // Window bays and sliding gates are recessed behind their inner frames.
   box(a*(X+.62),0,0,.3,H+3.5,2*Z+2,0x58195a3);
   box(0,0,a*(Z+.64),2*X+1,H+3.5,.32,0x575909e);
   box(a*(X+.15),0,0,.3,3,2*Z,blue);
   box(a*(X+.15),3,0,.3,.33,2*Z,amber);
   for(let z=-55;z<=55;z+=10){
    box(a*(X+.19),3.33,z,.38,H-3.33,.62,steel);
    if(z<55){
     for(let j=0;j<3;j++)for(let k=0;k<2;k++)
      box(a*(X+.34),8+5*k,z+1.98+j*3.02,.12,4.73,2.83,k?glass:(windowTag|0x89c9e2));
     box(a*(X+.17),6.9,z+5,.28,.24,9.45,steel);
     box(a*(X+.17),18.2,z+5,.28,.29,9.45,steel);
    }
   }
   if(quality==='ultra'){
    for(let z=-50;z<=50;z+=10){
     box(a*(X+.11),11.3,z,.17,.12,9.48,steel);
     box(a*(X+.11),16.3,z,.17,.12,9.48,steel);
     box(a*(X+.08),.24,z,.11,.16,7.6,amber);
    }
    for(let j=-11;j<=11;j++)box(j*2,6,a*(Z+.04),.065,7.33,.04,steel);
   }
   box(0,0,a*(Z+.37),48,17,.13,0x345469);
   for(let i=-6;i<6;i++){
    const x=i*4+2;
    box(x,0,a*(Z+.21),3.88,16.8,.12,i%2?0x527383:0x628696);
    for(const y of [6,10])box(x,y,a*(Z+.08),3.6,3.35,.1,glass);
    box(x,1.8,a*(Z+.08),3.87,.46,.1,amber);
   }
   for(const x of [-24,0,24])box(x,0,a*(Z+.13),.48,17,.26,steel);
   box(0,17,a*(Z+.14),49,.55,.28,steel);
   for(const x of [-30,30]){
    box(x,0,a*(Z+.22),10,14,.22,blue);
    box(x,0,a*(Z+.05),2,3,.09,steel);
    box(x,3.3,a*(Z+.05),2,.28,.09,amber);
    // White swept-wing emblem on the teal panels.
    for(const b of [-1,1])face(white,1,[x,7,a*Z],[x+b*4,10,a*Z],[x+b*1,9,a*Z],[x,9.4,a*Z]);
   }
   for(let i=-5;i<=5;i++)box(i*6,19,a*(Z+.21),5.45,3.1,.16,glass);
   mark(a*29,0,13,118,0x356477);
   mark(a*22.5,0,.32,118,amber);
   mark(a*6,0,.18,104,white);
   for(let z=-50;z<=50;z+=10)mark(a*29,z,12,.16,0xd3e1db);
   for(let j=0;j<6;j++)mark(a*(1+j*.82),a*48,.42,4,white);
  }
  for(let z=-42;z<=42;z+=6)mark(0,z,.23,3,amber);
 }
 const curtainBuffer=gl.createBuffer();
 let curtainCount=0;
 const sprayBuffer=gl.createBuffer(),waterBuffer=gl.createBuffer(),splashBuffer=gl.createBuffer();
 let sprayCount=0,waterCount=0;
 function valleyGround(){
  const V=RCGame.water(place);
  const land=0x5d8654,bed=0x998466;
  const limit=place==='lake'?155:400;
  for(const side of [-1,1])rect(0,0,side*(3100+limit)/2,6200,3100-limit,land);
  function row(z){
   const [l,r]=V.river(z);
   return Array.from({length:9},(_,i)=>{const u=i/8;return [l+(r-l)*u,-V.crossDepth(u,z),z]});
  }
  let a=row(-limit);
  for(let z=1-limit;z<=limit;z++){
   const b=row(z);
   face(land,1,[-3100,0,z-1],a[0],b[0],[-3100,0,z]);
   face(land,1,a[8],[3100,0,z-1],[3100,0,z],b[8]);
   for(let i=0;i<8;i++)face(bed,.82+.18*Math.abs(i-3.5)/3.5,a[i],a[i+1],b[i+1],b[i]);
   a=b;
  }
  // The raised wooden takeoff platform has a solid top and visible sides.
  if(!V.platform)return;
  const P=V.platform;
  box(P.x,0,P.z,P.w,P.height,P.d,0x765034,0xb27b51,false);
 }
 function valleyWater(){
  const solids=data;
  function strip(tag,a,b,c,d){
   for(const v of [a,b,c,a,c,d])data.push(v[0],v[1],v[2],v[5]??tag,v[3],v[4]);
  }
  data=[];
  // Match the bed triangles on reflective presets. Store turbulence in
  // the fractional part of the river tag, computed once per static mesh.
  const spans=quality==='high'||quality==='ultra'?8:1;
  function banks(z){
   const V=RCGame.water(place),[l,r]=V.river(z);
   if(spans===1)return [l,r].map((x,i)=>[x,0,z,i,V.crossDepth(.5,z)]);
   const nearby=V.falls.filter(f=>Math.abs(z-f.z+2)<.55*f.w);
   return Array.from({length:spans+1},(_,i)=>{
    const u=i/spans,x=l+(r-l)*u;
    let boil=0;
    for(const f of nearby)boil=Math.max(boil,1-((x-f.x)/(.87*f.w))**2-((z-f.z+2)/(.55*f.w))**2);
    return [x,0,z,u,V.crossDepth(u,z),2+.4*boil];
   });
  }
  const limit=place==='lake'?155:400;
  let edge=banks(-limit);
  for(let z=1-limit;z<=limit;z++){
   const next=banks(z);
   for(let i=0;i<spans;i++)strip(2,edge[i],edge[i+1],next[i+1],next[i]);
   edge=next;
  }
  waterCount=upload(waterBuffer,gl.STATIC_DRAW);data=solids;
  const mist=[],sheets=[];
  for(const fall of RCGame.water(place).falls){
   const {x,z,w}=fall;
   data=sheets;
   for(const face of RCGame.valley.cascadeMesh(fall)){
    for(const v of face)data.push(v[0],v[1],v[2],3,v[3],v[4]);
   }
   // Foam around the foot of the falls uses the same soft material as spray.
   data=mist;
   for(let i=-2;i<=2;i++){
    const angle=i*.32;
    const puff=(u,v)=>[x+w*(i*.23+(u-.5)*.99*Math.cos(angle)),v*(4.8+.8*Math.cos(i))-1,
     z-3.2-Math.cos(i)+w*(u-.5)*Math.sin(angle),u,v];
    strip(4,puff(0,0),puff(1,0),puff(1,1),puff(0,1));
   }
   data=solids;
  }
  data=sheets;curtainCount=upload(curtainBuffer,gl.STATIC_DRAW);
  data=mist;sprayCount=upload(sprayBuffer,gl.STATIC_DRAW);data=solids;
 }
 function greatWall(){
  const {towers,spans}=RCGame.valley;
  const stone=0x9e9381,cap=0xe0cb9f,brick=0x726761;
  for(const {start:a,end:b,len,u,v,steps} of spans){
   const pt=(s,w,h)=>[a.x+u*s*len+v*w,a.y+(b.y-a.y)*s+h,a.z+v*s*len-u*w];
   for(const sign of [-1,1]){
    const w=sign*2.3,k=sign*1.86;
    for(let i=0;i<steps;i++){
     const s=i/steps,t=(i+1)/steps,j=(i+.21)/steps,l=(i+.79)/steps;
     const base=f=>[a.x+u*f*len+sign*v*9,0,a.z+v*f*len-sign*u*9];
     face(i%4?0x62744a:0x6e8156,.84+.11*Math.cos(i),base(s),base(t),pt(t,w,-4),pt(s,w,-4));
     face(stone,.84+.035*Math.sin(i),pt(s,w,-4),pt(t,w,-4),pt(t,w,.77),pt(s,w,.77));
     face(brick,.84,pt(s,k,0),pt(t,k,0),pt(t,k,.77),pt(s,k,.77));
     face(cap,1,pt(s,k,.77),pt(t,k,.77),pt(t,w,.77),pt(s,w,.77));
     for(const x of [k,w])face(stone,.9,pt(j,x,.77),pt(l,x,.77),pt(l,x,1.55),pt(j,x,1.55));
     for(const f of [j,l])face(brick,1,pt(f,w,.77),pt(f,k,.77),pt(f,k,1.55),pt(f,w,1.55));
     face(cap,1,pt(j,k,1.55),pt(l,k,1.55),pt(l,w,1.55),pt(j,w,1.55));
     if(sign>0)face(i%2?0xc2a87b:0xb69c76,1,pt(s,-k,0),pt(s,k,0),pt(t,k,0),pt(t,-k,0));
    }
    for(const h of [-3.7,-.32,.54])face(h<0?brick:cap,1,
     pt(0,w*1.016,h),pt(1,w*1.016,h),pt(1,w*1.016,h+.14),pt(0,w*1.016,h+.14));
   }
  }
  for(const {x,z,y} of towers){
   box(x,0,z,7.7,y+5,7.7,stone);
   // Recessed-looking closed gates are painted on solid guard towers.
   for(const side of [-1,1]){
    const gate=z+side*3.92;
    box(x,y-.94,gate,2.42,2.62,.08,0x442b22);
    for(let i=0;i<12;i++){
     const arch=(j,r)=>[x+r*Math.cos(j*Math.PI/12),y+1.66+r*Math.sin(j*Math.PI/12),gate+side*.06];
     face(0x442b22,1,arch(i,0),arch(i,1.21),arch(i+1,1.21));
     face(i%2?cap:stone,1,arch(i,1.21),arch(i,1.47),arch(i+1,1.47),arch(i+1,1.21));
    }
    for(const j of [-1,1])box(x+j*1.34,y-.6,gate,.25,2.28,.15,cap);
    for(const j of [-.82,-.41,0,.41,.82])box(x+j,y-.6,gate+side*.09,.045,2.22,.05,0x956447);
   }
   for(const h of [y-4,y+.05,y+4.65])box(x,h,z,7.96,.28,7.96,brick);
   box(x,y+4.96,z,8,.2,8,cap);
   for(const s of [-1,1]){
    box(x+s*3.7,y+5.16,z,.6,.44,8,stone);
    box(x,y+5.16,z+s*3.7,8,.44,.6,stone);
    for(const j of [-2.7,-.9,.9,2.7]){
     box(x+s*3.7,y+5.6,z+j,.6,.9,1.04,stone);
     box(x+j,y+5.6,z+s*3.7,1.04,.9,.6,stone);
    }
    for(const j of [-2.2,2.2]){
     box(x+s*3.86,y+2.13,z+j,.065,1.52,.78,ink);
     box(x+j,y+2.13,z+s*3.86,.78,1.52,.065,ink);
     box(x+j,y+3.65,z+s*3.9,1.1,.17,.15,cap);
     box(x+s*3.9,y+3.65,z+j,.15,.17,1.1,cap);
    }
    for(const j of [-2.7,2.7]){
     box(x+s*3.93,y-2.6,z+j,.055,3,.95,0xad2e1d);
     box(x+s*3.97,y-2.37,z+j,.04,.16,.96,0xffc64c);
    }
   }
  }
 }
 function jadeValley(){
  valleyWater();greatWall();
  const {peaks,pagodas,canes}=RCGame.valley;
  const low=quality==='low',high=(quality==='high'||quality==='ultra');
  // Submit the central rock walls before distant scenery for early depth rejection.
  for(const p of [...peaks].sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z)){
   const {x,z,rings,h}=p,n=Math.hypot(x,z)>180?8:low?12:high?32:20;
   const vertex=(ring,i)=>[x+ring.r*Math.cos(i*2*Math.PI/n),ring.y,z+ring.r*Math.sin(i*2*Math.PI/n)];
   for(let i=0;i<n;i++){
    const light=.82+.22*Math.sin(i*2*Math.PI/n+.3)+.07*Math.sin(i*23+x);
    for(let j=1;j<rings.length;j++){
     const a=rings[j-1],b=rings[j];
     const rock=(i+j)%4===0?0x476962:0x567775;
     face(j===3||j>5?0x46804d:rock,light*(.78+j*.044),vertex(a,i),vertex(b,i),vertex(b,i+1),vertex(a,i+1));
    }
    face(0x7caa54,light,vertex(rings.at(-1),i),vertex(rings.at(-1),i+1),[x,h,z]);
   }
   if(!low&&Math.hypot(x,z)<150){
    for(let j=0;j<(high?12:6);j++){
     const ring=rings[j%2?3:6],a=2.4*j+x;
     oval(x+ring.r*Math.sin(a),ring.y-.55,z+ring.r*Math.cos(a),1.6,.85,1.5,j%3?0x386944:0x729339,6);
    }
   }
  }
  for(const {x,z,tiers,h} of pagodas){
   box(x,0,z,10.8,.64,10.8,0x7e7970);
   box(x,.64,z,10.55,.36,10.55,0xb4ae95);
   for(const {y,r} of tiers){
    const w=r*.53;
    box(x,y,z,2*w,3,2*w,0x3b73520);
    for(const a of [-1,1]){
     for(let j=-1;j<=1;j++){
      box(x+j*w*.56,y+.7,z+a*w,w*.4,1.25,.09,0xffc261);
      box(x+a*w,y+.7,z+j*w*.56,.09,1.25,w*.4,0xffc261);
     }
     if(!low){
      for(let j=-3;j<=3;j++){
       box(x+j*w*.28,y+.67,z+a*(w+.065),.066,1.31,.05,0x67322a);
       box(x+a*(w+.065),y+.67,z+j*w*.28,.05,1.31,.066,0x67322a);
      }
      box(x,y+1.59,z+a*(w+.072),w*1.7,.075,.04,0x67322a);
      box(x+a*(w+.072),y+1.59,z,.04,.075,w*1.7,0x67322a);
     }
     for(const b of [-1,1]){
      box(x+a*w,y,z+b*w,.31,2.9,.31,0x8d231e);
      if(!low){
       const lx=x+a*r*.79,lz=z+b*r*.79;
       box(lx,y+1.36,lz,.065,1.61,.065,0xffbb37);
       oval(lx,y+2.1,lz,.29,.44,.29,0xff491a,8);
      }
     }
    }
    box(x,y+.04,z,2*w+.36,.17,2*w+.36,0x57242a);
    // Four swept eaves with raised corners and a gilt fascia.
    for(let side=0;side<4;side++){
     const a=side*Math.PI/2;
     const point=(u,v,dy=0)=>{
      const d=r*(1-v*.62),l=u*d;
      return [x+l*Math.cos(a)+d*Math.sin(a),y+2.44+1.55*v*v+.72*u**4*(1-v)+dy,z+d*Math.cos(a)-l*Math.sin(a)];
     };
     const n=low?6:12;
     for(let i=0;i<n;i++){
      const u=2*i/n-1,t=u+2/n;
      for(const v of [0,.5])face(i%2?0x1175358:0x1246664,1,point(u,v),point(t,v),point(t,v+.5),point(u,v+.5));
      face(0xf5ac47,1,point(u,0),point(t,0),point(t,0,-.16),point(u,0,-.16));
     }
    }
   }
   box(x,h-2.1,z,.32,2.1,.32,0xffbb52);
   oval(x,h-.33,z,.32,.33,.32,0xffda72,8);
  }
  for(const {x,z,h} of canes){
   box(x,0,z,.18,h,.18,0x3678832);
   for(let j=0;j<(low?3:7);j++){
    const y=h*(.53+.075*j),a=j*2.4+x,dx=Math.cos(a),dz=Math.sin(a);
    if(high)box(x,y,z,.22,.09,.22,0xb4be5b);
    for(let k=-1;k<=1;k++){
     const l=1.45-.36*Math.abs(k),u=dx*l+k*.46*dz,v=dz*l-k*.46*dx;
     face(k?0x43d863d:0x489b842,1,[x,y,z],[x+u*.6,y+.68,z+v*.6],[x+u,y+.31,z+v],[x+u*.49,y+.33,z+v*.49]);
    }
   }
  }
  const P=RCGame.valley.platform;
  mark(P.x,P.z,P.w,P.d,0xb27b51,P.height);
  for(let i=0;i<P.d;i++)mark(P.x,P.z-P.d/2+.5+i,P.w,.045,0x825236,P.height);
  for(const a of [-1,1])mark(P.x+a*(P.w/2-.4),P.z,.16,P.d,0x703727,P.height);
 }
 function world(){
  const hall=place==='hall'||place==='small',city=place==='city';
  if(RCGame.water(place))valleyGround();
  else rect(0,0,0,6200,6200,place==='hall'?0x82949e:hall?0xe5ac70:city?0x789688:0x91b967);
  groundCount=skyEnd=data.length/6;
  if(!hall){
   // A faceted sky dome extends past the play area.
   for(let i=0;i<48;i++){
    const sky=(k,y)=>[2100*Math.sin(k*Math.PI/24),y,2100*Math.cos(k*Math.PI/24)];
    face(0x71c4ef,1,sky(i,-500),sky(i+1,-500),sky(i+1,3500),sky(i,3500));
   }
   // Close the sky above vertical flips using a fan with an explicit sky tag.
   for(let i=0;i<48;i++){
    const p=j=>[2100*Math.sin(j*Math.PI/24),3500,2100*Math.cos(j*Math.PI/24)];
    face(0x71c4ef,1,p(i),p(i+1),[0,3500,0]);
   }
   skyEnd=data.length/6;
  }
  if(hall){
   if(place==='small')for(const a of [-1,1]){
    for(let j=-2;j<=2;j++)box(j*2.85,1.14,a*13.91,2.7,.075,.035,0xffb952);
    for(let j=-6;j<=6;j+=3)box(j,4.65,a*13.91,2.75,1.55,.04,0xcde9ed);
    for(let j=-11;j<=11;j+=2)rect(0,6.968,j,15.98,.105,0x94acb1);
   }
   observerStart=data.length/6;
   // Spectator stands just behind the LOS eye in the corner.
   const [x,z]=place==='small'?RCGame.smallHall.observer:RCGame.gliderHall.observer;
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
   return gliderHangar();
  }
  if(place==='china')return jadeValley();
  // Staggered ridges with irregular snow lines and sunlit rock faces.
  if(quality==='high'||quality==='ultra')ranges();
  else for(let i=0;i<58;i++){
   const t=i*2*Math.PI/58,x=510*Math.sin(t),z=510*Math.cos(t);
   const peak=[x,59+65*(.5+.5*Math.sin(i*13.7)),z];
   const base=j=>[x+98*Math.sin(j*Math.PI/4),0,z+99*Math.cos(j*Math.PI/4)];
   const snow=j=>base(j).map((v,k)=>v+(peak[k]-v)*(.69+.1*Math.sin(i+j%8*5)));
   for(let j=0;j<8;j++){
    const light=.79+.25*Math.cos(j*.785-.4);
    face(0x46617c,light,base(j),base(j+1),snow(j+1),snow(j));
    face(peak[1]>83?0xf0f4ee:0x547785,light,snow(j),snow(j+1),peak);
   }
   const ridge=k=>[310*Math.sin(k),20+9*Math.sin(k*17)+7*Math.cos(k*11),310*Math.cos(k)];
   const left=ridge(t),right=ridge(t+2*Math.PI/58);
   face(0x32685d,.83+.13*Math.cos(t*7),left,right,[right[0],0,right[2]],[left[0],0,left[2]]);
  }
  if(place==='lake'){
   valleyWater();
   for(const t of RCGame.trees.lake)tree(t);
   // Paint dry runways in the ordered ground-decal pass (like the field).
   // Millimetre offsets in the depth-tested mesh fight with the ground.
   for(const [x,z,len] of [[84,0,245],[0,-195,72],[0,195,72]]){
    mark(x,z,16,len,0x546376);
    for(const a of [-1,1]){
     mark(x+a*7,z,.22,len,0xffd26c);
     for(let i=-4;i<=4;i++)mark(x+i*1.35,z+a*(len/2-5),.65,6,0xfaf5de);
    }
    for(let d=-len/2+14;d<len/2-10;d+=10)mark(x,z+d,.27,5,0xfaf5de);
   }
   return;
  }
  if(city){
   road();
   for(const b of RCGame.buildings){
    const {x,z,w,d,h}=b;
    const facade=[0x81acbf,0xe7aa82,0x849bb5,0xdce1d4][h%4]|0x5000000;
    const detailed=quality==='high'||quality==='ultra';
    box(x,0,z,w,h,d,facade,detailed?0x6a5a89f:facade);
    const trim=[0x177979,0xeb854c,0x293e57,0xd8b677][h%4];
    box(x,h,z,w*.6,2,d*.6,detailed?0x94b6169:ink,detailed?0xa697c81:ink,false);
    box(x,h-.6,z,w+.26,.56,d+.26,trim);
    if(h%2===0)box(x,3.3,z,w+.28,.49,d+.28,trim);
    // Window strips only need the exterior faces, not solid overlapping floors.
    for(let y=4;y<h-2;y+=5)for(const sign of [-1,1]){
     const X=x+sign*(w/2+.07),Z=z+sign*(d/2+.07),glass=y%3===0?0x5489a6:0x335570;
     face(glass|0x2000000,.89,[X,y,z-d/2],[X,y+2,z-d/2],[X,y+2,z+d/2],[X,y,z+d/2]);
     face(glass|0x2000000,1,[x-w/2,y,Z],[x+w/2,y,Z],[x+w/2,y+2,Z],[x-w/2,y+2,Z]);
    }
    for(const sign of [-1,1]){
     const X=x+sign*(w/2+.135),Z=z+sign*(d/2+.135);
     for(let j=-9;j<=9;j+=quality==='low'?8:4){
      face(0xb7cdd0,.84,[x+j,0,Z],[x+j+.55,0,Z],[x+j+.55,h,Z],[x+j,h,Z]);
      face(0xb7cdd0,.79,[X,0,z+j],[X,0,z+j+.55],[X,h,z+j+.55],[X,h,z+j]);
     }
    }
    if(quality!=='low'){
     const X=x-Math.sign(x)*(w/2+.17);
     for(let y=4;y<h-2;y+=5){
      if(h%3===0)box(x,y-.44,z,w+.27,.4,d+.27,white);
      for(let j=-9;j<=7;j+=4)if(Math.sin(y*11+j+x*.7)>.49){
       const L=z+j+.72;
       face(detailed?0x8ffcf81:0xffcf81,1,[X,y,L],[X,y+1.94,L],[X,y+1.94,L+2.9],[X,y,L+2.9]);
      }
     }
     box(x-w*.36,0,z-d/2-.18,1.15,h,.2,trim);
    }
    box(x,0,z-d/2-.13,4,3,.27,ink);
   }
   for(const house of RCGame.homes)cottage(house);
  }else{
   for(let i=-20;i<=20;i++)mark(i*27,0,13,800,0x99bf70);
   for(let i=-10;i<=10;i++)for(let j=-7;j<=7;j++){
    if(!i)continue;
    mark(i*52,j*51,50,49,[0xa8bc64,0x76a661,0xb8c771,0x88b25a][Math.abs(i*7+j*3)%4]);
   }
   mark(-16,0,4,245,0xb5a887);
   for(const hangar of RCGame.hangars){
    mark(-18,hangar.z,8,11,0xc5b997);cottage(hangar,true);
   }
  }
  for(const t of RCGame.trees[place])tree(t);
  if(place==='field'){
   const W=RCGame.windsock;
   box(W.x,0,W.z,.33,.13,.33,0x59666c);
   box(W.x,.13,W.z,W.radius*2,W.height-.13,W.radius*2,0xd4e1e2);
   oval(W.x,W.height,W.z,.11,.11,.11,0x485c68,8);
  }
  for(const {x,z,w,d,h} of RCGame.lights){
   box(x,0,z,w,h,d,0xff963c);box(x,h-.18,z,w+.02,.1,d+.02,white);
  }
  if(!city)mark(0,0,16.6,226,0xb4ad90);
  mark(0,0,16,city?590:225,0x414d5d);
  if(!city){
   // Original runway enamel numerals 09, made from ground strips.
   for(const x of [-1.65,1.65]){
    for(const sign of [-1,1]){
     mark(x,-68+sign*2.2,2.02,.44,white);
     mark(x+sign*.88,x>0&&sign<0?-66.9:-68,.39,x>0&&sign<0?2.3:4.3,white);
    }
    if(x>0)mark(x,-68,2,.41,white);
   }
  }
  for(let z=city?-280:-100;z<= (city?280:100);z+=10)if(city||z!==-70)mark(0,z,.32,5,white);
  for(const a of [-1,1]){
   mark(a*7,0,.18,220,white);
   if(city)for(let j=-6;j<=6;j++)for(let i=0;i<7;i++)mark(a*(.85+i*.96),j*46+16,.56,2.4,white);
   if(!city)for(let i=1;i<6;i++)mark(a*i,-75,.55,6,white);
  }
 }
 const basis=RCGame.basis;
 // Smooth axes in world space: equivalent signed Euler angles at a pole
 // must produce exactly the same camera orientation.
 let follow;
 function chase(s,dt,axes){
  const origin=[s.x,s.y,s.z];
  if(follow?.target!==s)follow={target:s,anchor:origin,amount:s.ground?0:.78,...axes};
  const elapsed=RCGame.clamp(dt,0,.1);
  function smooth(key,tau,max){
   const diff=follow[key].map((v,i)=>v-axes[key][i]);
   const factor=Math.min(Math.exp(-elapsed/tau),max/Math.max(1e-8,Math.hypot(...diff)));
   return axes[key].map((v,i)=>v+factor*diff[i]);
  }
  const unit=a=>{const n=Math.hypot(...a);return a.map(v=>v/n)};
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const forward=unit(smooth('forward',.054,.16));
  const right=unit(cross(smooth('up',.072,.23),forward));
  const up=cross(forward,right);
  Object.assign(follow,{forward,up});
  const back=Math.min(3.3,1.72+Math.max(0,canvas.height/canvas.width-1)*1.6);
  const lag=follow.anchor.map((v,i)=>(v-origin[i])*Math.exp(-elapsed/.042));
  const ratio=Math.min(1,.19/Math.max(1e-8,Math.hypot(...lag)));
  follow.anchor=origin.map((v,i)=>v+lag[i]*ratio);
  follow.amount+=((s.ground?0:.78)-follow.amount)*(1-Math.exp(-elapsed/.18));
  const amount=follow.amount;
  const offset=forward.map((v,i)=>.61*up[i]-back*v);
  let eye=origin.map((v,i)=>v+offset[i]+amount*(follow.anchor[i]-v));
  const c=Math.cos(.18),sn=Math.sin(.18);
  const cam={right,forward:forward.map((v,i)=>c*v-sn*up[i]),
   up:up.map((v,i)=>c*v+sn*forward[i])};

  // Constrain the filtered position last so delayed motion cannot cross a wall.
  const limit=(i,sign,boundary)=>{
   const distance=boundary-sign*eye[i];
   if(distance<.18)eye[i]=sign*(boundary-.18*Math.exp((distance-.18)/.18));
  };
  limit(1,-1,-.09);
  if(place==='small'||place==='hall'){
   const room=place==='small'?RCGame.smallHall:RCGame.gliderHall;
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
  if(RCGame.trees[place]){
   for(const b of place==='lake'?[]:place==='city'?RCGame.homes:RCGame.hangars)block(b.x,b.z,b.w,b.d,b.h+b.rise);
   for(const t of RCGame.trees[place]){
    if(Math.abs(t.x-s.x)>8||Math.abs(t.z-s.z)>8||s.y>t.h+4)continue;
    block(t.x,t.z,t.trunk*2,t.trunk*2,t.h*.62);
    for(const c of t.lobes)block(c.x,c.z,c.r*2,c.r*2,c.y+c.ry);
   }
  }

  if(place==='china'){
   for(let j=1;j<=20;j++){
    const pt=origin.map((v,i)=>v+(eye[i]-v)*j/20);
    if(RCGame.valley.hit(...pt,.14)){
     eye=origin.map((v,i)=>v+(eye[i]-v)*(j-1)/20);break;
    }
   }
  }
  // Correct framing after obstruction by the shortest rotation between
  // the ideal and constrained boom vectors, preserving the local roll.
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
  const kModel=RCGame.scale(s.model);
  xyz('modelCenter',[s.x,s.y,s.z]);
  gl.uniformMatrix3fv(uniform('modelAxes'),false,[...axes.right,...axes.up,...axes.forward].map(v=>v/kModel));
  const glider=s.model==='glider';
  const ruby=s.model==='ruby',dart=s.model==='dart',moth=s.model==='moth';
  const paint=s.custom?.paint??parseInt(RCGame.colors[s.model].slice(1),16);
  const span=RCGame.models[s.model].half,k=RCGame.scale(s.model);
  const deck=RCGame.groundHeight(s.place,s.x,s.z);
  transform=(x,y,z)=>[s.x+k*(x*axes.right[0]+z*axes.forward[0])-.21*(s.y-deck),deck,s.z+k*(x*axes.right[2]+z*axes.forward[2])];
  rect(0,0,0,glider?.17:.34,3,0x303d48);
  for(const a of [-1,1]){
   if(glider){
    face(0x303d48,1,[0,0,.64],[a*span,0,.24],[a*span,0,-.05],[0,0,-.04]);
    face(0x303d48,1,[0,0,-1.4],[a*.76,0,-1.56],[a*.73,0,-1.8],[0,0,-1.8]);
   }else{
    face(0x303d48,1,[0,0,.7],[a*span,0,dart?-.15:ruby?.22:.51],[a*span,0,dart?-.68:ruby?-.21:0],[0,0,ruby?-.57:-.36]);
    face(0x303d48,1,[0,0,-1.05],[a*.98,0,-1.46],[a*.82,0,-1.81],[0,0,-1.75]);
   }
  }
  const shadowCount=data.length/6;
  transform=(x,y,z)=>[s.x,s.y,s.z].map((v,i)=>v+k*(x*axes.right[i]+y*axes.up[i]+z*axes.forward[i]));
  const n=quality==='ultra'?24:quality==='low'?6:(quality==='high'||quality==='ultra')?16:10;
  // Local hinge lines, shared by both decks of the biplane.
  const {roll,pitch,yaw}=s.surfaces;
  const lower=([x,y,z])=>[x,y-.045,z];
  function panel(color,p,q,r,t,angle){
   const deflect=([x,y,z],h)=>[x,y+(h[2]-z)*Math.sin(angle),h[2]+(z-h[2])*Math.cos(angle)];
   const left=deflect(t,p),right=deflect(r,q);
   face(color,.93,p,q,right,left);
   face(ink,.82,left,right,lower(right),lower(left));
  }
  function wing(edge,a,l,r,color){
   const h=l>=.55?.7:1;
   face(color,1,edge(l,0),edge(r,0),edge(r,h),edge(l,h));
   if(h<1)panel(color,edge(l,h),edge(r,h),edge(r,1),edge(l,1),a*roll*.65);
   else face(color,.7,edge(l,1),edge(r,1),lower(edge(r,1)),lower(edge(l,1)));
  }
  function tail(a){
   const y=glider?.63:.1,w=glider?.73:.82,h=glider?-1.67:-1.56;
   const root=[0,y,h],tip=[a*w,y+.04,h];
   face(glider?white:paint,1,[0,y,glider?-1.4:-1.05],[a*(w+.03),y+.04,glider?-1.56:-1.46],tip,root);
   panel(glider?paint:white,root,tip,[a*w,y+.04,-1.83],[0,y,-1.83],pitch*.68);
   const top=glider?.62:.84,bottom=glider?0:.16,x=a*.035,z=glider?-1.59:-1.49;
   const base=[x,bottom,z],peak=[x,top,z];
   face(paint,.9,base,peak,[x,top-.08,z+.1],[x,bottom,glider?-1.17:-.93]);
   const rear=b=>[b*.035+.22*Math.sin(yaw*.72),bottom,z-.22*Math.cos(yaw*.72)];
   const cap=b=>rear(b).map((v,i)=>i===1?top:v);
   face(paint,1,base,peak,cap(a),rear(a));
   if(a>0)face(ink,1,rear(-1),rear(1),cap(1),cap(-1));
  }
  if(glider){
   // Slim white pod, dark boom, swept polyhedral wing and a high T-tail.
   oval(0,-.03,.46,.145,.175,.94,0xf3f6ea,n);
   oval(0,.09,.52,.123,.19,.52,0x31627e,n);
   box(0,-.07,-.97,.085,.09,1.57,ink);
   for(const a of [-1,1]){
    const edge=(u,v)=>[a*span*u,.03+.09*u+.24*Math.max(0,u-.68)*3,.64-.4*u*u-v*(.68-.39*u)];
    for(const [l,r,color] of [[0,.55,white],[.55,.61,paint],[.61,.68,white],[.68,.87,white],[.87,.94,0xff7632],[.94,1,paint]]){
     wing(edge,a,l,r,color);
    }
    tail(a);
   }
   box(0,-.75,.16,.05,.65,.06,ink);
   oval(0,-.72,.16,.08,.13,.13,ink,n);
  }else{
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
     wing(edge,a,l,r,c);
    }
   }
   if(moth)box(a*1.65,.08,0,.05,.7,.05,ink);
   tail(a);
   if(s.model==='aqua'){
    const x=a*.61;
    for(const z of [-.48,.6])box(x,-.61,z,.055,.66,.075,ink);
    oval(x,-.62,.02,.19,.19,1.4,paint,n);
    box(x,-.57,0,.32,.05,2.12,white);
    oval(x,-.71,.37,.21,.14,.14,ink,n);
    oval(x,-.71,-.76,.17,.12,.12,ink,n);
    box(a*(span-.04),.12,.02,.055,.28,.42,paint);
   }else{
   box(a*.42,-.71,.42,.055,.65,.055,ink);
   oval(a*.42,-.69,.42,.095,.16,.16,ink,n);
   oval(a*.42,-.69,.42,.1,.077,.077,white,6);
   }
   if(quality!=='low'){
    // Raised canopy sill and fuselage racing stripes.
    face(white,1,[a*.105,.015,-1.57],[a*.246,-.04,.89],[a*.246,.024,.89],[a*.105,.05,-1.57]);
    box(a*.075,.14,-1.53,.018,.36,.044,white);
    if(moth)face(ink,.85,[a*.46,.66,.24],[a*.48,.66,.24],[a*1.64,.16,.25]);
   }
  }
  box(0,-.21,1.1,.48,.44,.2,ruby?paint:ink);
  oval(0,.22,.11,.208,.258,.65,0x427c95,n);
  oval(0,.035,1.24,.18,.18,.21,paint,n);
  }
  // Cap the rear fuselage and rudder. The coloured navigation panels are paint.
  if(!glider){
   face(paint,1,[-.09,-.09,-1.7],[.09,-.09,-1.7],[.09,.11,-1.7],[-.09,.11,-1.7]);
  }
  const blade=(r,k)=>[r*Math.sin(s.spin)+k*Math.cos(s.spin),r*Math.cos(s.spin)-k*Math.sin(s.spin),1.35];
  face(ink,1,blade(-.76,-.045),blade(.76,-.045),blade(.76,.045),blade(-.76,.045));
  for(const a of [-1,1])face(0xffc945,1,blade(a*.63,-.043),blade(a*.74,-.043),blade(a*.74,.043),blade(a*.63,.043));
  transform=(x,y,z)=>[x,y,z];
  return shadowCount;
 }
 // Half-resolution planar reflection: mirrored camera draws the actual scene,
 // not a painted reflection. Offscreen render is used only for detailed China.
 let reflectionTarget;
 // One mesh per checkpoint state, shared by the camera and water reflection.
 let gateBuffer,gateCourse,gateIndex,gateZone,gateCount;
 function drawGates(s){
  const m=s.mission;
  if(!m)return;
  if(gateCourse!==m.gates||gateIndex!==m.index||gateZone!==m.zone){
   const saved=data;
   data=[];
   if(!gateBuffer)gateBuffer=gl.createBuffer();
   for(const [i,{x,y,z,w,h}] of m.gates.entries()){
    const current=i===m.index,past=i<m.index;
    const color=current?0xff5625:past?0x279e86:0x477bd5;
    const trim=current?0xffe343:past?0x83dac6:white;
    const bottom=Math.max(.04,y-h/2),top=y+h/2;
    const r=current?.16:.095,len=current?1.65:1.03;
    for(const a of [-1,1]){
     // Pole and pennant stay outside the scored aperture.
     const X=x+a*(w/2+r/2);
     box(X,0,z,r,bottom,r,ink);
     box(X,bottom,z,r,top-bottom,r,color);
     box(X,top,z,r,len,r,ink);
     const p=(u,v)=>[X+a*(r/2+len*u),top+len*v,z+.15*Math.sin(5*u)];
     for(const [l,b,c] of [[0,.13,trim],[.13,.88,color],[.88,1,trim]]){
      face(c,1,p(l,.08+.36*l),p(b,.08+.36*b),p(b,1-.37*b),p(l,1-.37*l));
     }
     // Corner bars leave the centre open even when several gates line up.
     for(const [Y,d] of [[top,1],[bottom,-1]]){
      const width=Math.min(w*.2,len);
      box(X-a*(width+r)/2,Y+(d<0?-r:0),z,width,r,r,trim);
     }
     if(current){
      // Two inward chevrons read independently of the pole colour.
      for(const b of [0,.46])for(const sign of [-1,1]){
       const v=(u,t)=>[X+a*(u+b+.15),y+sign*t,z];
       face(trim,1,v(0,0),v(.27,0),v(.74,.65),v(.47,.65));
      }
     }
    }
   }
   if(m.zone){
    const {x,z,w,d,water}=m.zone,y=water?.04:.025;
    const color=m.index>=m.gates.length?0xffcf29:0xb1dcff;
    const n=Math.ceil(d/3);
    for(const a of [-1,1]){
     const X=x+a*(w/2-.18),Z=z+a*(d/2-.18);
     rect(x,y,Z,w,.36,color);
     for(let i=0;i<n;i++){
      const t=z-d/2+(i+.5)*d/n;
      rect(X,y,t,.36,d/n*.6,i%2?white:color);
     }
     for(const b of [-1,1]){
      const B=z+b*d/2;
      box(X,0,B,.42,.55,.42,0xff5729);
      box(X,.55,B,.42,.2,.42,white);
     }
    }
   }
   gateCount=upload(gateBuffer,gl.STATIC_DRAW);
   data=saved;gateCourse=m.gates;gateIndex=m.index;gateZone=m.zone;
  }
  gl.uniform1f(layer,4);draw(gateBuffer,gateCount);gl.uniform1f(layer,0);
 }
 function reflection(eye,cam,total,shadow,s){
  const w=Math.min(1024,Math.max(1,Math.round(canvas.width*.5))),h=Math.min(1024,Math.max(1,Math.round(canvas.height*.5)));
  if(!reflectionTarget){
   const texture=gl.createTexture(),depth=gl.createRenderbuffer(),framebuffer=gl.createFramebuffer();
   reflectionTarget={texture,depth,framebuffer,w:0,h:0};
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,texture);
   for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.uniform1i(uniform('reflectionMap'),3);gl.activeTexture(gl.TEXTURE0);
  }
  const t=reflectionTarget;
  gl.bindFramebuffer(gl.FRAMEBUFFER,t.framebuffer);
  if(t.w!==w||t.h!==h){
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,t.texture);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
   gl.bindRenderbuffer(gl.RENDERBUFFER,t.depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t.texture,0);
   gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,t.depth);
   t.w=w;t.h=h;gl.activeTexture(gl.TEXTURE0);
  }
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  if(ok){
   // Avoid texture feedback even though the reflection branch is disabled.
   gl.uniform1i(uniform('reflectionMap'),0);
   gl.viewport(0,0,w,h);gl.clearColor(.44,.77,.94,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   const mirror=v=>[v[0],-v[1],v[2]];
   xyz('eye',mirror(eye));for(const k in cam)xyz(k,mirror(cam[k]));
   gl.uniform1f(uniform('reflecting'),1);gl.uniform1f(layer,0);
   draw(terrain,count-skyEnd,skyEnd);draw(terrain,skyEnd-groundCount,groundCount);
   draw(curtainBuffer,curtainCount);drawGates(s);
   // Same mirrored basis and water clip as the cliffs, excluding the ground shadow.
   gl.uniform1f(layer,3);draw(craft,total-shadow,shadow);
   gl.uniform1f(uniform('reflecting'),0);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.uniform1i(uniform('reflectionMap'),3);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,t.texture);gl.activeTexture(gl.TEXTURE0);
  return ok;
 }
 const wakeBuffer=gl.createBuffer();
 function kelvin(s){
  const log=s.wake;
  if(!log?.length)return;
  // Local translucent ribbons just below the sheet. Opaque banks, the
  // platform and shallow bottom depth-test them away without screen masks.
  function vertex(a,foot,side,shift){
   const age=Math.max(0,s.elapsed-a.at),d=age*a.speed;
   const fade=Math.max(0,1-age/RCGame.wakeLife);
   const spread=side*(.052+d*.447); // main crest at .79 => tan(19.47°)
   data.push(foot.x+a.nx*spread+a.nz*shift,-.003,foot.z+a.nz*spread-a.nx*shift,
    foot.power*fade*fade/(1+.095*d),side,d);
  }
  for(let i=0;i<log.length;i++){
   const b=log[i],a=b.link&&i?log[i-1]:b;
   if(a===b&&log[i+1]?.link)continue;
   if(s.elapsed-b.at>=RCGame.wakeLife)continue;
   for(let j=0;j<b.feet.length;j++){
    const u=a.feet[j],v=b.feet[j];
    if(!u.power&&!v.power)continue;
    const tail=a===b?.09:0;
    vertex(a,u,-1,tail);vertex(a,u,1,tail);vertex(b,v,1,0);
    vertex(a,u,-1,tail);vertex(b,v,1,0);vertex(b,v,-1,0);
   }
  }
  if(data.length){
   const n=upload(wakeBuffer,gl.STREAM_DRAW);
   gl.uniform1f(layer,6);draw(wakeBuffer,n);
  }
 }
 function sprayQuad(tag,a,b,c,d){
  for(const [v,u,w] of [[a,0,0],[b,1,0],[c,1,1],[a,0,0],[c,1,1],[d,0,1]])data.push(...v,tag,u,w);
 }
 function waterfallSpray(s,cam){
  const e=s.cascadeSpray;
  if(!e)return;
  const t=s.elapsed-e.at;
  if(t<0||t>=.86)return;
  const [x,y,z]=e.hit,n=quality==='low'?20:quality==='ultra'?56:36;
  for(let i=0;i<n;i++){
   const a=i*2.4,v=e.size*(.5+(i*13%19)*.14),mist=i%5===0;
   const spread=(t+.045)*v;
   const center=[x+Math.cos(a)*spread+.035*e.dx*t,
    y+((i%9-4)*.65+.35)*e.size*t-5*t*t,z+Math.sin(a)*spread+.035*e.dz*t];
   if(center[1]<=0)continue;
   const size=e.size*(mist?.11+t*.51:.024+.008*(i%6))*(1-.36*t);
   const p=(u,w)=>center.map((c,k)=>c+size*(u*cam.right[k]+w*(mist?1:1.4)*cam.up[k]));
   sprayQuad(6,p(-1,-1),p(1,-1),p(1,1),p(-1,1));
  }
  const count=upload(splashBuffer,gl.STREAM_DRAW);
  gl.uniform1f(uniform('splashFade'),.78*(1-t/.86)**1.5);draw(splashBuffer,count);
 }
 function splash(s,cam){
  const event=s.waterImpact,age=event?s.elapsed-event.at:Infinity;
  if(age<0||age>2.7)return;
  const {x,z,energy}=event,fade=Math.max(0,1-age/2.7);
  const [l,r]=RCGame.water(place).riverBounds(z);
  const radius=Math.min(Math.max(.12,.22+age*(.8+energy*.10)),Math.max(.15,Math.min(x-l,r-x)*.94));
  sprayQuad(5,[x-radius,.023,z-radius],[x+radius,.023,z-radius],[x+radius,.023,z+radius],[x-radius,.023,z+radius]);
  if(age<1.6)for(let i=0;i<(quality==='low'?10:quality==='ultra'?42:26);i++){
   const a=i*2.39996,velocity=.28+(i%7)*.13+energy*.073;
   const y=.035+age*(1.3+(i%6)*.18+energy*.10)-4.5*age*age;
   if(y<0)continue;
   const center=[x+Math.cos(a)*velocity*age,y,z+Math.sin(a)*velocity*age];
   if(!RCGame.water(place).waterAt(center[0],center[2]))continue;
   const size=(.021+energy*.0015)*(.59+.43*Math.cos(i*13))*(1-age*.3),point=(u,v)=>center.map((c,k)=>c+size*(u*cam.right[k]+v*(1.85-age)*cam.up[k]));
   sprayQuad(6,point(-1,-1),point(1,-1),point(1,1),point(-1,1));
  }
  const n=upload(splashBuffer,gl.DYNAMIC_DRAW);gl.uniform1f(uniform('splashFade'),fade);draw(splashBuffer,n);
 }
 function windSock(s){
  const W=RCGame.windsock,w=RCGame.windInfo(s),dir=w.dir,dx=Math.sin(dir),dz=Math.cos(dir);
  // The tapered fabric follows the direction of airflow. In a calm it hangs
  // down; stronger wind extends it and the tip ripples continuously.
  const lift=RCGame.clamp(w.speed/6,0,1),reach=.1+.89*Math.sqrt(lift),drop=Math.sqrt(Math.max(.02,1-reach*reach));
  const n=quality==='low'?8:12,sections=7;
  function center(t){
   const wave=(.015+.025*lift)*t*Math.sin(t*11-s.elapsed*(5+4*lift));
   const forward=.28+W.length*reach*t;
   return [W.x+dx*forward+dz*wave,W.height-.13-W.length*drop*t*(.64+.36*t),W.z+dz*forward-dx*wave];
  }
  function ring(t,i){
   const c=center(t),a=i*2*Math.PI/n,r=.26*(1-.65*t)*(1+.035*Math.sin(t*18-s.elapsed*7)*lift);
   const dy=-drop*(.64+.72*t),k=Math.hypot(reach,dy);
   // Lateral vector and a perpendicular vector in the vertical wind plane.
   return [c[0]+r*(dz*Math.cos(a)-dx*dy/k*Math.sin(a)),c[1]+r*reach/k*Math.sin(a),c[2]+r*(-dx*Math.cos(a)-dz*dy/k*Math.sin(a))];
  }
  for(let j=0;j<sections;j++)for(let i=0;i<n;i++){
   const a=j/sections,b=(j+1)/sections,color=j%2?0xf9eed7:0xf16a23;
   face(color,.92+.08*Math.cos(i*2*Math.PI/n),ring(a,i),ring(a,i+1),ring(b,i+1),ring(b,i));
  }
  const count=upload(sockBuffer,gl.DYNAMIC_DRAW);draw(sockBuffer,count);
 }
 let tracker;
 return function render(s,view='chase',dt=0){
  if(view==='preview'){
   // Dedicated canvas. Draw just the flight mesh, framed by its wingspan.
   quality='high';
   const cam=basis(0,-.58,0),distance=RCGame.models[s.model].span*.83;
   const eye=[s.x,s.y,s.z].map((n,i)=>n-distance*cam.forward[i]);
   gl.viewport(0,0,canvas.width,canvas.height);
   gl.clearColor(.12,.21,.26,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   xyz('eye',eye);for(const k in cam)xyz(k,cam[k]);
   gl.uniform2f(uniform('scale'),1.42*canvas.height/canvas.width,1.42);
   gl.uniform1i(uniform('occlusion'),0);
   const shadow=plane(s,basis(s.heading,0,0)),total=upload(craft,gl.DYNAMIC_DRAW);
   gl.uniform1f(layer,3);draw(craft,total-shadow,shadow);
   return;
  }
  const fpv=view==='fpv';
  const detail=document.getElementById('quality').value,cast=document.getElementById('shadows').checked;
  if(place!==s.place||detail!==quality||cast!==shadows){
   quality=detail;
   if(quality==='high'||quality==='ultra')buildMaterials();
   shadows=cast;place=s.place;bakeShadows();world();count=upload(terrain,gl.STATIC_DRAW);
   data=decals;markCount=upload(markings,gl.STATIC_DRAW);decals=[];
  }
  const axes=basis(s.heading,s.pitch,s.bank);
  if(view!=='chase')follow=null;
  let {cam,eye}=view==='chase'?chase(s,dt,axes):
   {cam:axes,eye:[s.x,s.y+.55*RCGame.scale(s.model),s.z]};
  if(fpv&&(place==='small'||place==='hall')){
   const {x,z,height}=place==='small'?RCGame.smallHall:RCGame.gliderHall;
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
  gl.uniform2f(uniform('scale'),zoom*canvas.height/canvas.width,zoom);
  gl.uniform2f(uniform('sceneSize'),canvas.width,canvas.height);
  // Ground and opaque solids own depth. Water is composited later.
  const shadow=plane(s,axes),total=upload(craft,gl.DYNAMIC_DRAW);
  gl.uniform1f(uniform('urban'),place==='city'?1:0);
  gl.uniform1f(uniform('jade'),RCGame.water(place)?1:0);
  gl.uniform1f(uniform('weather'),RCGame.outdoors(place)?({cloud:1,rain:2,fog:3}[s.weather]||0):0);
  gl.uniform1f(uniform('fogDensity'),s.fogDensity??1);
  gl.uniform1f(uniform('rainDensity'),s.rainDensity??1);
  gl.uniform1f(uniform('ticks'),s.elapsed);
  const storm=s.weather==='rain'&&RCGame.outdoors(place)?s.storm:null;
  // Standalone renders can also advance simulation time. Equal timestamps are inert.
  storm?.update(s.elapsed,RCGame.windInfo(s));
  gl.uniform3f(uniform('lightning'),storm?.x||0,storm?.z||0,storm?.flash||0);
  gl.uniform1f(uniform('indoor'),place==='small'?1:place==='hall'?2.5:0);
  gl.uniform1f(uniform('detail'),quality==='low'?0:quality==='ultra'?3:quality==='high'?2:1);
  gl.uniform1f(uniform('castEnabled'),shadows?1:0);
  gl.uniform1f(uniform('reflectionEnabled'),0);
  const reflect=RCGame.water(place)&&(quality==='high'||quality==='ultra')&&eye[1]>0&&reflection(eye,cam,total,shadow,s);
  gl.uniform1f(uniform('reflectionEnabled'),reflect?1:0);
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clearColor(.44,.77,.94,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  xyz('eye',eye);for(const k in cam)xyz(k,cam[k]);
  gl.uniform1f(layer,1);
  draw(terrain,groundCount);
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);
  draw(markings,markCount);
  gl.uniform1f(layer,2);
  if(shadows){
   const offset=uniform('offset'),opacity=uniform('opacity');
   const width=Math.min(.2,.003+s.y*.009);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   // A contact core with a progressively broader penumbra above the ground.
   if(quality!=='low'){
    const taps=quality==='ultra'?16:8;
    gl.uniform1f(opacity,taps===16?.06:.115);
    for(let i=0;i<taps;i++){
     const angle=taps===16?i*2.4:i*Math.PI/4;
     const radius=taps===16?width*1.32*Math.sqrt((i+.5)/16):width;
     gl.uniform2f(offset,radius*Math.cos(angle),radius*Math.sin(angle));
     draw(craft,shadow);
    }
   }
   gl.uniform2f(offset,0,0);
   gl.uniform1f(opacity,Math.min(1,1.2/(1+s.y*.55)));
   draw(craft,shadow);gl.disable(gl.BLEND);
  }
  gl.uniform1f(layer,0);
  gl.depthMask(true);gl.enable(gl.DEPTH_TEST);
  if((place==='hall'||place==='small')&&view==='los'){
   draw(terrain,observerStart-6,6);
   draw(terrain,count-observerEnd,observerEnd);
  }else draw(terrain,count-skyEnd,skyEnd);
  // Opaque surfaces reject hidden sky fragments before cloud shading.
  if(skyEnd>groundCount)draw(terrain,skyEnd-groundCount,groundCount);
  drawGates(s);
  if(place==='field')windSock(s);
  gl.uniform1f(layer,3);
  if(!fpv)draw(craft,total-shadow,shadow);
  if(RCGame.water(place)){
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   gl.depthMask(false);gl.uniform1f(layer,1);draw(waterBuffer,waterCount);
   kelvin(s);gl.uniform1f(layer,0);draw(curtainBuffer,curtainCount);draw(sprayBuffer,sprayCount);splash(s,cam);waterfallSpray(s,cam);
   gl.depthMask(true);gl.disable(gl.BLEND);
  }
  if(storm){
   const lines=storm.lines(eye,Math.round((quality==='low'?3000:6000)*(s.rainDensity??1)));
   gl.bindBuffer(gl.ARRAY_BUFFER,rainBuffer);
   gl.bufferData(gl.ARRAY_BUFFER,lines,gl.STREAM_DRAW);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   gl.depthMask(false);gl.uniform1f(layer,5);
   draw(rainBuffer,lines.length/6,0,gl.LINES);
   gl.depthMask(true);gl.disable(gl.BLEND);gl.uniform1f(layer,0);
  }
 };
}

// One periodic world volume. Only the outer shell wraps as the camera moves.
// Wind is integrated so changing direction never teleports existing streaks.
function createStorm(now,random=Math.random){
 const drops=Array.from({length:9000},()=>({
  x:random()*24,y:random()*24,z:random()*24,
  speed:6+random()*8,trail:.012+random()*.023,
  phase:random()*6.283,rate:1+random()*2,drag:.58+random()*.4,
  alpha:.16+random()*.27
 }));
 const vertices=new Float32Array(drops.length*12);
 let next=now+7+random()*9,age=Infinity,delay=0;
 const wrap=n=>n-24*Math.floor((n+12)/24);
 return {
  flash:0,rumble:0,x:0,z:0,
  update(time,wind){
   const dt=time-now;
   if(dt<=0)return;
   now=time;
   for(const d of drops){
    const phase=d.phase+time*d.rate;
    d.vx=wind.x*d.drag+Math.sin(phase)*1.25;
    d.vz=wind.z*d.drag+Math.cos(phase*.83)*1.25;
    d.x+=dt*d.vx;d.y-=dt*d.speed;d.z+=dt*d.vz;
   }
   if(time>=next){
    const angle=random()*Math.PI*2;
    this.x=Math.sin(angle);this.z=Math.cos(angle);
    age=time-next;delay=1.4+random()*2.6;
    next=time+19+random()*25;
   }else age+=dt;
   this.flash=age<.85?Math.sin(Math.PI*Math.pow(age/.85,.62))**2:0;
   const t=age-delay;
   this.rumble=t>0&&t<4?Math.min(1,t*7)*Math.exp(-t*1.25)*(.8+.2*Math.sin(t*9)):0;
  },
  lines(eye,count){
   let i=0;
   for(let j=0;j<Math.min(count,drops.length);j++){
    const d=drops[j],x=wrap(d.x-eye[0]),y=wrap(d.y-eye[1]),z=wrap(d.z-eye[2]);
    const r2=x*x+y*y+z*z;
    if(r2>=144||r2<.64||eye[1]+y<0)continue;
    const alpha=d.alpha*Math.min(1,(144-r2)/55,(r2-.64)/4);
    vertices[i++]=eye[0]+x;vertices[i++]=eye[1]+y;vertices[i++]=eye[2]+z;
    vertices[i++]=alpha;vertices[i++]=0;vertices[i++]=0;
    vertices[i++]=eye[0]+x-(d.vx||0)*d.trail;
    vertices[i++]=eye[1]+y+d.speed*d.trail;
    vertices[i++]=eye[2]+z-(d.vz||0)*d.trail;
    vertices[i++]=0;vertices[i++]=0;vertices[i++]=0;
   }
   return vertices.subarray(0,i);
  }
 };
}
