// Weather on what one drives on and past: water, snow and sand on the road, and
// wet or white walls, roofs and grass. The road reads the same map of hollows
// and lanes as forecast.mjs, so a dark patch on the screen is a wet patch for a tire.

/** Added to the parameters of the road shader. */
const PARS = `
  uniform sampler2D skyMap;  // for each cell of the road: low, slow, line, sky
  uniform vec4 skyLay;       // levels of the race: film, pool, lane, snow
  uniform vec4 skyMore;      // sand, share of the old fixed sheen, rain now, rows of the map
  uniform vec4 skyDrift;     // way of the wind over the ground in metres, its strength, 1 for sand
  uniform vec4 skyWind;      // direction of the wind, seconds, how much snow fell
  vec4 laid;                 // wet, pool, snow and sand at this point
  vec4 layWeather(vec2 at,vec3 grain,vec3 rough){
    vec4 m=texture2D(skyMap,vec2((at.x*31.+.5)/32.,at.y+.5/skyMore.w));
    // Fine grain breaks the soft edges of the map.
    float low=clamp(m.r+(grain.b-.5)*.09,0.,1.);
    float slow=clamp(m.g+(grain.r-.5)*.34+(rough.g-.5)*.22,0.,1.);
    float patchy=.6*slow+.4*(1.-low);
    float lane=skyLay.z*m.b;
    return clamp(vec4(
      (skyLay.x*m.a-.75*lane)*1.7-.7*patchy,
      (low-1.+.2*skyLay.y*m.a)*14.*(1.-.6*lane),
      (skyLay.w*m.a*1.8-.8*patchy)*(1.-.45*m.b),
      (skyMore.x*m.a*1.5-.9*slow)*(1.-.6*m.b)),0.,1.);
  }
`

/** In place of the fixed wetness of a circuit. */
const RAIN = `
  laid=layWeather(lane,grain,weather);
  float rain=max(aspect.x*skyMore.y,laid.x*.92);
`

const FILM = `
    hardFilm=clamp(aspect.x*skyMore.y*1.4+soak*.7-.49,0.,1.);
    // The first drops fall one by one: dark spots before anything is wet.
    if(skyMore.z>.02&&laid.x<.75&&length(gx)+length(gy)<.03){
      float spots=0.;
      for(int k=0;k<2;k++){
        vec2 p=ground*(k==0?15.:27.)+float(k)*7.3,id=floor(p);
        vec3 r3=fract(sin(vec3(dot(id,vec2(12.99,78.23)),dot(id,vec2(39.35,11.14)),dot(id,vec2(73.16,52.24))))*43758.55);
        float size=.16+.2*r3.z;
        spots=max(spots,step(r3.x,skyLay.x*2.6-.04)*smoothstep(size,size*.55,length(fract(p)-.3-.4*r3.yz)));
      }
      hardFilm=max(hardFilm,spots*.72*smoothstep(.0,.05,skyLay.x));
    }
    hardFilm=max(hardFilm,smoothstep(.04,.62,laid.x)*(.80+.2*grain.r));
`

const POOL = `
    hardLiquid=smoothstep(.70,.81,soak+aspect.x*.34+.13*(1.-smoothstep(.04,.74,edge)))*skyMore.y;
    hardLiquid=max(hardLiquid,smoothstep(.16,.5,laid.y+(grain.g-.5)*.12));
    hardLiquid=max(hardLiquid,.40*smoothstep(.55,1.,laid.x)*smoothstep(.30,.72,soak));
    blockColor*=1.-.24*smoothstep(.05,.7,laid.x);
`

/** Snow and sand over everything, just before the road gets its paint. */
const COVER = `
  if(laid.x>0.&&layer>.001&&softKind==3.){
    // Rain makes sand dark and firm.
    blockColor*=mix(vec3(1.),vec3(.56,.52,.49),laid.x*layer);
    film=max(film,.42*laid.x*layer);
    blockRelief.z=mix(blockRelief.z,.55,laid.x*layer);
  }
#ifdef SNOWY
  laid.z*=1.-layer; // snow with ruts lies there already, made by snow.mjs
#endif
  if(laid.z+laid.w>.001){
    float white=smoothstep(.10,.55,laid.z*(1.-.55*worked)+(grain.g-.5)*.34*smoothstep(0.,.3,laid.z));
    float tan=smoothstep(.12,.7,laid.w*(1.-.7*worked)+(grain.r-.5)*.4*smoothstep(0.,.3,laid.w));
    if(softKind==3.) tan*=1.-layer;
    vec3 fresh=mix(vec3(.66,.75,.89),vec3(.93,.955,1.),clamp(strata*.8+.35*grain.b,0.,1.));
    vec3 blown=soilTint*(1.12+.5*grain.b+.25*strata);
    blockColor=mix(blockColor,blown,tan*.9);
    blockColor=mix(blockColor,fresh,white*.96);
    float over=max(white,tan);
    film*=1.-.95*over;
    liquid*=1.-over;
    glint=max(glint,white*.8);
    blockRelief.xy=mix(blockRelief.xy,(grain.gb-.5)*.42,over*.8);
    blockRelief.z=mix(blockRelief.z,mix(.93,.8,white),over);
  }
  if(skyDrift.z>.01){
    // Snow and sand creep over the ground in long veils.
    vec2 down=skyWind.xy,flow=ground-skyDrift.xy;
    vec2 along=vec2(dot(flow,down),dot(flow,vec2(-down.y,down.x)));
    float veil=texture2D(rallyNoise,along*vec2(.035,.30)).g*.62+texture2D(rallyNoise,along*vec2(.11,.83)+.37).r*.38;
    float gust=texture2D(rallyNoise,along*vec2(.012,.019)).b;
    float over=smoothstep(.50,.74,veil+.24*(gust-.5)+.10*skyDrift.z-.05)*min(1.,skyDrift.z)*.72;
    vec3 grains=skyDrift.w>.5?soilTint*1.45+.05:vec3(.88,.92,.98);
    blockColor=mix(blockColor,grains,over);
    film*=1.-over;
    liquid*=1.-.8*over;
    blockRelief.z=mix(blockRelief.z,.95,over);
  }
`

/** Rings and small crowns where drops hit standing water and wet stone. */
const HITS = `
  if(skyMore.z>.02&&film+liquid>.15&&length(gx)+length(gy)<.02){
    vec2 p=ground*11.,id=floor(p);
    float beat=skyWind.z*3.1;
    vec3 r3=fract(sin(vec3(dot(id,vec2(12.99,78.23)),dot(id,vec2(39.35,11.14)),dot(id,vec2(73.16,52.24))))*43758.55);
    float turn=beat+r3.x*7.;
    float when=fract(turn);
    vec3 q3=fract(sin(vec3(1.,2.,3.)*floor(turn)*.713+r3*57.)*4375.5);
    if(q3.z<skyMore.z){
      vec2 off=fract(p)-.3-.4*q3.xy;
      float r=length(off),ring=abs(r-.42*when);
      float hit=(1.-smoothstep(0.,.07,ring))*(1.-when)*(1.-when);
      blockRelief.xy+=normalize(off+vec2(.0001))*hit*(.10+.32*liquid);
      diffuseColor.rgb+=vec3(.16)*(1.-smoothstep(.0,.09,r))*smoothstep(.16,.0,when)*(film+liquid);
    }
  }
`

/** Water finds its way down a slope, in thin threads. Two phases hide the restart. */
const RUN = `
  if(laid.x>.3&&length(gx)+length(gy)<.03){
    vec2 down=inverseTransformDirection(normalize(vNormal),viewMatrix).xz;
    float steep=length(down);
    float run=smoothstep(.02,.10,steep)*smoothstep(.3,.8,laid.x)*(.3+.7*skyMore.z)*(1.-max(laid.z,laid.w));
    if(run>.02){
      down/=steep;
      vec2 side=vec2(-down.y,down.x),at=vec2(dot(ground,side)*1.9,dot(ground,down)*.34);
      float far=fract(skyWind.z*.5),next=fract(skyWind.z*.5+.5);
      vec4 a=texture2D(rallyNoise,at-vec2(0.,far*.42)),b=texture2D(rallyNoise,at+.37-vec2(0.,next*.42));
      vec4 water=mix(a,b,abs(1.-2.*far));
      blockRelief.xy+=(side*(water.g-.5)*.8+down*(water.b-.5)*.4)*run;
      film=max(film,run*(.55+.45*smoothstep(.42,.62,water.r)));
    }
  }
`

/** Exact lines of the road shader (paving.mjs) and what stands there with weather. */
export const ROAD = [
  ['map', 'float rain=aspect.x;', RAIN],
  ['map', 'hardFilm=clamp(rain*1.4+soak*.7-.49,0.,1.);', FILM],
  ['map', 'hardLiquid=smoothstep(.70,.81,soak+rain*.34+.13*(1.-smoothstep(.04,.74,edge)));', POOL],
  [
    'map',
    'blockKind=layer>.5?softKind:hardKind;',
    COVER + '  blockKind=layer>.5?softKind:hardKind;',
  ],
  ['map', 'gloss=0.;', 'gloss=0.;' + HITS + RUN],
]

/** The road shader with weather in it. Says which line is missing if the shader changed. */
export function weathered(parts) {
  const out = { ...parts, pars: parts.pars + PARS }
  for (const [part, line, instead] of ROAD) {
    if (out[part].split(line).length !== 2)
      throw new Error('The road shader changed. Weather needs this line once: ' + line)
    out[part] = out[part].replace(line, () => instead)
  }
  return out
}

/** Walls, roofs, rocks, trunks and grass: wet, white or dusty. */
const SITE = `
  if(skySite.x+skySite.y+skySite.z>.002){
    vec3 face=cross(dFdx(vSite),dFdy(vSite));
    float up=abs(face.y)/max(1e-9,length(face));
    vec3 mottle=texture2D(rallyNoise,vSite.xz*.21+vSite.y*.13).rgb;
    float wet=smoothstep(.0,.55,skySite.x*(1.15-.35*up)-.5*mottle.r+.16)*step(.001,skySite.x);
    diffuseColor.rgb*=1.-.36*wet;
    blockRelief.z=mix(blockRelief.z,blockRelief.z*.38+.03,wet*(.45+.55*up));
    float dusty=skySite.z*smoothstep(.2,.9,up)*(.35+.65*mottle.g);
    diffuseColor.rgb=mix(diffuseColor.rgb,skyDust,dusty*.62);
    float white=smoothstep(.0,.42,skySite.y*1.35*smoothstep(.45,.92,up)-.62*mottle.g+.14)*step(.001,skySite.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.90,.96)*(.9+.14*mottle.b),white*.94);
    blockRelief.z=mix(blockRelief.z,.86,white);
  }
  float roughnessFactor=blockRelief.z;`

/** Uniforms shared by the road and by everything built. */
export function layers(T) {
  return {
    skyMap: { value: null },
    skyLay: { value: new T.V4() },
    skyMore: { value: new T.V4(0, 1, 0, 1) },
    skyDrift: { value: new T.V4() },
    skyWind: { value: new T.V4(1, 0, 0, 0) },
    skySite: { value: new T.V4() },
    skyDust: { value: new T.V3(0.6, 0.45, 0.29) },
  }
}

/** Teach the material of walls and grass the weather. Call it before it is compiled. */
export function weatherSite(material, uniforms) {
  const before = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.skySite = uniforms.skySite
    shader.uniforms.skyDust = uniforms.skyDust
    const line = 'float roughnessFactor=blockRelief.z;'
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec4 skySite; uniform vec3 skyDust;\nvoid main() {')
      .replace(line, () => SITE)
  }
}

/** Branches bend with the wind of the race instead of an eternal breeze. */
export function weatherPlants(material, uniforms) {
  if (!material) return
  const before = material.onBeforeCompile
  const own = {
    skyWind: uniforms.skyWind,
    skyGale: uniforms.skyGale,
  }
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, own)
    shader.vertexShader =
      'uniform vec4 skyWind; uniform float skyGale;\n' +
      shader.vertexShader
        .replace('windTime*1.35', '(windTime*1.35+skyWind.z*skyGale*5.)')
        .replace(
          'transformed.xz+=freeEnd*freeEnd*vec2(',
          'transformed.xz+=freeEnd*freeEnd*skyGale*skyWind.xy*(.075+.055*gust+.03*sin(skyWind.z*13.+position.x*3.+position.z*2.));\n        transformed.xz+=freeEnd*freeEnd*vec2(',
        )
  }
}
