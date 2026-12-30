// Materials and light are tied to the same mountain basis as the recording.
const shared = `
precision highp float;
uniform vec4 u[9];
vec3 eye(){return u[0].xyz;}
mat3 basis(){return mat3(u[0].w,u[1].xy,u[1].zw,u[2].x,u[2].yzw);}
vec3 unit(vec3 v){return v*inversesqrt(max(dot(v,v),.000000001));}
vec3 sun(){return unit(u[4].xyz);}
float portrait(){return smoothstep(1.,1.4,u[3].x/u[3].y);}
float overlook(){return step(.5,u[8].w)*(.164+.036*portrait());}
float rangeId(){return u[4].w;}
float night(){return max(smoothstep(.35,1.,u[3].w)*.79,step(3.5,rangeId()));}
float grain(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 a=floor(p);
 vec2 f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(grain(a),grain(a+vec2(1,0)),f.x),mix(grain(a+vec2(0,1)),grain(a+1.),f.x),f.y);
}
vec3 unpackTint(float v){
 return vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.;
}
float level(vec3 p){return p.y+u[7].x*p.z;}
vec2 bed(vec3 p){return p.xz-u[7].zw*level(p);}
vec2 groundUV(vec3 p){if(u[8].w>.5)return (bed(p)-bed(u[5].xyz))*vec2(.029,.031)+vec2(.39,.272);return bed(p)*vec2(.01,u[7].y)+vec2(.5,86.*u[7].y);}
vec2 boardUV(vec3 p){return (bed(p)-bed(u[5].xyz))*vec2(.105,.064)+vec2(.5,.706);}
float lid(vec3 p){return clamp(.235+.021*level(p),.012,.986);}
vec3 mistColour(){
 float a=rangeId();
 vec3 colour=a<.5?vec3(1.,.697,.542):
             a<1.5?vec3(.685,.89,.965):
             a<2.5?vec3(1.,.805,.52):
             a<3.5?vec3(1.,.615,.57):vec3(.215,.409,.613);
 return mix(colour,vec3(.234,.363,.603),night()*.88);
}
vec3 shadeColour(){
 float a=rangeId();
 vec3 colour=a<.5?vec3(.493,.631,.837):
             a<1.5?vec3(.322,.585,.754):
             a<2.5?vec3(.529,.577,.77):
             a<3.5?vec3(.492,.464,.716):vec3(.203,.364,.595);
 return mix(colour,vec3(.249,.371,.574),night()*.88);
}
vec3 keyColour(){
 float a=rangeId();
 vec3 colour=a<.5?vec3(1.,.856,.693):
             a<1.5?vec3(.94,.987,1.):
             a<2.5?vec3(1.,.827,.549):
             a<3.5?vec3(1.,.731,.642):vec3(.63,.891,1.);
 return mix(colour,vec3(.695,.87,1.),night());
}
`

export const depthVertex =
  shared +
  `
attribute vec3 position;
attribute vec3 detail;
uniform float movingLight;
varying vec3 leaf;
void main(){
 float layer=detail.y;
 leaf=vec3(unpackTint(detail.x).xy,layer==29.||layer==30.?1.:0.);
 bool actor=layer==10.||layer==14.||(layer>=40.&&layer!=43.);
 bool solid=layer==29.||layer==30.||layer==0.||layer==2.||layer==3.||layer==5.||layer==12.||(layer>=16.&&layer<=25.);
 bool casting=movingLight>.5?actor:solid;
 vec2 uv=movingLight>.5?boardUV(position):groundUV(position);
 gl_Position=casting?vec4(uv*2.-1.,1.-2.*lid(position),1.):vec4(2.,2.,2.,1.);
}
`
export const depthPixel = `
precision highp float;
varying vec3 leaf;
uniform sampler2D needles;
void main(){
 if(leaf.z>.5&&texture2D(needles,leaf.xy).a<.45)discard;
 gl_FragColor=vec4(1.-gl_FragCoord.z,1.,1.,1.);
}
`

export const skyVertex =
  shared +
  `
attribute vec2 corner;
varying vec3 vRay;
void main(){
 vRay=basis()*vec3((corner-u[6].xy)/u[3].xy,1.);
 vRay.y+=overlook()*vRay.z;
 gl_Position=vec4(corner,1.,1.);
}
`

export const skyPixel =
  shared +
  `
varying vec3 vRay;
void main(){
 vec3 ray=unit(vRay);
 float a=rangeId(), dusk=night();
 float h=max(0.,ray.y);
 float glow=length(ray-sun());
 float angle=atan(ray.x,ray.z);
 float skyFold=1.-exp(-h*5.16);
 vec3 top=a<.5?vec3(.238,.308,.693):
          a<1.5?vec3(.044,.358,.671):
          a<2.5?vec3(.218,.395,.681):
          a<3.5?vec3(.248,.183,.471):vec3(.034,.079,.226);
 top=mix(top,vec3(.03,.07,.224),dusk);
 vec3 colour=mix(mistColour(),top,skyFold);
 colour+=vec3(.071,.032,.011)*exp(-9.*abs(ray.y-.167))*(1.-dusk);
 colour+=vec3(.146,.058,.094)*(1.-dusk)*exp(-abs(h-.112)*14.);
 vec2 p=vec2(angle*3.1,h*25.+1.8*ray.x);
 p.x+=.005*u[5].w;
 float n=.66*noise(p)+.256*noise(p*2.35)+.084*noise(p*5.67);
 float clouds=smoothstep(.475,.798,n)*smoothstep(.049,.184,h);
 vec3 cloud=mix(mistColour(),keyColour(),.59+.4*n);
 colour=mix(colour,cloud,clouds*(1.-dusk)*.779);
 if(a>3.5||dusk>.45){
  vec2 spot=vec2(angle*192.,ray.y*165.);
  float star=smoothstep(.975,.998,grain(floor(spot)))*(1.-smoothstep(.015,.245,length(fract(spot)-.5)));
  colour+=vec3(.97,.984,1.)*star*smoothstep(.08,.26,h)*dusk;
  float t=u[5].w*.074;
  float wav=sin(angle*4.43-t)*.076+.037*sin(angle*11.83+t*1.72);
  float h0=h-.232-wav;
  float wave=noise(vec2(angle*32.,t))*.56+.24*noise(vec2(angle*119.,t))+.46;
  colour+=vec3(.017,.628,.495)*wave*exp(-abs(h0)*14.)*smoothstep(-.044,.02,h0)*dusk;
  colour+=vec3(.244,.167,.554)*wave*exp(-abs(h0-.139)*14.)*dusk;
  colour+=vec3(.047,.285,.23)*wave*exp(-abs(h0+.042)*64.)*dusk;
 }
 float aureole=exp(-glow*4.4);
 colour+=mix(vec3(.264,.164,.081),vec3(.188,.237,.317),dusk)*aureole;
 colour+=keyColour()*.398*exp(-glow*18.);
 float disc=mix(.023,.017,dusk);
 colour=mix(colour,mix(vec3(1.,.999,.884),vec3(.881,.962,1.),dusk),1.-smoothstep(disc-.0014,disc+.0014,glow));
 gl_FragColor=vec4(colour,1.);
}
`
export const vertex =
  shared +
  `
attribute vec3 position;
attribute vec3 detail;
varying vec3 vPos;
varying vec3 vTint;
varying vec4 vState;
varying vec3 vSmooth;
varying vec2 vFiber;
void main(){
 float layer=floor(detail.y);
 float detailUV=floor(fract(detail.y)*262144.+.5);
 vFiber=vec2(floor(detailUV/256.),mod(detailUV,256.))/255.;
 bool rounded=detail.z < -4095.5;
 vec3 world=position;
 if(layer==6.)world.y-=overlook()*position.z;
 if(layer==28.){
  float t=u[5].w*.185 + floor(position.z*.06)*.071;
  float travel=detail.z*sin(t+.38)*.893;
  world.xy+=vec2(travel*22.,1.722*travel*travel);
 }
 if(layer==22.){
  world.z+=.083*sin(u[5].w*3.1+position.x*2.7+.3*position.y);
 }
 if(layer==27.){
  float t=u[5].w*.39+position.z*.071;
  vec2 pivot=vec2(floor(detail.z/2048.)/64.-60.,mod(detail.z,2048.)/32.-8.-u[7].x*position.z);
  world.xy=pivot+mat2(cos(t),sin(t),-sin(t),cos(t))*(position.xy-pivot);
 }
 vec3 p=layer==6.?world:world-eye();
 vec3 q=p*basis();
 vTint=unpackTint(detail.x);
 vPos=world;
 vSmooth=rounded?unpackTint(-detail.z-4096.)*2.-1.:vec3(0.);
 float lit=rounded?u[6].z:layer==27.||layer==28.?1.:clamp((position.x-detail.z-u[3].z)*.32+.5,0.,1.);
 vState=vec4(layer,q.z,lit,length(p));
 gl_Position=vec4(q.xy*u[3].xy+u[6].xy*q.z,q.z*1.000071-.16,q.z);
}
`
export const pixel =
  shared +
  `
varying vec3 vPos;
varying vec3 vTint;
varying vec4 vState;
varying vec3 vSmooth;
varying vec2 vFiber;
uniform sampler2D icePattern;
uniform sampler2D hills;
uniform sampler2D needles;
uniform sampler2D board;
uniform vec2 penumbra;
uniform vec4 lamps[16];
uniform float lampCount;
vec3 normalOf(vec3 point){
 vec3 n=dot(vSmooth,vSmooth)>.2?unit(vSmooth):unit(cross(dFdx(point),dFdy(point)));
 return dot(n,eye()-vPos)<0.?-n:n;
}
float shadowTap(vec2 uv,float ground){
 vec2 stamp=texture2D(hills,uv).rg;
 return stamp.g*smoothstep(.0022,.014,stamp.r/max(.001,stamp.g)-ground);
}
float shade(vec3 p){
 vec2 uv=groundUV(p);
 if(min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))<.003)return 0.;
 float base=lid(p);
 vec2 a=penumbra*vec2(.51,.21);
 vec2 b=penumbra*vec2(-.21,.51);
 return .25*(shadowTap(uv-a,base)+shadowTap(uv+a,base)+shadowTap(uv-b,base)+shadowTap(uv+b,base));
}
float riderShade(vec3 p){
 vec2 uv=boardUV(p);
 if(min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))<.011)return 0.;
 vec2 a=vec2(.0024,.0008),b=vec2(-a.y,a.x);
 return .25*(texture2D(board,uv-a).g+texture2D(board,uv+a).g+texture2D(board,uv-b).g+texture2D(board,uv+b).g);
}
vec3 skiSuit(vec3 dye,vec3 normal,vec3 view,float layer,float lit){
 vec3 light=sun();
 float up=normal.y*.5+.5;
 float keyLight=clamp(dot(normal,unit(vec3(-.78,.553,-.01)))*.5+.5,0.,1.);
 float edgeLight=clamp(dot(normal,unit(vec3(-.739,.323,.87))),0.,1.);
 float blueLight=clamp(dot(normal,unit(vec3(.81,.321,.38))),0.,1.);
 float facing=clamp(dot(normal,view),0.,1.);
 float edge=1.-facing;
 float rim=edge*edge;
 float soft=clamp(dot(normal,light)*.53+.47,0.,1.);
 vec3 sky=mix(vec3(.717,.733,.813),vec3(.959,.99,1.),up);
 float warm=(.469+.531*lit)*soft;
 vec3 tint=dye*(sky*(.655+.241*up)+warm*vec3(.434,.236,.123));
 float bounce=.64+.36*max(0.,dot(normal,unit(vec3(-.2,-.4,-1.))));
 tint+=bounce*vec3(.064,.037,.032)*(1.-up)*(.7+.3*lit);
 tint+=dye*(1.-soft)*vec3(.071,.058,.063);
 tint+=dye*keyLight*vec3(.233,.108,.042);
 tint+=vec3(.194,.247,.432)*blueLight*blueLight*.694;
 vec3 rimLight=vec3(1.,.617,.219)*edgeLight*(.233+rim*.747);
 tint+=rimLight*.645;
 float torso=vPos.y-u[5].y;
 tint+=vec3(.141,.063,.029)*pow(keyLight,2.4)*(.674+.121*up);
 float seamShadow=exp(-19.*abs(torso-.783))*.187+exp(-23.*abs(torso-1.128))*.133;
 tint*=1.-seamShadow*smoothstep(.15,.83,up);
 float spec=max(0.,dot(normal,unit(view+light)));
 vec3 r=reflect(-view,normal);
 if(layer==42.){
   bool golden=dye.r>dye.b;
   bool silver=!golden&&dye.g>.7;
   vec3 tint1=golden?vec3(.984,.379,.019):silver?vec3(.338,.709,.902):vec3(.583,.204,.904);
   vec3 tint2=golden?vec3(1.,.861,.195):silver?vec3(.852,.987,1.):vec3(.979,.561,1.);
   float azimuth=.831*r.x+.089*r.z;
   float peaks=1.-abs(2.*fract(.081+azimuth*4.86)-1.);
   float crags=.166*peaks+.091*noise(vec2(azimuth*19.,3.))+.201*noise(vec2(azimuth*3.1,1.))-.093;
   float peak=smoothstep(crags-.016,crags+.016,r.y);
   float band=1.-smoothstep(.048,.924,abs(r.y));
   vec3 glass=mix(vec3(.043,.039,.096),mix(tint1,tint2,.128+.64*exp(-abs(r.y)*6.)),band);
   glass*=.274+.759*peak;
   glass+=.309*tint2*exp(-48.*abs(crags-r.y));
   float grove=fract(azimuth*9.)-.5;
   float fir=.127+grain(vec2(floor(azimuth*9.),8.))*.185;
   float width=clamp(fir-.174-r.y,0.,.42)*.712;
   width*=.904+.117*sin(r.y*71.);
   float firMask=(1.-smoothstep(width-.027,width+.038,abs(grove)))*smoothstep(.039,.081,width);
   glass*=1.-.641*firMask;
   glass*=.376+.635*smoothstep(-.48,.013,r.y);
   float highlight=1.-smoothstep(.042,.25,abs(r.x+.46-.554*r.y));
   glass+=tint2*.392*highlight*smoothstep(.0,.47,r.y);
   return glass+rim*.147+pow(clamp(spec,0.,1.),112.);
 }
 if(layer==51.){
   vec3 pupil=mix(dye,vec3(.119,.086,.14),.115+.28*up);
   return pupil+rim*.171+.119*pow(up,3.)+pow(max(0.,dot(normal,unit(vec3(-.263,.693,-.514)))),146.);
 }
 if(layer==49.||layer==50.){
   vec2 lines=vFiber;
   float phase=lines.x*434.+.531*sin(lines.y*17.);
   float comb=noise(vec2(phase*1.391,lines.y*8.27));
   float fine=noise(vec2(phase+2.42*comb,lines.y*29.17));
   float hair=.51*comb+.49*fine;
   if(layer==49.){
     float bright=smoothstep(.467,.905,dot(dye,vec3(.28,.568,.152)));
    tint*=mix(.754+.427*hair,.963+.062*hair,bright);
    tint*=1.-bright*.118;
     float fringe=pow(max(0.,edge),2.29)*(.647+.54*hair)*(1.-.638*bright);
     vec3 copper=mix(vec3(.989,.417,.128),vec3(1.,.851,.538),.481+.419*up);
     vec3 fur=tint+copper*fringe*(.347+.423*soft)+.068*pow(spec,11.);
     fur+=rimLight*.418*(.79+.32*hair);
     return fur-max(vec3(0.),fur-.868)*.725;
   }
   vec2 quilting=lines*vec2(12.,5.);
   vec2 seam=abs(fract(quilting)-.5);
   float thread=smoothstep(.001,.117,min(seam.x,seam.y));
   tint*=.851+.156*thread+.045*hair;
   tint+=.031*pow(max(0.,1.-abs(seam.y-.096)),27.);
 }
 if(layer==41.||layer==47.){
   vec3 metal=layer==41.?vec3(.938,.557,.231):vec3(.662,.804,.93);
   float band=smoothstep(.22,.37,abs(r.y-.28));
   return mix(metal,dye,.55)*(.561+.421*band)+vec3(.781,.667,.49)*pow(spec,21.)+.108*rim;
 }
 if(layer==48.)return dye*1.17+.049;
 if(layer==45.)return tint*.923+.137*rim+.205*pow(spec,17.);
 if(layer==14.){
   vec3 deck=dye*mix(vec3(.713,.842,.953),vec3(.932,.964,.999),soft);
   deck*=.808+.147*up;
   deck+=.043*rim+.102*pow(clamp(spec,0.,1.),37.);
   return deck;
 }
 if(layer==46.){
   vec3 shell=tint+.081*rim+.68*pow(spec,53.)+rimLight*.431;
   return shell-max(vec3(0.),shell-.851)*.693;
 }
 if(layer==40.||layer==44.){
  float fibre=grain(floor((vPos.xy+vPos.z*.54)*205.));
  tint+=vec3(.046,.037,.024)*(fibre-.5);
 }
 vec3 trim=mix(vec3(.655,.82,1.),keyColour(),soft);
 vec3 coat=tint+trim*(.387+.29*warm)*rim*(layer==44.?.71:.399)+.054*pow(spec,14.);
 return coat-max(vec3(0.),coat-.871)*.698;
}
vec3 slope(vec3 n,vec3 view,float lit,float depth,float layer){
 float dusk=night();
 float cover=shade(vPos);
 float castAlpha=riderShade(vPos);
 float cream=smoothstep(.097,.887,lit);
 float key=clamp(dot(n,sun()),.0,1.);
 vec3 shadeTone=shadeColour();
 vec3 snowLight=mix(vec3(.824,.806,.88),keyColour(),.311)+.099*key;
 vec3 base=mix(shadeTone*.99+.079*key,snowLight,cream);
 base=mix(base,shadeTone*vec3(.813,.844,.91)+.081*key,.82*cover);
 base=mix(base,base*vec3(.568,.664,.834),dusk*(.81-.48*cover));
 float reflectance=1.-max(0.,dot(n,view));
 float detail=1.-smoothstep(20.,85.,depth);
 if(depth<85.){
   vec2 lines=vPos.xz;
   float broad=noise(lines*vec2(.224,.083));
   float folds=noise(lines*vec2(1.78,.74)+2.495*broad);
   vec4 grit=texture2D(icePattern,lines*.107);
   vec4 dust=texture2D(icePattern,lines*.492);
   float wind=(.039+detail*.066)*(folds-.5)+.086*(broad-.5);
   float sweep=sin(237.*lines.x+2.318*sin(lines.y*.64)+.62*folds)*.006;
   float chips=grit.r*.581+dust.r*.419;
   float bend=vPos.x-2.774*sin(vPos.z*.107+.107*u[6].w)-1.887*cos(vPos.z*.044);
   float path=min(abs(bend-1.382),abs(bend+2.318+.351*sin(vPos.z*.317)));
   float groove=1.-smoothstep(.023,.059,abs(path-.119+grit.r*.033));
   float ridge=1.-smoothstep(.038,.081,abs(path-.192+grit.g*.062));
   float old=(ridge*.071-.105*groove)*(1.-smoothstep(8.,39.,depth));
   base+=old;
   float banks=grit.b*.38+grit.a*.62;
   float linesFine=texture2D(icePattern,lines*vec2(.851,.036)+.006*broad).r;
   float freeze=(linesFine-.5)*.091;
   base+=detail*(wind+freeze+sweep+(.216*chips+.118*banks-.167));
   float shine=reflectance*(1.-cover)*cream;
   base+=detail*shine*vec3(.082,.043,.018);
   float speck=pow(max(0.,dust.g),7.)*(1.-smoothstep(4.,15.,depth));
   base+=speck*mix(vec3(.317,.375,.511),vec3(1.,.861,.595),shine);
   vec2 foot=vPos.xz-u[5].xz;
   vec2 ahead=vec2(sin(u[8].z),cos(u[8].z));
   vec2 under=vec2(dot(foot,ahead),dot(foot,vec2(ahead.y,-ahead.x)));
   vec2 pad=vec2(max(.0,abs(under.x)-.623),under.y);
   float contact=exp(-dot(pad*vec2(3.902,4.632),pad*vec2(3.902,4.632)));
   base*=1.-.521*contact*(1.-smoothstep(.0,.48,u[8].y));
 }
 if(layer==15.){
  float lane=vTint.b*15.9375;
  float fade=smoothstep(.036,.951,vTint.r);
  float frost=noise(vPos.xz*vec2(1.14,.34));
  vec3 path=mix(vec3(.638,.492,.514),vec3(.957,.771,.592),lit);
  path=mix(path,base,.412+.237*frost);
  if(vTint.g>.5){
   vec2 at=vPos.xz;
   vec4 etch=texture2D(icePattern,at*vec2(.066,.009));
   float wobble=noise(at*.351)-.5;
   vec3 normal=unit(n+vec3((etch.r-.5)*.032,0.,.033*wobble));
   vec3 ray=reflect(-view,normal);
   float fres=pow(max(0.,1.-abs(dot(view,normal))),1.714);
   float peak=.14*noise(ray.xz*13.9)-.024;
   vec3 glazed=mix(vec3(.041,.183,.394),vec3(.249,.592,.792),smoothstep(.0,.68,ray.y));
   glazed=mix(glazed,mix(mistColour(),vec3(.109,.277,.532),smoothstep(.053,.619,ray.y)),smoothstep(peak-.023,peak+.013,ray.y));
   float streak=noise(vec2(lane*13.55+etch.b*.683,at.y*.067));
   float thin=abs(noise(at*vec2(.47,.19)+.42*frost)-.495);
   float frostline=(1.-smoothstep(.003,.019,thin))*(1.-smoothstep(6.,43.,depth));
   vec3 core=mix(vec3(.129,.371,.574),vec3(.235,.625,.837),lit);
   path=mix(core,glazed,.178+.389*fres);
   path+=vec3(.137,.209,.246)*fres;
   float t0=abs(sin(vPos.x*.86+vPos.z*.18+.54*frost));
   path+=vec3(.179,.38,.412)*exp(-17.*t0)*fres;

   float beam=pow(max(0.,dot(ray,sun())),4.36)*smoothstep(-.364,.217,ray.y);
   path+=vec3(.69,.339,.155)*beam*(.273+.87*streak);
   path+=.139*frostline+.147*(streak-.5)+.082*(frost-.5)+.105*(etch.r-.5);
   path+=vec3(.161,.477,.591)*pow(streak,4.)*max(.2,reflectance);
  }
  float stripe=1.-smoothstep(.065,.18,abs(lane-11.45));
  path=mix(path,vTint.g>.5?vec3(.96,1.,1.):vec3(.95,.44,.17),stripe*.87);
  base=mix(base,path*(1.-.229*cover-.208*dusk),fade);
 }
 return mix(base,mix(base*.548,shadeTone*.718,.616),castAlpha*.918);
}
// Coloured pools under lanterns and mailboxes. Nothing to do by day.
vec3 lampLight(vec3 base,vec3 n){
 vec3 sum=vec3(0.);
 for(int i=0;i<8;i++){
  if(float(i)>=lampCount)break;
  vec4 at=lamps[i*2];
  vec3 to=at.xyz-vPos;
  float far=dot(to,to);
  if(far>190.)continue;
  float facing=clamp(dot(n,to*inversesqrt(max(far,.0001)))*.62+.38,0.,1.);
  sum+=lamps[i*2+1].rgb*at.w*facing*(1./(1.+.21*far)-.0244);
 }
 return base+sum*(base*1.35+.11);
}
void main(){
 float layer=floor(vState.x+.5);
 vec3 ray=unit(vPos-eye());
 vec3 n=normalOf(vPos);
 float depth=vState.y;
 float lit=vState.z;
 float dusk=night();
 float glow=max(.0,dot(ray,sun()));
 vec3 base=vTint;
 float up=clamp(n.y,.0,1.);
 float dir=dot(n,sun());
 if(layer==6.){
   vec3 p=unit(vPos);
   float nearPeak=vTint.g;
   float crest=vTint.r;
   float elev=p.y;
   float bearing=atan(p.x,p.z);
   // Two scales of gullies cut diagonally down the snow line. The sun
   // catches the west-facing lip of each spur. Keep the pattern on the
   // slope so it stays still during camera motion and replay.
   vec2 ridge=vec2(13.5*bearing+elev*7.7,elev*16.8);
   float folds=noise(ridge+.41*nearPeak);
   float ridges=noise(ridge*2.7+folds*1.356);
   float fine=noise(ridge*9.41+ridges*1.157);
   float wave=.35*folds+.44*ridges+.21*fine;
   vec2 fall=vec2(bearing-.41*elev+.029*folds+.005*ridges+.131*nearPeak,elev);
   vec4 rockFace=texture2D(icePattern,fall*vec2(.441,.136));
   vec4 shale=texture2D(icePattern,vec2(bearing+.423*elev,elev)*vec2(1.37,.766));
   float vein=abs(rockFace.r+.101*shale.b-.55);
   float chute=1.-smoothstep(.067,.277,vein);
   float slope=.46*wave+.332*rockFace.g+.208*shale.r;
   float peak=smoothstep(.71,.95,crest);
   float sunFace=smoothstep(.492,.74,vTint.b+.476*(wave-.5)+.233*(rockFace.b-.5));
   float flank=smoothstep(.468,.611,rockFace.r+.32*(shale.b-.5));
   float cap=smoothstep(.663,.78,crest*.658+.087*up+.25*slope+.103*chute+.064*(shale.g-.5));
   float streak=smoothstep(.492,.61,slope*.59+chute*.244+.112*up+.133*shale.b);
   float blanket=clamp(.092+.765*cap+.319*streak,.0,1.);
   vec3 quartz=mix(vec3(.167,.185,.326),vec3(.513,.541,.727),.62*slope+.38*flank);
   vec3 snow=mix(vec3(.521,.621,.811),vec3(.902,.897,.991),.54*slope+.152*up+.219*flank);
   vec3 warm=mix(vec3(.856,.448,.353),vec3(1.,.823,.659),blanket);
   vec3 alpine=mix(quartz,snow,blanket);
   alpine=mix(alpine,warm,peak*sunFace*(.423+.445*flank+.09*chute));
   alpine+=vec3(.098,.043,.017)*peak*sunFace;
   float treeMass=smoothstep(.43,.64,nearPeak);
   float branch=texture2D(icePattern,vec2(bearing*1.672,elev*.893)+.00167*folds).g;
   float small=noise(vec2(bearing*53.72,elev*43.54)+folds*.34);
   vec3 mountainFir=mix(vec3(.038,.082,.153),vec3(.221,.281,.46),branch*.471+.454*small+.172*wave);
   mountainFir=mix(mountainFir,vec3(.56,.67,.835),smoothstep(.551,.796,.413*wave+.277*branch+.283*small));
   vec2 village=vec2(bearing*413.,elev*416.);
   float windowLight=smoothstep(.925,.994,grain(floor(village*.471)))*(1.-smoothstep(.017,.264,length(fract(village*.471)-.5)));
   mountainFir+=vec3(.943,.516,.166)*windowLight*(.669+.77*dusk)*smoothstep(.419,.538,folds);
   alpine=mix(alpine,mountainFir,treeMass);
   if(rangeId()==1.)alpine=mix(alpine,alpine*vec3(.557,.849,1.132),.531);
   alpine=mix(alpine,alpine*vec3(.451,.573,.827),dusk*.722);
   float vapour=noise(vec2(7.43*bearing+.016*u[5].w,elev*24.));
   float valley=1.-smoothstep(.264,.78,crest+.172*vapour);
   float haze=clamp(.153+.19*(1.-nearPeak)+.385*valley,.0,.773);
   vec3 fog=mix(shadeColour(),mistColour(),.234+.589*pow(glow,11.));
   base=mix(alpine,fog,haze);
   base+=keyColour()*.228*pow(glow,43.);
   gl_FragColor=vec4(base,1.);
   return;
 }
 if(layer==1.||layer==15.){
  base=slope(n,-ray,lit,depth,layer);
 }else if(layer==20.||layer==24.){
  float split=noise(vPos.xz*vec2(2.3,.51)+vPos.y*.47);
  float etch=1.-smoothstep(.007,.03,abs(split-.41));
  float glint=pow(max(0.,dot(n,unit(sun()-ray))),24.);
  float fres=1.-abs(dot(n,ray));
  base=mix(vTint*vec3(.417,.718,.84),vec3(.741,.973,1.),split*.241+.317*up+.241*(dir+.34));
  base+=.121*etch+.19*fres*fres+.61*glint;
  base*=1.-.249*dusk;
 }else if(layer==22.){
  float seam=.033*cos(16.*vPos.y+sin(vPos.x*1.721));
  float weave=.013*grain(floor(vPos.xy*128.));
  base=vTint*(1.053+.066*dir+seam+weave)+vec3(.039,.017,.007);
 }else if(layer==27.||layer==28.){
  base=vTint*(.957+.113*dir+.156*up);
  if(layer==28.&&vTint.b>vTint.r+.227){
   base=mix(base,vec3(.395,.73,.886),.22+.204*noise(vPos.xz*.78+vPos.y*.98));
  }
 }else if(layer==16.||layer==19.||layer==21.){
  float axis=abs(n.x)>.52?vPos.z:vPos.x;
  vec2 wood=vec2(axis,.81*vPos.y+vPos.z*.19);
  float boards=layer==19.?vPos.z*2.:vPos.y*3.4;
  float seam=1.-smoothstep(.028,.12,abs(fract(boards)-.5));
  float curl=noise(wood*vec2(2.74,5.))*.54-.27;
  float veins=noise(wood*vec2(2.879,41.)+.213*curl);
  veins+=.121*sin(wood.y*98.+curl*16.);
  float stain=layer==21.?noise(wood*1.6)+.25*noise(wood*6.86):veins;
  float varnish=clamp(.832+.264*dir+.13*up+.247*(stain-.52)-.151*seam,.351,1.31);
  if(layer==19.&&vTint.r>.84){
   varnish=.896+dir*.193+up*.224+stain*.08;
   base+=vec3(.078,.039,.008);
  }
  base*=varnish*mix(vec3(.74,.82,1.),vec3(1.09,.973,.925),lit);
  base+=.072*(1.+dot(n,ray))*keyColour();
  base*=mix(vec3(1.),vec3(.509,.544,.824),dusk);
 }else if(layer==18.||layer==25.){
  float flicker=.024*sin(u[5].w*3.+floor(vPos.z*1.7));
  base=mix(vTint,vec3(1.,.954,.677),.044+.144*noise(vPos.xz)+flicker);
  base+=vec3(.201,.165,.062)*vTint;
 }else if(layer==23.){
  base=vTint*(.85+.22*up+.247*dir)+vec3(1.,.774,.427)*pow(max(0.,dot(n,unit(sun()-ray))),12.);
 }else if(layer==29.||layer==30.){
  vec4 tree=texture2D(needles,vTint.xy);
  if(tree.a<.43||(depth<2.8&&vState.w<3.6))discard;
  float catchLight=smoothstep(-.4,.953,dir);
  vec3 bough=layer==29.?vec3(.039,.201,.233):vec3(.653,.25,.053);
  vec3 frost=layer==29.?mix(shadeColour(),vec3(.982,.986,1.),.437+.521*catchLight):vec3(1.,.68,.176);
  float sweep=tree.b*lit*.837;
  bough*=.866+.395*lit+.35*up;
  frost=mix(frost,keyColour(),sweep);
  base=mix(bough,frost,tree.r)*(.682+.406*vTint.b)*(.46+.674*tree.g);
  base*=mix(vec3(.876,.937,1.035),vec3(1.042,1.,.918),lit);
  base=mix(base,base*vec3(.326,.473,.721),dusk*.722);
  float rimSnow=(.139+.734*pow(glow,9.))*smoothstep(.647,.982,tree.r);
  base+=rimSnow*tree.b*mix(vec3(1.,.538,.236),vec3(.376,.502,.832),dusk);
  base*=.98+.051*noise(vPos.xz*4.74+vPos.y*.314);
 }else if(layer==4.){
  discard;
 }else if(layer==43.){
  base=vTint;
 }else if(layer==5.||layer==12.||layer==26.){
  base*=.98+.11*lit;
 }else if(layer==7.){
  float lip=abs(vTint.r-.5);
  float flute=smoothstep(.02,.104,abs(lip-.341));
  vec3 ice=slope(abs(n.y)>.01?n*sign(n.y):vec3(0.,1.,0.),-ray,lit,depth,1.);
  float grain=texture2D(icePattern,vPos.xz*.288).b-.5;
  float carve=(.151+.062*vTint.g)*flute;
  ice*=.797+carve+grain*.259;
  ice+=vec3(.127,.119,.084)*smoothstep(.343,.411,lip);
  base=ice;
  base=mix(base,shadeColour()*.712,riderShade(vPos)*.844);
 }else if(layer==8.){
  base=vec3(.03,.54,.69);
 }else if(layer==9.){
  if(mod(gl_FragCoord.x+gl_FragCoord.y,3.)<.85)discard;
  base=mix(vec3(.016,.23,.39),vec3(.28,.99,1.),dot(vTint,vec3(.32,.44,.24)));
 }else if(layer==33.){
  float wood=noise(vPos.xz*vec2(.72,14.18));
  float seam=1.-smoothstep(.043,.144,abs(fract(vPos.z*2.15)-.5));
  base=mix(vec3(.614,.396,.281),vec3(.959,.773,.486),wood)-.105*seam;
  base*=1.-.281*shade(vPos)-.271*riderShade(vPos);
  float pile=1.-smoothstep(1.43,1.52,length((vPos.xz-u[5].xz)*vec2(.779,1.4)));
  vec3 carpet=mix(vec3(.631,.533,.614),vec3(.924,.765,.568),.47*wood+.221*grain(vPos.xz));
  vec4 weave=texture2D(icePattern,vPos.xz*.529);
  float r=length((vPos.xz-u[5].xz)*vec2(.779,1.4));
  float border=1.-smoothstep(.006,.026,abs(r-1.42));
  carpet=mix(carpet,vec3(.957,.691,.456),border);
  base=mix(base,carpet*(1.-.237*riderShade(vPos)),pile);
  base+=.08*(weave.r-.5);
  base+=vec3(.087,.043,.027)*smoothstep(.0,.917,1.-weave.g);
  float reflection=1.-smoothstep(.3,1.24,abs(vPos.x-u[5].x+1.073+.25*vPos.z));
  base+=vec3(.137,.079,.089)*reflection*.732;
 }else if(layer==10.||layer==14.||layer>=40.){
  base=skiSuit(vTint,n,-ray,layer,max(lit,min(1.,u[8].w)));
  // A cool sky fill on night rides. Keep the warm lodge light for fittings.
  float skyLight=dusk*(1.-step(.5,u[8].w));
  base=mix(base,base*vec3(.764,.874,1.076)+vec3(.018,.029,.079)*up,skyLight);
 }else if(layer==13.){
  base=mix(mix(shadeColour(),vTint,.52),vec3(1.),.52+up*.19);
 }else{
  float beam=clamp(.65+.38*dir+.12*up,.42,1.16);
  if(layer==3.){
    float velvet=noise(vPos.xz*1.286+vPos.y*.31);
    beam=.873+dir*.247+.124*up+.079*(velvet-.5);
    base=mix(base,shadeColour(),.42*(1.-up));
  }
  if(layer==2.)beam=.952+.327*dir+.116*up;
  base*=beam*mix(vec3(.76,.843,1.02),vec3(1.05,1.,.977),lit);
  base+=vec3(.143,.079,.036)*lit*smoothstep(.07,.82,dir);
  base=mix(base,base*vec3(.432,.587,.883),dusk*.803);
  if((layer==2.||layer==3.)&&depth<3.1&&vState.w<3.5)discard;
 }
 if(u[8].w>2.5&&depth<13.){
   vec3 pos=vPos-u[5].xyz;
   float glow=1./(1.+2.71*dot(pos-vec3(1.81,2.22,1.82),pos-vec3(1.81,2.22,1.82)));
   base+=vec3(.694,.372,.099)*glow;
   float reflectance=1./(1.+.416*dot(pos-vec3(-2.51,1.39,2.28),pos-vec3(-2.51,1.39,2.28)));
   base+=vec3(.179,.138,.26)*reflectance;
 }
 // No lamp stands farther than 74 metres, and its pool ends after 14.
 if(lampCount>.5&&depth<90.&&layer!=18.&&layer!=25.)base=lampLight(base,n);
 float horizon=smoothstep(42.,205.,depth);
 float distanceFog=1.-exp(-.009*max(depth-10.,0.));
 vec3 haze=mix(shadeColour(),mistColour(),.245+.522*pow(glow,11.));
 base=mix(base,haze,clamp(distanceFog*.736+horizon*.48,0.,1.));
 if(layer!=18.&&layer!=25.)base-=.529*max(vec3(0.),base-.917);
 gl_FragColor=vec4(base,1.);
}
`

export const mistVertex =
  shared +
  `
attribute vec3 position;
attribute vec3 detail;
varying vec2 vUV;
varying vec3 vColour;
varying vec2 vMist;
void main(){
 float kind=floor(detail.y*.25);
 float index=mod(detail.y,4.);
 vec2 uv=index==0.?vec2(-1.,-1.):index==1.?vec2(3.,-1.):vec2(-1.,3.);
 vec3 p=position-eye();
 vec3 q=p*basis();
 float size=detail.z;
 if(kind==3.)size*=.81;
 float stretch=kind==1.?1.+u[8].x*.024:1.;
 q.z-=kind==0.?.109:.019;
 vec2 screen=q.xy+size*uv*vec2(1.,stretch);
 gl_Position=q.z<.261?vec4(2.,2.,2.,1.):vec4(screen*u[3].xy+u[6].xy*q.z,q.z*1.000071-.16,q.z);
 if(kind==3.){
   float spin=detail.z*103.;
   uv=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*uv;
 }
 vUV=uv;
 vColour=unpackTint(detail.x);
 vMist=vec2(kind,q.z);
}
`
export const mistPixel =
  shared +
  `
varying vec2 vUV;
varying vec3 vColour;
varying vec2 vMist;
void main(){
 float r=dot(vUV,vUV);
 if(r>1.)discard;
 float kind=floor(vMist.x+.5);
 float depth=vMist.y;
 float centre=1.-r;
 float soft=centre*centre;
 float mass=0.;
 vec3 colour=vColour;
 if(kind==0.){
   float glow=soft*.16+pow(centre,7.)*.28+pow(centre,24.)*.201;
   gl_FragColor=vec4(colour*glow*(.747+.631*night()),glow*.23);
   return;
 }
 if(kind==1.)mass=soft*.72;
 if(kind==2.){
   float flake=noise(vUV*8.116)*.273+noise(vUV*19.73)*.21;
   mass=soft*(.037+flake*.296);
   colour=mix(shadeColour(),vColour,.64);
 }
 // Fine powder and sharp crystals share the same ballistic paths.
 if(kind==3.){
   vec2 flake=vUV;
   flake.x+=.237*flake.y;
   float chip=dot(flake,flake);
   float shard=1.-smoothstep(.038,.283,chip);
   vec2 fan=vec2(abs(flake.x)-.493,flake.y-.401*sign(flake.x)-.138);
   float fragments=1.-smoothstep(.002,.047,dot(fan,fan));
   mass=clamp(.879*shard+.669*fragments+.115*soft,.0,1.);
   colour+=.079*shard;
 }
 if(kind==4.){
   float w=noise(vUV*4.19)*.22;
   mass=soft*(.079+w);
   colour=mix(vColour,mistColour(),.192);
 }
 if(kind==5.){
   vec2 bars=abs(vUV);
   float star=1.-smoothstep(.012,.153,min(bars.x,bars.y));
   mass=centre*(star*.75+smoothstep(.71,.99,centre));
   colour+=.08;
 }
 // A tumbling cloud of snow, shaded as a ball and torn at the rim.
 if(kind==6.){
   vec2 at=vUV*1.35+vColour.xy*41.;
   // The rim is empty, and far clouds need only the large folds.
   if(centre<.02){gl_FragColor=vec4(0.);return;}
   bool close=depth<34.;
   float large=noise(at);
   float folds=close?large*.62+noise(at*2.3+vColour.z*9.)*.38:large*.8+.1;
   vec3 bulge=vec3(vUV*.86+vec2(folds-.5,(close?noise(at.yx*1.7):1.-large)-.5)*.9,sqrt(centre)+.22);
   float top=clamp(dot(unit(bulge),vec3(-.33,.86,.39))*.58+.46,0.,1.);
   vec3 deep=mix(shadeColour()*.86,vec3(.3,.42,.66),night()*.8);
   vec3 crest=mix(vec3(.97,.985,1.),keyColour(),.35)*mix(1.,.93,night());
   colour=mix(deep,crest,clamp(top*top*1.1+(folds-.5)*.42,0.,1.));
   colour=mix(colour,mistColour(),clamp(depth*.0042,0.,.55));
   mass=smoothstep(0.,.62,centre-.46*(1.-folds)*r)*.93*smoothstep(1.6,5.,depth);
   gl_FragColor=vec4(colour*mass,mass);
   return;
 }
 mass*=smoothstep(.6,1.58,depth);
 gl_FragColor=vec4(colour*mass,mass);
}
`
