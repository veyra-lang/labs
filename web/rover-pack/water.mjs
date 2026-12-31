// Water that stands in the road: fords, tides, holes under a jump.
//
// It is clear at the edge and gets darker and greener with depth. It mirrors the
// rovers and the trees, and every rover makes rings, a wake and a line of foam
// around its wheels.
import { hubAhead } from './treads.mjs'

/** Most rovers that move the water at the same time. */
const BOATS = 6

export const VERTEX = `
attribute float deep;
attribute float tide;
uniform float rise;
varying float vDeep;
varying vec3 vSite;
#include <fog_pars_vertex>
void main(){
  vDeep=deep+tide*rise;
  vSite=position+vec3(0.,tide*rise,0.);
  vec4 mvPosition=viewMatrix*vec4(vSite,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`

export const FRAGMENT = quality => `
varying float vDeep;
varying vec3 vSite;
uniform sampler2D swell;
uniform sampler2D reflection;
uniform mat4 projectionToPool;
uniform float mirror;
uniform float seconds;
uniform vec3 lightSky;
uniform vec3 solar;
uniform vec3 flare;
uniform vec3 body;   // what one sees in deep water
uniform vec3 shore;  // what stands around it, for places without a mirror
uniform vec4 boats[${BOATS}]; // place, direction, speed
uniform float draught[${BOATS}]; // height of the hubs above the water, or 9
#include <common>
#include <fog_pars_fragment>
void main(){
  if(vDeep<-.004) discard;
  vec3 eye=cameraPosition-vSite;
  float far=length(eye);
  eye/=far;
  vec2 p=vSite.xz;
  // Two layers of small waves that cross each other, and a slow swell under them.
  vec2 a=texture2D(swell,p*.31+seconds*vec2(.031,.012)).gb-.5;
  vec2 b=texture2D(swell,p.yx*.83-seconds*vec2(.027,.049)).rg-.5;
  vec2 c=texture2D(swell,p*2.1+seconds*vec2(-.06,.043)).gr-.5;
  float near=1.-smoothstep(5.,22.,far);
  vec2 slope=(a*.16+b*.15+c*.13*near)*smoothstep(0.,.1,vDeep);
  float foam=0.;
  for(int i=0;i<${BOATS};i++){
    if(draught[i]>.4) continue;
    vec2 d=p-boats[i].xy;
    float away=dot(d,d);
    if(away>12.) continue;
    float cs=cos(boats[i].z),sn=sin(boats[i].z);
    vec2 q=vec2(d.x*cs+d.y*sn,d.y*cs-d.x*sn); // right, back
    vec2 box=max(abs(q)-vec2(.20,.33),0.);
    float out1=length(box);
    float run=boats[i].w;
    // Rings go out from the rover, a wake stays behind it.
    float amp=(.07+.05*min(3.,run))*exp(-out1*2.3)*smoothstep(0.,.07,out1);
    float wave=sin(out1*46.-seconds*(7.+run*2.));
    vec2 to=normalize(box*sign(q)+vec2(1e-5));
    float tail=smoothstep(.1,.5,q.y)*exp(-max(0.,q.y-.3)*.8);
    float arm=abs(abs(q.x)-.16-q.y*.34);
    float v=tail*exp(-arm*arm*90.)*min(1.,run*.45);
    vec2 turn=to*wave*amp+vec2(sign(q.x),.35)*v*.38;
    slope+=vec2(turn.x*cs-turn.y*sn,turn.x*sn+turn.y*cs);
    // A thin line of foam where a wheel or the body goes through the surface.
    float hub=draught[i];
    float cut=sqrt(max(0.,.0081-hub*hub));
    float row=clamp(floor(q.y/${hubAhead(null, 0).toFixed(3)}+.5),-1.,1.)*${hubAhead(null, 0).toFixed(3)};
    vec2 w=max(abs(vec2(abs(q.x)-.235,q.y-row))-vec2(.036,cut),0.);
    float line=length(w)+(b.x+c.x)*.035;
    if(cut>0.) foam=max(foam,(1.-smoothstep(.006,.030+.018*min(1.5,run),line))*.8);
    vec2 h=max(abs(q)-vec2(.215,.35),0.);
    if(hub<-.055) foam=max(foam,(1.-smoothstep(.004,.034,length(h)+(b.y+c.y)*.04))*.8);
    foam=max(foam,v*smoothstep(.02,.2,b.x+c.y+.10*run)*.55);
  }
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  // Light is lost on its way down and back up. At a low view the way is longer.
  float down=sqrt(1.-(1.-eye.y*eye.y)*.56);
  float path=max(0.,vDeep)*(1.+1./down);
  float clear=exp(-path*3.1);
  float sun=max(0.,solar.y);
  vec3 light=lightSky*.75+flare*sun*.55;
  vec3 colour=body*light*(1.-clear);
${
  quality
    ? `
  // Bright nets of sunlight on the ground of shallow water.
  float net=1.-abs(a.x+b.y)*5.5;
  colour+=flare*light*pow(max(0.,net),5.)*clear*(1.-clear)*.16*near;`
    : ''
}
  vec3 back=reflect(-eye,n);
  back.y=abs(back.y);
  vec3 seen=mix(shore*light,lightSky*(.72+.3*back.y),smoothstep(.10,.55,back.y+(b.x+a.y)*.25));
  if(mirror>.5){
    vec4 at=projectionToPool*vec4(vSite,1.);
    vec2 uv=at.xy/at.w*.5+.5+slope*vec2(.30,.42);
    float edge=smoothstep(0.,.07,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)))*step(0.,at.w);
    seen=mix(seen,texture2D(reflection,uv).rgb,edge);
  }
  float rim=.022+.978*pow(1.-clamp(dot(eye,n),0.,1.),5.);
  rim=min(.82,rim*1.25);
  float glint=pow(max(0.,dot(reflect(-eye,n),solar)),420.);
  // The bank: a thin wet line of foam that breathes.
  float brim=vDeep+.012*(b.x+c.y)+.006*sin(seconds*1.4+a.x*14.);
  foam=max(foam,(1.-smoothstep(.004,.017,brim))*smoothstep(-.10,.16,c.x+b.y)*.62);
  float cover=1.-clear*(1.-rim);
  colour=colour*(1.-rim)+seen*rim+flare*glint*2.2;
  vec3 white=vec3(.80,.86,.86)*light;
  float top=smoothstep(-.004,.006,vDeep);
  colour=mix(colour,white,foam);
  cover=mix(cover,1.,foam)*top;
  gl_FragColor=vec4(colour*top,cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #if defined(USE_FOG) && defined(FOG_EXP2)
    float fogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*gl_FragColor.a,fogFactor);
  #endif
}
`

/** Deep water and its surroundings by theme and island, linear colours. */
const LOOKS = {
  wood: [
    [0.045, 0.085, 0.045],
    [0.05, 0.075, 0.028],
  ],
  beach: [
    [0.03, 0.21, 0.2],
    [0.32, 0.27, 0.19],
  ],
  frost: [
    [0.02, 0.09, 0.13],
    [0.42, 0.47, 0.54],
  ],
  town: [
    [0.02, 0.075, 0.075],
    [0.1, 0.1, 0.1],
  ],
}
export function lookOf(track) {
  const { theme, region } = track
  if (region === 3) return LOOKS.frost
  if (region === 1 || theme === 'beach') return LOOKS.beach
  if (region === 2 || region === 0) return LOOKS.wood
  return LOOKS.town
}

/** The material. `n` is the stage. */
export function water(T, n) {
  const { track, roadUniforms, style, maps, clock, quality } = n
  const [body, shore] = lookOf(track)
  const fallback = value => ({ value })
  return new T.Shader({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: true,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(quality),
    uniforms: {
      seconds: clock,
      rise: { value: 0 },
      swell: { value: maps.noise },
      reflection: roadUniforms.reflection ?? fallback(null),
      projectionToPool: roadUniforms.projectionToPool,
      mirror: roadUniforms.mirror,
      lightSky: roadUniforms.lightSky,
      solar: roadUniforms.solar,
      flare: {
        value: new T.Color(style.sunColor).multiplyScalar(style.late ? 0.4 : 1),
      },
      body: { value: new T.V3(...body) },
      shore: { value: new T.V3(...shore) },
      boats: { value: Array.from({ length: BOATS }, () => new T.V4(0, 0, 0, 0)) },
      draught: { value: Array.from({ length: BOATS }, () => 9) },
      fogColor: { value: new T.Color(0) },
      fogDensity: { value: 0 },
    },
  })
}

/** Height of the water at a place along the road, or nothing. */
export function levelAt(track, s, rise = 0) {
  for (const p of track.pools ?? []) {
    if (p.deep) continue
    const q = (((s - p.s) % track.length) + track.length) % track.length
    if (q < p.length) return p.y + (p.rise ? rise - p.level : 0)
  }
}

/** Tell the water where the rovers are. */
export function float({ track, water: material, nearest }, cars) {
  const { boats, draught, rise } = material.uniforms
  for (let i = 0; i < BOATS; i++) {
    const c = cars[i]
    const y = c ? levelAt(track, c.s ?? nearest(c.x, c.z).sample.s, rise.value) : undefined
    draught.value[i] = y === undefined ? 9 : c.y + (c.wheels?.[0]?.radius ?? 0.09) - y
    if (y !== undefined) boats.value[i].set(c.x, c.z, c.yaw, Math.abs(c.speed || 0))
  }
}
