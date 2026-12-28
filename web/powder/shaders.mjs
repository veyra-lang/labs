// Every primitive, camera basis, material code and light boundary arrives
// in the Veyra draw list. These shaders shade and project the vertices.
const shared = `
precision highp float;
uniform vec4 u[6];
vec3 eye(){return u[0].xyz;}
mat3 basis(){return mat3(u[0].w,u[1].xy,u[1].zw,u[2].x,u[2].yzw);}
vec3 sun(){return normalize(u[4].xyz);}
float evening(){return smoothstep(.44,1.,u[3].w);}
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
`
export const skyVertex =
  shared +
  `
attribute vec2 corner;
varying vec3 vRay;
void main(){
 vRay=basis()*vec3(corner/u[3].xy,1.);
 gl_Position=vec4(corner,1.,1.);
}
`
export const skyPixel =
  shared +
  `
varying vec3 vRay;
void main(){
 vec3 ray=normalize(vRay);
 float luminance=1.-evening();
 float lift=smoothstep(-.05,.41,ray.y);
 vec3 horizon=mix(vec3(.85,.46,.54),vec3(1.,.806,.607),luminance);
 vec3 upper=mix(vec3(.18,.21,.42),vec3(.36,.58,.82),luminance);
 vec3 sky=mix(horizon,upper,lift);
 float rim=smoothstep(-.04,.096,ray.y)*(1.-smoothstep(.096,.29,ray.y));
 sky=mix(sky,vec3(1.,.58,.48),rim*.53);
 float glow=length(ray-sun());
 float haze=(1.-smoothstep(.03,.57,glow));
 sky+=vec3(.20,.126,.055)*haze;
 vec2 p=vec2(atan(ray.x,ray.z)*3.3,ray.y*43.);
 float n=.63*noise(p)+.25*noise(p*2.16)+.12*noise(p*4.4);
 sky=mix(sky,vec3(1.,.8,.65),.37*smoothstep(.61,.74,n)*smoothstep(.09,.19,ray.y));
 sky+=vec3(.16,.11,.08)*exp(-17.*glow);
 sky=mix(sky,vec3(1.,.986,.796),1.-smoothstep(.043,.045,glow));
 gl_FragColor=vec4(sky,1.);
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
void main(){
 float layer=detail.y;
 vec3 p=layer==6.?position:position-eye();
 vec3 q=p*basis();
 float packedValue=detail.x;
 vTint=vec3(floor(packedValue/65536.),mod(floor(packedValue/256.),256.),mod(packedValue,256.))/255.;
 vPos=position;
 vState=vec4(layer,q.z,clamp((position.x-detail.z-u[3].z)*.32+.5,0.,1.),length(p));
 gl_Position=vec4(q.xy*u[3].xy,q.z*1.000071-.16,q.z);
}
`
export const pixel =
  shared +
  `
varying vec3 vPos;
varying vec3 vTint;
varying vec4 vState;
void main(){
 vec3 norm=normalize(cross(dFdx(vPos),dFdy(vPos)));
 float layer=floor(vState.x+.5);
 float dusk=evening();
 if(layer==6.){
  float fog=(1.-smoothstep(-.32,.06,vPos.y/length(vPos)))*.46;
  vec3 colour=mix(vTint,vec3(.88,.68,.71),fog);
  gl_FragColor=vec4(mix(colour,colour*vec3(.58,.58,.76),dusk),1.);
  return;
 }
 float depth=vState.y;
 float lit=vState.z;
 vec3 light=normalize(vec3(.36,.43,1.0));
 float dir=dot(norm,light);
 float high=abs(norm.y);
 vec3 base=vTint;
 if(layer==1.){
  if(norm.y<0.)norm=-norm;
  float hill=clamp(dot(norm,light),0.,1.);
  vec3 warm=vec3(.964,.906,.851)+vec3(.064,.112,.156)*hill;
  vec3 cool=vec3(.607,.711,.871)+vec3(.124,.127,.106)*hill;
  base=mix(cool,warm,lit);
  float motes=grain(floor(vPos.xz*36.));
  float swale=noise(vPos.xz*vec2(.55,.14));
  base+=(swale-.5)*vec3(.056,.05,.05);
  base+=.024*(motes-.5)*(1.-smoothstep(8.,38.,depth));
  base+=vec3(.13,.135,.12)*smoothstep(.964,.994,motes)*lit*(1.-smoothstep(5.,26.,depth));
 }else if(layer==4.){
  base=mix(vec3(.478,.589,.764),vTint,lit);
 }else if(layer==5.||layer==12.){
  base*=.98+.11*lit;
 }else if(layer==7.){
  base*=mix(vec3(.716,.798,.93),vec3(1.),lit);
 }else if(layer==8.){
  base=vec3(.03,.54,.69);
 }else if(layer==9.){
  if(mod(gl_FragCoord.x+gl_FragCoord.y,3.)<.85)discard;
  base=mix(vec3(.016,.23,.39),vec3(.28,.99,1.),dot(vTint,vec3(.32,.44,.24)));
 }else if(layer==10.||layer==14.){
  base*=.91+dir*.15+high*.075;
  base+=vec3(.07,.024,.016)*smoothstep(.35,1.,dir);
 }else if(layer==13.){
  base=mix(base,vec3(1.),.26+high*.19);
 }else{
  float beam=clamp(.65+.38*dir+.12*high,.42,1.16);
  if(layer==3.)beam=.855+dir*.23+.042*high;
  base*=beam*mix(vec3(.76,.843,1.02),vec3(1.05,1.,.977),lit);
  base+=vec3(.14,.052,.025)*lit*smoothstep(.12,.85,dir);
  if((layer==2.||layer==3.)&&depth<5.4&&vState.w<5.5)discard;
 }
 float cool=layer==10.||layer==12.? .18:.48;
 base=mix(base,base*vec3(.53,.61,.90),cool*dusk);
 float mist=1.-exp(-.009*max(depth-12.,0.));
 float glow=max(.0,dot(normalize(vPos-eye()),sun()));
 vec3 haze=mix(vec3(.785,.737,.809),vec3(1.,.83,.715),pow(glow,16.));
 haze*=mix(vec3(1.),vec3(.63,.59,.78),dusk);
 base=mix(base,haze,mist*.91);
 base=mix(base,vec3(.57,.581,.73)*mix(vec3(1.),vec3(.52,.56,.67),dusk),smoothstep(108.,204.,depth));
 gl_FragColor=vec4(base,1.);
}
`
