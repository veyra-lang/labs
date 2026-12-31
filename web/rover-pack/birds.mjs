// Birds that sit on the road and fly off when a rover comes, and a few delivery
// rovers that wait beside the start. There are no people in this game.
//
// All motion is in the shader. A frame sends a few numbers, not a buffer.
import { Mold } from './goods.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const around = (a, b, length) => {
  const d = Math.abs(a - b) % length
  return Math.min(d, length - d)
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
 * Put birds and waiting rovers on the island. `dark` is true at night. The result
 * has `update(cars, time)`.
 */
export function birds(T, W, n, { dark = false } = {}) {
  const { track, quality } = n
  const roll = W.dice(track.id * 977 + 31)
  const root = new T.Group()
  root.name = 'Birds and waiting rovers'
  n.root.add(root)
  const colour = new T.Color()
  const winter = track.region === 3 || track.region === 5
  const own = { value: dark ? 0.16 : 0.05 }
  // ---- rovers that wait beside the start ----
  const waiting = []
  for (let q = 0; q < 40 && waiting.length < 4; q++) {
    const s = 6 + roll() * 9
    const side = q % 2 ? 1 : -1
    const verge = n.verge(s, side)
    if (n.covered(s) || verge === 'quay' || verge === 'rail' || verge === 'planter') continue
    const p = n.edge(s, side, 1.7 + roll() * 0.5)
    if (!n.clear(p, 1.1) || waiting.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 1.1)) continue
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
  const sitting = []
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
        sitting.push({ p, flock: flocks.length, delay: roll(), seed: roll() })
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
  if (sitting.length) {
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
      sitting.length,
    )
    const matrix = new T.Matrix()
    const place = []
    const look = []
    sitting.forEach((b, k) => {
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

  return {
    birds: sitting.length,
    update(cars, time) {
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
