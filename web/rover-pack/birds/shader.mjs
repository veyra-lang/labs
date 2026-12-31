// How a bird moves. Everything here is a function of the time and a few numbers for
// each flock, so a film can run backwards and stop anywhere.
//
//   flight = [when the flock took off, x and z of the rover then, when it began to land]
//   heed   = [x and z of the nearest rover, how much it matters, when a landing was broken off]
//   roost  = [x, z of the middle of the flock, height of its circle, how far it flies off]

import { pecking } from './shape.mjs'

const f = v => {
  const s = String(+(+v).toFixed(5))
  return /[.e]/.test(s) ? s : s + '.'
}
const vec = list => `vec${list.length}(${list.map(f).join()})`

/** Seconds from the decision to land until all birds stand. The script uses it, too. */
export const LANDING = 9.6

/** Where a bird is: on the ground, in the air, and how its body lies there. */
export const course = (kind, flocks) => {
  const { stand, walk, fly, long } = kind
  const peck = pecking(kind)
  return `
#define TAU 6.2831853
const float LONG=${f(long)}, HIGH=${f(stand.high * long)};
uniform float seconds; uniform vec4 flight[${flocks}]; uniform vec4 heed[${flocks}]; uniform vec4 roost[${flocks}];
attribute vec4 place; attribute vec4 look; attribute vec2 lay;
float hash(float v){return fract(sin(v*91.345+4.7)*4375.854);}
float soft(float a,float b,float v){v=clamp((v-a)/(b-a),0.,1.); return v*v*(3.-2.*v);}
float wrap(float a){return mod(a+3.14159265,TAU)-3.14159265;}
mat2 turn(float a){float c=cos(a),s=sin(a); return mat2(c,-s,s,c);}

// ---- on the ground ----
// Time is cut in pieces. In each a bird turns to its next spot, walks there in whole
// steps, and then does something. gFoot: forward, up, turned; for both feet.
struct Ground{vec3 at; float yaw; vec3 left; vec3 right; float nod; float peck; float gaze; float preen; float hop; float ruffle;};
vec2 spot(float k,float reach){
  float a=TAU*hash(k*1.7+look.y*3.1+place.w*9.); return reach*sqrt(hash(k*2.3+place.w*31.+5.))*vec2(sin(a),cos(a));
}
vec3 stepOf(float q,float s){ // a foot at the part q of its stride
  q=fract(q); float u=clamp((q-.6)/.4,0.,1.);
  return vec3(s*(q<.6?.3-q:mix(-.3,.3,u*u*(3.-2.*u))),sin(3.14159*u)*${f(0.055 * long)},0.);
}
Ground ground(float time){
  Ground g;
  float roof=look.w; // it sits on a wall: no walks
  float reach=roof>0.?.0:${f(walk.reach)}, s0=place.w;
  float part=mix(5.,8.5,hash(s0*7.)), n=time/part+s0*17.+40.; float k=floor(n), at=fract(n)*part;
  vec2 a=spot(k,reach), b=spot(k+1.,reach), c=a-spot(k-1.,reach), d=b-a;
  float far=length(d), old=length(c);
  float to=roof>0.?place.w*TAU+1.1*(hash(k+s0*3.)-.5)+(hash(k*3.+s0)>.8?3.1416:0.):atan(d.x,d.y);
  float from=roof>0.?place.w*TAU+1.1*(hash(k-1.+s0*3.)-.5)+(hash(k*3.-3.+s0)>.8?3.1416:0.):atan(c.x,c.y);
  float by=wrap(to-from);
  float steps=max(1.,floor(far/${f(walk.stride)}+.5)), stride=far/steps, was=old/max(1.,floor(old/${f(walk.stride)}+.5));
  // Turn: each foot is put down twice.
  float u=clamp(at/.75,0.,1.); vec4 foot=vec4(u*4.,u*4.-1.,u*4.-2.,u*4.-3.);
  vec4 put=smoothstep(0.,1.,foot), up=sin(3.14159*clamp(foot,0.,1.))*${f(0.04 * long)}*min(1.,abs(by)*3.);
  float yaw=from+by*soft(0.,1.,u);
  float lt=(put.x+put.z)*.5, rt=(put.y+put.w)*.5;
  g.left=vec3(.3*mix(was,stride,lt),up.x+up.z,from+by*lt-yaw);
  g.right=vec3(-.2*mix(was,stride,rt),up.y+up.w,from+by*rt-yaw);
  // Walk.
  float last=steps/${f(walk.pace)}, w=clamp((at-.8)/last,0.,1.);
  float gait=w*steps; g.hop=0.; g.nod=0.;
${
  walk.hops
    ? `
  // Both feet together: the body moves only while they are in the air.
  float hop=fract(gait), air=clamp((hop-.3)/.55,0.,1.);
  gait=floor(gait)+soft(0.,1.,air); g.hop=sin(3.14159*air)*${f(0.2 * long)}*step(.001,w)*step(w,.999);
  g.left.x=g.right.x=.03*LONG; g.left.y+=.0; `
    : `
  if(w>0.&&w<1.){
    g.left=stepOf(gait,stride); g.right=stepOf(gait+.5,stride);
    // The head stays where it is while the body walks on, then it jerks forward.
    float h=gait*2.; h=floor(h)+soft(0.,.42,fract(h))-h;
    g.nod=(h-.04)*stride*.5*${f(walk.bob)}*soft(0.,.1,w)*soft(1.,.9,w);
  }`
}
  vec2 p=a+d*(gait/steps);
  g.at=place.xyz+vec3(p.x,dot(lay,p),p.y); g.yaw=yaw;
  // Then: peck, look around, or put the feathers in order.
  float t=at-.8-last, rest=part-.8-last, what=hash(k*5.1+s0*13.);
  if(roof>0.) what=.52+what*.48;
  float all=soft(0.,.35,t)*soft(0.,.35,rest-t);
  g.peck=0.; g.preen=0.; g.ruffle=0.;
  if(what<.52){ float q=fract(t*1.75); g.peck=all*(.7+.3*soft(.45,.6,q)*soft(.85,.65,q)); }
  else if(what<.78) g.preen=all*(hash(k+s0)<.5?-1.:1.);
  else if(what<.86) g.ruffle=all;
  // The head turns in quick jerks, as the eyes of a bird cannot move.
  float j=time*mix(.9,1.5,hash(s0*3.))+s0*50.; float e=floor(j);
  g.gaze=mix(hash(e+s0*8.)-.5,hash(e+1.+s0*8.)-.5,soft(0.,.13,fract(j)))*mix(1.,2.5,step(.86,what)*all)*(1.-g.peck)*(1.-abs(g.preen));
  return g;
}

// ---- in the air ----
float gOff,gDown,gAbort; vec3 gFrom,gTo; float gToYaw; vec2 gWay;
vec3 circle(float now){
  vec4 r=roost[int(look.x)]; vec4 m=flight[int(look.x)];
  float t=now-m.x; vec2 out_=normalize(r.xy-m.yz+vec2(1e-4,0.));
  float spin=fract(look.x*.5)<.25?1.:-1.;
  float wide=10.+r.w*soft(9.,26.,t);
  float a=atan(out_.x,out_.y)+spin*(.15+${f(fly.speed)}*(t<11.?t/10.:1.1+(t-11.)/(10.+.6*r.w)));
  // A loose group: places in a spiral that slowly change.
  float q=look.y*2.4+.4*sin(t*.31+place.w*20.), l=${f(0.62 + long)}*sqrt(look.y+.6);
  vec2 side=l*vec2(sin(q),cos(q)); a+=side.x/wide; wide+=side.y;
  return vec3(r.x+wide*sin(a),r.z+.7*sin(t*.8+place.w*40.)+.5*sin(q*3.)+.12*r.w*soft(9.,26.,t),r.y+wide*cos(a));
}
vec3 air(float now){
  float t=max(0.,now-gOff);
  vec3 burst=gFrom+vec3(gWay.x,0.,gWay.y)*${f(fly.speed * 0.92)}*(t-.42*(1.-exp(-t/.42)));
  burst.y+=${f(fly.climb)}*(t-.1*(1.-exp(-t/.1)));
  vec3 p=mix(burst,circle(now),soft(1.,4.6,t));
  if(gDown>0.){
    float left=max(0.,gDown-now);
    vec3 glide=gTo-vec3(sin(gToYaw),0.,cos(gToYaw))*5.2*(left-.9*(1.-exp(-left/.9)));
    glide.y+=2.1*left*left/(left+1.1);
    p=mix(p,glide,soft(6.8,2.,left));
    if(gAbort>0.) p=mix(p,circle(now),soft(0.,3.4,now-gAbort));
  }
  return p;
}

// ---- all together ----
struct Pose{vec3 at; float yaw,pitch,roll; float neck,head,gaze,nod; float fold,beat,lag,high,tail; float tuck,reach,crouch; vec3 left,right; float stand; float open; float ruffle;};
Pose pose(){
  Pose o; int me=int(look.x); vec4 m=flight[me], h=heed[me], r=roost[me];
  float now=seconds; bool up=m.x>0.;
  gOff=0.; gDown=0.; gAbort=0.;
  if(up){
    // The nearest ones go first.
    float d=distance(place.xz,m.yz), mid=distance(r.xy,m.yz);
    gOff=m.x+.12+clamp((d-mid+1.7)*.1,0.,.6)+.16*place.w;
    if(m.w>0.) gDown=m.w+6.9+.11*look.y+.6*place.w;
    if(h.w>0.) gAbort=h.w+.35*place.w;
    now=min(now,gOff);
    if(gDown>0.&&seconds>gDown&&!(gAbort>0.&&seconds>gAbort)) now=seconds;
  }
  bool flying=up&&seconds>gOff&&now!=seconds;
  Ground g=ground(now);
  // How much it is afraid of the rover.
  float near=distance(g.at.xz,h.xy), fear=h.z*soft(16.,12.5,near), low=h.z*soft(11.,8.,near);
  float go=up&&!flying&&now<=gOff?soft(gOff-.3,gOff-.04,seconds):0.;
  if(up&&seconds<=gOff) fear=max(fear,.6);
  fear=max(fear,go);
  g.peck*=1.-fear; g.preen*=1.-fear; g.gaze*=1.-.5*fear; g.ruffle*=1.-fear;
  float settle=up&&gDown>0.&&!flying&&seconds>gDown?1.-soft(0.,.5,seconds-gDown):0.;
  low=max(low*.45,max(go,settle*.8));
  float high=HIGH*(1.-.24*low-.13*g.peck+.05*fear*(1.-low));
  o.crouch=low; o.at=g.at+vec3(0.,high+g.hop,0.); o.yaw=g.yaw; o.roll=0.;
  o.pitch=mix(${f(stand.pitch)},${f(peck[0])},g.peck)-.12*low+.1*fear*(1.-low)+.12*abs(g.preen);
  o.neck=mix(${f(stand.neck)},${f(peck[1])},g.peck)+.28*fear-.25*abs(g.preen)-.2*low-.22*g.ruffle;
  o.head=mix(${f(-stand.pitch - stand.neck * 0.98)},${f(peck[2])},g.peck)-.34*fear-.75*abs(g.preen)+.3*low+.2*g.ruffle;
  o.gaze=g.gaze+g.preen*2.5; o.nod=g.nod;
  o.fold=1.-.13*abs(g.preen)-.1*go; o.beat=0.; o.lag=0.; o.high=0.; o.tail=.25*settle+.12*go; o.tuck=0.; o.reach=0.;
  o.left=g.left; o.right=g.right; o.stand=high; o.open=0.; o.ruffle=g.ruffle;
  if(up&&!flying&&seconds>gDown&&gDown>0.) o.fold=min(o.fold,soft(-.05,.42,seconds-gDown));
  if(flying){
    gFrom=o.at-vec3(0.,g.hop,0.); gTo=vec3(0.); gToYaw=0.;
    vec2 away=normalize(place.xz-m.yz+vec2(1e-3)); vec2 axis=normalize(r.xy-m.yz+vec2(1e-3));
    float side=axis.x*away.y-axis.y*away.x; side=side<0.?-1.:1.;
    gWay=turn(-side*mix(.3,1.15,hash(place.w*77.)))*away;
    if(gDown>0.){
      Ground e=ground(gAbort>0.&&gAbort<gDown+.01?gDown:(gAbort>0.?gAbort:gDown));
      gTo=e.at+vec3(0.,HIGH*.9,0.); gToYaw=e.yaw;
    }
    float t=seconds-gOff, left=gDown>0.?max(0.,gDown-seconds):99.;
    if(gAbort>0.&&seconds>gAbort){left=mix(left,99.,soft(0.,.4,seconds-gAbort)); if(gDown<gAbort)t=min(t,seconds-gAbort);}
    const float S=.07;
    vec3 a=air(seconds-S), b=air(seconds), c=air(seconds+S);
    vec3 v=(c-a)/(2.*S), q=(a+c-2.*b)/(S*S);
    o.at=b;
    float ahead=length(v.xz);
    float yaw=ahead>.02?atan(v.x,v.z):g.yaw;
    float first=soft(0.,.32,t), end=soft(.35,0.,left);
    yaw=g.yaw+wrap(yaw-g.yaw)*first; yaw+=wrap(gToYaw-yaw)*end; o.yaw=yaw;
    float start=exp(-t/.55), stop=soft(1.9,.35,left);
    o.pitch=mix(${f(stand.pitch - 0.12)},.62*atan(v.y,ahead+1.2)+.75*start+.82*stop,first);
    o.pitch=mix(o.pitch,${f(stand.pitch)},end*.7);
    float pull=q.x*cos(yaw)-q.z*sin(yaw);
    o.roll=clamp(atan(pull/8.),-1.05,1.05)*first*(1.-end)+.06*sin(seconds*2.3+place.w*30.);
    // Beats: strong and fast at the start and over the landing place, slow between them.
    float work=max(exp(-t/1.5),soft(2.6,1.2,left));
    float sail=${f(fly.sail)}*soft(.35,.75,sin(seconds*.83+place.w*25.))*(1.-work)*soft(2.5,4.,t);
    float beats=${f(fly.later)}*(1.+.06*place.w)*t+${f((fly.first - fly.later) * 1.5)}*(1.-exp(-t/1.5))+(left<90.?${f((fly.first - fly.later) * 1.1)}*exp(-left/1.1):0.);
    o.beat=TAU*beats; o.lag=1.;
    o.high=mix(${f(fly.high * 0.62)},${f(fly.high)},work)*(1.-.93*sail);
    o.open=sail;
    o.fold=1.-soft(-.04,.13,t);
    o.tail=clamp(.95*exp(-t/.9)+stop+.22+.3*abs(o.roll),0.,1.);
    o.neck=mix(o.neck,.12-.05*stop,first); o.head=mix(o.head,-.12-.72*o.pitch,first); o.gaze*=1.-first;
    o.tuck=soft(.12,.5,t)*soft(.7,1.5,left); o.reach=soft(1.5,.5,left)*soft(.0,.25,left+.12);
    o.crouch=0.;
  }
  return o;
}
`
}

/**
 * Bends one corner of the shape. `anatomy` are the joints of shape.mjs. In the pass
 * for the shadow the camera is the sun: there, birds far from every rover are left out.
 */
export const body = (kind, anatomy, shade = false) => {
  const l = kind.long
  const joint = list => vec(list.map(v => v * l))
  const { leg } = kind
  return `
attribute vec3 fold; attribute vec3 foldNormal; attribute vec4 rig; attribute vec4 skin;
varying vec4 vSkin; varying float vFar; varying float vOpen;
const vec3 NECK=${joint(anatomy.neck)}, HEAD=${joint(anatomy.head)}, HIP=${joint(anatomy.hip)}, ARM=${joint(anatomy.shoulder)}, WRIST=${joint(anatomy.wrist)};
const float LEG=${f(leg.long * l)};
// Nose up, then to the side.
void nose(inout vec3 p,float a){float c=cos(a),s=sin(a); p.yz=vec2(c*p.y+s*p.z,c*p.z-s*p.y);}
void heel(inout vec3 p,float a){float c=cos(a),s=sin(a); p.xy=vec2(c*p.x+s*p.y,c*p.y-s*p.x);}
void yawed(inout vec3 p,float a){float c=cos(a),s=sin(a); p.xz=vec2(c*p.x+s*p.z,c*p.z-s*p.x);}
vec3 bird(inout vec3 n){
  vSkin=skin; float side=rig.w; vec3 p=position;
  float away=${shade ? 'distance(place.xz,heed[int(look.x)].xy)*2.' : 'distance(place.xz,cameraPosition.xz)'};
  if(away>80.){vFar=1.; return vec3(0.,-900.,0.);}
  Pose o=pose(); vOpen=rig.x>.5&&rig.x<1.5?1.-o.fold:0.;
  bool hips=rig.x>2.5;
  if(rig.x<.5){
    float w1=rig.y,w2=rig.z;
    p.xy*=1.+.1*o.ruffle*(1.-w2); 
    p-=HEAD; yawed(p,o.gaze*.62*w2); nose(p,o.head*w2); p+=HEAD;
    p-=NECK; yawed(p,o.gaze*.38*w1); nose(p,o.neck*w1); p+=NECK;
    yawed(n,o.gaze*(.62*w2+.38*w1)); nose(n,o.head*w2+o.neck*w1);
    p.yz+=o.nod*w1*vec2(-sin(o.pitch),cos(o.pitch));
  } else if(rig.x<1.5){
    float w=rig.y; p.x*=side; n.x*=side;
    float up=cos(o.beat), rise=-sin(o.beat); // 1 = the wing goes up
    float back=max(0.,rise)*.75*(1.-o.open)*min(1.,o.high*1.4)+.12*(1.-o.open);
    float arm=o.high*(.78*up+.12)+.1*o.open, palm=o.high*.62*cos(o.beat-1.05)-.16*max(0.,rise)*o.high-.07*o.open;
    // The hand: it folds back on the way up, bends at the wrist, and its feathers bend.
    p-=WRIST;
    p.y+=rig.z*rig.z*LONG*(.1*o.high*-rise*1.0+.045);
    float a=back*w; p.xz=vec2(cos(a)*p.x+sin(a)*p.z,cos(a)*p.z-sin(a)*p.x); n.xz=vec2(cos(a)*n.x+sin(a)*n.z,cos(a)*n.z-sin(a)*n.x);
    float twist=(-.42*max(0.,-rise)+.3*max(0.,rise))*w*o.high+.05; nose(p,twist); nose(n,twist);
    a=palm*w; p.xy=vec2(cos(a)*p.x-sin(a)*p.y,cos(a)*p.y+sin(a)*p.x); n.xy=vec2(cos(a)*n.x-sin(a)*n.y,cos(a)*n.y+sin(a)*n.x);
    p+=WRIST;
    // The arm.
    p-=ARM; a=-.35*back; p.xz=vec2(cos(a)*p.x-sin(a)*p.z,cos(a)*p.z+sin(a)*p.x);
    a=arm; p.xy=vec2(cos(a)*p.x-sin(a)*p.y,cos(a)*p.y+sin(a)*p.x); n.xy=vec2(cos(a)*n.x-sin(a)*n.y,cos(a)*n.y+sin(a)*n.x);
    p+=ARM; p.x*=side; n.x*=side;
    vec3 shut=fold; shut.x+=side*.012*LONG*o.crouch;
    p=mix(p,shut,o.fold); n=normalize(mix(n,foldNormal,o.fold)+1e-4);
  } else if(!hips){
    p=mix(fold,p,o.tail); n=normalize(mix(foldNormal,n,o.tail));
    float dip=.22*o.tail*(1.-o.fold)-.1*o.crouch; p.z+=.2*LONG; nose(p,dip); nose(n,dip); p.z-=.2*LONG;
  }
  if(!hips){
    heel(p,o.roll); nose(p,o.pitch); heel(n,o.roll); nose(n,o.pitch);
  } else {
    // Hip and foot are known; the joint between them goes back as far as the leg is too long.
    vec3 step_=side>0.?o.left:o.right;
    vec3 hip=vec3(HIP.x*side,HIP.y,HIP.z); 
    // On the ground the foot stays on its spot, whatever the body does above it.
    vec3 foot=vec3(HIP.x*side*1.05,step_.y-o.stand,step_.x);
    vec3 hang=vec3(HIP.x*side,-LEG*.95+HIP.y,-.02*LONG); vec3 tucked=vec3(HIP.x*side*.7,HIP.y-.045*LONG,HIP.z-.2*LONG);
    vec3 grab=vec3(HIP.x*side*1.2,HIP.y-LEG*.9,.34*LEG);
    heel(hip,o.roll); nose(hip,o.pitch); heel(tucked,o.roll); nose(tucked,o.pitch); heel(hang,o.roll); nose(hang,o.pitch*.5);
    float air=1.-soft(.9,1.,o.fold);
    foot=mix(foot,mix(mix(hang,tucked,o.tuck),grab,o.reach),air*o.lag);
    vec3 d=foot-hip; float far=length(d); vec3 dir=d/max(far,1e-4);
    float bend=.5*sqrt(max(0.,LEG*LEG-far*far))+.02*LONG;
    vec3 aft=normalize(vec3(0.,0.,-1.)-dir*dot(vec3(0.,0.,-1.),dir)+vec3(0.,1e-4,0.));
    vec3 ankle=hip+d*.46+aft*bend*mix(1.,.6,o.tuck);
    if(rig.x>2.5&&rig.y<2.5){
      bool low=rig.y>1.; float l=low?rig.y-1.:rig.y; vec3 from=low?ankle:hip, to=low?foot:ankle;
      vec3 axis=normalize(to-from), across=vec3(1.,0.,0.), third=normalize(cross(across,-axis));
      p=mix(from,to,l)+position.x*across+position.z*third;
      n=normalize(n.x*across-n.y*axis+n.z*third);
    } else {
      float curl=air*o.lag*mix(.9,-.3,o.reach)*(.6+.8*o.tuck);
      p.y-=rig.z*rig.z*.05*LONG*curl;
      nose(p,-curl); nose(n,-curl); yawed(p,step_.z); yawed(n,step_.z); p+=foot;
    }
  }
  yawed(p,o.yaw); yawed(n,o.yaw);
  float small_=look.z*(1.-soft(60.,80.,away)); vFar=soft(9.,24.,away);
  return o.at+p*small_;
}`
}

/** Soft shadows under the birds and the feathers they lose. `sun` points to the sun. */
export const cards = (kind, sun, deep) => `
attribute vec2 part; varying vec2 vAt; varying vec2 vKind; varying vec3 vCloth; uniform vec3 plume;
vec3 card(inout vec3 n){
  vAt=uv*2.-1.; vKind=vec2(part.x,0.); vCloth=plume; n=vec3(0.,1.,0.);
  vec2 q=position.xy; vec4 m=flight[int(look.x)];
  if(distance(place.xz,cameraPosition.xz)>60.) return vec3(0.,-900.,0.);
  if(part.x<.5){
    // The shadow slides away from the bird while it climbs, and gets wide and weak.
    Pose o=pose(); vCloth=vec3(0.);
    float up=max(0.,o.at.y-place.y-dot(lay,o.at.xz-place.xz)-HIGH*.9), wide=1.+.5*up, open=1.-o.fold;
    vec2 at=o.at.xz-${vec([sun[0], sun[2]])}*min(up,6.)*${f(1 / Math.max(0.35, sun[1]))};
    q*=vec2(mix(.52,1.15,open),mix(1.02,.95,open))*LONG*1.25*wide; q.y-=.04*LONG;
    float c=cos(o.yaw), s=sin(o.yaw); vec2 r=vec2(c*q.x+s*q.y,c*q.y-s*q.x);
    vKind.y=${f(deep)}/(1.+1.6*up)*(1.-soft(3.,6.,up)); if(vKind.y<.004) return vec3(0.,-900.,0.);
    at+=r; return vec3(at.x,place.y+dot(lay,at-place.xz)+.012,at.y);
  }
  // A feather: it leaves with the bird, then rocks down to the ground.
  float t=seconds-m.x-.25-.5*place.w;
  if(m.x<=0.||t<0.||t>11.) return vec3(0.,-900.,0.);
  float a=TAU*hash(part.y*3.7+place.w), s=hash(part.y*7.1+place.w*3.), swing=t*(2.1+s)+a;
  vec3 at=place.xyz; at.xz+=vec2(sin(a),cos(a))*(.25+1.1*s)*(1.-exp(-t*1.5));
  float high=HIGH*1.2+(.7+.9*s)*(1.-exp(-t*2.4))-(.3+.1*s)*t+.05*abs(cos(swing));
  float still=soft(.05,.0,high); high=max(high,0.); 
  at.xz+=vec2(sin(a*3.),cos(a*3.))*.2*sin(swing)*(1.-still);
  vec3 p=vec3(q.x*.3,0.,q.y)*${f(0.055 + 0.075 * kind.long)}*(.75+.6*s); p.y=.12*abs(p.z);
  float roll=(1.-still)*.9*cos(swing); float c=cos(roll),e=sin(roll);
  p.yz=vec2(c*p.y+e*p.z,c*p.z-e*p.y); n.yz=vec2(c,-e); c=cos(a+t*.5*(1.-still)); e=sin(a+t*.5*(1.-still)); p.xz=vec2(c*p.x+e*p.z,c*p.z-e*p.x);
  vKind.y=soft(11.,8.5,t);
  at.y+=dot(lay,at.xz-place.xz)+high+.02; return at+p;
}`

/** Birds far above: they sail in wide circles. `ring` = [x, height, z, radius], `air` = [speed, beats, sail]. */
export const above = `
uniform float seconds; uniform vec4 ring; uniform vec3 wind; attribute vec4 look; attribute vec4 rig; varying vec3 vCloth;
vec3 soar(inout vec3 n){
  vCloth=vec3(1.); float s0=look.x, t=seconds*wind.x*(.9+.2*look.y);
  float wide=ring.w*(.7+.6*look.z)+5.*sin(seconds*.11+s0*9.), a=t/ring.w+look.w;
  vec3 at=ring.xyz+vec3(sin(a)*wide,6.*(look.y-.5)+1.6*sin(seconds*.21+s0*30.),cos(a)*wide);
  at.xz+=ring.w*.35*vec2(sin(seconds*.05),cos(seconds*.037));
  vec3 p=position; float out_=rig.y;
  float go=smoothstep(wind.z-.25,wind.z+.25,sin(seconds*(.5+.3*look.y)+s0*40.));
  float beat=(.09+.02*sin(seconds+s0*9.))+go*.6*cos(6.2832*seconds*wind.y+s0*50.);
  p.y+=abs(p.x)*beat*(.6+.6*out_); n.xz*=1.;
  float r=.42+.12*sin(seconds*.7+s0*20.), c=cos(r), s=sin(r); p.xy=vec2(c*p.x+s*p.y,c*p.y-s*p.x); n.xy=vec2(c*n.x+s*n.y,c*n.y-s*n.x);
  float yaw=a+1.5708; c=cos(yaw); s=sin(yaw); p.xz=vec2(c*p.x+s*p.z,c*p.z-s*p.x); n.xz=vec2(c*n.x+s*n.z,c*n.z-s*n.x);
  return at+p;
}`
