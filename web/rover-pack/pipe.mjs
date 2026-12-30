// Tunnels: a round lining of concrete rings, bricks or boards with lamps on both
// sides, damp streaks and moss, a portal at each end and earth on top.
//
// The road shader gets the same lamps (PIPE_LIGHT), so their light falls on wall
// and road alike and stands in the water. The game's own flat roof is not built.

const { PI, abs, cos, sin, max, min, sign, round, ceil, hypot } = Math
const mix = (a, b, t) => a + (b - a) * t
const clamp = (v, a = 0, b = 1) => max(a, min(b, v))
const soft = (a, b, v) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** How far the lining goes on outside the mouth, in metres. */
const OUT = 0.46
/** Most tunnels of one circuit that light the road. */
const MOST = 4

const LOOKS = {
  // Large rings over a road whose sides are the lower part of the pipe.
  pipe: { round: 2, ring: 2, rib: [0.13, 0.055, 2], matter: 9, floor: 1, lamp: [1, 0.67, 0.33] },
  brick: { round: 2.3, ring: 0, rib: [0.4, 0.12, 0], matter: 1, floor: 0, lamp: [1, 0.68, 0.35] },
  duct: { round: 5, ring: 2, rib: [0.1, 0.06, 2], matter: 9, floor: 0, lamp: [0.86, 0.96, 0.9] },
}

/** Shape of one tunnel: plain numbers, no browser code. */
export function tube(track, f) {
  const from = f.s - f.length / 2
  const { length } = f
  const mid = track.sample(f.s)
  const rise = side => track.sample(f.s, side * mid.width).y - track.sample(f.s, 0).y
  const low = min(rise(-1), rise(1))
  const high = max(rise(-1), rise(1))
  const kind = low > 0.8 ? 'pipe' : track.theme === 'tunnel' && high < 0.8 ? 'duct' : 'brick'
  const look = LOOKS[kind]
  const top =
    kind === 'pipe' ? max(4.5, high + 2.8) : kind === 'duct' ? 3.05 : 3.4 + max(0, high) * 0.42
  const rows = max(1, round(length / 4))
  const span = length / rows
  const kept = new Map()
  /** The road at q metres behind the entrance. */
  const slice = q => {
    const key = round(q * 1000)
    let one = kept.get(key)
    if (!one) {
      const at = track.sample(from + q)
      const half = at.width + 0.05
      one = {
        ...{ at, half },
        y: track.sample(from + q, 0).y,
        left: track.sample(from + q, -at.width).y,
        right: track.sample(from + q, at.width).y,
      }
      kept.set(key, one)
    }
    return one
  }
  const e = 2 / look.round
  /** Across and height of the lining: a from 0 (left foot) over PI/2 (crown) to PI. */
  const arch = (o, a) => {
    const c = -cos(a)
    const x = sign(c) * abs(c) ** e
    const foot = mix(o.left, o.right, (x + 1) / 2)
    return [x * o.half, foot + (o.y + top - (o.left + o.right) / 2) * max(0, sin(a)) ** e]
  }
  const world = (o, d, y, ahead = 0) => {
    const { x, z, yaw } = o.at
    return {
      x: x + cos(yaw) * d + sin(yaw) * ahead,
      y,
      z: z + sin(yaw) * d - cos(yaw) * ahead,
    }
  }
  /** Place and direction into the pipe. `out`: metres behind the lining. */
  const point = (q, a, out = 0) => {
    const o = slice(q)
    const [d, y] = arch(o, a)
    const [d0, y0] = arch(o, max(0, a - 0.02))
    const [d1, y1] = arch(o, min(PI, a + 0.02))
    const l = hypot(d1 - d0, y1 - y0) || 1
    const nd = (y1 - y0) / l
    const ny = -(d1 - d0) / l
    const p = world(o, d - nd * out, y - ny * out)
    const { yaw } = o.at
    p.n = [cos(yaw) * nd, ny, sin(yaw) * nd]
    p.d = d - nd * out
    p.up = y - ny * out - mix(o.left, o.right, clamp(d / o.half / 2 + 0.5))
    return p
  }
  /** Where the lamps hang: the angle at which the lining is `wish` metres above the road's edge. */
  const angle = (q, side) => {
    const o = slice(q)
    const edge = side < 0 ? o.left : o.right
    const wish = min(kind === 'pipe' ? 1.15 : 1.75, (o.y + top - edge) * 0.62)
    let a = 0
    while (a < PI / 2 && arch(o, side < 0 ? a : PI - a)[1] - edge < wish) a += 0.01
    return side < 0 ? a : PI - a
  }
  const lamps = []
  for (let k = 0; k < rows; k++)
    for (const side of [-1, 1]) {
      const q = (k + 0.5) * span
      const a = angle(q, side)
      lamps.push({ q, a, side, ...point(q, a, -0.2) })
    }
  return {
    ...{ track, from, length, kind, look, top, rows, span, lamps },
    slice,
    point,
    world,
    angle,
  }
}

/** The tunnels of a circuit that get a lining. Glass roofs stay as they are. */
export const tubes = track =>
  track.theme === 'glass'
    ? []
    : (track.features ?? []).filter(f => f.type === 'tunnel').map(f => tube(track, f))

// ---- light, for the lining and for the road ----
export const PIPE_LIGHT = (count, lamps) => `
#define PIPES ${count}
uniform vec4 pipeSpan[${count}]; // start, length, metres between lamps, number of the first lamp
uniform vec4 pipeLamp[${lamps}]; // place, and 1 when the floor belongs to the pipe
uniform vec3 pipeTone;
// Light of the lamps next to a place q metres behind the entrance.
vec3 pipeLamps(vec3 at,vec3 n,vec3 eye,float q,vec4 span,float gloss,out vec3 shine){
  vec3 back=reflect(-eye,n);
  float sum=0.,glint=0.;
  int near=int(floor(q/span.z)),last=int(span.y/span.z+.5)-1;
  for(int i=-1;i<=1;i++){
    int row=near+i;
    if(row<0||row>last) continue;
    float away=(q/span.z-float(row)-.5)/1.5;
    float fade=max(0.,1.-away*away);
    fade*=fade;
    for(int side=0;side<2;side++){
      vec3 d=pipeLamp[int(span.w+.5)+row*2+side].xyz-at;
      float far=dot(d,d);
      vec3 l=d*inversesqrt(far);
      sum+=fade*(.16+.84*max(0.,dot(n,l)))/(.55+far);
      if(gloss>0.) glint+=fade*pow(max(0.,dot(back,l)),gloss)/(1.+far*.04);
    }
  }
  shine=pipeTone*glint;
  return pipeTone*sum;
}
// What is left of the light of the sky.
float pipeSky(float q,float len){
  float a=max(0.,q),b=max(0.,len-q);
  return min(1.,1./(1.+a*a*.3)+1./(1.+b*b*.3));
}
`

/** The same lamps as uniforms of the road. */
export function pipeUniforms(T, list) {
  const some = list.slice(0, MOST)
  const lamps = some.flatMap(t => t.lamps.map(l => new T.V4(l.x, l.y, l.z, t.look.floor)))
  let first = 0
  const spans = some.map(t => {
    const v = new T.V4(t.from, t.length, t.span, first)
    first += t.lamps.length
    return v
  })
  const tone = some[0].look.lamp.map(v => v * POWER)
  return {
    pipeSpan: { value: spans },
    pipeLamp: { value: lamps },
    pipeTone: { value: new T.V3(...tone) },
  }
}
const POWER = 3.4

export const VERTEX = `
attribute vec3 own; // what it is, metres above the edge of the road, tone or direction of the road
varying vec3 vPlace;
varying vec3 vTurn;
varying vec3 vOwn;
varying vec2 vRoll;
#include <fog_pars_vertex>
void main(){
  vPlace=position; vTurn=normal; vOwn=own; vRoll=uv;
  vec4 mvPosition=viewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
`
export const FRAGMENT = (matter, ring, lamps) => `
uniform sampler2D stones;
uniform sampler2D relief;
uniform sampler2D noise;
uniform vec3 lightSky;
uniform float moss;
varying vec3 vPlace;
varying vec3 vTurn;
varying vec3 vOwn;
varying vec2 vRoll;
#include <common>
#include <fog_pars_fragment>
${PIPE_LIGHT(1, lamps)}
vec3 tile(sampler2D map,float kind,vec2 st,vec2 dx,vec2 dy){
  vec2 cell=vec2(mod(kind,4.),floor(kind*.25));
  return textureGrad(map,(cell+.015625+fract(st)*.96875)*.25,dx*.2421875,dy*.2421875).rgb;
}
void main(){
  float q=vRoll.x,len=pipeSpan[0].y,up=vOwn.y;
  vec3 eye=normalize(cameraPosition-vPlace);
  vec3 n=normalize(vTurn);
  vec2 dx=dFdx(vRoll),dy=dFdy(vRoll);
  float pixel=max(length(dx),length(dy));
  vec3 colour;
  float gloss=0.,wet=0.;
  if(vOwn.x>1.5){
    // Lamp glass, metal, painted pipes.
    if(vOwn.x>2.5){
      float face=.55+.45*max(0.,dot(n,eye));
      gl_FragColor=vec4(pipeTone*(.55+.5*face)*vOwn.z,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    colour=vOwn.z<.5?vec3(.075,.078,.08):vOwn.z<1.5?vec3(.42,.17,.045):vec3(.30,.32,.32);
    gloss=26.; wet=.35;
  } else {
    vec3 cloud=texture2D(noise,vRoll*.17+vec2(.13*vOwn.x,.0)).rgb;
    vec3 grain=texture2D(noise,vRoll*.61).rgb;
    // Water runs down from joints and cracks: narrow long streaks.
    float run=texture2D(noise,vec2(q*.43,up*.035+.31)).g;
    float run2=texture2D(noise,vec2(q*1.37,up*.09+.7)).r;
    vec3 far=vec3(tile(stones,${matter}.,vRoll*${matter === 1 ? '.62' : '.40'},dx*${matter === 1 ? '.62' : '.40'},dy*${matter === 1 ? '.62' : '.40'}));
    vec3 bump=tile(relief,${matter}.,vRoll*${matter === 1 ? '.62' : '.40'},dx*${matter === 1 ? '.62' : '.40'},dy*${matter === 1 ? '.62' : '.40'});
    colour=far*${matter === 1 ? 'vec3(1.05,.96,.90)' : 'vec3(.80,.77,.70)'}*(.78+.42*cloud.g);
    vec3 along=vec3(sin(vOwn.z),0.,-cos(vOwn.z)),around=cross(along,n);
    vec2 lean=(bump.xy*2.-1.)*.55;
    float gap=0.,by=9.;
${
  ring
    ? `
    float turn=mod(q+${(ring / 2).toFixed(1)},${ring.toFixed(1)})-${(ring / 2).toFixed(1)};
    by=abs(turn);
    gap=(1.-smoothstep(.013,.013+max(.01,pixel),by))*(1.-step(.5,vOwn.x));
    lean.x+=clamp(turn*24.,-1.,1.)*(1.-smoothstep(.0,.05,by))*.7;
    // Every ring is a casting of its own.
    float mould=fract(sin(floor((q+${(ring * 40).toFixed(1)})/${ring.toFixed(1)})*12.9898)*43758.5453);
    colour*=.84+.3*mould;`
    : ''
}
    float streak=smoothstep(.50,.72,run*.72+run2*.34+.14*exp(-by*5.));
    streak*=.35+.65*smoothstep(3.2,.6,up);
    float foot=1.-smoothstep(.0,1.15,up+(cloud.r-.5)*1.5);
    wet=clamp(streak*.95+foot*.6,0.,1.);
    colour*=1.-.58*wet;
    // Lime that the water left behind.
    colour+=vec3(.17,.165,.15)*smoothstep(.60,.72,run2)*smoothstep(.45,.6,run)*(1.-foot)*.8;
    // Moss where it is wet and some light comes in.
    float green=moss*smoothstep(.42,.80,foot*.78+streak*.30+(grain.g-.5)*.75+.30*pipeSky(q,len));
    vec3 cushion=tile(stones,13.,vRoll*.55,dx*.55,dy*.55);
    colour=mix(colour,cushion*vec3(.62,.80,.42)*(.7+.7*grain.r),green*.92);
    colour*=1.-.72*gap;
    wet*=1.-.7*green;
    lean+=(grain.gb-.5)*1.1*green;
    n=normalize(n+along*lean.x+around*lean.y);
    gloss=mix(9.,46.,wet);
    wet*=.6;
  }
  vec3 shine;
  vec3 light=pipeLamps(vPlace,n,eye,q,pipeSpan[0],gloss,shine);
  // The light goes from wall to wall, and the day looks in at both ends.
  float inside=smoothstep(-1.5,2.5,q)*smoothstep(-1.5,2.5,len-q);
  light+=pipeTone*.045*(.6+.4*inside);
  light+=lightSky*pipeSky(q,len)*(.62+.25*n.y)*.9;
  float rim=pow(1.-max(0.,dot(eye,normalize(vTurn))),3.);
  gl_FragColor=vec4(colour*light+shine*wet*(.05+.5*rim)*.35,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/** Triangles with places, directions, metres along and around, and `own`. */
function sheets() {
  const at = []
  const normal = []
  const roll = []
  const own = []
  const index = []
  const api = {
    ...{ at, normal, roll, own, index },
    vertex(p, n, u, v, kind, up, tone = 0) {
      at.push(p.x, p.y, p.z)
      normal.push(...n)
      roll.push(u, v)
      own.push(kind, up, tone)
      return at.length / 3 - 1
    },
    /** `put(i, j)` returns the number of a vertex. The front is where the directions point. */
    grid(cols, rows, put) {
      const first = at.length / 3
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) put(i, j)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = first + j * (cols + 1) + i
          api.face(a, a + 1, a + cols + 2, a + cols + 1)
        }
    },
    face(a, b, c, d) {
      const p = k => [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]]
      const [o, r, s] = [p(a), p(c), [p(b), p(d)]]
      // Two diagonals span the face.
      const u = r.map((v, k) => v - o[k])
      const w = s[1].map((v, k) => v - s[0][k])
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      const n = [0, 1, 2].map(k => normal[a * 3 + k] + normal[c * 3 + k])
      if (x[0] * n[0] + x[1] * n[1] + x[2] * n[2] >= 0) index.push(a, b, c, a, c, d)
      else index.push(a, c, b, a, d, c)
    },
    /** A box: middle, three axes with their half lengths. */
    box(p, axes, half, q, kind, up, tone) {
      const to = (...k) => {
        const o = [p.x, p.y, p.z].map(
          (v, m) =>
            v +
            axes[0][m] * k[0] * half[0] +
            axes[1][m] * k[1] * half[1] +
            axes[2][m] * k[2] * half[2],
        )
        return { x: o[0], y: o[1], z: o[2] }
      }
      for (let k = 0; k < 3; k++)
        for (const s of [-1, 1]) {
          const n = axes[k].map(v => v * s)
          const ids = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([a, b]) => {
            const w = [0, 0, 0]
            w[k] = s
            w[(k + 1) % 3] = a
            w[(k + 2) % 3] = b
            return api.vertex(to(...w), n, q, 0, kind, up, tone)
          })
          api.face(...ids)
        }
    },
  }
  return api
}

/** The lining with ribs, lamps and cables as one mesh. */
export function lining(t, quality) {
  const g = sheets()
  const { point, slice, length, look, span, kind } = t
  const cols = [20, 30, 40][quality] ?? 30
  const rows = ceil((length + 2 * OUT) / 0.8)
  const angles = Array.from({ length: cols + 1 }, (_, i) => (i / cols) * PI)
  // Metres around, measured once in the middle.
  const around = [0]
  for (let i = 1; i <= cols; i++) {
    const [a, b] = [point(length / 2, angles[i - 1]), point(length / 2, angles[i])]
    around.push(around[i - 1] + hypot(a.x - b.x, a.y - b.y, a.z - b.z))
  }
  g.grid(cols + 2, rows, (i, j) => {
    const q = -OUT + ((length + 2 * OUT) * j) / rows
    const k = clamp(i - 1, 0, cols)
    const p = point(q, angles[k])
    // The foot goes on below the edge of the road.
    const deep = i === 0 || i === cols + 2 ? 0.3 : 0
    p.y -= deep
    g.vertex(p, p.n, q, around[k] + (i ? deep : -deep), 0, p.up - deep, slice(q).at.yaw)
  })
  // Ribs stand out of the wall and show how it bends.
  const [wide, thick, every] = look.rib
  const step = every || span
  for (let q = step; q < length - 0.3; q += step) {
    for (const [from, to, inner] of [
      [-1, -1, 0],
      [-1, 1, 1],
      [1, 1, 0],
    ])
      g.grid(cols, 1, (i, j) => {
        const side = (j ? to : from) * wide * 0.5
        const depth = inner ? thick : j ? thick : -0.01
        const p = point(q + side, angles[i], -depth)
        const { yaw } = slice(q).at
        const n = inner ? p.n : [sin(yaw) * from, 0, -cos(yaw) * from]
        const u = q + side + (inner ? 0 : from * depth)
        g.vertex(p, n, u, around[i], 1, max(0.02, p.up), yaw)
      })
  }
  // Cables along both walls, thicker pipes in a duct.
  const lines = [[0.018, 0.17, 0]]
  if (kind === 'duct') lines.push([0.075, 0.42, 1], [0.05, 0.62, 2])
  const long = ceil(length / 0.8)
  for (const side of [-1, 1])
    for (const [r, above, tone] of lines) {
      const sides = quality ? 6 : 4
      g.grid(sides, long, (i, j) => {
        const q = 0.05 + ((length - 0.1) * j) / long
        const a = t.angle(q, side)
        const turn = above / 2.6
        const p = point(q, side < 0 ? a + turn : a - turn, -(r + 0.025))
        const w = (i / sides) * 2 * PI
        const tangent = cross(p.n, [sin(slice(q).at.yaw), 0, -cos(slice(q).at.yaw)])
        const n = p.n.map((v, k) => v * cos(w) + tangent[k] * sin(w))
        g.vertex({ x: p.x + n[0] * r, y: p.y + n[1] * r, z: p.z + n[2] * r }, n, q, 0, 2, 1, tone)
      })
    }
  for (const l of t.lamps) {
    const { yaw } = slice(l.q).at
    const ahead = [sin(yaw), 0, -cos(yaw)]
    const p = point(l.q, l.a, -0.075)
    const axes = [ahead, p.n, cross(ahead, p.n)]
    g.box(p, axes, [0.19, 0.045, 0.06], l.q, 3, 1, 1)
    g.box(point(l.q, l.a, -0.018), axes, [0.235, 0.02, 0.095], l.q, 2, 1, 0)
    if (quality)
      for (const k of [-0.13, 0, 0.13]) {
        const o = point(l.q, l.a, -0.08)
        o.x += ahead[0] * k
        o.z += ahead[2] * k
        g.box(o, axes, [0.007, 0.05, 0.068], l.q, 2, 1, 0)
      }
  }
  return g
}
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** Portals and the earth above, in the big meshes of the scenery. `plant` sets a fern. */
function outside(t, n, plant) {
  const { point, slice, length, kind, look, world, top } = t
  const { quality, track } = n
  const cols = quality ? 28 : 18
  const shell = kind === 'duct' || track.region === 4
  const land = n.style.snow ? 5 : track.region === 1 ? 3 : 13
  const white = 16777215
  const stone = kind === 'pipe' ? 14273460 : 13615520
  const crown = q => slice(q).y + top
  // Room for the slope of the earth on both sides, up to three metres.
  const room = [-1, 1].map(side => {
    let x = shell ? 0.62 : 3.1
    for (let q = 0; q <= length; q += 1)
      while (x > 0.62) {
        const o = slice(q)
        const p = world(o, side * (o.half + x), 0)
        if (n.clear(p, 0.35)) break
        x -= 0.25
      }
    return x
  })
  const reach = (o, side) => o.half + room[side < 0 ? 0 : 1]
  const ground = (o, side) => {
    const p = world(o, side * reach(o, side), 0)
    const edge = side < 0 ? o.left : o.right
    return shell ? edge - 3 : min(edge + 0.5, n.height(p.x, p.z))
  }
  const hill = (q, x, more) => {
    const o = slice(q)
    const side = x < 0 ? -1 : 1
    const foot = ground(o, side) - 0.35
    const d = abs(x)
    return [side * d * reach(o, side), foot + (crown(q) + more - foot) * (1 - d ** 2.4) ** 0.62]
  }
  for (const end of [0, 1]) {
    const q = end ? length : 0
    const o = slice(q)
    const out = end ? 1 : -1
    const data = n.batch('structure', o.at)
    const put = (d, y, off, u, v, colour = stone, matter = look.matter) =>
      data.vertex(world(o, d, y, out * off), colour, matter, u, v)
    const ring = (a, r, off) => {
      const p = point(q, a, r)
      return { d: p.d, y: p.y, off }
    }
    // The collar: a thick ring in front of the wall. Its feet stand in the ground.
    const sweep = rows => {
      data.grid(cols + 2, rows.length - 1, (x, y, i, j) => {
        const a = (clamp(i - 1, 0, cols) / cols) * PI
        const [r, off, v] = rows[j]
        const p = ring(a, r, off)
        const down = i === 0 || i === cols + 2 ? 0.7 : 0
        put(p.d, p.y - down, off, v, (i / cols) * PI * (o.half + top) * 0.5)
      })
    }
    const face = [
      [0.42, OUT, 0.42],
      [-0.005, OUT, 0],
    ]
    const back = [
      [0.42, 0.12, 0.34],
      [0.42, OUT, 0],
    ]
    if (end) {
      face.reverse()
      back.reverse()
    }
    sweep(face)
    sweep(back)
    if (shell) continue
    // The wall around it holds the earth. Its top follows the hill.
    const wall = (rows, flip) =>
      data.grid(cols, rows.length - 1, (x, y, i, j) => {
        const row = rows[flip ? rows.length - 1 - j : j]
        const a = (i / cols) * PI
        const c = -cos(a)
        const [d1, y1] = hill(q, sign(c) * abs(c) ** 0.8, 0.62)
        const p = ring(a, 0.3, 0)
        const [d, h] = row[0] ? [d1, y1 + row[2]] : [p.d, p.y - (i === 0 || i === cols ? 0.7 : 0)]
        const matter = kind === 'pipe' ? 8 : look.matter
        put(d, h, row[1], d * 0.55, h * 0.55 + row[1], kind === 'pipe' ? 12171184 : stone, matter)
      })
    wall(
      [
        [1, 0.3, 0],
        [0, 0.3, 0],
      ],
      end,
    )
    wall(
      [
        [1, -0.06, -0.45],
        [1, -0.06, 0],
        [1, 0.3, 0],
      ],
      end,
    )
  }
  const o = slice(length / 2)
  const data = n.batch('structure', o.at)
  const rows = ceil(length / 1.1)
  const wide = quality ? 26 : 16
  const wave = (x, z) => sin(x * 1.7 + z * 0.6) * 0.5 + sin(z * 2.3 - x * 0.9) * 0.5
  if (shell)
    data.grid(cols + 2, rows, (x, y, i, j) => {
      const q = 0.1 + ((length - 0.2) * j) / rows
      const p = point(q, (clamp(i - 1, 0, cols) / cols) * PI, 0.4)
      p.y -= i === 0 || i === cols + 2 ? 3.2 : 0
      data.vertex(p, stone, 9, (i / cols) * 8 * 0.45, q * 0.45)
    })
  else
    data.grid(wide, rows, (x, y, i, j) => {
      const q = (length * j) / rows
      const c = -cos((i / wide) * PI)
      const [d, h] = hill(q, sign(c) * abs(c) ** 0.8, 0.5)
      const p = world(slice(q), d, h)
      const edge = min(j, rows - j) ? 1 : 0
      p.y += wave(p.x, p.z) * 0.1 * edge * (1 - abs(c) ** 8)
      data.vertex(p, white, land, p.x * 0.22, p.z * 0.22)
    })
  if (!plant || shell || !n.style.forest) return
  // Ferns on the slope and at the feet of the portals. They have their own dice,
  // so everything that the game sets after them stays where it is.
  const { rand } = n
  let seed = track.id * 97 + 5
  n.rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let k = 0; k < (quality ? 34 : 16); k++) {
    const side = k % 2 ? -1 : 1
    const front = k < 8
    const q = front ? (k & 2 ? -0.75 : length + 0.75) : 0.4 + n.rand() * (length - 0.8)
    const x = side * (front ? 0.72 + 0.2 * n.rand() : 0.2 + 0.72 * n.rand())
    const s = slice(clamp(q, 0, length))
    const [d, h] = hill(clamp(q, 0, length), x, 0.5)
    const p = world(s, d, h, front ? (q < 0 ? q : q - length) : 0)
    if (front) p.y = n.height(p.x, p.z)
    plant(n, p, 0.5 + 0.5 * n.rand(), 3)
  }
  n.rand = rand
}

export function pipe(host, pack) {
  const T = { ...host.T, Data: host.Data }
  const known = new WeakMap()
  const all = track => {
    if (!known.has(track)) known.set(track, tubes(track))
    return known.get(track)
  }
  pack.pipes = all
  /** Build a tunnel. False: the game builds its own roof. */
  pack.pipe = (n, feature, plant) => {
    const list = all(n.track)
    const k = list.findIndex(t => abs(t.from + t.length / 2 - feature.s) < 0.01)
    const t = list[k]
    if (!t) return false
    if (!k) Object.assign(n.roadUniforms, pipeUniforms(T, list))
    const g = lining(t, n.quality)
    const shape = new T.Geometry()
    shape.setAttribute('position', new T.Attribute(new Float32Array(g.at), 3))
    shape.setAttribute('normal', new T.Attribute(new Float32Array(g.normal), 3))
    shape.setAttribute('uv', new T.Attribute(new Float32Array(g.roll), 2))
    shape.setAttribute('own', new T.Attribute(new Float32Array(g.own), 3))
    shape.setIndex(new T.Attribute(new Uint16Array(g.index), 1))
    const own = pipeUniforms(T, [t])
    const material = new T.Shader({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT(t.look.matter, t.look.ring, t.lamps.length),
      uniforms: {
        ...own,
        stones: { value: n.maps.matter },
        relief: { value: n.maps.relief },
        noise: { value: n.maps.noise },
        lightSky: n.roadUniforms.lightSky,
        moss: {
          value: n.style.snow ? 0 : t.kind === 'pipe' ? 1 : n.track.region === 1 ? 0.25 : 0.6,
        },
        fogColor: { value: new T.Color(0) },
        fogDensity: { value: 0 },
      },
      fog: true,
    })
    const mesh = new T.Mesh(shape, material)
    mesh.name = 'Tunnel lining'
    mesh.matrixAutoUpdate = false
    mesh.castShadow = true
    n.root.add(mesh)
    outside(t, n, plant)
    // The glow around each lamp, together with all other bulbs of the circuit.
    const [r, gr, b] = t.look.lamp
    const colour = (round(r * 255) << 16) | (round(gr ** 0.6 * 255) << 8) | round(b ** 0.6 * 255)
    for (const l of t.lamps) n.spark?.(l, colour, 0.62, 0.3)
    return true
  }
  /** How far a glass roof must rise where the road climbs at its sides. */
  pack.roofLift = (track, s, f) => {
    const o = track.sample(s)
    const y = track.sample(s, 0).y
    return max(0, track.sample(s, (f < 0 ? -1 : 1) * o.width).y - y - 1.1) * abs(f)
  }
  /** Name of the variant of the road shader: number of tunnels and lamps. */
  pack.pipeKind = track => {
    const list = all(track).slice(0, MOST)
    return list.length ? [list.length, list.reduce((v, t) => v + t.lamps.length, 0)] : null
  }
}
