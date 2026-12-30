// People and birds. People stand behind the edge of the road at three places a
// lap: the start, the hardest bend and the jump. They turn to the rovers and
// cheer when they pass. Birds sit on the road and fly off when a rover comes.
//
// All motion is in the shader. A frame sends a few numbers, not a buffer.
import { Mold, SHADE_F, SHADE_V } from './goods.mjs'
import { bends } from './signs.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const around = (a, b, length) => {
  const d = Math.abs(a - b) % length
  return Math.min(d, length - d)
}

/** The three places of a lap where people stand: [{ s, side, reach }]. */
export function places(track) {
  const list = [{ s: 3.5, side: 0, reach: 9 }]
  const add = (s, side, reach) => {
    if (list.length < 3 && list.every(p => around(p.s, s, track.length) > 22))
      list.push({ s, side, reach })
  }
  // The people on the lake watch from the ice.
  if (track.marks?.lake) add(track.marks.lake + 46, 0, 5)
  const hard = [...bends(track)].sort((a, b) => b.arrows - a.arrows)
  for (const b of hard.slice(0, 1)) add(b.s, b.side, 5)
  for (const f of track.features ?? []) if (f.type === 'jump') add(f.s + 5, 0, 5)
  // A circuit without them has two calm places at a third and two thirds.
  for (const b of hard.slice(1)) add(b.s, b.side, 5)
  for (const t of [0.36, 0.68, 0.52]) add(t * track.length, 0, 5)
  return list
}

// ---- shapes ----

// Zones of a person: which colour a part has.
const SKIN = 0
const COAT = 1
const LEGS = 2
const HAT = 3
const DARK = 4
const EXTRA = 5
const RIGHT = 1
const LEFT = 0.5

/** Rings around points [x, y, z, radius], from the bottom to the top. */
function tube(m, sides, points, zone, arm = 0, flat = 1, shade = 1) {
  m.part++
  m.sheet(sides, points.length - 1, (u, v) => {
    const [x, y, z, r] = points[Math.round(v * (points.length - 1))]
    const a = -u * TAU
    const p = [x + Math.sin(a) * r, y, z + Math.cos(a) * r * flat]
    return [p, zone / 8, arm, 0xffffff, shade]
  })
}

/** A person 1.78 m high who looks along +z. `winter` adds a scarf and a bobble. */
export function personShape(T, fine, winter) {
  const m = new Mold(T)
  const many = fine ? 9 : 6
  for (const s of [-1, 1]) {
    tube(
      m,
      many - 2,
      [
        [0.09 * s, 0, 0.03, 0.05],
        [0.09 * s, 0.03, 0.035, 0.075],
        [0.09 * s, 0.1, 0.01, 0.062],
      ],
      DARK,
      0,
      1.5,
    )
    tube(
      m,
      many - 2,
      [
        [0.09 * s, 0.07, 0, 0.055],
        [0.095 * s, 0.46, 0.012, 0.068],
        [0.085 * s, 0.88, 0, 0.09],
      ],
      LEGS,
      0,
      1,
      0.9,
    )
    const arm = s > 0 ? RIGHT : LEFT
    tube(
      m,
      many - 3,
      [
        [0.262 * s, 0.86, 0.05, 0.043],
        [0.252 * s, 1.1, 0.012, 0.052],
        [0.212 * s, 1.36, 0, 0.066],
        [0.17 * s, 1.43, 0, 0.03],
      ],
      COAT,
      arm,
      1,
      0.92,
    )
    tube(
      m,
      many - 3,
      [
        [0.268 * s, 0.75, 0.062, 0.015],
        [0.266 * s, 0.79, 0.06, 0.042],
        [0.262 * s, 0.87, 0.05, 0.036],
      ],
      winter ? EXTRA : SKIN,
      arm,
    )
  }
  tube(
    m,
    many,
    [
      [0, 0.69, 0, 0.19],
      [0, 0.75, 0, 0.215],
      [0, 0.98, 0, 0.192],
      [0, 1.24, 0, 0.212],
      [0, 1.38, 0, 0.19],
      [0, 1.45, 0, 0.09],
    ],
    COAT,
    0,
    0.7,
  )
  tube(
    m,
    many,
    winter
      ? [
          [0, 1.4, 0, 0.1],
          [0, 1.45, 0.012, 0.118],
          [0, 1.51, 0.01, 0.1],
        ]
      : [
          [0, 1.4, 0, 0.066],
          [0, 1.52, 0, 0.056],
        ],
    winter ? EXTRA : SKIN,
  )
  tube(
    m,
    many,
    [
      [0, 1.5, 0.012, 0.05],
      [0, 1.54, 0.012, 0.086],
      [0, 1.62, 0, 0.106],
      [0, 1.7, 0, 0.1],
      [0, 1.76, 0, 0.05],
    ],
    SKIN,
  )
  tube(
    m,
    many,
    winter
      ? [
          [0, 1.65, -0.008, 0.116],
          [0, 1.69, -0.008, 0.118],
          [0, 1.75, -0.01, 0.1],
          [0, 1.8, -0.012, 0.045],
          [0, 1.81, -0.012, 0],
        ]
      : [
          [0, 1.6, -0.022, 0.098],
          [0, 1.67, -0.02, 0.113],
          [0, 1.73, -0.016, 0.104],
          [0, 1.78, -0.012, 0.05],
          [0, 1.79, -0.01, 0],
        ],
    HAT,
  )
  if (winter)
    tube(
      m,
      many - 2,
      [
        [0, 1.79, -0.012, 0.01],
        [0, 1.825, -0.012, 0.042],
        [0, 1.86, -0.012, 0.01],
      ],
      EXTRA,
    )
  // Eyes: two small dark spots are enough for a face that looks at you.
  for (const s of [-1, 1]) {
    m.part++
    m.sheet(1, 1, (u, v) => [
      [s * 0.036 + (u - 0.5) * 0.02, 1.612 + v * 0.026, 0.104],
      DARK / 8,
      0,
      0xffffff,
    ])
  }
  return m.bake()
}

/** A bird that looks along +z. uv.x is how far out on the wing, uv.y the colour. */
export function birdShape(T) {
  const m = new Mold(T)
  const body = [
    [-0.2, 0.1, 0.004],
    [-0.13, 0.105, 0.03],
    [0, 0.1, 0.056],
    [0.08, 0.115, 0.048],
    [0.12, 0.15, 0.034],
    [0.155, 0.16, 0.03],
    [0.18, 0.155, 0.012],
  ]
  m.part++
  m.sheet(6, body.length - 1, (u, v) => {
    const k = Math.round(v * (body.length - 1))
    const [z, y, r] = body[k]
    const a = u * TAU
    return [[Math.sin(a) * r, y + Math.cos(a) * r, z], 0, k > 3 ? 0.9 : 0.2, 0xffffff]
  })
  m.part++
  m.sheet(1, 1, (u, v) => [
    [(u - 0.5) * 0.016 * (1 - v), 0.155, 0.175 + v * 0.05],
    0,
    0.5,
    0xffffff,
  ])
  for (const s of [-1, 1]) {
    m.part++
    m.sheet(4, 1, (u, v) => [
      [s * (0.03 + u * 0.33), 0.13, 0.075 - v * 0.13 * (1 - u * 0.62) - u * u * 0.09],
      s * u * 0.5 + 0.5,
      u > 0.8 ? 0.5 : 0.7,
      0xffffff,
    ])
  }
  return m.bake()
}

/** A delivery rover that waits: simpler than the ones in the race. +z is its front. */
export function parkedShape(T) {
  const m = new Mold(T)
  const WHITE = 0xf4f5f3
  const DARK = 0x17191c
  // A body with round corners: four corners of three points each, so that the
  // sides stay flat. Rows go from the bottom to the lid: [y, half width, half length].
  const around = (k, w, l) => {
    const corner = Math.floor(k / 3) % 4
    const a = (corner + (k % 3) / 2) * (TAU / 4)
    const r = Math.min(0.07, w, l)
    const sx = corner === 0 || corner === 3 ? 1 : -1
    const sz = corner < 2 ? 1 : -1
    return [sx * (w - r) + Math.cos(a) * r, sz * (l - r) + Math.sin(a) * r]
  }
  const body = (rows, colour) => {
    for (let q = 0; q + 1 < rows.length; q++) {
      m.part++
      m.sheet(12, 1, (u, v) => {
        const [y, w, l] = rows[q + Math.round(v)]
        const [x, z] = around(12 - Math.round(u * 12), w, l)
        return [[x, y, z], 0, 0, colour]
      })
    }
  }
  body(
    [
      [0.17, 0.215, 0.34],
      [0.225, 0.25, 0.385],
      [0.5, 0.26, 0.39],
      [0.56, 0.235, 0.36],
      [0.585, 0.17, 0.29],
      [0.587, 0.001, 0.001],
    ],
    WHITE,
  )
  // The dark face with two lamps.
  const panel = (x, y, w, h, z, colour, shade = 1) => {
    m.part++
    m.sheet(1, 1, (u, v) => [[x + (u - 0.5) * w, y + (v - 0.5) * h, z], 0, 0, colour, shade])
  }
  panel(0, 0.365, 0.42, 0.24, 0.397, DARK)
  for (const s of [-1, 1]) panel(s * 0.12, 0.37, 0.035, 0.15, 0.402, 0xffffff, 1.9)
  // Six wheels, a mast with a dark head and the pennant.
  for (const s of [-1, 1])
    for (const z of [-0.25, 0, 0.25])
      for (const [x0, r0, x1, r1, colour] of [
        [0.31, 0.098, 0.225, 0.098, DARK],
        [0.316, 0.05, 0.31, 0.098, DARK],
        [0.312, 0, 0.312, 0.05, 0x6a6f75],
      ]) {
        m.part++
        m.sheet(12, 1, (u, v) => {
          const a = u * TAU * s
          const r = mix(r0, r1, v)
          const p = [s * mix(x0, x1, v), 0.1 + Math.cos(a) * r, z + Math.sin(a) * r]
          return [p, 0, 0, colour]
        })
      }
  const pole = (x, z, y0, y1, r, colour) => {
    m.part++
    m.sheet(5, 1, (u, v) => {
      const p = [x + Math.sin(-u * TAU) * r, mix(y0, y1, v), z + Math.cos(-u * TAU) * r]
      return [p, 0, 0, colour]
    })
  }
  pole(-0.1, 0.1, 0.58, 0.72, 0.03, DARK)
  pole(-0.1, 0.1, 0.72, 0.8, 0.055, DARK)
  pole(0.2, -0.3, 0.55, 1.15, 0.006, DARK)
  m.part++
  m.sheet(2, 1, (u, v) => [
    [0.2, 1.02 + v * 0.13 * (1 - u * 0.55), -0.3 - u * 0.17],
    0,
    0,
    0xff5a2a,
  ])
  return m.bake()
}

// ---- looks ----

const PALETTE = [
  // coats, hats or hair, legs, extra
  [
    [0xd96b3a, 0x2f5d62, 0xe7c86e, 0x8f3b3b, 0x56657a, 0xeae0cc],
    [0x4a3020, 0x2a1c14, 0xa9763f, 0x6d4a2c, 0x8d8880],
    [0x2f3b50, 0x4b443c, 0x6b7787],
    [0xf0e6d0],
  ],
  [
    [0xf4efe2, 0xe8573a, 0x3a9fa0, 0xf2c14e, 0x6fb6d8, 0xf08a6c],
    [0xe6cf9c, 0x4a3020, 0xf4efe2, 0x2a1c14, 0xd8a24a],
    [0x3f6f8f, 0xd9c9a4, 0xb7543c],
    [0xf0e6d0],
  ],
  [
    [0xe0b02c, 0x3f7a4e, 0xc4502e, 0x4a6b8a, 0x7a5a86, 0xe7dcc4],
    [0x4a3020, 0x3f5a34, 0x8b3a2a, 0x2a1c14, 0xa9763f],
    [0x3b4a3a, 0x4b443c, 0x35465c],
    [0xf0e6d0],
  ],
  [
    [0x2d5fa8, 0xc4372f, 0xe8a23c, 0x3f7a6a, 0x7f4a80, 0xe8ecf2],
    [0xf3ead6, 0xc4372f, 0x24486f, 0xe8a23c, 0x3a3f48],
    [0x2b3444, 0x3c4452, 0x55433a],
    [0xf5efe0, 0xc4372f, 0x24486f, 0xe8a23c],
  ],
  [
    [0xf28a1e, 0xe4d322, 0x33506e, 0xf28a1e, 0x4b5560, 0xa03c34],
    [0xf2c61f, 0xf4f2ea, 0xf2c61f, 0x2a1c14, 0xd8452e],
    [0x2b3444, 0x3a3a3c, 0x4a5568],
    [0xf0e6d0],
  ],
  [
    [0xb8302a, 0x2f6b4f, 0x2d4f8e, 0xe0a63c, 0x7c3f6c, 0xf0e8da],
    [0xf5efe0, 0xc4372f, 0x2f6b4f, 0xe8a23c, 0x24486f],
    [0x2b3444, 0x3c4452, 0x55433a],
    [0xf5efe0, 0xc4372f, 0x2f6b4f, 0xe8b23c],
  ],
]
const SKINS = [0xf0c4a0, 0xd9a077, 0xa86f4b, 0x7a4b32, 0xf3d0b4]

const PERSON = `
attribute vec4 place; attribute vec4 look; attribute vec3 coat; attribute vec3 legs; attribute vec3 hat; attribute vec3 extra; attribute vec3 skin;
uniform float seconds; uniform vec4 who;
varying vec3 vCloth;
mat2 spin(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
vec3 person(inout vec3 n){
  vec3 p=position; float zone=floor(uv.x*8.+.5); float arm=uv.y;
  vec2 to=who.xy-place.xz; float far=length(to);
  float near=smoothstep(17.,7.,far)*step(0.,who.w);
  // look.w: how wide the circle of a skater is, 0 for all others.
  bool skate=look.w>0.;
  float glad=skate?0.:near*who.z*look.y;
  float t=seconds*(5.2+look.x)+look.x*40.;
  // One arm goes up and waves; the liveliest people use both.
  if(arm>.3){
    bool right=arm>.8; float side=right?1.:-1.;
    float up=(right?glad:glad*smoothstep(.75,.95,look.y))*2.55+.05*sin(seconds*.9+look.x*30.);
    up+=glad*.3*sin(t*1.7+side);
    if(skate) up+=.62+.2*sin(seconds*1.7+look.x*9.+side);
    vec3 pivot=vec3(side*.19,1.38,0.); p-=pivot; mat2 r=spin(side*up);
    p.xy=r*p.xy; n.xy=r*n.xy; p+=pivot;
  }
  float tall=look.z;
  // A slow shift of weight, small jumps when the rovers pass.
  float lean=.022*sin(seconds*.8+look.x*50.);
  p.x+=lean*p.y; p.y+=glad*.1*abs(sin(t))*smoothstep(.0,.2,glad);
  if(skate){
    // Long strokes, the body bent forward and into the circle.
    float stroke=sin(seconds*2.7+look.x*20.);
    if(p.y<.86) p.z-=sign(p.x)*stroke*.3*(.86-p.y);
    p.z+=.14*p.y; p.x+=.15*p.y;
  }
  p*=tall;
  if(skate){
    float turn=place.w+seconds*(1.5+look.y)/look.w;
    float round_=look.w+.3*sin(turn*2.+look.x*6.);
    mat2 r=spin(-turn-1.5708);
    p.xz=r*p.xz; n.xz=r*n.xz;
    vCloth=zone<.5?skin:zone<1.5?coat:zone<2.5?legs:zone<3.5?hat:zone<4.5?vec3(.02,.018,.02):extra;
    return p+place.xyz+round_*vec3(sin(turn),0.,cos(turn));
  }
  // The body turns to the rover, not more than a neck and hips allow.
  float yaw=place.w; float want=atan(to.x,to.y);
  float d=mod(want-yaw+${(Math.PI * 3).toFixed(5)},${TAU.toFixed(5)})-${Math.PI.toFixed(5)};
  yaw+=clamp(d,-1.25,1.25)*smoothstep(26.,12.,far)*(p.y>.9*tall?1.:.72);
  mat2 r=spin(-yaw);
  p.xz=r*p.xz; n.xz=r*n.xz;
  vCloth=zone<.5?skin:zone<1.5?coat:zone<2.5?legs:zone<3.5?hat:zone<4.5?vec3(.02,.018,.02):extra;
  return p+place.xyz;
}`

const BIRD = `
attribute vec4 place; attribute vec3 look; uniform float seconds; uniform vec4 flight[4]; varying vec3 vCloth;
uniform vec3 birdBack; uniform vec3 birdHead; uniform vec3 birdTip;
vec3 bird(inout vec3 n){
  vec3 p=position; float wing=uv.x>0.001?(uv.x-.5)*2.:0.; float span=abs(wing);
  vec4 f=flight[int(look.x)]; float t=seconds-f.x-look.y*.45;
  bool fly=f.x>0.&&t>0.;
  float yaw=place.w;
  vec3 at=place.xyz;
  if(fly){
    float beat=sin(t*(23.-min(t,3.)*3.)+look.z*6.28);
    p.y+=span*beat*.26*(1.-.35*span); p.x*=1.25;
    vec2 way=normalize(f.yz+vec2(sin(look.z*50.),cos(look.z*37.))*.55);
    float run=1.4*t+1.9*t*t/(1.+.22*t);
    at.xz+=way*run; at.y+=2.5*t/(1.+.09*t)+.12*beat*-.3+.4*sin(t*1.3+look.z*9.)*min(1.,t);
    yaw=atan(way.x,way.y)+.3*sin(t*.9+look.z*20.);
    float tilt=.35*exp(-t*.5); p.yz=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p.yz;
    p*=smoothstep(11.,8.,t);
  } else {
    // On the ground: wings folded, now and then it picks something up.
    p.x=wing==0.?p.x:sign(wing)*(.05+.012*span); p.z=wing==0.?p.z:.05-span*.2+p.z*.2;
    float beak=smoothstep(.72,1.,sin(seconds*(1.1+look.z)+look.z*70.));
    float a=beak*.75*smoothstep(-.02,.12,p.z);
    p.y-=a*.13; p.z+=a*.03;
    yaw+=.5*floor(sin(seconds*.31+look.z*44.)*2.);
    p.y+=.03*pow(max(0.,sin(seconds*1.7+look.z*90.)),18.);
  }
  float c=cos(yaw),s=sin(yaw); mat2 r=mat2(c,-s,s,c);
  p.xz=r*p.xz; n.xz=r*n.xz;
  vCloth=uv.y>.8?birdHead:uv.y>.6?birdBack:uv.y>.4?birdTip:mix(birdHead,birdBack,smoothstep(.09,.13,position.y));
  return p+at;
}`

/** A lit material for things that are placed by their own code in the shader. */
function lambert(W, name, code, call, uniforms, own) {
  const m = new W.Lambert({ side: 2, vertexColors: true })
  m.customProgramCacheKey = () => name
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { ownLight: own })
    s.vertexShader =
      code +
      '\n' +
      s.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec3 made=${call}(objectNormal);`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=made;')
    s.fragmentShader =
      'varying vec3 vCloth; uniform float ownLight;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb*=vCloth;',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight+=diffuseColor.rgb*ownLight;\n#include <opaque_fragment>',
        )
  }
  return m
}

/**
 * Put people and birds on the island. `dark` is true at night. The result has
 * `update(cars, me, time, dt, cheer)`.
 */
export function crowd(T, W, n, { dark = false } = {}) {
  const { track, quality } = n
  const roll = W.dice(track.id * 977 + 31)
  const root = new T.Group()
  root.name = 'People and birds'
  n.root.add(root)
  const colour = new T.Color()
  const rgb = hex => {
    const c = colour.set(hex)
    return [c.r, c.g, c.b]
  }
  const pick = list => list[Math.floor(roll() * list.length)]
  const winter = track.region === 3 || track.region === 5
  const palette = PALETTE[track.region] ?? PALETTE[0]
  const own = { value: dark ? 0.16 : 0.05 }
  // Nobody stands in a start gate or in front of a board.
  const boards = bends(track).map(b => b.s)

  const people = []
  for (const [index, spot] of places(track).entries()) {
    const want = [7, 11, 14][quality] - (index ? 1 : 0)
    let put = 0
    for (let q = 0; q < 70 && put < want; q++) {
      const side = spot.side && roll() < 0.8 ? spot.side : roll() < 0.5 ? -1 : 1
      // People stand in groups of two and three.
      const group = Math.floor(roll() * 3)
      const s = spot.s + (((group + 0.5) / 3) * 2 - 1) * spot.reach + (roll() - 0.5) * 2.4
      if (around(s, 0, track.length) < 1.5 || n.covered(s)) continue
      if (boards.some(b => around(b, s, track.length) < 1.4)) continue
      const verge = n.verge(s, side)
      if (verge === 'quay' || verge === 'rail') continue
      const deep =
        verge === 'planter' || verge === 'glass' || verge === 'wall'
          ? 1.2
          : verge === 'dock'
            ? 0.62
            : verge === 'snow'
              ? 0.92
              : 0.8
      const p = n.edge(s, side, deep + roll() * 0.55)
      if (!n.clear(p, 0.5)) continue
      if (people.some(o => Math.hypot(o.p.x - p.x, o.p.z - p.z) < 0.52)) continue
      const y = n.height(p.x, p.z)
      if (y < n.seaLevel + 0.25 || Math.abs(y - p.y) > 1.1) continue
      if (n.props?.some(o => around(o.s, s, track.length) < 0.7 && Math.sign(o.d) === side))
        continue
      p.y = verge === 'planter' || verge === 'dock' ? p.y + 0.24 : y - (winter ? 0.05 : 0.02)
      // Face the road: +z of the shape goes against the way out.
      const face = Math.atan2(-Math.cos(p.yaw) * side, -Math.sin(p.yaw) * side)
      people.push({ p, face: face + (roll() - 0.5) * 0.5, index })
      put++
    }
  }

  // Skaters go round and round on a cleared piece of ice.
  const rink = n.rink
  if (rink)
    for (let q = 0; q < [6, 9, 12][quality]; q++)
      people.push({ p: rink.p, face: q * 2.4, skate: rink.r * (0.38 + 0.5 * roll()) })

  const who = { value: [0, 0, 0, -1] }
  const uniforms = { seconds: n.clock, who }
  if (people.length) {
    const g = personShape(T, quality > 1, winter)
    const m = new T.Instanced(
      g,
      lambert(W, 'rally-person', PERSON, 'person', uniforms, own),
      people.length,
    )
    const list = { place: [], look: [], coat: [], legs: [], hat: [], extra: [], skin: [] }
    const small = new T.Matrix()
    people.forEach(({ p, face, skate = 0 }, k) => {
      m.setMatrixAt(k, small)
      const child = roll() < 0.16
      list.place.push(p.x, p.y, p.z, face)
      list.look.push(roll(), 0.45 + roll() * 0.55, child ? 0.66 : 0.92 + roll() * 0.12, skate)
      list.coat.push(...rgb(pick(palette[0])))
      list.hat.push(...rgb(pick(palette[1])))
      list.legs.push(...rgb(pick(palette[2])))
      list.extra.push(...rgb(pick(palette[3])))
      list.skin.push(...rgb(pick(SKINS)))
    })
    for (const [name, values] of Object.entries(list)) {
      const size = values.length / people.length
      g.setAttribute(name, new T.InstancedAttribute(new Float32Array(values), size))
    }
    m.frustumCulled = false
    m.name = 'People'
    root.add(m)
    // A soft shade under every pair of feet.
    const shades = new T.Instanced(
      new T.Plane(1, 1),
      new T.Shader({
        vertexShader: SHADE_V,
        fragmentShader: SHADE_F,
        transparent: true,
        depthWrite: false,
        side: 2,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      people.length,
    )
    // A skater has none: it would stay behind.
    people.forEach(({ p, skate }, k) => {
      const e = small.elements
      e.fill(0)
      e[0] = e[10] = skate ? 0.001 : 0.62
      e[5] = 1
      e[12] = p.x
      e[13] = p.y + (winter ? 0.09 : 0.045)
      e[14] = p.z
      e[15] = dark ? 0.6 : 0.85
      shades.setMatrixAt(k, small)
    })
    shades.frustumCulled = false
    shades.renderOrder = 2
    shades.name = 'Shade of people'
    root.add(shades)
  }

  // ---- rovers that wait beside the start ----
  const waiting = []
  for (let q = 0; q < 40 && waiting.length < 4; q++) {
    const s = 6 + roll() * 9
    const side = q % 2 ? 1 : -1
    const verge = n.verge(s, side)
    if (n.covered(s) || verge === 'quay' || verge === 'rail' || verge === 'planter') continue
    const p = n.edge(s, side, 1.7 + roll() * 0.5)
    if (!n.clear(p, 1.1) || waiting.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 1.1)) continue
    if (people.some(o => Math.hypot(o.p.x - p.x, o.p.z - p.z) < 0.75)) continue
    p.y = n.height(p.x, p.z)
    if (p.y < n.seaLevel + 0.25) continue
    p.face = Math.atan2(-Math.cos(p.yaw) * side, -Math.sin(p.yaw) * side) + (roll() - 0.5) * 0.9
    waiting.push(p)
  }
  if (waiting.length) {
    const m = new T.Instanced(
      parkedShape(T),
      new W.Lambert({ side: 2, vertexColors: true }),
      waiting.length,
    )
    const matrix = new T.Matrix()
    const spin = new T.Quat()
    const one = new T.V3(1, 1, 1)
    waiting.forEach((p, k) => {
      spin.setFromAxisAngle(new T.V3(0, 1, 0), p.face)
      m.setMatrixAt(k, matrix.compose(p, spin, one))
      m.setColorAt(k, colour.set([0xffffff, 0xffd9a8, 0xcfe6ff, 0xffffff][k]))
    })
    m.receiveShadow = true
    m.frustumCulled = false
    m.name = 'Waiting rovers'
    root.add(m)
  }

  // ---- birds ----
  const flocks = []
  const birds = []
  if (track.theme !== 'tunnel') {
    const many = quality ? 4 : 3
    for (let q = 0; q < many; q++) {
      let s = ((q + 0.35 + roll() * 0.5) / many) * track.length
      for (let k = 0; k < 12 && busy(s); k++) s = (s + 4) % track.length
      if (busy(s)) continue
      const { width } = track.sample(s)
      const mid = (roll() - 0.5) * width
      const flock = { x: 0, z: 0, s, gone: 0 }
      const size = quality ? 7 + Math.floor(roll() * 3) : 6
      for (let k = 0; k < size; k++) {
        const d = clamp(mid + (roll() - 0.5) * 2.6, 0.35 - width, width - 0.35)
        const p = track.sample(s + (roll() - 0.5) * 3, d)
        flock.x += p.x / size
        flock.z += p.z / size
        birds.push({ p, flock: flocks.length, delay: roll(), seed: roll() })
      }
      flocks.push(flock)
    }
  }
  function busy(s) {
    return (
      n.covered(s) ||
      around(s, 0, track.length) < 9 ||
      (track.features ?? []).some(f => around(f.s, s, track.length) < f.length / 2 + 3)
    )
  }
  const flight = { value: Array.from({ length: 4 }, () => [0, 0, 0, 0]).flat() }
  if (birds.length) {
    const crow = track.region === 2 || winter
    const g = birdShape(T)
    const looks = crow ? [0x23242a, 0x16171b, 0x2f2c30] : [0x9fb0bd, 0xfdfdfa, 0x33383e]
    const tone = k => ({ value: new T.Color(looks[k]) })
    const m = new T.Instanced(
      g,
      lambert(
        W,
        'rally-bird',
        BIRD,
        'bird',
        { seconds: n.clock, flight, birdBack: tone(0), birdHead: tone(1), birdTip: tone(2) },
        own,
      ),
      birds.length,
    )
    const matrix = new T.Matrix()
    const place = []
    const look = []
    birds.forEach((b, k) => {
      m.setMatrixAt(k, matrix)
      place.push(b.p.x, b.p.y, b.p.z, roll() * TAU)
      look.push(b.flock, b.delay, b.seed)
    })
    g.setAttribute('place', new T.InstancedAttribute(new Float32Array(place), 4))
    g.setAttribute('look', new T.InstancedAttribute(new Float32Array(look), 3))
    m.frustumCulled = false
    m.name = 'Birds'
    root.add(m)
  }

  const eager = { near: 0 }
  return {
    people: people.length,
    birds: birds.length,
    update(cars, me, time, dt) {
      const car = cars[me]
      const v = who.value
      v[0] = car.x
      v[1] = car.z
      eager.near += (clamp(0.35 + Math.abs(car.speed) / 6) - eager.near) * clamp(dt * 3)
      v[2] = eager.near
      v[3] = 1
      const list = flight.value
      for (let k = 0; k < flocks.length; k++) {
        const flock = flocks[k]
        const at = k * 4
        if (flock.gone) {
          // They come back when nobody is near for a while.
          if (time < flock.gone || time - flock.gone > 14) {
            let far = 1e9
            for (let i = 0; i < cars.length; i++)
              far = Math.min(far, Math.hypot(cars[i].x - flock.x, cars[i].z - flock.z))
            if (far > 32 || time < flock.gone) list[at] = flock.gone = 0
          }
          continue
        }
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i]
          const dx = flock.x - c.x
          const dz = flock.z - c.z
          const far = Math.hypot(dx, dz)
          if (far > 8 || Math.abs(c.speed) < 0.8) continue
          flock.gone = Math.max(1e-3, time)
          list[at] = flock.gone
          list[at + 1] = mix(dx / (far || 1), Math.sin(c.yaw), 0.5)
          list[at + 2] = mix(dz / (far || 1), -Math.cos(c.yaw), 0.5)
          break
        }
      }
    },
  }
}
