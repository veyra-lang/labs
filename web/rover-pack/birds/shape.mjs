// The body of a bird, built from its measures in species.mjs. It looks along +z.
//
// `position` is the bird in the air with open wings, `fold` where the same corner
// lies when the wings are closed and the tail is narrow. The shader moves between
// the two, bends the neck and puts the legs in their place.
//
//   rig  = [part, a, b, side]  0 body: how much a corner follows the neck and the head
//                              1 wing: how much it follows the hand, how much it bends
//                              2 tail   3 leg: 0..1 thigh, 1..2 shank, 3 toes
//   skin = [across, along, stuff, gloss]  0 down, 1 feather, 2 horn, 3 eye

const TAU = Math.PI * 2
const RAD = Math.PI / 180
const mix = (a, b, t) => a + (b - a) * t
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease = (a, b, v) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Corners with everything the shader needs, and round normals for both poses. */
class Down {
  at = []
  fold = []
  rig = []
  skin = []
  tone = []
  group = []
  index = []
  part = 0
  constructor(T) {
    this.T = T
    this.colour = new T.Color()
  }
  /** fn(i, j) gives { p, f, rig, skin, colour, shade }; side -1 is the mirror image. */
  sheet(nu, nv, side, fn) {
    this.part++
    const first = this.group.length
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const { p, f = p, rig = [0, 0, 0], skin = [0, 0, 0, 0], colour, shade = 1 } = fn(i, j)
        this.at.push(p[0] * side, p[1], p[2])
        this.fold.push(f[0] * side, f[1], f[2])
        this.rig.push(...rig, side)
        this.skin.push(...skin)
        const c = this.colour.set(colour)
        this.tone.push(c.r * shade, c.g * shade, c.b * shade)
        this.group.push(this.part)
        if (!i || !j) continue
        const a = first + j * (nu + 1) + i
        const b = a - nu - 1
        if (side > 0) this.index.push(b - 1, b, a, b - 1, a, a - 1)
        else this.index.push(b - 1, a, b, b - 1, a - 1, a)
      }
  }
  normals(at) {
    const { index, group } = this
    const sum = new Map()
    const keys = group.map((g, k) =>
      [g, ...[0, 1, 2].map(q => Math.round(at[k * 3 + q] * 2e4))].join(),
    )
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
      const u = [0, 1, 2].map(q => at[b + q] - at[a + q])
      const v = [0, 1, 2].map(q => at[c + q] - at[a + q])
      const n = [0, 1, 2].map(q => {
        const [r, s] = [(q + 1) % 3, (q + 2) % 3]
        return u[r] * v[s] - u[s] * v[r]
      })
      // Two corners of one triangle can lie on the same place: count it once.
      for (const k of new Set([0, 1, 2].map(q => keys[index[t + q]]))) {
        const s = sum.get(k) ?? [0, 0, 0]
        for (let w = 0; w < 3; w++) s[w] += n[w]
        sum.set(k, s)
      }
    }
    return keys.flatMap(k => {
      const n = sum.get(k) ?? [0, 1, 0]
      const l = Math.hypot(...n)
      return l > 1e-12 ? n.map(v => v / l) : [0, 1, 0]
    })
  }
  bake(long) {
    const { T } = this
    const g = new T.Geometry()
    const set = (name, list, size) =>
      g.setAttribute(name, new T.Attribute(new Float32Array(list), size))
    set('normal', this.normals(this.at), 3)
    set('foldNormal', this.normals(this.fold), 3)
    set(
      'position',
      this.at.map(v => v * long),
      3,
    )
    set(
      'fold',
      this.fold.map(v => v * long),
      3,
    )
    set('color', this.tone, 3)
    set('rig', this.rig, 4)
    set('skin', this.skin, 4)
    g.setIndex(new T.Attribute(new Uint16Array(this.index), 1))
    return g
  }
}

// Sections of the body from the tail to the beak: place along the bird, height of
// the middle, half width, how far it goes up and down from the middle.
const RINGS = [
  [-0.27, 0.014, 0.012, 0.01, 0.01],
  [-0.235, 0.013, 0.032, 0.02, 0.024],
  [-0.18, 0.011, 0.056, 0.038, 0.048],
  [-0.12, 0.008, 0.084, 0.058, 0.078],
  [-0.05, 0.003, 0.108, 0.076, 0.104],
  [0.02, 0, 0.121, 0.086, 0.12],
  [0.09, 0.001, 0.123, 0.089, 0.127],
  [0.15, 0.01, 0.11, 0.081, 0.117],
  [0.2, 0.026, 0.094, 0.07, 0.102],
  [0.24, 0.045, 0.074, 0.058, 0.077],
  [0.275, 0.063, 0.059, 0.052, 0.059],
  [0.31, 0.079, 0.049, 0.047, 0.047],
  [0.345, 0.09, 0.0495, 0.0475, 0.046],
  [0.38, 0.093, 0.0465, 0.0445, 0.043],
  [0.408, 0.09, 0.037, 0.0355, 0.035],
  [0.428, 0.085, 0.025, 0.0235, 0.0245],
  [0.442, 0.081, 0.009, 0.0085, 0.009],
]
const FINE = [
  -0.27, -0.22, -0.165, -0.115, -0.05, 0.02, 0.09, 0.15, 0.2, 0.24, 0.275, 0.31, 0.345, 0.38, 0.408,
  0.428, 0.442,
]
const COARSE = [-0.27, -0.17, -0.06, 0.06, 0.16, 0.235, 0.29, 0.35, 0.405, 0.44]

/** A section of this kind of bird, smooth between the rings above. */
function sections({ fat, head, neck }) {
  return z => {
    let k = 1
    while (k < RINGS.length - 2 && RINGS[k + 1][0] < z) k++
    const [a, b, c, d] = [RINGS[k - 1], RINGS[k], RINGS[k + 1], RINGS[Math.min(k + 2, 16)]]
    const t = clamp((z - b[0]) / (c[0] - b[0]), z < b[0] ? -1 : 0, 1)
    const row = [1, 2, 3, 4].map(q => {
      if (t < 0) return mix(b[q], a[q], -t)
      const m = (c[q] - a[q]) / 2
      const n = (d[q] - b[q]) / 2
      const [t2, t3] = [t * t, t * t * t]
      return (
        b[q] * (2 * t3 - 3 * t2 + 1) +
        m * (t3 - 2 * t2 + t) +
        c[q] * (3 * t2 - 2 * t3) +
        n * (t3 - t2)
      )
    })
    const big = mix(fat, head, ease(0.2, 0.32, z))
    const middle = mix(1, big, ease(-0.27, -0.12, z))
    const nod = 0.35
    const at = z > 0.2 ? 0.2 + (Math.min(z, nod) - 0.2) * neck : z
    return {
      z: z > nod ? at + (z - nod) * head : at,
      y: row[0] * (z > 0.2 ? mix(1, neck, 0.5) : 1),
      w: row[1] * middle,
      up: row[2] * middle,
      down: row[3] * middle,
    }
  }
}

/** The joints, in parts of the length. The shader turns the bird around them. */
export function joints(kind) {
  const at = sections(kind)
  const { span, chord } = kind.wing
  const [root, nod] = [at(0.19), at(0.335)]
  const shoulder = [0.075 * kind.fat, 0.052, 0.12]
  return {
    neck: [0, root.y - 0.01, root.z],
    head: [0, nod.y - 0.01, nod.z],
    hip: [0.05 * Math.sqrt(kind.fat), -0.055, -0.005],
    shoulder,
    wrist: [shoulder[0] + 0.36 * span, shoulder[1], shoulder[2] + 0.07 * chord],
  }
}

/**
 * The turns with which a standing bird touches the ground with its beak:
 * [body, neck, head]. `sink` is how much lower its body is then.
 */
export function pecking(kind, sink = 0.13) {
  const at = sections(kind)
  const { neck, head } = joints(kind)
  const tip = at(0.422)
  const nose = ([y, z], a) => [Math.cos(a) * y + Math.sin(a) * z, Math.cos(a) * z - Math.sin(a) * y]
  const [low, down] = [-0.42, -1.12]
  const reach = turn => {
    let p = nose([tip.y - head[1], tip.z + kind.beak.long - head[2]], down - low - turn)
    p = nose([p[0] + head[1] - neck[1], p[1] + head[2] - neck[2]], turn)
    p = nose([p[0] + neck[1], p[1] + neck[2]], low)
    return p[0] + kind.stand.high * (1 - sink)
  }
  let [a, b] = [-2, 0.6]
  for (let k = 0; k < 30; k++) {
    const m = (a + b) / 2
    if (reach(m) > 0.004) b = m
    else a = m
  }
  return [low, a, down - low - a]
}

/** One bird. `fine` 1 is for near, 0 for a phone. */
export function plumage(T, kind, fine = 1) {
  const m = new Down(T)
  const { paint, wing, tail, beak, eye, leg } = kind
  const at = sections(kind)
  const spots = joints(kind)
  const both = fn => [1, -1].forEach(fn)
  const follow = z => [ease(0.15, 0.3, z), ease(0.29, 0.35, z)]

  // ---- body, neck and head in one skin ----
  const round = fine ? 12 : 8
  const list = fine ? FINE : COARSE
  m.sheet(round, list.length - 1, 1, (i, j) => {
    const z = list[j]
    const s = at(z)
    const a = (i / round) * TAU
    const c = Math.cos(a)
    const [colour, gloss] = paint.body({ z, low: (1 - c) / 2 })
    return {
      p: [Math.sin(a) * s.w, s.y + c * (c > 0 ? s.up : s.down), s.z],
      rig: [0, ...follow(z)],
      skin: [(i / round) * 12, z * 34, 0, gloss],
      colour,
      // Down that looks to the ground gets a little less light.
      shade: 1 - 0.14 * clamp(-c),
    }
  })

  // ---- beak ----
  const front = at(0.422)
  const sides = fine ? 6 : 4
  const steps = fine ? [0, 0.35, 0.72, 0.93, 1] : [0, 1]
  m.sheet(sides, steps.length - 1, 1, (i, j) => {
    const t = steps[j]
    const a = (i / sides) * TAU
    const c = Math.cos(a)
    const thin = fine ? Math.sqrt(1 - t ** 1.7) : 1 - t
    const drop = beak.deep * (0.35 * t + beak.hook * 0.9 * ease(0.6, 1, t))
    const spot = beak.spot && c < -0.2 && t > 0.6 && t < 0.8
    return {
      p: [
        Math.sin(a) * beak.deep * 0.42 * thin,
        front.y - drop + c * beak.deep * 0.52 * thin * (c > 0 ? 1.1 : 0.8),
        front.z + (t - 0.02) * beak.long,
      ],
      rig: [0, 1, 1],
      skin: [0, 0, 2, 0.35],
      colour: spot ? beak.spot : t > 0.7 ? beak.tip : beak.tone,
      shade: c < -0.3 ? 0.7 : 1,
    }
  })
  if (fine && beak.cere)
    both(side =>
      m.sheet(4, 2, side, (i, j) => {
        const a = (i / 4) * Math.PI
        const r = Math.sin(((j + 0.25) / 2.5) * Math.PI) * beak.deep * 0.42
        return {
          p: [
            beak.deep * 0.17 + Math.cos(a) * r * 0.6,
            front.y + beak.deep * 0.42 + Math.sin(a) * r,
            front.z + beak.long * (0.04 + 0.17 * j),
          ],
          rig: [0, 1, 1],
          skin: [0, 0, 2, 0],
          colour: beak.cere,
        }
      }),
    )

  // ---- eyes ----
  const face = at(0.386)
  both(side => {
    const a = 76 * RAD
    const size = eye.size
    const rows = fine ? [1.12, 0.98, 0.6, 0] : [1, 0]
    const many = fine ? 8 : 4
    m.sheet(many, rows.length - 1, side, (i, j) => {
      const b = (i / many) * TAU
      const r = rows[j] * size
      const out = face.w * 1.0 + size * 0.55 * (1 - (rows[j] / 1.12) ** 2) - size * 0.12
      return {
        p: [
          Math.sin(a) * out - Math.cos(b) * r * 0.25,
          face.y + face.up * Math.cos(a) + Math.cos(b) * r,
          face.z - Math.sin(b) * r - out * 0,
        ],
        rig: [0, 1, 1],
        skin: [rows[j], 0, 3, 0],
        colour: !fine || rows[j] <= 0.6 ? 0x08080a : j === 0 ? 0x2a2523 : eye.iris,
      }
    })
  })

  // ---- wings ----
  // A place on the closed wing: along the body, around it, and how far above the skin.
  const lie = (z, turn, off) => {
    const s = at(Math.max(z, -0.262))
    const c = Math.cos(turn * RAD)
    const w = Math.max(s.w, 0.02)
    const high = Math.max(c > 0 ? s.up : s.down, 0.014)
    return [Math.sin(turn * RAD) * (w + off), s.y + c * (high + off), z]
  }
  const [sx, sy, sz] = spots.shoulder
  const lead = x =>
    0.02 + (x < 0.36 ? 0.09 * Math.max(0, x / 0.36) ** 1.3 : 0.09 - 0.12 * (x - 0.36))
  const deep = x => 0.2 - 0.1 * ease(0.2, 0.49, x)
  const open = (x, z, y) => [sx + x * wing.span, sy + y, sz + z * wing.chord]
  const hand = x => ease(0.29, 0.43, x)

  /** Half the width of a closed feather, in degrees around the body. */
  const press = (z, w) => Math.min(34, w / Math.max(0.03, at(Math.max(z, -0.262)).w) / RAD)
  /** A feather: a line and a width in both poses. */
  const feather = (side, rows, wide, f) =>
    m.sheet(1, rows.length - 1, side, (i, j) => {
      const t = rows[j]
      const edge = i * 2 - 1
      const w = wide(t) * edge
      const [dx, dz] = [f.to[0] - f.from[0], f.to[1] - f.from[1]]
      const l = Math.hypot(dx, dz) || 1
      const back = f.curve * t * t
      const x = f.from[0] + dx * t + (dz / l) * w
      const z = f.from[1] + dz * t - (dx / l) * w - back
      const [colour, gloss] = paint[f.name]({ i: f.i, t })
      return {
        p: open(x, z, f.y + edge * 0.0035 - 0.02 * t * t * f.hang),
        f: lie(
          mix(f.shut[0], f.shut[2], t),
          mix(f.shut[1], f.shut[3], t) -
            edge * press(mix(f.shut[0], f.shut[2], t), wide(t) * f.press),
          f.off + (1 - i) * 0.0022,
        ),
        rig: [1, Math.max(hand(f.from[0]), f.hand), f.bend * t],
        skin: [edge, t, 1, gloss],
        colour,
        shade: 0.93 + 0.07 * ((f.k % 2) * 2 - 1),
      }
    })

  const quills = fine ? 10 : 3
  const inner = fine ? 8 : 2
  both(side => {
    // The arm and the hand: a skin of small feathers, round in front, thin behind.
    const across = fine ? 7 : 3
    const top = fine ? [0, 0.1, 0.34, 0.61, 0.63, 0.79, 0.81, 1] : [0, 0.45, 1]
    const loop = fine ? [...top, 0.4] : [...top, 0.3]
    m.sheet(across, loop.length, side, (i, j) => {
      const u = i / across
      const v = loop[j % loop.length]
      const below = j >= top.length && j < loop.length
      const x = -0.03 + 0.52 * u
      const thick = (1 - 0.6 * u) * 0.052 * Math.sqrt(v) * (1 - v)
      const [colour, gloss] = below ? [paint.under, 0] : paint.covert({ u, v })
      const swell =
        Math.sin(Math.PI * clamp(0.12 + v * 0.8)) * Math.sin(Math.PI * mix(0.1, 0.92, u))
      const turn = mix(mix(24, 40, v), mix(116, 98, v), u)
      return {
        p: open(x, lead(x) - v * deep(x), below ? -0.006 - thick * 0.25 : thick + 0.004),
        f: lie(
          0.172 - 0.05 * (2 * u - 1) ** 2 - v * (0.262 - 0.03 * u),
          turn,
          below ? -0.006 : 0.003 + 0.02 * swell + 0.006 * v,
        ),
        rig: [1, hand(x), 0],
        skin: [u * 12, v * 7, 0.3, gloss],
        colour,
      }
    })
    // The flight feathers of the arm.
    for (let k = 0; k < inner; k++) {
      const i = (k + (fine ? 0 : 0.5)) / (fine ? inner - 1 : inner)
      const x = mix(0.35, 0.02, i)
      const w = fine ? 0.0275 : 0.1
      feather(
        side,
        fine ? [0, 0.57, 0.6, 0.82, 0.85, 1] : [0, 1],
        t => w * (fine ? mix(0.8, 1, ease(0, 0.4, t)) * (t > 0.99 ? 0.55 : 1) : 1),
        {
          name: 'secondary',
          i,
          k,
          from: [x, lead(x) - deep(x) * 0.62],
          to: [x + 0.035 * (1 - i) - 0.01, lead(x) - mix(0.33, 0.3, i)],
          y: 0.002 - i * 0.002,
          curve: 0,
          hang: 0.5,
          hand: 0,
          bend: 0.15,
          shut: [-0.03, mix(98, 46, i), mix(-0.262, -0.205, i), mix(78, 26, i)],
          press: fine ? 0.75 : 0.5,
          off: 0.0105 + 0.005 * i,
        },
      )
    }
    // The flight feathers of the hand. They open like fingers.
    for (let k = 0; k < quills; k++) {
      const i = (k + (fine ? 0 : 0.35)) / (fine ? quills - 1 : quills)
      const x = mix(0.485, 0.355, i)
      const turn = mix(mix(13, 7, wing.slim), 80, i ** mix(0.92, 0.8, wing.slim)) * RAD
      const long =
        wing.slim > 0.5
          ? mix(0.5, 0.235, i ** 0.75)
          : mix(0.47, 0.25, i) - 0.07 * (1 - ease(0, 0.3, i))
      const w = fine ? 0.031 : 0.085
      const slot = 0.5 * wing.slots
      feather(
        side,
        fine ? [0, 0.34, 0.7, 0.9, 1] : [0, 0.6, 1],
        t =>
          w *
          mix(0.55, 1, ease(0, 0.4, t)) *
          (1 - slot * ease(0.45, 0.8, t) * (1 - 0.7 * i)) *
          (fine ? Math.sqrt(1 - ease(0.8, 1.06, t) * 0.97) : 1 - 0.7 * ease(0.6, 1, t)),
        {
          name: 'primary',
          i,
          k,
          from: [x, lead(x) - mix(0.025, 0.085, i)],
          to: [x + Math.cos(turn) * long, lead(x) - 0.03 - Math.sin(turn) * long],
          y: -0.001 - (1 - i) * 0.003,
          curve: 0.035 * (1 - i),
          hang: 0,
          hand: 1,
          bend: 1 - 0.55 * i,
          shut: [
            -0.06,
            mix(100, 88, i),
            mix(-0.41, -0.27, i) * (tail.long > 0.4 ? 0.86 : 1),
            mix(58, 74, i),
          ],
          press: fine ? 0.6 : 0.25,
          off: 0.004 + 0.003 * i,
        },
      )
    }
  })

  // ---- tail ----
  const vanes = fine ? 8 : 3
  for (let k = 0; k < vanes; k++) {
    const f = (k / (vanes - 1)) * 2 - 1
    const mid = 1 - Math.abs(f)
    const rows = fine ? [0, 0.61, 0.63, 0.71, 0.73, 0.94, 1] : [0, 1]
    const long = tail.long * (1 - tail.round * f * f)
    const w = tail.wide * (fine ? 0.48 : 0.8)
    const vane = (t, i, turn, room, flat) => {
      const edge = (i * 2 - 1) * w * mix(0.5, 1, ease(0, 0.5, t)) * (fine && t > 0.99 ? 0.6 : 1)
      const a = turn * f
      const x = f * room + Math.sin(a) * long * t + Math.cos(a) * edge
      const y = 0.02 + 0.007 * mid + 0.002 * f * (i * 2 - 1) - flat * x * x * 1.4 - 0.012 * t
      return [x, y, -0.2 - Math.cos(a) * long * t + Math.sin(a) * edge]
    }
    m.sheet(1, rows.length - 1, 1, (i, j) => {
      const t = rows[j]
      const [colour, gloss] = paint.tail({ t, f })
      return {
        p: vane(t, i, tail.fan, 0.024, 0.2),
        f: vane(t, i, 0.075, 0.02, 1.4),
        rig: [2, f, t],
        skin: [i * 2 - 1, t, 1, gloss],
        colour,
        shade: 0.94 + 0.06 * ((k % 2) * 2 - 1),
      }
    })
  }

  // ---- legs: thigh in feathers, shank and toes of horn. Heights are made by the shader ----
  const [trouser] = paint.body({ z: 0, low: 0.72 })
  both(side => {
    const tube = (n, rows) =>
      m.sheet(n, rows.length - 1, side, (i, j) => {
        const a = (-i / n) * TAU
        const [along, r, colour, stuff] = rows[j]
        return {
          p: [Math.sin(a) * r, -along * leg.long * 0.5, Math.cos(a) * r],
          rig: [3, along, 0],
          skin: [i, along * 6, stuff, 0],
          colour,
        }
      })
    const { thick, tone, thigh } = leg
    if (fine) {
      tube(6, [
        [-0.25, 0.056 * thigh, trouser, 0],
        [0.25, 0.052 * thigh, trouser, 0],
        [0.8, 0.028 * thigh, trouser, 0],
        [1, thick * 0.9, trouser, 0],
      ])
      tube(4, [
        [0.85, thick * 0.6, tone, 2],
        [1.02, thick * 0.8, tone, 2],
        [1.2, thick * 0.5, tone, 2],
        [2, thick * 0.52, tone, 2],
      ])
    } else
      tube(3, [
        [-0.1, 0.04, trouser, 0],
        [1, thick, tone, 0],
        [2, thick * 0.7, tone, 2],
      ])
    const toes = fine
      ? [
          [0, 1],
          [38, 0.86],
          [-38, 0.86],
          [184, 0.52],
        ]
      : [
          [0, 1],
          [120, 0.6],
          [240, 0.6],
        ]
    for (const [turn, long] of toes) {
      const n = fine ? 3 : 1
      const rows = [0, 1]
      m.sheet(n, rows.length - 1, side, (i, j) => {
        const t = rows[j]
        const r = thick * mix(0.62, 0.16, t)
        const a = fine ? (i / n) * TAU : (i - 0.5) * Math.PI
        const [x, y] = [Math.sin(a) * r, Math.cos(a) * r * 0.8]
        const c = Math.cos(turn * RAD)
        const s = Math.sin(turn * RAD)
        const l = t * long * leg.toe
        return {
          p: [x * c + l * s, y + r * 0.8 + 0.006 * Math.sin(t * Math.PI), l * c - x * s],
          rig: [3, 3, t],
          skin: [0, t * 5, 2, 0],
          colour: tone,
          shade: t > 0.95 ? 0.45 : 1,
        }
      })
    }
    if (fine && leg.web)
      for (const way of [1, -1])
        m.sheet(1, 1, side, (i, j) => {
          const a = (way > 0 ? i * 38 : i * 38 - 38) * RAD
          const l = j * leg.toe * 0.82
          return {
            p: [Math.sin(a) * l, 0.006, Math.cos(a) * l],
            rig: [3, 3, j],
            skin: [0, 0, 2, 0],
            colour: tone,
            shade: 0.9,
          }
        })
  })
  return m.bake(kind.long)
}

// ---- birds that are only seen far above ----

const FAR = {
  //           half span, wing: [out, forward, back] ..., tail length, its width, fork
  swift: {
    long: 0.2,
    body: 0.02,
    wing: [
      [0.05, 0.02],
      [0.32, 0.035],
      [0.75, -0.11],
      [1, -0.27],
    ],
    deep: [0.075, 0.075, 0.045, 0],
    span: 0.21,
    tail: [0.075, 0.022, 0.5],
    tone: 0x2a2420,
  },
  gull: {
    long: 0.42,
    body: 0.045,
    wing: [
      [0.05, 0.03],
      [0.4, 0.09],
      [0.75, 0.03],
      [1, -0.09],
    ],
    deep: [0.13, 0.12, 0.085, 0],
    span: 0.58,
    tail: [0.1, 0.05, -0.1],
    tone: 0xf2f4f4,
    tip: 0x26272b,
  },
  buzzard: {
    long: 0.55,
    body: 0.055,
    wing: [
      [0.05, 0.03],
      [0.45, 0.07],
      [0.8, 0.05],
      [1, -0.05],
    ],
    deep: [0.22, 0.23, 0.2, 0.07],
    span: 0.66,
    tail: [0.18, 0.11, -0.15],
    tone: 0x5c4431,
    tip: 0x2c2119,
  },
}

/** A bird high in the sky: a body, two bent wings and a tail. uv.x is the way out on the wing. */
export function farShape(T, name = 'gull') {
  const m = new Down(T)
  const { long, body, wing, deep, span, tail, tone, tip = tone } = FAR[name]
  const rows = [
    [-0.45, 0.15],
    [-0.15, 0.9],
    [0.15, 1],
    [0.36, 0.62],
    [0.5, 0.02],
  ]
  m.sheet(5, rows.length - 1, 1, (i, j) => {
    const a = (i / 5) * TAU
    const r = rows[j][1] * body
    return { p: [Math.sin(a) * r, Math.cos(a) * r, rows[j][0] * long], colour: tone }
  })
  for (const side of [1, -1])
    m.sheet(wing.length - 1, 1, side, (i, j) => {
      const [out, forward] = wing[i]
      const z = 0.1 * long + (forward - j * deep[i]) * (name === 'swift' ? 0.72 : 1)
      return {
        p: [out * span, body * 0.4, z],
        rig: [1, out, 0],
        colour: out > 0.9 ? tip : tone,
      }
    })
  m.sheet(2, 1, 1, (i, j) => {
    const x = (i - 1) * tail[1] * (j ? 1 : 0.4)
    const fork = j && i !== 1 ? tail[0] * tail[2] : 0
    return { p: [x, 0, -0.4 * long - j * tail[0] - fork], colour: tone, shade: 0.9 }
  })
  return m.bake(1)
}
