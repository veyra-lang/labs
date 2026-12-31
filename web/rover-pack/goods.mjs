// The shopping on the road: blue bags with food and bottles of kefir. They
// stand on the road, wobble, and fly into the cargo box of the rover that
// drives over them. The print on them is our own: a small rover.
//
// In the data of a race a bag is a 'cell' and a kefir is a 'nut'. Those names
// are older than the shopping, and saved games know them.
const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))

const BLUE = 0x1f74ee
const FLIGHT = 0.25 // seconds from the road into the box

// ---- shapes ----

/** Collects triangles with colour and place in the picture, then welds the normals. */
export class Mold {
  at = []
  uv = []
  tone = []
  index = []
  group = []
  part = 0
  constructor(T) {
    this.T = T
    this.colour = new T.Color()
  }
  vertex(p, u, v, colour, shade = 1) {
    this.at.push(p[0], p[1], p[2])
    this.uv.push(u, v)
    const c = this.colour.set(colour)
    this.tone.push(c.r * shade, c.g * shade, c.b * shade)
    this.group.push(this.part)
    return this.group.length - 1
  }
  /** A sheet of nu by nv fields. `fn(u, v)` returns [point, u, v, colour, shade]. */
  sheet(nu, nv, fn) {
    const first = this.group.length
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        this.vertex(...fn(i / nu, j / nv))
        if (i && j) {
          const a = first + j * (nu + 1) + i
          const b = a - nu - 1
          this.index.push(b - 1, b, a, b - 1, a, a - 1)
        }
      }
  }
  bake() {
    const { T, at, index, group } = this
    const sum = new Map()
    const key = k => [group[k], ...[0, 1, 2].map(q => Math.round(at[k * 3 + q] * 2e3))].join()
    const keys = group.map((_, k) => key(k))
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
      const u = [at[b] - at[a], at[b + 1] - at[a + 1], at[b + 2] - at[a + 2]]
      const v = [at[c] - at[a], at[c + 1] - at[a + 1], at[c + 2] - at[a + 2]]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      for (let q = 0; q < 3; q++) {
        const k = keys[index[t + q]]
        const s = sum.get(k) ?? [0, 0, 0]
        for (let w = 0; w < 3; w++) s[w] += n[w]
        sum.set(k, s)
      }
    }
    const normal = keys.flatMap(k => {
      const n = sum.get(k) ?? [0, 1, 0]
      const l = Math.hypot(...n) || 1
      return n.map(v => v / l)
    })
    const g = new T.Geometry()
    const set = (name, list, size) =>
      g.setAttribute(name, new T.Attribute(new Float32Array(list), size))
    set('position', at, 3)
    set('normal', normal, 3)
    set('uv', this.uv, 2)
    set('color', this.tone, 3)
    g.setIndex(new T.Attribute(new Uint16Array(index), 1))
    return g
  }
}

// Fields of the picture: x, y, width, height from 0 to 1. Row 0 is on top.
const FRONT = [0, 0, 0.5, 0.5]
const SIDE = [0, 0.5, 0.5, 0.5]
const LABEL = [0.5, 0, 0.5, 0.25]
const BREAD = [0.5, 0.25, 0.25, 0.25]
const CARTON = [0.75, 0.25, 0.25, 0.25]
const PLAIN = [0.6, 0.6, 0.3, 0.3]
const inside = ([x, y, w, h], u, v) => [x + w * mix(0.012, 0.988, u), y + h * mix(0.012, 0.988, v)]

/** A ball or a loaf: a tube along an axis with a radius for every step. */
function lathe(m, sides, rows, from, axis, radius, field, colour, shade = () => 1) {
  const l = Math.hypot(...axis)
  const z = axis.map(v => v / l)
  const x = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [-z[2], 0, z[0]]
  const lx = Math.hypot(...x)
  for (let k = 0; k < 3; k++) x[k] /= lx
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]
  m.part++
  m.sheet(sides, rows, (u, v) => {
    const [r, along] = radius(v)
    const c = Math.cos(u * TAU) * r
    const s = Math.sin(u * TAU) * r
    const p = [0, 1, 2].map(k => from[k] + axis[k] * along + x[k] * c + y[k] * s)
    return [p, ...inside(field, u, 1 - v), colour, shade(u, v)]
  })
}
const globe = (m, fine, [x, y, z], r, colour) =>
  lathe(
    m,
    fine ? 12 : 7,
    fine ? 8 : 5,
    [x, y - r, z],
    [0, r * 2, 0],
    v => [Math.sin(v * Math.PI) * r, 0.5 - 0.5 * Math.cos(v * Math.PI)],
    PLAIN,
    colour,
  )

/** The bag, 0.43 m wide and 0.66 m high with the food. The print looks along +z. */
export function bagShape(T, fine) {
  const m = new Mold(T)
  const A = 0.215
  const B = 0.13
  const H = 0.43
  // A square that is round at the corners.
  const round = (x, z) => {
    const l = (Math.abs(x) ** 5 + Math.abs(z) ** 5) ** 0.2
    return [x / l, z / l]
  }
  // The four walls: front, right, back, left. s runs to the right as you look at a wall.
  const face = [s => round(s, 1), s => round(1, -s), s => round(-s, -1), s => round(-1, s)]
  const crumple = (x, y, z) =>
    0.55 * Math.sin(x * 31 + y * 17 + Math.sin(y * 23 + z * 9)) +
    0.35 * Math.sin(y * 41 - x * 19 + z * 27) +
    0.3 * Math.sin(x * 57 + z * 44 + y * 9)
  const wall = (side, s, y, grow) => {
    const [x, z] = face[side](s)
    const up = y / H
    const belly = 1 + 0.05 * Math.sin(up * Math.PI) + 0.05 * up * up - 0.03 * (1 - up)
    const f = crumple(x * A, y, z * B) * 0.0062 * (0.35 + smooth(up * 3)) + grow
    return [x * (A * belly + f), y, z * (B * belly + f)]
  }
  const rim = (side, s) => {
    const [x, z] = face[side](s)
    return 0.012 * Math.sin(x * 3.1 + z * 1.9) + 0.006 * Math.sin(x * 9 + z * 5)
  }
  const nu = fine ? 9 : 4
  const nv = fine ? 9 : 4
  for (let side = 0; side < 4; side++) {
    m.part = 1
    m.sheet(nu, nv, (u, v) => {
      const s = u * 2 - 1
      const y = v * (H + rim(side, s) * v)
      const field = side % 2 ? SIDE : FRONT
      return [
        wall(side, s, y, 0),
        ...inside(field, u, 1 - v),
        0xffffff,
        mix(0.72, 1, smooth(v * 4)),
      ]
    })
    // The top is folded outwards once.
    m.part = 2
    m.sheet(nu, 3, (u, v) => {
      const s = u * 2 - 1
      const top = H + rim(side, s) + 0.004
      const [x, z] = face[side](s)
      const down = 0.062 + 0.01 * Math.sin(x * 5 + z * 4)
      const k = 1 - v
      const p =
        k < 0.34
          ? wall(side, s, top, -0.006 + k * 0.05)
          : wall(side, s, top - (down * (k - 0.33)) / 0.67, 0.011 + 0.005 * Math.sin(x * 7 + z * 5))
      return [p, ...inside(SIDE, u, v * 0.2), 0xffffff, k < 0.5 ? 1.5 : 1.3]
    })
    m.part = 3
    m.sheet(fine ? 5 : 2, 1, (u, v) => {
      const s = 1 - u * 2
      const p = wall(side, s, H + rim(side, s) - (1 - v) * 0.16, -0.017)
      return [p, ...inside(SIDE, u, v), 0xffffff, mix(0.12, 0.8, v)]
    })
  }
  // The dark inside, below the food.
  m.part = 4
  m.sheet(1, 1, (u, v) => [
    [(u * 2 - 1) * A * 0.92, H - 0.1, (1 - v * 2) * B * 0.92],
    ...inside(PLAIN, u, v),
    0x0b2550,
  ])
  // Two handles of cord, a bit bent.
  for (const z of [-1, 1]) {
    m.part = 6 + z
    m.sheet(fine ? 14 : 8, fine ? 6 : 4, (u, v) => {
      const a = u * Math.PI
      const q = v * TAU
      const r = 0.0105
      const out = Math.cos(q) * r
      const x = -Math.cos(a) * (0.088 * (1 + 0.1 * Math.sin(a)) + out)
      const y = H - 0.03 + Math.sin(a) * ((z > 0 ? 0.125 : 0.15) + out)
      const p = [x, y, z * (B * 1.05 + 0.012 + 0.05 * Math.sin(a)) + Math.sin(q) * r]
      return [p, ...inside(PLAIN, u, v), 0xf3efe2, 0.86 + 0.14 * Math.sin(u * 60 + q)]
    })
  }
  // Two loaves of long bread.
  for (const [from, axis, r] of [
    [[-0.1, 0.24, -0.03], [-0.075, 0.42, 0.02], 0.041],
    [[-0.035, 0.24, -0.062], [0.012, 0.36, -0.03], 0.037],
  ])
    lathe(
      m,
      fine ? 12 : 7,
      fine ? 12 : 6,
      from,
      axis,
      v => {
        const t = -Math.cos(v * Math.PI) // more rings at the round ends
        return [r * Math.sqrt(1 - Math.abs(t) ** 7) * (1 + 0.03 * Math.cos(t * 20)), t / 2 + 0.5]
      },
      BREAD,
      0xffffff,
      u => 0.8 + 0.25 * Math.cos((u - 0.25) * TAU),
    )
  // A carton of milk with a gable.
  const w = 0.043
  const put = (x, y, z) => [0.095 + x + y * 0.09, 0.3 + y, -0.035 + z]
  const quad = (a, b, c, d, field, shade) => {
    m.part++
    const at = [a, b, d, c]
    m.sheet(1, 1, (u, v) => [at[v * 2 + u], ...inside(field, u, 1 - v), 0xffffff, shade])
  }
  for (let q = 0; q < 4; q++) {
    const c = Math.cos((q * Math.PI) / 2)
    const s = Math.sin((q * Math.PI) / 2)
    const f = (x, z, y) => put(c * x + s * z, y, -s * x + c * z)
    const top = 0.21
    quad(f(-w, w, 0), f(w, w, 0), f(w, w, top), f(-w, w, top), CARTON, 1)
    if (q % 2) {
      m.part++
      const tip = f(0, w * 0.8, 0.255)
      m.sheet(1, 1, (u, v) => [
        v ? tip : f(u * 2 * w - w, w, top),
        ...inside(PLAIN, u, v),
        0xffffff,
        0.8,
      ])
    } else {
      const [low, high] = [0.255, 0.285]
      quad(f(-w, w, top), f(w, w, top), f(w, 0.004, low), f(-w, 0.004, low), PLAIN, 0.95)
      quad(f(-w, 0.004, low), f(w, 0.004, low), f(w, 0.004, high), f(-w, 0.004, high), PLAIN, 0.9)
    }
  }
  // Greens: a bunch of leaves on thin stalks.
  const leaves = fine ? 15 : 8
  for (let q = 0; q < leaves; q++) {
    const c = Math.cos(q * 2.4)
    const s = Math.sin(q * 2.4)
    const far = 0.018 + 0.05 * ((q * 0.618) % 1)
    const tall = 0.17 + 0.09 * ((q * 0.37) % 1)
    const wide = 0.022 + 0.014 * ((q * 0.71) % 1)
    m.part++
    m.sheet(2, 4, (u, v) => {
      const e = u * 2 - 1
      const half = wide * Math.sin(clamp((v - 0.25) / 0.75) * Math.PI * 0.86 + 0.12) + 0.003
      const reach = 0.018 + far * v * v * 1.7
      const p = [
        0.015 + c * reach - s * e * half,
        0.33 + tall * v - 0.03 * v * v * v + Math.abs(e) * 0.012,
        0.055 + s * reach + c * e * half,
      ]
      const shade = mix(0.42, 1.15, v) * (1 - 0.2 * Math.abs(e))
      return [p, ...inside(PLAIN, u, v), q % 3 ? 0x4fae3c : 0x86cf4a, shade]
    })
  }
  globe(m, fine, [0.15, 0.405, 0.055], 0.046, 0xe23a2a)
  globe(m, fine, [-0.045, 0.415, 0.062], 0.043, 0xf59a1f)
  return m.bake()
}

/** A bottle of kefir, 0.56 m high. The label goes all the way round. */
export function kefirShape(T, fine) {
  const m = new Mold(T)
  const big = 1.22
  const sides = fine ? 26 : 12
  const MILK = 0xfdfcf6
  const ring = (rows, colour, shade = 1, field = PLAIN, turn = 0) => {
    m.part++
    m.sheet(sides, rows.length - 1, (u, v) => {
      const [r, y] = rows[Math.round(v * (rows.length - 1))]
      const a = (u + turn) * TAU
      const p = [Math.sin(a) * r * big, y * big, Math.cos(a) * r * big]
      return [p, ...inside(field, u, 1 - v), colour, shade]
    })
  }
  const body = [
    [0, 0.001],
    [0.06, 0],
    [0.074, 0.012],
    [0.0765, 0.03],
    [0.0765, 0.062],
    [0.079, 0.066],
  ]
  ring(body, MILK, 0.86)
  // The label sits a hair above the bottle. Its middle looks along +z.
  ring(
    [
      [0.0795, 0.066],
      [0.0797, 0.16],
      [0.0795, 0.262],
    ],
    0xffffff,
    1,
    LABEL,
    -0.25,
  )
  const neck = [
    [0.0795, 0.262],
    [0.0765, 0.267],
    [0.0765, 0.285],
    [0.073, 0.31],
    [0.062, 0.34],
    [0.047, 0.366],
    [0.038, 0.386],
    [0.035, 0.402],
  ]
  ring(neck, MILK)
  // A cap of green foil with a collar.
  const cap = [
    [0.036, 0.398],
    [0.047, 0.4],
    [0.047, 0.406],
    [0.0415, 0.414],
    [0.041, 0.446],
    [0.038, 0.455],
    [0.03, 0.459],
    [0, 0.46],
  ]
  ring(cap, 0x27a663, 1.1)
  return m.bake()
}

// ---- the print ----

/** A rover from the side, in one colour: box, wheels, eye and a pennant. */
function sign(pen, x, y, size, ink, paper) {
  const bar = (a, b, w, h, r) => {
    pen.beginPath()
    pen.roundRect(x + a * size, y + b * size, w * size, h * size, r * size)
    pen.fill()
  }
  const wheels = r => {
    for (const w of [-0.34, 0, 0.34]) {
      pen.beginPath()
      pen.arc(x + w * size, y + 0.24 * size, r * size, 0, 7)
      pen.fill()
    }
  }
  pen.fillStyle = ink
  bar(-0.5, -0.36, 1, 0.5, 0.13)
  bar(-0.2, -0.46, 0.26, 0.13, 0.04)
  bar(-0.42, -0.84, 0.036, 0.52, 0)
  wheels(0.135)
  pen.beginPath()
  pen.moveTo(x - 0.4 * size, y - 0.84 * size)
  pen.lineTo(x - 0.12 * size, y - 0.74 * size)
  pen.lineTo(x - 0.4 * size, y - 0.63 * size)
  pen.fill()
  pen.fillStyle = paper
  bar(0.2, -0.22, 0.2, 0.1, 0.05)
  bar(-0.5, -0.06, 1, 0.028, 0)
  wheels(0.05)
}

/** The one picture for all goods: blue paper, the label, bread and milk. */
function print(W, roll) {
  const size = 512
  const half = size / 2
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  const blue = '#' + BLUE.toString(16).padStart(6, '0')
  const box = (colour, ...r) => {
    pen.fillStyle = colour
    pen.fillRect(...r)
  }
  const words = (text, x, y, px, weight, wide) => {
    pen.fillStyle = '#fff'
    pen.font = `${weight} ${px}px Archivo, "Arial Black", Arial, sans-serif`
    pen.textAlign = 'center'
    pen.fillText(text, x, y, wide)
  }
  box('#fff', 0, 0, size, size)
  for (const y of [0, half]) {
    pen.save()
    pen.beginPath()
    pen.rect(0, y, half, half)
    pen.clip()
    box(blue, 0, y, half, half)
    if (!y) {
      sign(pen, half / 2, 140, 136, '#fff', blue)
      words('FRESH & FAST', half / 2, 226, 31, 800, 214)
    }
    // Creases: a light and a dark line side by side.
    for (let q = 0; q < 46; q++) {
      const a = roll() * TAU
      const l = 16 + roll() * 70
      const x0 = roll() * half
      const y0 = y + roll() * half
      const x1 = x0 + Math.cos(a) * l
      const y1 = y0 + Math.sin(a) * l
      const bend = roll() * 9
      for (const [shift, ink] of [
        [0, 'rgba(255,255,255,.17)'],
        [1.8, 'rgba(0,20,80,.24)'],
      ]) {
        pen.strokeStyle = ink
        pen.lineWidth = 1 + roll() * 1.8
        pen.beginPath()
        pen.moveTo(x0 + shift, y0 + shift)
        pen.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 + bend, x1 + shift, y1 + shift)
        pen.stroke()
      }
    }
    pen.restore()
  }
  // The label: the word twice, so that one is always in sight.
  pen.save()
  pen.beginPath()
  pen.rect(half, 0, half, 128)
  pen.clip()
  box('#1746b8', half, 0, half, 128)
  box('#fff', half, 100, half, 28)
  box('#27a663', half, 96, half, 7)
  for (const x of [half, half + 128, size]) {
    words('KEFIR', x, 58, 40, 900, 84)
    words('COLD FROM THE DAIRY', x, 80, 13, 700, 84)
    sign(pen, x, 118, 17, '#1746b8', '#fff')
  }
  pen.restore()
  // Bread: a golden crust with pale cuts.
  const crust = pen.createLinearGradient(half, 0, half + 128, 0)
  crust.addColorStop(0, '#b9722c')
  crust.addColorStop(0.5, '#dd9d4c')
  crust.addColorStop(1, '#b06a28')
  box(crust, half, 128, 128, 128)
  pen.lineCap = 'round'
  for (let q = 0; q < 7; q++)
    for (const [ink, wide] of [
      ['#8a4d1b', 11],
      ['#f6dca8', 7],
    ]) {
      pen.strokeStyle = ink
      pen.lineWidth = wide
      pen.beginPath()
      pen.moveTo(half + 26, 141 + q * 17)
      pen.lineTo(half + 88, 133 + q * 17)
      pen.stroke()
    }
  // Milk: a white carton with a blue hill.
  const x = half + 128
  box('#fbfcff', x, 128, 128, 128)
  pen.fillStyle = '#4aa8ee'
  pen.beginPath()
  pen.moveTo(x, 226)
  pen.quadraticCurveTo(x + 40, 196, x + 74, 216)
  pen.quadraticCurveTo(x + 104, 232, x + 128, 210)
  pen.lineTo(x + 128, 256)
  pen.lineTo(x, 256)
  pen.fill()
  pen.fillStyle = '#1746b8'
  pen.font = '900 36px Archivo, "Arial Black", Arial, sans-serif'
  pen.fillText('MILK', x + 64, 184, 104)
  const { data } = pen.getImageData(0, 0, size, size)
  const map = new W.Data(new Uint8Array(data.buffer), size, size)
  map.magFilter = 1006
  map.minFilter = 1008
  map.generateMipmaps = true
  map.colorSpace = 'srgb'
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}

// ---- on the road ----

// Soft shade where a thing touches the road. The last number of the matrix is its strength.
export const SHADE_V = `
varying vec2 st; varying float a;
void main(){ st=position.xy*2.; mat4 m=instanceMatrix; a=m[3][3]; m[3][3]=1.;
  gl_Position=projectionMatrix*modelViewMatrix*m*vec4(position.x,0.,position.y,1.); }`
export const SHADE_F = `
varying vec2 st; varying float a;
void main(){ gl_FragColor=vec4(0.,.006,.02,smoothstep(1.,.25,length(st))*.62*a); }`

const DROPS = 48
const FAR = 75 // metres: goods behind that are not drawn

/**
 * T and W are the parts of the engine from the game. `items` comes from
 * layout(), with the place on the road of each item in `at`.
 */
export function goods(T, W, { root, items, camera, dark, quality, roll }) {
  const trash = []
  const keep = x => (trash.push(x), x)
  const list = items.map((item, k) => ({
    ...item,
    k,
    size: 1, // how much of it is there, 0 to 1
    fly: 0, // seconds since a rover took it
    rover: 0,
    face: item.at.yaw + Math.PI + (roll() - 0.5) * 0.9,
    phase: roll() * TAU,
    wind: 0,
  }))
  const map = keep(print(W, roll))
  const own = { value: dark ? 0.16 : 0.04 }
  const beam = { value: dark ? 0.42 : 0.05 }
  // Rovers carry their lamps low and in front, near the line of sight. A little
  // of that light on the goods keeps them clear in the dark without a glow.
  const paint = options => {
    const m = keep(new W.Standard({ map, vertexColors: true, side: 2, metalness: 0, ...options }))
    m.customProgramCacheKey = () => 'rally-goods'
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { ownLight: own, beamLight: beam })
      s.fragmentShader =
        'uniform float ownLight; uniform float beamLight;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `float facing=clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.);
          float near=smoothstep(26.,5.,length(vViewPosition));
          outgoingLight+=diffuseColor.rgb*(ownLight+beamLight*facing*near);
          #include <opaque_fragment>`,
        )
    }
    return m
  }
  const fine = quality > 0
  const kinds = [
    ['cell', 'Bags', bagShape, { roughness: 0.66, envMapIntensity: 0.9 }, 0.63],
    ['nut', 'Kefir', kefirShape, { roughness: 0.24, envMapIntensity: 1.25 }, 0.41],
  ]
    .map(([kind, name, shape, options, wide]) => {
      const some = list.filter(i => i.kind === kind)
      if (!some.length) return null
      const mesh = keep(new T.Instanced(keep(shape(T, fine)), paint(options), some.length))
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = name
      root.add(mesh)
      return { list: some, mesh, wide }
    })
    .filter(Boolean)
  const shades = keep(
    new T.Instanced(
      keep(new T.Plane(1, 1)),
      keep(
        new T.Shader({
          vertexShader: SHADE_V,
          fragmentShader: SHADE_F,
          transparent: true,
          depthWrite: false,
          side: 2,
          fog: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      ),
      Math.max(1, list.length),
    ),
  )
  shades.frustumCulled = false
  shades.renderOrder = 2
  root.add(shades)

  // White drops of kefir, crumbs and leaves from a bag.
  const matrix = new T.Matrix()
  const hide = new T.Matrix().makeScale(0, 0, 0)
  const tint = new T.Color()
  const wet = { roughness: 0.2, emissive: 0xffffff, emissiveIntensity: dark ? 0.2 : 0.04 }
  const drops = keep(new T.Instanced(keep(new T.Sphere(1, 7, 5)), keep(new W.Standard(wet)), DROPS))
  drops.frustumCulled = false
  root.add(drops)
  const drop = Array.from({ length: DROPS }, (_, k) => {
    drops.setMatrixAt(k, hide)
    drops.setColorAt(k, tint.set(0xffffff))
    return { life: 0, p: [0, 0, 0], v: [0, 0, 0], r: 0, floor: 0 }
  })
  drops.count = 0
  let next = 0
  let wetness = 0 // drops in the air or on the road
  function splash(car, kind) {
    const white = kind === 'nut'
    const push = car.speed * 0.85
    for (let k = 0; k < (white ? 15 : 6); k++) {
      const a = roll() * TAU
      const f = 0.4 + roll() * 1.5
      drop[next] = {
        life: 0.55 + roll() * 0.3,
        p: [car.x, car.y + 0.6, car.z],
        v: [
          Math.sin(car.yaw) * push + Math.cos(a) * f,
          1.3 + roll() * 2.1,
          -Math.cos(car.yaw) * push + Math.sin(a) * f,
        ],
        r: white ? 0.012 + roll() * 0.021 : 0.008 + roll() * 0.01,
        floor: car.y + 0.008,
      }
      drops.setColorAt(next, tint.set(white ? 0xffffff : [0xe0a24c, 0x67b843, 0x3f8cf5][k % 3]))
      next = (next + 1) % DROPS
    }
    drops.instanceColor.needsUpdate = true
    drops.count = wetness = DROPS
  }
  function fall(dt) {
    if (!wetness) return
    let busy = 0
    for (let k = 0; k < DROPS; k++) {
      const d = drop[k]
      if (d.life <= 0) continue
      busy++
      d.life -= dt
      d.v[1] -= 9.8 * dt
      for (let q = 0; q < 3; q++) d.p[q] += d.v[q] * dt
      const flat = d.p[1] < d.floor
      if (flat) {
        d.p[1] = d.floor
        d.v[0] = d.v[1] = d.v[2] = 0
      }
      const r = d.r * clamp(d.life * 6)
      const wide = r * (flat ? 1.8 : 1)
      matrix.makeScale(wide, r * (flat ? 0.3 : 1), wide).setPosition(d.p[0], d.p[1], d.p[2])
      drops.setMatrixAt(k, matrix)
    }
    drops.instanceMatrix.needsUpdate = true
    wetness = busy
    drops.count = busy ? DROPS : 0
  }

  const turn = new T.Quat()
  const part = new T.Quat()
  const at = new T.V3()
  const size = new T.V3()
  const X = new T.V3(1, 0, 0)
  const Y = new T.V3(0, 1, 0)
  const Z = new T.V3(0, 0, 1)
  /** Put a thing at x, y, z with its print along `yaw`, leaning and squashed. */
  function put(x, y, z, yaw, lean, tip, wide, tall) {
    turn.setFromAxisAngle(Y, Math.PI - yaw)
    turn.multiply(part.setFromAxisAngle(X, tip)).multiply(part.setFromAxisAngle(Z, lean))
    return matrix.compose(at.set(x, y, z), turn, size.set(wide, tall, wide))
  }

  /**
   * A jump from the road onto the lid, where it vanishes. It keeps its place
   * beside the moving rover, and it never looks larger than when it was taken.
   */
  function flight(item, car) {
    const t = item.fly / FLIGHT
    const go = 1 - (1 - t) * (1 - t)
    const pull = Math.sin(Math.PI * t)
    const x = car.x + item.from[0] * (1 - go)
    const y = car.y + mix(item.from[1], 0.6, go) + 0.16 * pull
    const z = car.z + item.from[2] * (1 - go)
    const p = camera.position
    const far = Math.hypot(p.x - x, p.y - y, p.z - z)
    const s = (1 - smooth(t)) * Math.min(1, far / item.near) + 0.02
    return put(
      x,
      y,
      z,
      item.face + t * 2.4,
      0.3 * pull,
      -0.4 * pull,
      s * (1 - 0.15 * pull),
      s * (1 + 0.12 * pull),
    )
  }

  /** On the road. A rover that passes pushes the air: then it wobbles more. */
  function stand(item, cars, time, dt) {
    let wind = 0
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k]
      const d = Math.hypot(car.x - item.at.x, car.z - item.at.z)
      if (d < 2.4) wind = Math.max(wind, (1 - d / 2.4) * clamp(Math.abs(car.speed) / 7))
    }
    item.wind += (wind - item.wind) * (1 - Math.exp(-dt * 6))
    const swing = 0.035 + item.wind * 0.16
    const t = item.size
    const back = 1 + 0.32 * Math.sin(t * 9.4) * (1 - t) // it bounces as it lands
    const breath = 0.012 * Math.sin(time * 4.2 + item.phase)
    const grow = smooth(t * 2)
    return put(
      item.at.x,
      item.at.y + 0.004 + (1 - smooth(t * 1.6)) * 0.5,
      item.at.z,
      item.face + Math.sin(time * 0.7 + item.phase) * 0.4,
      Math.sin(time * 3.1 + item.phase) * swing,
      Math.sin(time * 2.3 + item.phase * 1.7) * swing * 0.7,
      grow * (2 - back) * (1 - breath),
      grow * back * (1 + breath),
    )
  }

  function shadow(slot, item, wide, power) {
    const e = matrix.elements
    const { x, y, z, yaw, bank = 0, grade = 0 } = item.at
    const c = Math.cos(yaw) * wide
    const s = Math.sin(yaw) * wide
    e.fill(0)
    e[0] = c
    e[1] = bank * wide
    e[2] = s
    e[5] = 1
    e[8] = -s
    e[9] = -grade * wide
    e[10] = c
    e[12] = x
    e[13] = y + 0.012
    e[14] = z
    e[15] = power
    shades.setMatrixAt(slot, matrix)
  }

  /** The rover that took a thing is the nearest one. */
  function take(item, cars) {
    let best = 4
    for (let k = 0; k < cars.length; k++) {
      const far = Math.hypot(cars[k].x - item.at.x, cars[k].z - item.at.z)
      if (far >= best) continue
      best = far
      item.rover = k
      item.fly = 1e-6
      const { x, y, z } = item.at
      item.from = [x - cars[k].x, y - cars[k].y, z - cars[k].z]
      const p = camera.position
      item.near = Math.max(0.6, Math.hypot(p.x - x, p.y - y, p.z - z))
    }
  }

  return {
    meshes: [...kinds.map(k => k.mesh), shades, drops],
    /** `ready(k)` tells whether item k is on the road. */
    update(cars, time, dt, ready) {
      let shaded = 0
      for (const { list, mesh, wide } of kinds) {
        let slot = 0
        for (let k = 0; k < list.length; k++) {
          const item = list[k]
          const on = ready ? !!ready(item.k) : true
          if (!on && item.size > 0.5) take(item, cars)
          item.size = on ? Math.min(1, item.size + dt * 2.6) : 0
          if (item.fly) {
            const car = cars[item.rover]
            item.fly += dt
            if (item.fly < FLIGHT) mesh.setMatrixAt(slot++, flight(item, car))
            else {
              splash(car, item.kind)
              item.fly = 0
            }
          } else if (item.size > 0) {
            const away = Math.hypot(camera.position.x - item.at.x, camera.position.z - item.at.z)
            if (away > FAR) continue
            mesh.setMatrixAt(slot++, stand(item, cars, time, dt))
            shadow(shaded++, item, wide, smooth(item.size * 2))
          }
        }
        mesh.count = slot
        if (slot) mesh.instanceMatrix.needsUpdate = true
      }
      shades.count = shaded
      if (shaded) shades.instanceMatrix.needsUpdate = true
      fall(dt)
    },
    dispose() {
      for (const x of trash) x.dispose?.()
    },
  }
}
