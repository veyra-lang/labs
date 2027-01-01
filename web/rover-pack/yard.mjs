// The motion of everything that a rover knocks over: small rigid bodies with
// mass, spin, friction and contact with the road, the edge and the rovers.
//
// The yard is a picture. It reads the rovers and never writes to them; what a
// hit costs is counted in wreck.mjs. It steps 60 times a second on the clock of
// the race and its state is one array that travels with the race snapshot, so
// a replay shows the same mess from any point.
//
// A body sleeps when it lies still. A sleeping body costs one comparison.
import { KINDS, SHAPES, SHAPE_NAMES } from './props.mjs'

export const EVERY = 2 // race ticks for one step of the yard
const DT = EVERY / 120
const G = 9.81
const SIZE = 20
// Fields of a body.
const NODE = 13
const CALM = 14
const SHAPE = 15
const OWNER = 16
const STATE = 17
const SCALE = 18
const AGE = 19
export const AWAKE = 1
export const ASLEEP = 2
export const GONE = 3
// Fields of a thing.
const PSIZE = 8
const MODE = 0
const TICK = 1
const LX = 2
const LZ = 3
const VX = 4
const VZ = 5
const FIRST = 6
const COUNT = 7
export const STANDING = 0
export const LOOSE = 1
export const BROKEN = 2
export const BURST = 3

const MOST = 900
const ACROSS = 33
// The rover as a box: half width, half length, from and to height.
const HX = 0.272
const HZ = 0.4
const LOW = 0.02
const HIGH = 0.62

//            asphalt brick timber sand mud snow ice wet stone
const GRIP = [0.62, 0.62, 0.55, 0.85, 1, 0.7, 0.13, 0.46, 0.62]
const ROLL = [0.1, 0.1, 0.11, 0.26, 0.32, 0.24, 0.05, 0.1, 0.1]
const HOP = [1, 1, 0.9, 0.3, 0.12, 0.25, 0.9, 0.9, 1]

/** What is beyond the edge of the road, as in the scenery of the game. */
export function vergeOf(track, s, side) {
  const { theme, region, length } = track
  for (const f of track.features ?? [])
    if (f.type === 'tunnel') {
      const d = Math.abs(((((s - f.s) % length) + 1.5 * length) % length) - 0.5 * length)
      if (d < f.length / 2) return 'wall'
    }
  if (track.verge) return track.verge(s, side)
  const r = (((s % length) + length) % length) / length
  if (theme === 'tunnel' && region === 4) return 'dock'
  if (theme === 'tunnel' && region === 2) return 'grove'
  if (theme === 'pier' && (side === -1 || (r > 0.24 && r < 0.42))) return 'quay'
  if (theme === 'beach') return 'sand'
  if (theme === 'pit') return 'quarry'
  if (theme === 'forest' || theme === 'fern') return 'grove'
  if (theme === 'ice' || theme === 'lights' || theme === 'slush') return 'snow'
  if (theme === 'dock') return side === -1 && r > 0.49 && r < 0.79 ? 'quay' : 'dock'
  if (theme === 'market' && side === -1) return 'quay'
  if (theme === 'cliff' && side === -1) return 'rail'
  if (theme === 'glass' && side === -1 && r < 0.38) return 'glass'
  if (side === -1 && r > 0.58 && r < 0.77 && theme !== 'park') return 'rail'
  return 'planter'
}
// Height of the curb, how wide it is, height of the ground behind it, how far that goes.
const VERGE = {
  planter: [0.335, 0.25, 0.25, 1.05],
  glass: [0.52, 0.25, 0.25, 1.05],
  wall: [2.4, 9, 2.4, 9],
  dock: [0.348, 0.28, -0.4, 0.3],
  quay: [0.04, 0.16, -3, 0.16],
  rail: [0.88, 0.2, -3, 0.2],
  grove: [0, 0, 0.05, 4],
  sand: [0, 0, 0.05, 4],
  snow: [0, 0, 0.12, 4],
  ploughed: [0.1, 0.4, 0.1, 4],
  quarry: [0, 0, 0.1, 4],
}

// Numbers from numbers: the same for everybody who sees the same hit.
const noise = (a, b) => {
  let t = Math.imul((a + 1) * 374761393 + b * 668265263, 1274126177)
  t = Math.imul(t ^ (t >>> 15), 2246822519)
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296
}

/** Size, weight and centre of a kind of body. */
function solid(name, s) {
  const [a, b, c] = s.half
  const m = s.mass
  const low = s.low ?? b
  const round = s.type !== 'box'
  const i =
    s.type === 'ball'
      ? [0.4 * m * a * a, 0.4 * m * a * a, 0.4 * m * a * a]
      : s.type === 'can'
        ? [(m * (3 * a * a + 4 * b * b)) / 12, 0.5 * m * a * a, (m * (3 * a * a + 4 * b * b)) / 12]
        : [(m * (b * b + c * c)) / 3, (m * (a * a + c * c)) / 3, (m * (a * a + b * b)) / 3]
  return {
    name,
    type: s.type,
    half: s.half,
    r0: s.r0 ?? a,
    r1: s.r1 ?? a,
    y0: -low,
    y1: 2 * b - low,
    low,
    mass: m,
    turn: i.map(v => 1 / Math.max(v, m * 0.0004)),
    hop: s.hop ?? 0.22,
    grip: s.grip ?? 1,
    of: s.of,
    round,
    // Thick enough to be in the way of other bodies.
    thick: Math.min(a, b, c) > 0.055,
    reach: Math.hypot(a, Math.max(low, 2 * b - low), c),
    squash: s.of === 'fruit',
  }
}

export function yard(track, props, { parts = [], rovers = 6 } = {}) {
  const { nodes, length, step: gap } = track
  const n = nodes.length
  const forms = [...SHAPE_NAMES.map(k => solid(k, SHAPES[k])), ...parts.map(p => solid(p.name, p))]
  const formOf = Object.fromEntries(SHAPE_NAMES.map((k, i) => [k, i]))
  const NX = new Float64Array(n)
  const NZ = new Float64Array(n)
  const NC = new Float64Array(n)
  const NS = new Float64Array(n)
  const NW = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    NX[i] = nodes[i].x
    NZ[i] = nodes[i].z
    NC[i] = Math.cos(nodes[i].yaw)
    NS[i] = Math.sin(nodes[i].yaw)
    NW[i] = nodes[i].width
  }
  // Heights of the road, one row per node, filled when something comes near.
  const height = new Float32Array(n * ACROSS)
  const known = new Uint8Array(n)
  const verge = [new Array(n), new Array(n)]
  function survey(i) {
    known[i] = 1
    const w = NW[i]
    for (let k = 0; k < ACROSS; k++)
      height[i * ACROSS + k] = track.sample(
        nodes[i].s ?? i * gap,
        ((k * 2) / (ACROSS - 1) - 1) * w,
      ).y
    for (const side of [-1, 1])
      verge[side < 0 ? 0 : 1][i] = VERGE[vergeOf(track, i * gap, side)] ?? VERGE.planter
  }

  // ---- the road under a point: filled by find() ----
  let at = 0 // node, with a fraction
  let lat = 0 // metres from the middle
  let floor = 0
  let gx = 0
  let gz = 0
  let near = 0 // whole node
  function find(from, x, z) {
    let i = from | 0
    if (i < 0 || i >= n) i = 0
    let along = 0
    let across = 0
    for (let k = 0; k < 24; k++) {
      const dx = x - NX[i]
      const dz = z - NZ[i]
      along = dx * NS[i] - dz * NC[i]
      across = dx * NC[i] + dz * NS[i]
      const move = Math.round(along / gap / Math.max(0.35, 1 - across * (nodes[i].curve || 0)))
      if (!move || k > 21) break
      i = (((i + (Math.abs(move) > 12 ? Math.sign(move) * 12 : move)) % n) + n) % n
    }
    near = i
    lat = across
    const part = along / gap
    at = i + (part < 0 ? 0 : Math.min(0.999, part))
    const j = part < 0 ? (i || n) - 1 : i + 1 < n ? i + 1 : 0
    if (!known[i]) survey(i)
    if (!known[j]) survey(j)
    const w = NW[i]
    const u = Math.max(0, Math.min(ACROSS - 1.001, ((across / w + 1) * (ACROSS - 1)) / 2))
    const c = u | 0
    const f = u - c
    const a = i * ACROSS + c
    const b = j * ACROSS + c
    const ha = height[a] + (height[a + 1] - height[a]) * f
    const hb = height[b] + (height[b + 1] - height[b]) * f
    const t = Math.min(1, Math.abs(part))
    floor = ha + (hb - ha) * t
    const climb = part < 0 ? (ha - hb) / gap : (hb - ha) / gap
    let tilt = ((height[a + 1] - height[a]) * (ACROSS - 1)) / 2 / w
    const over = Math.abs(across) - w
    if (over > 0) {
      const [top, wide, back, far] = verge[across < 0 ? 0 : 1][i]
      floor += over < wide ? top : over < far ? back : -6
      tilt = 0
    }
    gx = NS[i] * climb + NC[i] * tilt
    gz = -NC[i] * climb + NS[i] * tilt
  }

  // ---- state ----
  const P = props.length
  const things = new Float32Array(P * PSIZE)
  let bodies = new Float32Array(64 * SIZE)
  let count = 0
  const place = props.map((p, k) => {
    const kind = KINDS[p.kind]
    const o = track.sample(p.s, p.d)
    find(Math.round(p.s / gap) % n, o.x, o.z)
    const l = Math.hypot(gx, 1, gz)
    const yaw = -(o.yaw + p.turn)
    // Up along the road, turned about it.
    const up = [-gx / l, 1 / l, -gz / l]
    const lean = kind.sway ? [0, 0, 0, 1] : arc(up)
    return {
      k,
      kind,
      scale: p.scale,
      x: o.x,
      y: floor,
      z: o.z,
      node: at,
      s: p.s,
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      q: times(lean, [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]),
      reach: Math.hypot(...kind.foot) * p.scale,
    }
  })
  let events = []
  let heard = []
  const say = (type, of, speed, x, y, z, more) => {
    if (events.length < 60) events.push({ type, of, speed, x, y, z, ...more })
  }

  function grow() {
    const more = new Float32Array(Math.min(MOST, (bodies.length / SIZE) * 2) * SIZE)
    more.set(bodies.subarray(0, count * SIZE))
    bodies = more
  }
  function add(form, owner, scale, x, y, z, q, node) {
    if (count >= MOST) return -1
    if ((count + 1) * SIZE > bodies.length) grow()
    const o = count++ * SIZE
    bodies.fill(0, o, o + SIZE)
    bodies[o] = x
    bodies[o + 1] = y
    bodies[o + 2] = z
    bodies[o + 3] = q[0]
    bodies[o + 4] = q[1]
    bodies[o + 5] = q[2]
    bodies[o + 6] = q[3]
    bodies[o + NODE] = node
    bodies[o + SHAPE] = form
    bodies[o + OWNER] = owner
    bodies[o + STATE] = AWAKE
    bodies[o + SCALE] = scale
    return o
  }

  // ---- hits on things that stand ----
  /** A rover drives into thing k. (px, pz) is the place of the hit. */
  function hit(k, car, who, speed, px, pz) {
    const p = place[k]
    const o = k * PSIZE
    const { kind } = p
    const v = Math.hypot(car.vx, car.vz)
    const now = clock
    if (kind.heap) {
      things[o + MODE] = BURST
      things[o + TICK] = now
      say('burst', kind.of, speed, p.x, p.y, p.z, {
        kind: kind.name,
        vx: car.vx,
        vz: car.vz,
        rover: who,
        k,
      })
      return
    }
    if (kind.sway) {
      // It bends away from the rover. Fast hits tear it off.
      const push = kind.sway * 0.09
      const a = p.cos * car.vx - p.sin * car.vz
      const b = p.sin * car.vx + p.cos * car.vz
      if (Math.abs(things[o + VX]) + Math.abs(things[o + VZ]) < speed * push * 0.7) {
        things[o + VX] = a * push
        things[o + VZ] = b * push
      }
      if (now - things[o + TICK] > 9) {
        say('brush', kind.of, speed, p.x, p.y + kind.h * 0.6, p.z, {
          kind: kind.name,
          vx: car.vx,
          vz: car.vz,
          rover: who,
          k,
        })
      }
      things[o + TICK] = now
      if (speed < kind.crack) return
    }
    const apart = !kind.whole || (kind.pieces.length && speed >= kind.crack)
    things[o + MODE] = apart ? BROKEN : LOOSE
    things[o + TICK] = now
    things[o + FIRST] = count
    say(apart ? 'break' : 'knock', kind.of, speed, p.x, p.y + kind.h * 0.5, p.z, {
      kind: kind.name,
      vx: car.vx,
      vz: car.vz,
      rover: who,
      k,
    })
    if (!apart) {
      const form = formOf[kind.whole]
      const low = forms[form].low * p.scale
      const up = spin(p.q, 0, low, 0)
      const b = add(form, k, p.scale, p.x + up[0], p.y + up[1], p.z + up[2], p.q, p.node)
      if (b >= 0 && kind.sway) {
        bodies[b + 7] = car.vx * 0.5
        bodies[b + 9] = car.vz * 0.5
        bodies[b + 8] = 0.6
      }
      things[o + COUNT] = count - things[o + FIRST]
      return
    }
    scatter(k, p, car, speed, px, pz)
  }
  /** Take thing k apart. `p` says where it stands or lies: place and turn of its foot. */
  function scatter(k, p, car, speed, px, pz) {
    const { kind } = p
    const now = clock
    const v = Math.hypot(car.vx, car.vz)
    const o = k * PSIZE
    // The pieces near the hit take most of the speed, the others less.
    const [w, l] = kind.foot
    const far = Math.max(0.2, Math.hypot(w, l, kind.h * 0.5) * p.scale)
    const burst = Math.min(1, speed / 9)
    kind.pieces.forEach((piece, i) => {
      const r = spin(p.q, piece.at[0] * p.scale, piece.at[1] * p.scale, piece.at[2] * p.scale)
      const x = p.x + r[0]
      const y = p.y + r[1]
      const z = p.z + r[2]
      const b = add(formOf[piece.shape], k, p.scale, x, y, z, times(p.q, piece.turn), p.node)
      if (b < 0) return
      const a1 = noise(k * 31 + i, now) - 0.5
      const a2 = noise(k * 31 + i, now + 7) - 0.5
      const a3 = noise(k * 31 + i, now + 13)
      const dx = x - px
      const dz = z - pz
      const near = 1 - Math.min(1, Math.hypot(dx, dz, (y - p.y - 0.25) * 0.7) / (far * 2))
      const high = Math.min(1, piece.at[1] / kind.h)
      // Loads that only stood on each other keep more of their rest.
      const share =
        (kind.whole ? 0.45 + 0.5 * near : 0.25 + 0.55 * near * (1.1 - high * 0.6)) *
        (0.85 + 0.3 * a3)
      const out = burst * (kind.whole ? 1.1 : 0.55)
      const dl = Math.hypot(dx, dz) || 1
      bodies[b + 7] = car.vx * share + (dx / dl) * out * (0.6 + a3) + a1 * out
      bodies[b + 9] = car.vz * share + (dz / dl) * out * (0.6 + a3) + a2 * out
      bodies[b + 8] = burst * (0.35 + 1.9 * a3 * (0.4 + high)) * (kind.whole ? 1 : 0.7)
      const f = forms[formOf[piece.shape]]
      const twist = (burst * 9 * 0.12) / Math.max(0.1, f.reach)
      // A hull hits at about 0.3 m: low things go over forwards, tall ones fall back over it.
      const over = 1.5 * Math.max(-1, Math.min(1, (0.3 - (y - p.y)) * 4))
      bodies[b + 10] = a2 * twist * 7 + (car.vz / (v || 1)) * twist * over
      bodies[b + 11] = a1 * twist * 7
      bodies[b + 12] = (a3 - 0.5) * twist * 7 - (car.vx / (v || 1)) * twist * over
    })
    things[o + COUNT] = count - things[o + FIRST]
  }

  const loosePose = { m: new Float64Array(9) }
  /**
   * A part of a rover comes off. `form` counts the list `parts`, `n` is the way
   * the rover was pushed, in its own frame, `speed` how hard, `at` where it sits.
   */
  function shed(car, rover, form, n, speed, at = parts[form]?.at) {
    if (!at) return -1
    const { m } = pose(car, loosePose)
    const turn = (a, b, c) => [
      m[0] * a + m[1] * b + m[2] * c,
      m[3] * a + m[4] * b + m[5] * c,
      m[6] * a + m[7] * b + m[8] * c,
    ]
    const r = turn(...at)
    const x = car.x + r[0]
    const y = car.y + r[1]
    const z = car.z + r[2]
    const q = still(m)
    const o = add(SHAPE_NAMES.length + form, -1 - rover * 64 - form, 1, x, y, z, q, 0)
    if (o < 0) return -1
    // It keeps the speed that the rover had: thrown against the blow and up.
    const a = noise(rover * 7 + form, clock) - 0.5
    const b = noise(rover * 7 + form, clock + 5) - 0.5
    const go = Math.min(5, speed)
    const w = turn(
      -n[0] * go * 0.45 + a,
      1.1 + go * 0.28 + Math.max(0, -n[1]),
      -n[2] * go * 0.45 + b,
    )
    const wx = (n[2] * -2.4 + b * 5) * Math.min(2, go * 0.5)
    const wy = a * 9
    const wz = (n[0] * 2.4 + a * 5) * Math.min(2, go * 0.5)
    const vx = (car.vx || 0) + w[0]
    const vy = Math.max(1.2, (car.vy || 0) * 0.5 + w[1])
    const vz = (car.vz || 0) + w[2]
    // The first look at the road may have to walk far.
    let best = 0
    let most = 1e18
    for (let i = 0; i < n; i += 8) {
      const d = (x - NX[i]) ** 2 + (z - NZ[i]) ** 2
      if (d < most) {
        most = d
        best = i
      }
    }
    bodies[o + NODE] = best
    const s = turn(wx, wy, wz)
    bodies.set([vx, vy, vz, s[0], s[1], s[2]], o + 7)
    return o / SIZE
  }

  // ---- one body ----
  const M = new Float64Array(9) // turn of the body
  const I = new Float64Array(9) // its inverse inertia in the world
  const spots = new Float64Array(24)
  const load = new Float64Array(8)
  const aim = new Float64Array(8)
  const mass = new Float64Array(8)
  const depth = new Float64Array(8)
  const wall = new Uint8Array(8)

  function frame(o, f, scale) {
    const x = bodies[o + 3]
    const y = bodies[o + 4]
    const z = bodies[o + 5]
    const w = bodies[o + 6]
    M[0] = 1 - 2 * (y * y + z * z)
    M[1] = 2 * (x * y - w * z)
    M[2] = 2 * (x * z + w * y)
    M[3] = 2 * (x * y + w * z)
    M[4] = 1 - 2 * (x * x + z * z)
    M[5] = 2 * (y * z - w * x)
    M[6] = 2 * (x * z - w * y)
    M[7] = 2 * (y * z + w * x)
    M[8] = 1 - 2 * (x * x + y * y)
    // Weight grows with the volume, inertia with the size once more squared.
    const k = 1 / (scale * scale * scale * scale * scale)
    const a = f.turn[0] * k
    const b = f.turn[1] * k
    const c = f.turn[2] * k
    for (let r = 0; r < 3; r++)
      for (let q = r; q < 3; q++)
        I[r * 3 + q] = I[q * 3 + r] =
          M[r * 3] * M[q * 3] * a +
          M[r * 3 + 1] * M[q * 3 + 1] * b +
          M[r * 3 + 2] * M[q * 3 + 2] * c
  }
  /** Points of the body that can touch a plane with the normal (nx, ny, nz). */
  function points(f, scale, nx, ny, nz) {
    if (f.type === 'ball') {
      const r = f.half[0] * scale
      spots[0] = -nx * r
      spots[1] = -ny * r
      spots[2] = -nz * r
      return 1
    }
    const y0 = f.y0 * scale
    const y1 = f.y1 * scale
    if (f.type === 'can') {
      let u = M[0] * nx + M[3] * ny + M[6] * nz
      let v = M[2] * nx + M[5] * ny + M[8] * nz
      const l = Math.sqrt(u * u + v * v)
      if (l < 0.02) {
        u = 1
        v = 0
      } else {
        u /= l
        v /= l
      }
      for (let k = 0; k < 8; k++) {
        const r = (k < 4 ? f.r0 : f.r1) * scale
        const y = k < 4 ? y0 : y1
        const c = k & 1
        const s = k & 2 ? -1 : 1
        const a = -r * s * (c ? -v : u)
        const b = -r * s * (c ? u : v)
        spots[k * 3] = M[0] * a + M[1] * y + M[2] * b
        spots[k * 3 + 1] = M[3] * a + M[4] * y + M[5] * b
        spots[k * 3 + 2] = M[6] * a + M[7] * y + M[8] * b
      }
      return 8
    }
    const hx = f.half[0] * scale
    const hz = f.half[2] * scale
    for (let k = 0; k < 8; k++) {
      const a = k & 1 ? hx : -hx
      const y = k & 2 ? y1 : y0
      const b = k & 4 ? hz : -hz
      spots[k * 3] = M[0] * a + M[1] * y + M[2] * b
      spots[k * 3 + 1] = M[3] * a + M[4] * y + M[5] * b
      spots[k * 3 + 2] = M[6] * a + M[7] * y + M[8] * b
    }
    return 8
  }
  /** How hard it is to push the point r of a body along n. */
  function heavy(im, rx, ry, rz, nx, ny, nz) {
    const ax = ry * nz - rz * ny
    const ay = rz * nx - rx * nz
    const az = rx * ny - ry * nx
    const bx = I[0] * ax + I[1] * ay + I[2] * az
    const by = I[3] * ax + I[4] * ay + I[5] * az
    const bz = I[6] * ax + I[7] * ay + I[8] * az
    return 1 / (im + ax * bx + ay * by + az * bz)
  }
  function push(o, im, rx, ry, rz, jx, jy, jz) {
    bodies[o + 7] += jx * im
    bodies[o + 8] += jy * im
    bodies[o + 9] += jz * im
    const ax = ry * jz - rz * jy
    const ay = rz * jx - rx * jz
    const az = rx * jy - ry * jx
    bodies[o + 10] += I[0] * ax + I[1] * ay + I[2] * az
    bodies[o + 11] += I[3] * ax + I[4] * ay + I[5] * az
    bodies[o + 12] += I[6] * ax + I[7] * ay + I[8] * az
  }

  function move(o) {
    const f = forms[bodies[o + SHAPE]]
    const scale = bodies[o + SCALE]
    const m = f.mass * scale * scale * scale
    const im = 1 / m
    bodies[o + AGE] += DT
    bodies[o + 8] -= G * DT
    // Air: light flat things tumble slower.
    const air = 1 - DT * (f.mass < 0.2 ? 0.55 : 0.12)
    bodies[o + 7] *= air
    bodies[o + 9] *= air
    let wx = bodies[o + 10]
    let wy = bodies[o + 11]
    let wz = bodies[o + 12]
    const fast = Math.sqrt(wx * wx + wy * wy + wz * wz)
    const slow = (fast > 34 ? 34 / fast : 1) * (1 - DT * 0.5)
    bodies[o + 10] = wx *= slow
    bodies[o + 11] = wy *= slow
    bodies[o + 12] = wz *= slow
    find(bodies[o + NODE], bodies[o], bodies[o + 2])
    bodies[o + NODE] = at
    const ground = floor
    const inside = Math.abs(lat) < NW[near]
    if (bodies[o + 1] < ground - 2.4 || ground < -40) {
      bodies[o + STATE] = GONE
      return
    }
    const l = 1 / Math.sqrt(1 + gx * gx + gz * gz)
    const nx = -gx * l
    const ny = l
    const nz = -gz * l
    let touch = 0
    const clear = bodies[o + 1] - f.reach * scale > ground + 0.02
    const side = lat < 0 ? -1 : 1
    const edge = NW[near] - side * lat
    const [curb] = verge[side < 0 ? 0 : 1][near]
    const beside =
      inside && edge < f.reach * scale && bodies[o + 1] < ground + curb + f.reach * scale
    const kind = nodes[near].surface ?? 0
    const hop = f.hop * (HOP[kind] ?? 1)
    const grip = f.grip * (GRIP[kind] ?? 0.6)
    let strike = 0
    if (!clear || beside) {
      frame(o, f, scale)
      const cx = -side * NC[near]
      const cz = -side * NS[near]
      let c = 0
      let deep = 0
      // Contacts with the road.
      if (!clear) {
        const many = points(f, scale, nx, ny, nz)
        for (let k = 0; k < many; k++) {
          const rx = spots[k * 3]
          const ry = spots[k * 3 + 1]
          const rz = spots[k * 3 + 2]
          const pen = (ground + gx * rx + gz * rz - bodies[o + 1] - ry) * l
          if (pen < -0.003) continue
          spots[c * 3] = rx
          spots[c * 3 + 1] = ry
          spots[c * 3 + 2] = rz
          const vn =
            (bodies[o + 7] + wy * rz - wz * ry) * nx +
            (bodies[o + 8] + wz * rx - wx * rz) * ny +
            (bodies[o + 9] + wx * ry - wy * rx) * nz
          strike = Math.max(strike, -vn)
          aim[c] = vn < -0.55 ? -vn * hop : 0
          mass[c] = heavy(im, rx, ry, rz, nx, ny, nz)
          depth[c] = pen
          load[c] = 0
          deep = Math.max(deep, pen)
          c++
        }
        touch = c
      }
      if (c) {
        for (let turn = 0; turn < 4; turn++)
          for (let k = 0; k < c; k++) {
            const rx = spots[k * 3]
            const ry = spots[k * 3 + 1]
            const rz = spots[k * 3 + 2]
            let ux = bodies[o + 7] + bodies[o + 11] * rz - bodies[o + 12] * ry
            let uy = bodies[o + 8] + bodies[o + 12] * rx - bodies[o + 10] * rz
            let uz = bodies[o + 9] + bodies[o + 10] * ry - bodies[o + 11] * rx
            const vn = ux * nx + uy * ny + uz * nz
            let j = (aim[k] - vn) * mass[k]
            // A point above the road may still come down to it.
            if (depth[k] < 0) j -= (-depth[k] / DT) * mass[k]
            const before = load[k]
            load[k] = Math.max(0, before + j)
            j = load[k] - before
            if (j) push(o, im, rx, ry, rz, nx * j, ny * j, nz * j)
            ux -= nx * vn
            uy -= ny * vn
            uz -= nz * vn
            const slip = Math.sqrt(ux * ux + uy * uy + uz * uz)
            if (slip > 1e-5 && load[k] > 0) {
              ux /= slip
              uy /= slip
              uz /= slip
              const t = Math.min(slip * heavy(im, rx, ry, rz, ux, uy, uz), (grip * load[k]) / 2)
              push(o, im, rx, ry, rz, -ux * t, -uy * t, -uz * t)
            }
          }
        if (deep > 0.004) {
          const up = Math.min(0.06, (deep - 0.003) * 0.6)
          bodies[o] += nx * up
          bodies[o + 1] += ny * up
          bodies[o + 2] += nz * up
        }
        if (f.round) {
          // Rolling costs a fixed part of the weight, so round things stop on a slope.
          const sp = Math.sqrt(bodies[o + 7] ** 2 + bodies[o + 8] ** 2 + bodies[o + 9] ** 2)
          const roll = sp > 1e-6 ? Math.max(0, 1 - ((ROLL[kind] ?? 0.1) * G * DT) / sp) : 0
          for (let k = 7; k < 13; k++) bodies[o + k] *= roll
        }
      }
      // The curb.
      if (beside) {
        const many = points(f, scale, cx, 0, cz)
        let most = 0
        for (let k = 0; k < many; k++) {
          const rx = spots[k * 3]
          const ry = spots[k * 3 + 1]
          const rz = spots[k * 3 + 2]
          const over = -(edge + rx * cx + rz * cz)
          wall[k] = over > 0 && bodies[o + 1] + ry < ground + curb ? 1 : 0
          if (!wall[k]) continue
          most = Math.max(most, over)
          const ux = bodies[o + 7] + bodies[o + 11] * rz - bodies[o + 12] * ry
          const uy = bodies[o + 8] + bodies[o + 12] * rx - bodies[o + 10] * rz
          const uz = bodies[o + 9] + bodies[o + 10] * ry - bodies[o + 11] * rx
          const vn = ux * cx + uz * cz
          if (vn >= 0) continue
          strike = Math.max(strike, -vn)
          const j = -(1 + (vn < -0.5 ? hop : 0)) * vn * heavy(im, rx, ry, rz, cx, 0, cz) * 0.7
          push(o, im, rx, ry, rz, cx * j, 0, cz * j)
          const tx = ux - cx * vn
          const tz = uz - cz * vn
          const slip = Math.sqrt(tx * tx + uy * uy + tz * tz)
          if (slip > 1e-4) {
            const t = Math.min(0.4 * j, slip * m * 0.3) / slip
            push(o, im, rx, ry, rz, -tx * t, -uy * t, -tz * t)
          }
        }
        if (most > 0) {
          const b = Math.min(0.12, most * 0.7)
          bodies[o] += cx * b
          bodies[o + 2] += cz * b
        }
      }
    }
    if (strike > 0.7 && bodies[o + AGE] > 0.05)
      say(
        'land',
        f.of,
        strike * Math.min(1.4, 0.4 + m * 0.35),
        bodies[o],
        bodies[o + 1],
        bodies[o + 2],
        {
          form: f.name,
          mass: m,
        },
      )
    // Position and turn follow the new speeds.
    bodies[o] += bodies[o + 7] * DT
    bodies[o + 1] += bodies[o + 8] * DT
    bodies[o + 2] += bodies[o + 9] * DT
    turnBy(o, DT)
    const v2 = bodies[o + 7] ** 2 + bodies[o + 8] ** 2 + bodies[o + 9] ** 2
    const w2 = (bodies[o + 10] ** 2 + bodies[o + 11] ** 2 + bodies[o + 12] ** 2) * f.reach * f.reach
    const still = v2 + w2 < (bodies[o + AGE] > 5 ? 0.06 : 0.014)
    if (touch && still) {
      bodies[o + CALM] += DT
      // Take the last trembling out before it falls asleep.
      for (let k = 7; k < 13; k++) bodies[o + k] *= 0.9
      if (bodies[o + CALM] > 0.3) {
        bodies[o + STATE] = ASLEEP
        for (let k = 7; k < 13; k++) bodies[o + k] = 0
      }
    } else bodies[o + CALM] = 0
  }
  function turnBy(o, dt) {
    const wx = bodies[o + 10] * dt * 0.5
    const wy = bodies[o + 11] * dt * 0.5
    const wz = bodies[o + 12] * dt * 0.5
    const x = bodies[o + 3]
    const y = bodies[o + 4]
    const z = bodies[o + 5]
    const w = bodies[o + 6]
    const a = x + wx * w + wy * z - wz * y
    const b = y + wy * w + wz * x - wx * z
    const c = z + wz * w + wx * y - wy * x
    const d = w - wx * x - wy * y - wz * z
    const l = 1 / Math.sqrt(a * a + b * b + c * c + d * d)
    bodies[o + 3] = a * l
    bodies[o + 4] = b * l
    bodies[o + 5] = c * l
    bodies[o + 6] = d * l
  }

  // ---- rovers ----
  const poses = Array.from({ length: rovers }, () => ({ m: new Float64Array(9), on: false }))
  function pose(car, p) {
    const cy = Math.cos(car.yaw)
    const sy = -Math.sin(car.yaw)
    const cp = Math.cos(car.pitch || 0)
    const sp = Math.sin(car.pitch || 0)
    const cr = Math.cos(car.roll || 0)
    const sr = Math.sin(car.roll || 0)
    const m = p.m
    if (car.qw !== undefined && car.qx * car.qx + car.qw * car.qw + car.qy * car.qy > 0) {
      const { qx, qy, qz, qw } = car
      m[0] = 1 - 2 * (qy * qy + qz * qz)
      m[1] = 2 * (qx * qy - qz * qw)
      m[2] = 2 * (qx * qz + qy * qw)
      m[3] = 2 * (qx * qy + qz * qw)
      m[4] = 1 - 2 * (qx * qx + qz * qz)
      m[5] = 2 * (qy * qz - qx * qw)
      m[6] = 2 * (qx * qz - qy * qw)
      m[7] = 2 * (qy * qz + qx * qw)
      m[8] = 1 - 2 * (qx * qx + qy * qy)
    } else {
      m[0] = cy * cr + sy * sp * sr
      m[1] = -cy * sr + sy * sp * cr
      m[2] = sy * cp
      m[3] = cp * sr
      m[4] = cp * cr
      m[5] = -sp
      m[6] = -sy * cr + cy * sp * sr
      m[7] = sy * sr + cy * sp * cr
      m[8] = cy * cp
    }
    p.x = car.x
    p.y = car.y
    p.z = car.z
    p.vx = car.vx || 0
    p.vy = car.vy || 0
    p.vz = car.vz || 0
    p.spin = -(car.yawRate || 0)
    p.node = (car.s ?? 0) / gap
    p.on = true
    return p
  }

  const U = new Float64Array(3)
  const V = new Float64Array(3)
  function shove(o, p, who) {
    const f = forms[bodies[o + SHAPE]]
    const scale = bodies[o + SCALE]
    const reach = f.reach * scale
    const dx = bodies[o] - p.x
    const dy = bodies[o + 1] - p.y
    const dz = bodies[o + 2] - p.z
    if (dx * dx + dz * dz > (0.5 + reach) ** 2 || dy < -0.3 || dy > 0.7 + reach) return
    const { m } = p
    const lx = m[0] * dx + m[3] * dy + m[6] * dz
    const ly = m[1] * dx + m[4] * dy + m[7] * dz
    const lz = m[2] * dx + m[5] * dy + m[8] * dz
    if (Math.abs(lx) > HX + reach || Math.abs(lz) > HZ + reach) return
    frame(o, f, scale)
    const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    // Flat things and small ones go under the belly. The wheels catch them.
    const tall =
      f.type === 'ball'
        ? f.half[0] * scale
        : (Math.abs(M[3]) * f.half[0] + Math.abs(M[4]) * f.half[1] + Math.abs(M[5]) * f.half[2]) *
          scale
    if (ly + tall < 0.105) {
      if (Math.abs(lz) > HZ || Math.abs(lx) > HX + 0.05 || Math.abs(lx) < 0.13 || v < 0.6) return
      if (f.squash) {
        bodies[o + STATE] = GONE
        say('squash', 'fruit', v, bodies[o], bodies[o + 1], bodies[o + 2], { form: f.name })
        return
      }
      const a = noise(o, clock)
      if (a > 0.3) return
      wake(o)
      const k = (0.1 + a * 0.5) / (1 + f.mass * scale ** 3)
      bodies[o + 7] += (p.vx - bodies[o + 7]) * k + (a - 0.15) * 1.2 * m[0]
      bodies[o + 9] += (p.vz - bodies[o + 9]) * k + (a - 0.15) * 1.2 * m[6]
      bodies[o + 8] += v * 0.11 * k * 6 * a * 3.3
      bodies[o + 10] += (a - 0.15) * v * 2.4
      bodies[o + 12] += (noise(o, clock + 3) - 0.5) * v * 1.6
      say('scuff', f.of, v * 0.5, bodies[o], bodies[o + 1], bodies[o + 2], { form: f.name })
      return
    }
    const im = 1 / (f.mass * scale ** 3)
    let deep = 0
    let ox = 0
    let oy = 0
    let oz = 0
    let hard = 0
    // Which points can be inside? The corners, and the middle for long things.
    const many = f.type === 'ball' ? 0 : points(f, scale, m[2], m[5], m[8])
    // The hull is higher than the middle of low things: a cone goes over, it does not slide.
    const lever = f.type === 'ball' ? 0 : Math.max(0, Math.min(tall * 0.8, 0.2 - ly))
    for (let k = -1; k < many; k++) {
      const rx = k < 0 ? 0 : spots[k * 3]
      const ry = k < 0 ? lever : spots[k * 3 + 1]
      const rz = k < 0 ? 0 : spots[k * 3 + 2]
      const extra =
        k < 0 ? (f.type === 'ball' ? f.half[0] * scale : Math.min(...f.half) * scale) : 0.004
      const qx = lx + m[0] * rx + m[3] * ry + m[6] * rz
      const qy = ly + m[1] * rx + m[4] * ry + m[7] * rz
      const qz = lz + m[2] * rx + m[5] * ry + m[8] * rz
      const ax = HX + extra - Math.abs(qx)
      const az = HZ + extra - Math.abs(qz)
      const top = HIGH + extra - qy
      if (ax <= 0 || az <= 0 || top <= 0 || qy < LOW - extra) continue
      // Speed of the point against the rover, in the frame of the rover.
      const cx = dx + rx
      const cz = dz + rz
      const ux = bodies[o + 7] + bodies[o + 11] * rz - bodies[o + 12] * ry - p.vx - p.spin * cz
      const uy = bodies[o + 8] + bodies[o + 12] * rx - bodies[o + 10] * rz - p.vy
      const uz = bodies[o + 9] + bodies[o + 10] * ry - bodies[o + 11] * rx - p.vz + p.spin * cx
      U[0] = m[0] * ux + m[3] * uy + m[6] * uz
      U[1] = m[1] * ux + m[4] * uy + m[7] * uz
      U[2] = m[2] * ux + m[5] * uy + m[8] * uz
      // Through which face did it come in? The one it needs the least time for.
      const sx = qx < 0 ? -1 : 1
      const sz = qz < 0 ? -1 : 1
      const tx = U[0] * sx < -0.3 ? ax / -(U[0] * sx) : 1e3 + ax
      const tz = U[2] * sz < -0.3 ? az / -(U[2] * sz) : 1e3 + az
      const ty = U[1] < -0.3 ? top / -U[1] : 1e3 + top
      let face = 2
      let pen = az
      let sign = sz
      if (tx < tz && tx <= ty) {
        face = 0
        pen = ax
        sign = sx
      } else if (ty < tz && ty < tx) {
        face = 1
        pen = top
        sign = 1
      }
      V[0] = m[face] * sign
      V[1] = m[face + 3] * sign
      V[2] = m[face + 6] * sign
      if (pen > deep) {
        deep = pen
        ox = V[0]
        oy = V[1]
        oz = V[2]
      }
      const vn = ux * V[0] + uy * V[1] + uz * V[2]
      if (vn >= 0) continue
      hard = Math.max(hard, -vn)
      const j = -1.28 * vn * heavy(im, rx, ry, rz, V[0], V[1], V[2])
      push(o, im, rx, ry, rz, V[0] * j, V[1] * j, V[2] * j)
      const sxx = ux - V[0] * vn
      const syy = uy - V[1] * vn
      const szz = uz - V[2] * vn
      const slip = Math.sqrt(sxx * sxx + syy * syy + szz * szz)
      if (slip > 1e-3) {
        const t = Math.min(0.3 * j, (slip * 0.2) / im) / slip
        push(o, im, rx, ry, rz, -sxx * t, -syy * t, -szz * t)
      }
    }
    if (!deep) return
    const owner = bodies[o + OWNER]
    if (owner >= 0 && things[owner * PSIZE + MODE] === LOOSE && place[owner].kind.pieces.length) {
      const { kind } = place[owner]
      if (hard > kind.crack && things[owner * PSIZE + FIRST] === o / SIZE) {
        // It lies in the way and is hit again, harder: now it breaks.
        const up = spin(bodies.subarray(o + 3, o + 7), 0, -f.low * scale, 0)
        const q = [bodies[o + 3], bodies[o + 4], bodies[o + 5], bodies[o + 6]]
        const lies = {
          kind,
          scale,
          q,
          x: bodies[o] + up[0],
          y: bodies[o + 1] + up[1],
          z: bodies[o + 2] + up[2],
        }
        lies.node = bodies[o + NODE]
        bodies[o + STATE] = GONE
        const t = owner * PSIZE
        things[t + MODE] = BROKEN
        things[t + TICK] = clock
        things[t + FIRST] = count
        say('break', kind.of, hard, lies.x, lies.y + 0.2, lies.z, {
          kind: kind.name,
          vx: p.vx,
          vz: p.vz,
          rover: who,
          k: owner,
        })
        scatter(owner, lies, p, hard, bodies[o] - ox * f.reach, bodies[o + 2] - oz * f.reach)
        return
      }
    }
    wake(o)
    const b = Math.min(0.2, deep * 0.8)
    bodies[o] += ox * b
    bodies[o + 1] += oy * b
    bodies[o + 2] += oz * b
    if (hard > 0.8)
      say('knock', f.of, hard, bodies[o], bodies[o + 1], bodies[o + 2], {
        form: f.name,
        rover: who,
        vx: p.vx,
        vz: p.vz,
        again: true,
      })
  }
  function wake(o) {
    if (bodies[o + STATE] === ASLEEP) {
      bodies[o + STATE] = AWAKE
      bodies[o + AGE] = 0
    }
    bodies[o + CALM] = 0
  }

  // ---- bodies against bodies ----
  const thick = new Int32Array(160)
  function reachTo(o, f, x, y, z) {
    // Radius of an ellipsoid with the size of the body, seen along (x, y, z).
    const s = bodies[o + SCALE]
    const a = bodies[o + 3]
    const b = bodies[o + 4]
    const c = bodies[o + 5]
    const w = -bodies[o + 6]
    // Turn the direction into the frame of the body.
    const tx = 2 * (b * z - c * y)
    const ty = 2 * (c * x - a * z)
    const tz = 2 * (a * y - b * x)
    const u = (x + w * tx + b * tz - c * ty) / f.half[0]
    const v = (y + w * ty + c * tx - a * tz) / f.half[1]
    const q = (z + w * tz + a * ty - b * tx) / f.half[2]
    return s / Math.sqrt(u * u + v * v + q * q)
  }
  function crowd(many) {
    for (let i = 0; i < many; i++) {
      const a = thick[i]
      const fa = forms[bodies[a + SHAPE]]
      for (let k = i + 1; k < many; k++) {
        const b = thick[k]
        if (bodies[a + STATE] !== AWAKE && bodies[b + STATE] !== AWAKE) continue
        const fb = forms[bodies[b + SHAPE]]
        let x = bodies[b] - bodies[a]
        let y = bodies[b + 1] - bodies[a + 1]
        let z = bodies[b + 2] - bodies[a + 2]
        const d2 = x * x + y * y + z * z
        const most = fa.reach * bodies[a + SCALE] + fb.reach * bodies[b + SCALE]
        if (d2 > most * most || d2 < 1e-6) continue
        const d = Math.sqrt(d2)
        x /= d
        y /= d
        z /= d
        const over = reachTo(a, fa, x, y, z) + reachTo(b, fb, x, y, z) - d
        if (over <= 0.004) continue
        const ma = 1 / (fa.mass * bodies[a + SCALE] ** 3)
        const mb = 1 / (fb.mass * bodies[b + SCALE] ** 3)
        const vn =
          (bodies[b + 7] - bodies[a + 7]) * x +
          (bodies[b + 8] - bodies[a + 8]) * y +
          (bodies[b + 9] - bodies[a + 9]) * z
        if (bodies[a + STATE] !== AWAKE && (vn < -0.4 || over > 0.03)) wake(a)
        if (bodies[b + STATE] !== AWAKE && (vn < -0.4 || over > 0.03)) wake(b)
        const move = (Math.min(0.03, over) * 0.35) / (ma + mb)
        const j = vn < 0 ? (-1.12 * vn) / (ma + mb) : 0
        const pa = bodies[a + STATE] === AWAKE ? ma : 0
        const pb = bodies[b + STATE] === AWAKE ? mb : 0
        bodies[a] -= x * move * pa
        bodies[a + 1] -= y * move * pa
        bodies[a + 2] -= z * move * pa
        bodies[b] += x * move * pb
        bodies[b + 1] += y * move * pb
        bodies[b + 2] += z * move * pb
        bodies[a + 7] -= x * j * pa
        bodies[a + 8] -= y * j * pa
        bodies[a + 9] -= z * j * pa
        bodies[b + 7] += x * j * pb
        bodies[b + 8] += y * j * pb
        bodies[b + 9] += z * j * pb
        // Boxes that lie on each other do not slide for ever.
        const rub = 0.04
        const mx = (bodies[a + 7] + bodies[b + 7]) / 2
        const mz = (bodies[a + 9] + bodies[b + 9]) / 2
        if (pa) {
          bodies[a + 7] += (mx - bodies[a + 7]) * rub
          bodies[a + 9] += (mz - bodies[a + 9]) * rub
        }
        if (pb) {
          bodies[b + 7] += (mx - bodies[b + 7]) * rub
          bodies[b + 9] += (mz - bodies[b + 9]) * rub
        }
      }
    }
  }

  let clock = 0
  let swaying = 0
  const hot = new Uint32Array(Math.ceil(length / 2) + 2)
  /**
   * One step. `cars` are the rovers as the game draws them, `now` is the tick
   * of the race. `hits` lists what the rules of the race count as hit, as
   * [thing, rover, speed, x, z]; without it the yard looks for itself.
   */
  function step(cars, now, hits) {
    clock = now
    const many = Math.min(cars.length, rovers)
    hot.fill(0)
    for (let i = 0; i < many; i++) {
      const car = cars[i]
      const p = pose(car, poses[i])
      const cell = Math.floor((((car.s % length) + length) % length) / 2)
      const cells = Math.ceil(length / 2)
      for (let k = -1; k <= 1; k++) hot[(cell + k + cells) % cells] |= 1 << i
      if (P && !hits) strikeAll(car, p, i)
    }
    if (hits)
      for (const [k, who, speed, x, z] of hits)
        if (things[k * PSIZE + MODE] === STANDING) hit(k, cars[who], who, speed, x, z)
    // Bent things swing back.
    swaying = 0
    for (let k = 0; k < P; k++) {
      const o = k * PSIZE
      const { sway } = place[k].kind
      if (!sway || things[o + MODE] !== STANDING) continue
      if (!things[o + LX] && !things[o + LZ] && !things[o + VX] && !things[o + VZ]) continue
      swaying++
      for (let a = 0; a < 2; a++) {
        const w = sway
        things[o + VX + a] += (-w * w * things[o + LX + a] - w * 0.22 * things[o + VX + a]) * DT
        things[o + LX + a] += things[o + VX + a] * DT
      }
      const e =
        things[o + LX] ** 2 +
        things[o + LZ] ** 2 +
        (things[o + VX] ** 2 + things[o + VZ] ** 2) / (sway * sway)
      if (e < 4e-6) things.fill(0, o + LX, o + VZ + 1)
      const r = Math.hypot(things[o + LX], things[o + LZ])
      if (r > 1.15) {
        things[o + LX] *= 1.15 / r
        things[o + LZ] *= 1.15 / r
      }
    }
    // Bodies near a rover.
    const cells = Math.ceil(length / 2)
    let big = 0
    for (let o = 0, e = count * SIZE; o < e; o += SIZE) {
      if (bodies[o + STATE] === GONE) continue
      const close = hot[Math.floor((bodies[o + NODE] * gap) / 2) % cells]
      if (close) for (let i = 0; i < many; i++) if (close & (1 << i)) shove(o, poses[i], i)
      if (big < 160 && (close || bodies[o + STATE] === AWAKE) && forms[bodies[o + SHAPE]].thick)
        thick[big++] = o
    }
    if (big > 1) crowd(big)
    for (let o = 0, e = count * SIZE; o < e; o += SIZE) if (bodies[o + STATE] === AWAKE) move(o)
  }
  /** Does the rover touch things that stand? */
  function strikeAll(car, p, who) {
    let lo = 0
    let hi = P
    const s = (((car.s % length) + length) % length) - 1.3
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (props[mid].s < s) lo = mid + 1
      else hi = mid
    }
    for (let q = 0; q < P; q++) {
      const k = (lo + q) % P
      const ahead = (((props[k].s - s) % length) + length) % length
      if (ahead > 2.6) break
      if (things[k * PSIZE + MODE] !== STANDING) continue
      const w = place[k]
      const speed = touch(w, p)
      if (speed >= 0) hit(k, car, who, speed, touch.x, touch.z)
    }
  }
  /** Speed of the hit, or -1 when they do not touch. */
  function touch(w, p) {
    const dx = w.x - p.x
    const dz = w.z - p.z
    if (dx * dx + dz * dz > (0.5 + w.reach) ** 2) return -1
    const up = p.y - w.y
    if (up > w.kind.h * w.scale * 0.92 || up < -0.7) return -1
    const { m } = p
    const l = Math.hypot(m[0], m[6]) || 1
    const c = m[0] / l
    const s = m[6] / l
    const x = c * dx + s * dz
    const z = -s * dx + c * dz
    // Half sizes of the thing along the axes of the rover.
    const a = Math.abs(w.cos * c - w.sin * s)
    const b = Math.abs(w.sin * c + w.cos * s)
    const fx = (a * w.kind.foot[0] + b * w.kind.foot[1]) * w.scale
    const fz = (b * w.kind.foot[0] + a * w.kind.foot[1]) * w.scale
    if (Math.abs(x) > HX + fx || Math.abs(z) > HZ + fz) return -1
    // Middle of the overlap.
    const mx = (Math.max(-HX, x - fx) + Math.min(HX, x + fx)) / 2
    const mz = (Math.max(-HZ, z - fz) + Math.min(HZ, z + fz)) / 2
    touch.x = p.x + c * mx - s * mz
    touch.z = p.z + s * mx + c * mz
    const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    return v + Math.abs(p.spin) * 0.3
  }

  return {
    props: place,
    forms,
    step,
    shed,
    things,
    PSIZE,
    SIZE,
    get bodies() {
      return bodies
    },
    get count() {
      return count
    },
    /** How many bodies move now, for measuring. */
    get moving() {
      let k = 0
      for (let i = 0; i < count; i++) if (bodies[i * SIZE + STATE] === AWAKE) k++
      return k
    },
    get swaying() {
      return swaying
    },
    get clock() {
      return clock
    },
    /** Take the events since the last call. */
    drain() {
      // Two lists in turn, so that a quiet frame makes no garbage.
      const list = events
      events = heard
      events.length = 0
      heard = list
      return list
    },
    /** A part can have another size on another rover. */
    fit(form, half, weight) {
      const k = SHAPE_NAMES.length + form
      forms[k] = solid(forms[k].name, { ...parts[form], half, mass: weight ?? parts[form].mass })
    },
    find(node, x, z) {
      find(node, x, z)
      return { y: floor, d: lat, node: at, gx, gz, width: NW[near] }
    },
    reset() {
      things.fill(0)
      count = 0
      clock = 0
      events = []
    },
    save() {
      const out = new Float32Array(2 + things.length + count * SIZE)
      out[0] = count
      out[1] = clock
      out.set(things, 2)
      out.set(bodies.subarray(0, count * SIZE), 2 + things.length)
      return new Uint8Array(out.buffer)
    },
    load(bytes) {
      const from = new Float32Array(bytes.slice().buffer)
      const many = from[0]
      while (many * SIZE > bodies.length) {
        count = 0
        grow()
      }
      count = many
      clock = from[1]
      things.set(from.subarray(2, 2 + things.length))
      bodies.set(from.subarray(2 + things.length, 2 + things.length + many * SIZE))
      events = []
    },
  }
}

// ---- turns ----
export function times(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] + a[1] * b[3] + a[2] * b[0] - a[0] * b[2],
    a[3] * b[2] + a[2] * b[3] + a[0] * b[1] - a[1] * b[0],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]
}
export function spin(q, x, y, z) {
  const tx = 2 * (q[1] * z - q[2] * y)
  const ty = 2 * (q[2] * x - q[0] * z)
  const tz = 2 * (q[0] * y - q[1] * x)
  return [
    x + q[3] * tx + q[1] * tz - q[2] * ty,
    y + q[3] * ty + q[2] * tx - q[0] * tz,
    z + q[3] * tz + q[0] * ty - q[1] * tx,
  ]
}
/** The turn of three axes. */
function still(m) {
  const t = m[0] + m[4] + m[8]
  let q
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2
    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2
    q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2
    q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]
  }
  return q
}
/** The turn that takes "up" to the direction v. */
function arc(v) {
  const w = 1 + v[1]
  const q = [v[2], 0, -v[0], w]
  const l = Math.hypot(...q)
  return q.map(x => x / l)
}
