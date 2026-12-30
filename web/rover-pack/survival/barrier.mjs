// One barrier of the survival rule: a striped board on a frame with its own
// little wheels and a lamp. The same mesh stands along the whole circuit; the
// shader rolls every copy from where it stood to where it stops, so nothing is
// sent to the graphics card while they move.
//
// Its own axes: x along the road, y up, z away from the road. The front of the
// board is z = 0, and that is where the simulation has the edge of the road.
import { MOVE } from './rule.mjs'

export const LONG = 1.2 // metres along the road
const HALF = LONG / 2
const WHEEL = 0.036

// What a corner belongs to.
const FRAME = 0
const BOARD = 1
const TIRE = 2
const LENS = 3
const DARK = 4
const LINE = 5

/** Colours and the pattern of the board for each island. */
export const LOOKS = [
  // Garden Quay: the red and white of a road work in the city.
  { a: 0xc81a12, b: 0xf1eee6, frame: 0x8b9195, lamp: 0xffa012, slope: 1, wide: 0.17 },
  // Sandbar: beach blue.
  { a: 0x0b57a4, b: 0xf4f0e4, frame: 0xb9b4a4, lamp: 0xffb01c, slope: -1, wide: 0.17 },
  // Fern Hollow: a forest road.
  { a: 0x15181a, b: 0xf2b705, frame: 0x4c5a45, lamp: 0xff8a10, slope: 1, wide: 0.15 },
  // Blue Hour: seen through snow.
  { a: 0xe0450a, b: 0xf6f7f5, frame: 0x596470, lamp: 0xffb53a, slope: 1, wide: 0.17, snow: 1 },
  // Port Ember: arrows of the harbour.
  { a: 0x17191b, b: 0xf0b400, frame: 0x7a3a22, lamp: 0xff7a12, slope: 0, wide: 0.2 },
  // The New Year fair: a stick of candy.
  { a: 0xc40f2a, b: 0xfbf8f2, frame: 0x2d6b4a, lamp: 0xffd27a, slope: 1, wide: 0.1, snow: 1 },
]

// Parts of the simple mesh for far barriers have this added to their number.
const AFAR = 8

/** Corners of the mesh. `level` 1 is whole, 0 only what the driver of a phone sees, -1 far away. */
function corners(level) {
  const position = []
  const normal = []
  const bit = []
  const index = []
  function quad(points, n, part, print) {
    const at = position.length / 3
    points.forEach((p, k) => {
      position.push(...p)
      normal.push(...n)
      bit.push(part, ...(print?.[k] ?? [0, 0, 0]))
    })
    index.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  /** A box between two corners. `skip`: sides that nobody sees, of 'xXyYzZ'. */
  function box([x, y, z], [X, Y, Z], part, skip = '', print) {
    const face = (name, points, n) =>
      skip.includes(name) || quad(points, n, part, print && points.map(print))
    // prettier-ignore
    {
      face('z', [[X, y, z], [x, y, z], [x, Y, z], [X, Y, z]], [0, 0, -1])
      face('Z', [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], [0, 0, 1])
      face('Y', [[x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]], [0, 1, 0])
      face('y', [[x, y, Z], [x, y, z], [X, y, z], [X, y, Z]], [0, -1, 0])
      face('x', [[x, y, Z], [x, Y, Z], [x, Y, z], [x, y, z]], [-1, 0, 0])
      face('X', [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], [1, 0, 0])
    }
  }
  /** A disc on edge: axle along `x`, or along z for the lamp. */
  function drum([x, y, z], r, wide, sides, part, axis, both) {
    const ring = Array.from({ length: sides }, (_, k) => {
      const a = ((k + 0.5) / sides) * Math.PI * 2
      return [Math.cos(a), Math.sin(a)]
    })
    const put = (c, s, w) =>
      axis === 'x' ? [x + w, y + r * s, z + r * c] : [x + r * c, y + r * s, z + w]
    const dir = (c, s, w) => (axis === 'x' ? [w, s, c] : [c, s, w])
    const print = [z, y, r]
    const push = (p, n) => {
      position.push(...p)
      normal.push(...n)
      bit.push(part, ...print)
    }
    for (let k = 0; k < sides; k++) {
      const [c, s] = ring[k]
      const [C, S] = ring[(k + 1) % sides]
      const at = position.length / 3
      push(put(c, s, -wide), dir(c, s, 0))
      push(put(C, S, -wide), dir(C, S, 0))
      push(put(C, S, wide), dir(C, S, 0))
      push(put(c, s, wide), dir(c, s, 0))
      index.push(at, at + 1, at + 2, at, at + 2, at + 3)
      index.push(at, at + 2, at + 1, at, at + 3, at + 2)
    }
    for (const w of both ? [-wide, wide] : [-wide]) {
      const at = position.length / 3
      for (const [c, s] of ring) push(put(c, s, w), dir(0, 0, Math.sign(w)))
      for (let k = 1; k < sides - 1; k++) index.push(at, at + k, at + k + 1, at, at + k + 1, at + k)
    }
  }

  const on = ([x, y]) => [x, y, 1]
  if (level < 0) {
    // Two boards, a lamp and the light on the road. One mesh of these is the whole circuit.
    box([-HALF, 0.215, 0], [HALF, 0.465, 0.028], BOARD + AFAR, 'xXyY', on)
    box([-HALF, 0.095, 0], [HALF, 0.165, 0.024], BOARD + AFAR, 'xXyYZ', on)
    const r = 0.066
    const at = [-0.43, 0.583, 0.05]
    // Eight sides: it looks round from everywhere.
    for (const y of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const p = [k, k + 1].map(q => [
          Math.cos((q * Math.PI) / 2) * r,
          Math.sin((q * Math.PI) / 2) * r,
        ])
        const list = [
          [at[0], at[1] + y * r, at[2]],
          [at[0] + p[0][0], at[1], at[2] + p[0][1]],
          [at[0] + p[1][0], at[1], at[2] + p[1][1]],
        ]
        if (y > 0) list.reverse()
        const o = position.length / 3
        for (const q of list) {
          position.push(...q)
          normal.push(0, y, 0)
          bit.push(LENS + AFAR, 0, 0, 0)
        }
        index.push(o, o + 1, o + 2)
      }
    // prettier-ignore
    quad([[HALF, 0.014, 0], [-HALF, 0.014, 0], [-HALF, 0.014, -1], [HALF, 0.014, -1]], [0, 1, 0], LINE + AFAR)
    return { position, normal, bit, index }
  }
  // The two boards. The upper one carries the big stripes.
  box([-HALF, 0.215, 0], [HALF, 0.465, 0.028], BOARD, level ? '' : 'yZ', on)
  box([-HALF, 0.095, 0], [HALF, 0.165, 0.024], BOARD, level ? '' : 'yYZ', on)
  for (const side of [-1, 1]) {
    const x = side * 0.43
    // Post, foot and strut behind the boards: rovers never touch them.
    box([x - 0.021, 0.05, 0.028], [x + 0.021, 0.5, 0.068], FRAME, level ? 'y' : 'yZ')
    box([x - 0.026, 0.05, 0.028], [x + 0.026, 0.082, 0.33], FRAME, level ? '' : 'yZ')
    if (level) {
      const a = [x - 0.014, 0.08, 0.31]
      // prettier-ignore
      quad([[a[0], 0.44, 0.066], [a[0] + 0.028, 0.44, 0.066], [a[0] + 0.028, 0.08, 0.3], [a[0], 0.08, 0.3]], [0, 0.55, 0.83], FRAME)
      // prettier-ignore
      quad([[a[0] + 0.028, 0.415, 0.066], [a[0], 0.415, 0.066], [a[0], 0.08, 0.275], [a[0] + 0.028, 0.08, 0.275]], [0, -0.55, -0.83], FRAME)
    }
    // Wheels turn about the way the road goes: the barrier rolls across it.
    drum([x, WHEEL, 0.045], WHEEL, 0.014, level ? 12 : 6, TIRE, 'x', level > 0)
    if (level) drum([x, WHEEL, 0.29], WHEEL, 0.014, 12, TIRE, 'x', true)
  }
  // The lamp stands on the post that comes first when one drives by.
  const lx = -0.43
  box([lx - 0.05, 0.5, 0.022], [lx + 0.05, 0.525, 0.088], DARK, 'y')
  if (level) drum([lx, 0.583, 0.055], 0.062, 0.024, 14, DARK, 'z', true)
  drum([lx, 0.583, 0.05], level ? 0.051 : 0.055, 0.032, level ? 14 : 7, LENS, 'z', level > 0)
  // The line of light on the road, where this barrier is going to stop.
  // prettier-ignore
  quad([[-HALF, 0.014, 0], [HALF, 0.014, 0], [HALF, 0.014, -1], [-HALF, 0.014, -1]], [0, 1, 0], LINE)
  // prettier-ignore
  quad([[HALF, 0.014, 0], [-HALF, 0.014, 0], [-HALF, 0.014, -1], [HALF, 0.014, -1]], [0, 1, 0], LINE)
  return { position, normal, bit, index }
}

/** The mesh of one barrier. */
export function shape(T, level) {
  const { position, normal, bit, index } = corners(level)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(position), 3))
  g.setAttribute('normal', new T.Attribute(new Float32Array(normal), 3))
  g.setAttribute('bit', new T.Attribute(new Float32Array(bit), 4))
  g.setIndex(index)
  return g
}

// `go`: the way to roll in metres of the world, and the tick when it starts.
// `mood`: how much it turns on the way, its place in the row of lights, whether
// it had rolled before (its frame is open then), and whether it moves now.
const POSE = `
  attribute vec4 bit;
  attribute vec4 go;
  attribute vec4 mood;
  attribute float there;
  uniform vec4 clock;
  uniform vec4 knock;
  varying vec4 vBit;
  varying vec3 vOwn;
  varying vec4 vLamp;
  float part;
  float rolled;
  float lean;
  float open;
  vec2 turned(vec2 v,float a) { float s=sin(a),c=cos(a); return vec2(c*v.x+s*v.y,c*v.y-s*v.x); }
  void drive() {
    part=bit.x>7.5?bit.x-8.0:bit.x;
    float u=clamp((clock.x-go.w)/${MOVE.toFixed(1)},0.0,1.0);
    rolled=mood.w>0.5?u*u*(3.0-2.0*u):1.0;
    float busy=mood.w*step(0.0001,u)*step(u,0.9999);
    // It leans back when it starts and nods when it stops.
    lean=busy*(0.075*(1.0-2.0*u)+0.012*sin(clock.y*31.0+mood.y*9.0));
    open=max(mood.z,smoothstep(0.0,0.12,u)*mood.w);
    float after=clock.x-go.w-${MOVE.toFixed(1)};
    lean-=mood.w*step(0.0,after)*0.075*exp(-after*0.055)*cos(after*0.21);
  }
`
const NORMAL = `
  drive();
  if(part>1.5 && part<2.5) {
    float way=dot(go.xyz,vec3(instanceMatrix[2]))*rolled;
    objectNormal.zy=turned(objectNormal.zy,way/${WHEEL});
  }
  objectNormal.xz=turned(objectNormal.xz,mood.x*(part>4.5?1.0:rolled));
`
const VERTEX = `
  vBit=vec4(part,bit.yzw);
  vOwn=position;
  {
    vec3 across=vec3(instanceMatrix[0]),up=vec3(instanceMatrix[1]),out_=vec3(instanceMatrix[2]);
    vec3 way=vec3(dot(go.xyz,across),dot(go.xyz,up),dot(go.xyz,out_));
    bool line=part>4.5;
    if(part>1.5 && part<2.5) {
      vec2 hub=vec2(bit.y,bit.z);
      transformed.zy=hub+turned(transformed.zy-hub,way.z*rolled/${WHEEL});
    }
    if(line) {
      // Shows from the first blink until the barrier stands on it.
      float seen=mood.w*step(0.0,clock.x)*(1.0-smoothstep(0.93,1.0,rolled));
      transformed.z*=0.055*seen;
      transformed.y*=seen;
    } else {
      // While it waits at the edge the frame is folded behind the board.
      if(transformed.z>0.03) transformed.z=0.03+(transformed.z-0.03)*mix(0.12,1.0,open);
      float shake=0.0;
      vec3 here=(instanceMatrix*vec4(way*rolled,1.0)).xyz;
      float close=1.0-smoothstep(0.35,1.5,distance(here.xz,knock.xy));
      shake=close*knock.w*exp(-knock.z*5.0)*sin(knock.z*38.0);
      float a=lean-shake*0.16;
      transformed.zy=turned(transformed.zy,-a);
    }
    float k=line?1.0:rolled;
    transformed.xz=turned(transformed.xz,mood.x*k);
    transformed+=way*k;
    // Near the camera another mesh draws this one with all its parts.
    if(bit.x>7.5 && there>0.5) transformed=vec3(0.0,-90.0,0.0);
    // A row of lights that runs the way one drives.
    float beat=fract(clock.y*1.5-mood.y);
    float flash=exp(-beat*5.0);
    float soon=step(0.0,clock.x)*step(clock.x,clock.z);
    vLamp=vec4(mix(clock.w,0.14+0.86*flash,soon),soon,flash,mood.y);
  }
`

/** The material. `kind` is Standard or Lambert of three.js; `look` from LOOKS. */
export function paint(T, Kind, look, { level = 1, night = 0 } = {}) {
  const uniforms = {
    clock: { value: new T.V4(-1, 0, 0, 0) },
    knock: { value: new T.V4(0, 0, 9, 0) },
    inkA: { value: new T.Color(look.a) },
    inkB: { value: new T.Color(look.b) },
    steel: { value: new T.Color(look.frame) },
    amber: { value: new T.Color(look.lamp) },
    // slope of the stripes, width of one, snow on the top, light that the foil sends back
    print: { value: new T.V4(look.slope, look.wide, look.snow ?? 0, night) },
  }
  const material = new Kind({ color: 0xffffff })
  if ('roughness' in material) {
    material.roughness = 0.5
    material.metalness = 0
  }
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + POSE)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + NORMAL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
  varying vec4 vBit;
  varying vec3 vOwn;
  varying vec4 vLamp;
  uniform vec3 inkA,inkB,steel,amber;
  uniform vec4 print;
  float speck(vec2 p) { p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float cloudy(vec2 p) { vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(speck(i),speck(i+vec2(1,0)),f.x),mix(speck(i+vec2(0,1)),speck(i+vec2(1,1)),f.x),f.y); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  int bitOf=int(vBit.x+0.5);
  vec3 shine=vec3(0.0);
  float rough=0.55;
  if(bitOf==${BOARD}) {
    vec2 p=vOwn.xy;
    float mid=vBit.y; // along the board
    float bend=abs(print.x)<0.5?abs(p.y-0.34):p.y*print.x;
    float q=(p.x+bend)/(2.0*print.y);
    float w=max(fwidth(q),0.0001);
    float tri=abs(fract(q)-0.5)*2.0;
    float stripe=clamp((tri-0.5)/(2.0*w)+0.5,0.0,1.0);
    // Far away the stripes are thinner than a pixel.
    stripe=mix(stripe,0.5,smoothstep(0.35,0.9,w));
    vec3 ink=mix(inkA,inkB,stripe);
    ${
      level
        ? `float wear=cloudy(p*vec2(9.0,23.0)+vLamp.w*40.0)*0.6+cloudy(p*vec2(41.0,90.0)+vLamp.w*17.0)*0.4;
    ink*=0.86+0.2*wear;
    // Scratches where rovers rub along, and road dirt from below.
    float rub=smoothstep(0.70,0.78,cloudy(vec2(p.x*3.0+vLamp.w*31.0,p.y*70.0)));
    ink=mix(ink,vec3(0.16,0.165,0.17),rub*0.5);
    ink=mix(ink,vec3(0.12,0.10,0.08),(1.0-smoothstep(0.07,0.34,p.y))*(0.22+0.4*wear));
    float edge=min(min(${HALF.toFixed(3)}-abs(p.x),p.y<0.19?min(p.y-0.095,0.165-p.y):min(p.y-0.215,0.465-p.y)),1.0);
    ink=mix(ink*0.55,ink,smoothstep(0.002,0.009,edge));
    rough=0.34+0.3*wear+0.2*rub;`
        : 'ink*=0.72+0.28*smoothstep(0.06,0.3,p.y);'
    }
    diffuseColor.rgb=ink;
    shine=ink*print.w;
  } else if(bitOf==${FRAME}) {
    diffuseColor.rgb=steel*(0.62+0.38*smoothstep(0.03,0.3,vOwn.y));
    rough=0.42;
  } else if(bitOf==${TIRE}) {
    vec2 hub=vOwn.zy-vBit.yz;
    diffuseColor.rgb=dot(hub,hub)<0.00036?steel*0.8:vec3(0.016);
    rough=0.8;
  } else if(bitOf==${DARK}) {
    diffuseColor.rgb=vec3(0.02);
  } else if(bitOf==${LENS}) {
    vec2 r=(vOwn.xy-vec2(-0.43,0.583))/0.051;
    float rings=0.93+0.07*sin(length(r)*22.0);
    diffuseColor.rgb=amber*0.7*rings;
    rough=0.18;
    shine=amber*(0.05+vLamp.x*3.4)*(1.15-0.75*min(1.0,dot(r,r)))*rings+vec3(1.0,0.86,0.6)*vLamp.x*vLamp.x*1.5*exp(-dot(r,r)*7.0);
  } else {
    // Dashes of light on the road.
    diffuseColor.rgb=vec3(0.0);
    shine=amber*(0.55+1.5*vLamp.z);
    rough=1.0;
  }
  ${look.snow ? 'if(bitOf!=5 && bitOf!=3 && vNormalUp>0.55) { diffuseColor.rgb=vec3(0.82,0.85,0.9); shine*=0.0; rough=0.9; }' : ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n  roughnessFactor=rough;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance+=shine;',
      )
    if (look.snow) {
      shader.vertexShader = shader.vertexShader
        .replace('varying vec4 vBit;', 'varying vec4 vBit;\n  varying float vNormalUp;')
        .replace('vOwn=position;', 'vOwn=position;\n  vNormalUp=normal.y;')
      shader.fragmentShader = shader.fragmentShader.replace(
        'varying vec4 vBit;',
        'varying vec4 vBit;\n  varying float vNormalUp;',
      )
    }
  }
  material.customProgramCacheKey = () => `closing-${level ? 1 : 0}-${look.snow ? 1 : 0}`
  return { material, uniforms }
}

/** The same motion for the picture of the shadows. */
export function shade(T, Depth, uniforms) {
  const material = new Depth({ depthPacking: 3201 })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + POSE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  drive();\n' + VERTEX)
  }
  material.customProgramCacheKey = () => 'closing-shade'
  return material
}
