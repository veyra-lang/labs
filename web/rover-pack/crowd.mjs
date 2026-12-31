// People and birds. People stand behind the edge of the road at three places a
// lap: the start, the best jump and the hardest bend. They turn to the rovers and
// cheer when they pass. Birds sit on the road and fly off when a rover comes.
//
// All motion is in the shader. A frame sends a few numbers, not a buffer.
import { Mold, SHADE_F, SHADE_V } from './goods.mjs'
import { jumps } from './course/bends.mjs'
import { bends } from './signs.mjs'
import { CLOTH, DOG, PERSON, POSE, dogLook, dogShape, dressed, personShape } from './people.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const around = (a, b, length) => {
  const d = Math.abs(a - b) % length
  return Math.min(d, length - d)
}

/**
 * The three places of a lap where people stand: [{ s, side, reach }]. `free(s, side)`
 * tells whether there is ground to stand on beside the road.
 */
export function places(track, free = () => true) {
  const list = [{ s: 3.5, side: 0, reach: 9 }]
  const add = (s, side, reach) => {
    const far = list.length < 3 && list.every(p => around(p.s, s, track.length) > 22)
    if (far) list.push({ s, side, reach })
    return far
  }
  // The people on the lake watch from the ice.
  if (track.marks?.lake) add(track.marks.lake + 46, 0, 5)
  // Beside the run to the jump, where the wheels leave the road. Never where they come down.
  const run = [-7, -5.5, -4, -2.5, -1]
  for (const j of jumps(track)) {
    const room = side => run.filter(m => free(j.s + m, side)).length
    const [left, right] = [room(-1), room(1)]
    if (Math.max(left, right) < 3) continue
    if (add(j.s - 4, Math.min(left, right) > 2 ? 0 : left > right ? -1 : 1, 2.2)) break
  }
  const hard = [...bends(track)].sort((a, b) => b.arrows - a.arrows)
  for (const b of hard) add(b.s, b.side, 5)
  // A circuit without them has two calm places at a third and two thirds.
  for (const t of [0.36, 0.68, 0.52]) add(t * track.length, 0, 5)
  return list
}

// ---- shapes ----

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
function lambert(W, name, code, call, uniforms, own, cloth = null) {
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
      (cloth?.code ?? 'varying vec3 vCloth;') +
      ' uniform float ownLight;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\ndiffuseColor.rgb*=${cloth?.call ?? 'vCloth'};`,
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight+=diffuseColor.rgb*ownLight;\n#include <opaque_fragment>',
        )
  }
  return m
}

/**
 * What stands near the places where people gather: walls, trunks, tables. The
 * result says if there is something at a point between the knees and the head.
 */
function solid(n, spots) {
  const CELL = 0.25
  const cells = new Set()
  const heights = new Map()
  const key = (x, z) => Math.round(x / CELL) * 65536 + Math.round(z / CELL)
  const middles = spots.map(o => n.track.sample(o.s))
  const near = (x, z) => middles.some(m => Math.abs(m.x - x) < 17 && Math.abs(m.z - z) < 17)
  n.root.traverse(o => {
    if (!/^Rally (structure|foliage|glass|cable)/.test(o.name)) return
    const P = o.geometry.attributes.position.array
    const I = o.geometry.index?.array
    const total = I ? I.length : P.length / 3
    for (let t = 0; t < total; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => (I ? I[t + k] : t + k) * 3)
      if (!near(P[a], P[a + 2])) continue
      const long = Math.max(
        Math.abs(P[a] - P[b]) + Math.abs(P[a + 2] - P[b + 2]),
        Math.abs(P[a] - P[c]) + Math.abs(P[a + 2] - P[c + 2]),
        Math.abs(P[b] - P[c]) + Math.abs(P[b + 2] - P[c + 2]),
      )
      const high = Math.max(P[a + 1], P[b + 1], P[c + 1])
      const low = Math.min(P[a + 1], P[b + 1], P[c + 1])
      const parts = Math.min(40, Math.ceil(Math.max(long, high - low) / (CELL * 0.8)))
      for (let u = 0; u <= parts; u++)
        for (let v = 0; v <= parts - u; v++) {
          const [p, q] = [u / parts, v / parts]
          const at = k => P[a + k] + (P[b + k] - P[a + k]) * p + (P[c + k] - P[a + k]) * q
          const [x, y, z] = [at(0), at(1), at(2)]
          const cell = key(x, z)
          if (cells.has(cell)) continue
          let ground = heights.get(cell)
          if (ground === undefined) heights.set(cell, (ground = n.height(x, z)))
          if (y - ground > 0.45 && y - ground < 1.9) cells.add(cell)
        }
    }
  })
  return (p, r) => {
    for (const x of [-r, 0, r])
      for (const z of [-r, 0, r]) if (cells.has(key(p.x + x, p.z + z))) return true
    return false
  }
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
  const coast = track.region === 1
  const own = { value: dark ? 0.16 : 0.05 }
  // Nobody stands in a start gate or in front of a board.
  const boards = bends(track).map(b => b.s)

  const people = []
  const dogs = []
  const spots = places(track, (s, side) => {
    if (n.covered(s) || ['quay', 'rail', 'dock'].includes(n.verge(s, side))) return false
    const p = n.edge(s, side, 1.9)
    const y = n.height(p.x, p.z)
    return n.clear(p, 0.55) && y > n.seaLevel + 0.25 && Math.abs(y - p.y) < 1.1
  })
  const full = solid(n, spots)
  /** A place beside the road where a person can stand, or null. */
  const stand = (s, side, out) => {
    if (around(s, 0, track.length) < 1.5 || n.covered(s)) return null
    if (boards.some(b => around(b, s, track.length) < 1.4)) return null
    const verge = n.verge(s, side)
    if (verge === 'quay' || verge === 'rail' || verge === 'dock') return null
    // Behind the plants or the bank of snow, never nearer to the road than 1.55 m.
    const p = n.edge(s, side, 1.55 + out)
    if (!n.clear(p, 0.55) || full(p, 0.2)) return null
    if (people.some(o => Math.hypot(o.p.x - p.x, o.p.z - p.z) < 0.5)) return null
    const y = n.height(p.x, p.z)
    if (y < n.seaLevel + 0.25 || Math.abs(y - p.y) > 1.1) return null
    if (n.props?.some(o => around(o.s, s, track.length) < 0.7 && Math.sign(o.d) === side))
      return null
    p.y = verge === 'planter' && out < 0.2 ? Math.max(y, p.y + 0.24) : y - (winter ? 0.05 : 0.01)
    // Face the road: +z of the shape goes against the way out.
    p.face = Math.atan2(-Math.cos(p.yaw) * side, -Math.sin(p.yaw) * side)
    return p
  }
  spots.forEach((spot, index) => {
    const want = [6, 10, 13][quality] - (index ? 1 : 0)
    let put = 0
    for (let q = 0; q < 40 && put < want; q++) {
      // Families and friends: two to four close together, turned a little to each other.
      const side = spot.side && roll() < 0.8 ? spot.side : roll() < 0.5 ? -1 : 1
      const middle = spot.s + (roll() * 2 - 1) * (spot.reach + 1)
      const many = Math.min(want - put, 2 + Math.floor(roll() * 2.6))
      const back = roll() * 0.75
      const kid = many > 2 || roll() < 0.35 ? Math.floor(roll() * many) : -1
      let here = 0
      for (let k = 0; k < many; k++) {
        const off = k - (many - 1) / 2
        const child = k === kid
        const s = middle + off * (0.6 + roll() * 0.16)
        const p = stand(s, side, child ? back * 0.5 : back + Math.abs(off) * -0.12 + roll() * 0.3)
        if (!p) continue
        const face = p.face + off * side * 0.2 + (roll() - 0.5) * 0.35
        // On the coast some sit on a towel, and some come from the water with a board.
        const way = roll()
        const role =
          coast && way < 0.34 ? POSE.sit : coast && !child && way > 0.76 ? POSE.carry : null
        people.push({ p, face, index, wears: dressed(roll, track.region, { child, role }) })
        put++
        here++
      }
      if (here > 1 && dogs.filter(d => d.index === index).length < (quality ? 2 : 1)) {
        const p = stand(middle + (many / 2 + 0.35), side, back * 0.6)
        if (p) dogs.push({ p, face: p.face + (roll() - 0.5) * 1.6, index })
      }
    }
  })

  // Two or three friends stroll to and fro behind the others.
  spots.forEach((spot, index) => {
    for (let q = 0, put = 0; q < 24 && put < (quality ? 2 : 1); q++) {
      const side = spot.side || (roll() < 0.5 ? -1 : 1)
      const walk = 2.2 + roll() * 1.6
      const middle = spot.s + (roll() * 2 - 1) * (spot.reach + 7)
      const out = 1.2 + roll() * 1.3
      const ends = [-1, 1].map(e => stand(middle + e * walk, side, out))
      if (!ends[0] || !ends[1]) continue
      const [a, b] = ends
      const p = a.clone().lerp(b, 0.5)
      const long = Math.hypot(b.x - a.x, b.z - a.z) / 2
      let free = Math.abs(a.y - b.y) < 0.16
      for (let k = 0; k <= 8 && free; k++) {
        const c = a.clone().lerp(b, k / 8)
        free =
          n.clear(c, 1.1) &&
          !full(c, 0.25) &&
          Math.abs(n.height(c.x, c.z) - p.y) < 0.14 &&
          !people.some(o => Math.hypot(o.p.x - c.x, o.p.z - c.z) < 0.6 + (o.walk ?? 0))
      }
      if (!free) continue
      const face = Math.atan2(b.x - a.x, b.z - a.z)
      const role = coast && roll() < 0.5 ? POSE.carry : null
      const wears = dressed(roll, track.region, { skate: -long, role })
      people.push({ p, face, index, wears, walk: long })
      put++
    }
  })

  // On the coast people stand on boards on the water and paddle along the shore.
  if (coast)
    for (let q = 0, put = 0; q < 80 && put < [2, 3, 4][quality]; q++) {
      const s = roll() * track.length
      const p = n.edge(s, roll() < 0.5 ? -1 : 1, 6 + roll() * 9)
      const walk = 4 + roll() * 4
      const face = p.yaw + (roll() - 0.5) * 0.5 + Math.PI
      const wet = [-1, -0.5, 0, 0.5, 1].every(e => {
        const x = p.x + Math.sin(face) * e * (walk + 1.6)
        const z = p.z + Math.cos(face) * e * (walk + 1.6)
        return n.height(x, z) < n.seaLevel - 0.35 && n.nearest(x, z).distance > 3
      })
      if (!wet || people.some(o => o.index === 3 && o.p.distanceTo(p) < 14)) continue
      p.y = n.seaLevel + 0.07
      const wears = dressed(roll, track.region, { skate: -walk, role: POSE.paddle })
      people.push({ p, face, index: 3, wears, walk })
      put++
    }

  // Skaters go round and round on a cleared piece of ice.
  const rink = n.rink
  if (rink)
    for (let q = 0; q < [6, 9, 12][quality]; q++) {
      const skate = rink.r * (0.38 + 0.5 * roll())
      const wears = dressed(roll, track.region, { skate, child: roll() < 0.3 })
      people.push({ p: rink.p, face: q * 2.4, index: 3, wears, skate })
    }

  const who = { value: [0, 0, 0, -1] }
  const uniforms = { seconds: n.clock, who }
  /** Many copies of one shape, each with its own numbers, and a true sphere around them. */
  const many = (shape, material, list, numbers, name) => {
    const g = new T.Geometry()
    const still = new T.Matrix()
    for (const [key, a] of Object.entries(shape.attributes)) g.setAttribute(key, a)
    g.setIndex(shape.index)
    const m = new T.Instanced(g, material, list.length)
    const all = {}
    list.forEach((one, k) => {
      m.setMatrixAt(k, still)
      const own = { place: [one.p.x, one.p.y, one.p.z, one.face], ...numbers(one) }
      for (const [key, v] of Object.entries(own)) (all[key] ??= []).push(...v)
    })
    for (const [key, v] of Object.entries(all))
      g.setAttribute(key, new T.InstancedAttribute(new Float32Array(v), v.length / list.length))
    const middle = new T.V3()
    for (const { p } of list) middle.add(p)
    middle.multiplyScalar(1 / list.length)
    let r = 0
    for (const { p, skate = 0, walk = 0 } of list)
      r = Math.max(r, middle.distanceTo(p) + skate + walk + 2.4)
    g.computeBoundingSphere()
    m.boundingSphere = g.boundingSphere.clone()
    m.boundingSphere.center.copy(middle)
    m.boundingSphere.radius = r
    m.name = name
    root.add(m)
  }
  if (people.length) {
    const shape = personShape(T, quality, coast)
    const cloth = { code: CLOTH, call: 'dress(vAt,vWho,vCloth,vTrim,.5*length(fwidth(vAt)))' }
    const material = lambert(W, 'rally-person', PERSON, 'person', uniforms, own, cloth)
    for (let q = 0; q < 4; q++) {
      const list = people.filter(o => o.index === q)
      if (list.length) many(shape, material, list, o => o.wears, 'People')
    }
    // A soft shade under every pair of feet. A skater has none: it would stay behind.
    const feet = [...people.filter(o => !o.skate && !o.walk), ...dogs]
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
      Math.max(1, feet.length),
    )
    const flat = new T.Matrix()
    feet.forEach(({ p }, k) => {
      const e = flat.elements
      e.fill(0)
      e[0] = e[10] = 0.66
      e[5] = 1
      e[12] = p.x
      e[13] = p.y + (winter ? 0.09 : 0.035)
      e[14] = p.z
      e[15] = dark ? 0.6 : 0.85
      shades.setMatrixAt(k, flat)
    })
    shades.count = feet.length
    shades.frustumCulled = false
    shades.renderOrder = 2
    shades.name = 'Shade of people'
    root.add(shades)
  }
  if (dogs.length)
    many(
      dogShape(T, quality),
      lambert(W, 'rally-dog', DOG, 'dog', uniforms, own),
      dogs,
      () => {
        const { look, fur, collar } = dogLook(roll)
        return { look, fur: rgb(fur), collar: rgb(collar) }
      },
      'Dogs',
    )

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
