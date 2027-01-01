// Snow as a material: one look for the road, the banks, the land, roofs and the
// caps on posts and stones. Light goes a little way into snow, so its shaded side
// is soft and thin edges glow against the sun. Single flakes sparkle.
import { DEEP, HALF } from './snowfield.mjs'

/** Street lamps of the game stand this far beside the road, 2.7 m high, every 5.82 m on each side. */
export const POST = '.51'

/** Functions that both shaders use. `snowSheet` holds slope and height, see tools/rover-soil.py. */
const COMMON = `
  float snowPart;   // how much of this point is snow
  vec3 snowNormal;  // its normal in the world, with every grain
  vec3 snowBase;    // its normal without the grain
  vec4 snowState;   // packed, wall that hides the sun, hollow, thin edge
  vec3 snowHash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.xxy+q.yzz)*q.zyx);
  }
  // Fresh snow is nearly white and warm. Its blue comes from the sky, not from paint.
  vec3 snowTone(float high,float pack,float slush){
    vec3 c=mix(vec3(.87,.865,.85),vec3(.46,.54,.62),pack);
    c=mix(c,vec3(.335,.36,.375),slush);
    return c*(.93+.12*high);
  }
  // Flakes that mirror the sun into the eye: rare, of different size, and only
  // where the snow faces halfway between eye and sun. Two grids, so that they do
  // not flicker when the distance changes.
  float snowFlakes(vec2 p,vec3 n,vec3 way,float pixel){
    float level=max(0.,log2(pixel*420.)),k=floor(level),f=level-k,sum=0.;
    for(int i=0;i<2;i++){
      vec2 q=p*260./exp2(k+float(i));
      vec3 r=snowHash(floor(q));
      vec3 m=normalize(n+(r-.5)*1.05);
      float size=.12+.36*fract(r.x*7.3+r.y*3.1);
      float spot=smoothstep(size,size*.4,length(fract(q)-.5));
      sum+=smoothstep(.990,.9995,dot(m,way))*spot*step(.45,fract(r.z*13.7))*(i==0?1.-f:f);
    }
    return sum*(1.-smoothstep(1.,3.2,level));
  }
  /** The warm light under a street lamp: soft, without an end that can be seen. */
  vec3 lampOn(float across,float along){
    float pool=1./(1.+.33*(across*across+along*along));
    return vec3(.50,.295,.115)*pool*pool;
  }
  /** How much a slope looks at the lamp, 1 for flat snow. */
  float lampSide(vec3 way){
    way.y+=2.7;
    return clamp(dot(snowNormal,way)/way.y,0.,2.2);
  }
  /** Change the light of the standard shader where the point is snow. */
  void snowLight(inout vec3 light,vec3 direct,vec3 ambient,vec3 albedo,vec3 toSun,vec3 toEye,float pixel){
    float flat0=max(.06,dot(snowBase,toSun));
    float face=dot(snowNormal,toSun);
    // The light wraps around soft shapes and turns a little blue on its way.
    float wrap=max(0.,(face+.22)/1.22);
    float k=min(2.4,wrap*wrap*(1.6-.6*wrap)/flat0)*(1.-.78*snowState.y);
    vec3 tint=mix(vec3(.74,.92,1.10),vec3(1.07,1.,.90),smoothstep(-.05,.55,face));
    // Thin edges between the eye and the sun shine from inside.
    float against=max(0.,dot(-toEye,toSun));
    float glow=snowState.w*(.25+1.1*against*against)*(1.-.6*snowState.y);
    vec3 sun=direct*(k*tint+glow*vec3(.42,.60,.74));
    // Less light from the sky than from the sun, and a little bluer: shapes stay readable.
    vec3 sky=ambient*vec3(.36,.47,.66)*(.5+.5*snowNormal.y)*(1.-.62*snowState.z);
    light+=(sun-direct+sky-ambient)*snowPart;
#if DETAIL > 0
    float lit=direct.g/max(.02,albedo.g);
    light+=vec3(1.,.96,.88)*snowFlakes(vSite.xz+vSite.y*.37,snowNormal,normalize(toEye+toSun),pixel)
      *lit*5.*(1.-snowState.y)*(1.-.75*snowState.x)*snowPart;
#endif
  }
`

/** The second coordinate of a bank is this number plus the metres from the road. */
const AWAY = 1000

/** Snow on everything that is built: banks, land, roofs, stones, posts. */
const BUILT_PARS =
  `
  uniform sampler2D snowSheet;
  uniform vec3 solar;
  uniform float snowThaw;
  uniform float streetLights;
` + COMMON

const BUILT_MAP = `
  snowPart=0.;
  snowState=vec4(0.);
  {
    vec3 face=normalize(cross(dFdx(vSite),dFdy(vSite))+vec3(1e-7));
    if(dot(face,cameraPosition-vSite)<0.) face=-face;
    vec2 cloud=texture2D(rallyNoise,vSite.xz*.37).rg;
    float own=float(blockKind==5.);
    // Snow stays on everything that looks up, but not on glass, lamps and grass.
    float holds=float(blockKind<4.||blockKind>7.&&blockKind<14.||blockKind>15.&&blockKind<20.&&blockKind!=17.);
    float cap=holds*smoothstep(.60,.78,face.y+(cloud.g-.5)*.34)*(1.-.35*snowThaw);
    snowPart=max(own,cap);
    if(snowPart>.004){
      float pixel=length(fwidth(vSite));
      vec2 st=abs(face.y)>.35?vSite.xz:vec2(dot(vSite.xz,vec2(face.z,-face.x)),vSite.y);
      vec3 coarse=texture2D(snowSheet,st*.19+.31).rgb;
      vec3 fine=texture2D(snowSheet,st*.83).rgb;
      vec3 wide=texture2D(rallyNoise,vSite.xz*vec2(.043,.031)).rgb-.5;
      snowBase=normalize(transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix));
      if(own>.5?snowBase.y<0.:dot(snowBase,face)<0.) snowBase=-snowBase;
      if(own<.5) snowBase=normalize(mix(snowBase,vec3(0.,1.,0.),.4));
      vec2 slope=(coarse.xy*2.-1.)*.62+(fine.xy*2.-1.)*.36*(1.-smoothstep(.006,.03,pixel));
      vec3 grainy=snowBase+vec3(slope.x,0.,slope.y)*(.35+.65*abs(snowBase.y));
      snowNormal=normalize(grainy);
      float high=coarse.b*.55+fine.b*.45;
      vec3 snowColor=snowTone(high,0.,snowThaw*.22*smoothstep(.35,.7,cloud.r));
      diffuseColor.rgb=mix(diffuseColor.rgb,snowColor/max(vec3(.35),own>.5?vec3(1.):vColor.rgb),snowPart);
      snowState.z=smoothstep(.55,.15,high)*.55;
      // A cap ends in a thin edge, the crest of a drift is thin as well.
      snowState.w=max(cap*(1.-own)*(1.-smoothstep(.0,.5,abs(snowPart-.5)))*1.4,own*smoothstep(.55,.95,high)*.22);
      blockRelief=mix(blockRelief,vec3(0.,0.,.88),snowPart);
      gloss=mix(gloss,0.,snowPart);
      totalEmissiveRadiance*=1.-snowPart;
    }
  }
`

const BUILT_NORMAL = `
  vec3 bump=vec3(blockRelief.xy,sqrt(max(.002,1.-dot(blockRelief.xy,blockRelief.xy))));
  normal=normalize(tbn*bump);
  if(snowPart>.004) normal=normalize(mix(normal,normalize((viewMatrix*vec4(snowBase,0.)).xyz),snowPart));
`

const BUILT_LIGHT = `
  if(snowPart>.004) snowLight(outgoingLight,reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,
    diffuseColor.rgb,solar,normalize(cameraPosition-vSite),length(fwidth(vSite)));
  if(streetLights>0.&&vMeters.y>${AWAY - 100}.){
    // The bank beside the road stands in the same light as the road, or its foot would be a line.
    float far=vMeters.y-${AWAY}.,m=abs(vMeters.x);
    float along=mod(m-(vMeters.x>0.?4.76:2.2)+2.91,5.82)-2.91;
    outgoingLight+=streetLights*lampOn(far-${POST},along)*(.3+.7*snowNormal.y)
      *diffuseColor.rgb*(1.-.4*snowState.z)*(1.-smoothstep(.7,1.65,far));
  }
`

/** The shader of buildings and land on a winter circuit. */
export const winter = quality => ({
  pars: `\n#define DETAIL ${quality}\n` + BUILT_PARS,
  more: BUILT_MAP,
  normal: BUILT_NORMAL,
  light: BUILT_LIGHT,
})

export const SNOW_COMMON = COMMON

/** The road mesh rises by the depth of the snow. */
export const RAISE = {
  pars: `
uniform sampler2D snowDepth;
uniform bool packedSnow;
uniform float snowFresh;
uniform float snowLength;
varying vec3 vLift; // metres of snow here, two numbers to write the depth
`,
  body: `
  if(packedSnow) vLift=vec3(0.);
  else {
    vec4 snowHere=textureLod(snowDepth,vec2(uv.x*${(1 / (2 * HALF)).toFixed(6)}+.5,uv.y/snowLength),0.);
    vLift=vec3(snowHere.r*${DEEP.toFixed(3)}+snowFresh*step(.99,snowHere.a),projectionMatrix[2][2],projectionMatrix[3][2]);
    transformed.y+=vLift.x;
    vSite.y+=vLift.x;
  }`,
}

const soft = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * The bank that a snow plough left beside the road: a cut face, a crest of
 * lumps, a drift behind it. Fills `grid` and returns true.
 */
export function bank(T, stage, grid, side, land, colour, field) {
  const { track, quality } = stage
  if (!stage.style.snow) return false
  const ends = quality
    ? [-0.05, 0.015, 0.07, 0.15, 0.24, 0.35, 0.48, 0.64, 0.84, 1.08, 1.36, 1.7]
    : [-0.05, 0.02, 0.16, 0.4, 0.75, 1.2, 1.7]
  const rows = Math.ceil(track.length / (quality ? 0.2 : 0.42))
  const wave = (s, a, b) =>
    Math.sin((s / track.length) * Math.PI * 2 * Math.round(track.length / a) + b)
  const dice = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + track.id * 17.3) * 43758.5453
    return v - Math.floor(v)
  }
  const lump = (s, k, size) => {
    const turns = Math.round(track.length / size)
    const x = (s / track.length) * turns
    const y = k / size
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [u, v] = [soft(0, 1, x - i), soft(0, 1, y - j)]
    const at = (p, q) => dice(((p % turns) + turns) % turns, q + side * 50)
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
    return a + (b - a) * v
  }
  const thaw = field?.thaw ?? 0
  grid.grid(ends.length - 1, rows, (l, c) => {
    const s = track.length * c
    const k = ends[Math.round(l * (ends.length - 1))]
    const at = stage.edge(s, side, k)
    const verge = stage.verge(s, side)
    let matter = 5
    let u = s * 0.61
    let v = l
    if (verge === 'snow') {
      const road = track.sample(s)
      const start = field ? field.at(s, side * (road.width - 0.03)) : 0
      // The plough leaves more on some stretches than on others.
      const crest =
        (0.13 + 0.15 * lump(s, 9, 5.3) + 0.09 * lump(s, 3, 1.3) + 0.03 * wave(s, 17, side)) *
        (1 - 0.3 * thaw)
      const begin = 0.2 * soft(0.3, 0.8, lump(s, 31, 1.9)) - 0.02
      const foot = begin + 0.17 + 0.16 * lump(s, 20, 2.1)
      const face = soft(begin, foot, k) * (0.72 + 0.28 * soft(foot, foot + 0.2, k))
      const back = 1 - 0.55 * soft(foot + 0.2, 1.5, k)
      const body = soft(0.02, 0.12, k) * (1 - soft(1.2, 1.7, k))
      let y = start * (1 - soft(0, 0.3, k)) + crest * face * back
      y +=
        (lump(s, k, 0.42) - 0.5) * 0.1 * body +
        (quality ? (lump(s, k, 0.19) - 0.45) * 0.055 : 0) * body
      const far = land(at.x, at.z) - at.y - 0.05
      // The foot lies a little below the road: there it neither throws a dotted shadow nor shows a gap.
      at.y += y + (far - y) * soft(0.9, 1.7, k) - (k < 0 ? 0.024 : k < 0.03 ? 0.004 : 0)
      if (l === 1) at.y -= 0.09
      // The shader finds the street lamps with these: metres along (minus: left side) and away.
      u = side * (s + 0.001)
      v = AWAY + k
    } else if (verge === 'quay' || verge === 'rail') {
      at.y -= l < 0.3 ? 0.019 : l < 0.55 ? 0.17 : 1.1
      matter = 9
    } else {
      at.y += 0.01 * Math.sin(l * Math.PI) - (l === 0 ? 0.008 : 0)
      if (l === 1) at.y = land(at.x, at.z) - 0.13
    }
    grid.vertex(at, colour(16777215, 0.94 + 0.05 * wave(s, 4, 1)), matter, u, v)
  })
  return true
}
