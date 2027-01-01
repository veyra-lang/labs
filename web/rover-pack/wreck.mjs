// What a hit costs: things that slow a rover down, dents, scratches, parts that
// come off, wheels that no longer run straight. Part of the shared race: the
// same numbers on every computer, so only + - * / and square roots in here.
//
// Saved damage is plain JSON, see tidy(). A whole rover is null.
import { KINDS } from './props.mjs'

const HZ = 120
const DT = 1 / HZ
const HITS = 24
const HIT = 8 // x y z, direction x y z, strength 1..100, kind 0 dent 1 scrape
const PARTS = 16
const HEAD = 16
const ROVER = HEAD + PARTS + HITS * HIT
// Numbers of a rover.
const MANY = 0
const TOE_L = 1
const TOE_R = 2
const ARM_L = 3
const ARM_R = 4
const NOSE = 5
const LAST = 6 // tick of the last blow
const HARD = 7 // and how hard it was
const VX = 8
const VY = 9
const VZ = 10
const SEEN = 11
const THING = 4 // numbers of a thing: tick of the hit + 1, rover, speed, last touch
const ALL_LOSS = 0.65 // a rover is heavier than its weight says: it keeps pushing

/** Speed of a hit in m/s that takes a part off, and how much it feels a hit from there. */
//        limit front rear left right roof wheels
const OWN = {
  lid: [7, 0.55, 1, 0.75, 0.75, 1.5, 0.5],
  pennant: [4.6, 0.75, 0.75, 0.8, 0.65, 1.6, 0.4],
  lidar: [8, 1, 0.3, 0.55, 0.55, 2.6, 0.35],
  plate: [6, 0.5, 0.6, 0.55, 0.55, 2, 0.4],
  bumper: [6.4, 0, 1.1, 0.4, 0.4, 0.2, 0.3],
}
export const PIECES = Object.keys(OWN)
const PRICE = { lid: 25, pennant: 10, lidar: 45, plate: 5, bumper: 30 }
const SAY = {
  lid: 'Lid',
  pennant: 'Pennant',
  lidar: 'Lidar',
  plate: 'Number plate',
  bumper: 'Rear bumper',
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const whole = v => Math.round(v)

// ---- saved damage ----
/** Clean data from anything, or null for a whole rover. */
export function tidy(value) {
  if (!value || typeof value !== 'object') return null
  const number = (v, a, b) => (Number.isFinite(v) ? clamp(whole(v), a, b) : 0)
  const hits = []
  for (const h of Array.isArray(value.hits) ? value.hits : []) {
    if (!Array.isArray(h) || hits.length >= HITS) continue
    const s = number(h[4], 0, 100)
    if (!s) continue
    const a = Number.isFinite(h[3]) ? ((whole(h[3]) % 360) + 360) % 360 : 0
    hits.push([
      number(h[0], -45, 45),
      number(h[1], 0, 90),
      number(h[2], -60, 60),
      a,
      s,
      h[5] === 1 ? 1 : 0,
    ])
  }
  const lost = []
  for (const name of Array.isArray(value.lost) ? value.lost : [])
    if (/^[a-z][a-z0-9-]{1,19}$/i.test(name) && !lost.includes(name) && lost.length < PARTS)
      lost.push(name)
  const bent = [0, 1, 2, 3].map(k => number(value.bent?.[k], 0, 100))
  // How loose the parts of PIECES hang that are still there, in percent.
  const loose = PIECES.map((name, k) => (lost.includes(name) ? 0 : number(value.loose?.[k], 0, 95)))
  const shaken = loose.some(v => v)
  if (!hits.length && !lost.length && !shaken && !bent.some(v => v)) return null
  return { v: 1, hits, lost, bent, ...(shaken ? { loose } : null) }
}
/** What Repair costs, and why. */
export function price(value) {
  const data = tidy(value)
  if (!data) return { credits: 0, percent: 100, lines: [] }
  const lines = []
  const sum = kind => data.hits.reduce((n, h) => n + (h[5] === kind ? h[4] : 0), 0)
  const dents = sum(0)
  const scrapes = sum(1)
  if (dents) lines.push({ name: 'Dents', credits: 5 + whole(dents / 6) })
  if (scrapes) lines.push({ name: 'Scratches', credits: 2 + whole(scrapes / 14) })
  const wheels = data.bent.reduce((a, b) => a + b, 0)
  if (wheels) lines.push({ name: 'Wheels out of line', credits: 5 + whole(wheels / 5) })
  if (data.loose) lines.push({ name: 'Loose parts', credits: 3 })
  for (const name of data.lost) {
    const text = SAY[name] ?? name[0].toUpperCase() + name.slice(1).replace(/-/g, ' ')
    lines.push({ name: text, credits: PRICE[name] ?? 35 })
  }
  const harm = dents * 0.09 + scrapes * 0.03 + wheels * 0.08 + data.lost.length * 6
  return {
    credits: lines.reduce((n, l) => n + l.credits, 0),
    percent: whole(100 - Math.min(95, Math.max(1, harm))),
    lines,
  }
}

// ---- plain arithmetic ----
const TAU = 6.283185307179586
/** Sine and cosine that are the same in every browser. Writes to `out`. */
function wave(a, out) {
  a -= TAU * Math.round(a / TAU)
  // Halve twice, then double the angle back.
  const x = a / 4
  const q = x * x
  let s = x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - q / 72))))
  let c = 1 - (q / 2) * (1 - (q / 12) * (1 - (q / 30) * (1 - (q / 56) * (1 - q / 90))))
  for (let k = 0; k < 2; k++) {
    const t = 2 * s * c
    c = c * c - s * s
    s = t
  }
  out[0] = s
  out[1] = c
}

/**
 * race: a simulation with .data and .cars. Options:
 * props   things on the road, from tidyProps()
 * damage  rovers get dents and lose parts
 * worn    saved damage per rover
 * sound   the run starts mechanically whole (time attack): old dents only show
 * parts   per rover: [{ name, breaks, where }] parts of the garage that can come off
 * bare    per rover: names of PIECES that this kind of rover does not have
 */
export function wreck(race, track, options = {}) {
  const {
    props = [],
    damage = false,
    worn = [],
    sound = false,
    parts = [],
    bare = [],
    up: lifts = [],
  } = options
  /** How high the body of rover i stands above that of a new one. */
  const raised = i => lifts[i] ?? 0
  const { body, wheel } = race.data
  const n = race.cars.length
  const per = race.per ?? 6
  const total = track.length
  const state = new Float32Array(props.length * THING + n * ROVER)
  const rovers = props.length * THING
  const names = race.cars.map((_, i) =>
    [...PIECES, ...(parts[i] ?? []).map(p => p.name)].slice(0, PARTS),
  )
  const never = [Infinity, 0, 0, 0, 0, 0, 0]
  const limits = race.cars.map((_, i) => [
    ...PIECES.map(k => (bare[i]?.includes(k) ? never : OWN[k])),
    ...(parts[i] ?? []).map(p => {
      const from = side => (!p.where || p.where.includes(side) ? 1 : 0.35)
      return [
        p.breaks ?? 4,
        from('front'),
        from('rear'),
        from('left'),
        from('right'),
        p.where?.includes('lid') ? 1.6 : 0.6,
        0.3,
      ]
    }),
  ])
  let version = 1
  const events = []
  const struck = []
  const spin = new Float64Array(2)
  const felt = new Float64Array(PARTS)
  const right = new Float64Array(3)
  const up = new Float64Array(3)
  const back = new Float64Array(3)

  // Where things stand, in the frame of the road at that place.
  const spots = props.map(p => {
    const kind = KINDS[p.kind]
    const at = track.sample(p.s, p.d)
    wave(at.yaw + p.turn, spin)
    const kg = kind.mass * p.scale * p.scale * p.scale * kind.hold
    const [w, l] = kind.foot
    return {
      kind,
      x: at.x,
      y: at.y,
      z: at.z,
      s: p.s,
      sin: spin[0],
      cos: spin[1],
      w: w * p.scale,
      l: l * p.scale,
      h: kind.h * p.scale,
      reach: Math.sqrt(w * w + l * l) * p.scale,
      loss: (ALL_LOSS * kg) / (32 + kg),
      drag: kind.drag ?? 0,
      crack: kind.whole || kind.sway ? kind.crack : 0,
      sway: !!kind.sway,
    }
  })

  /** Axes of rover i in the world. */
  function axes(i) {
    if (body.qw) {
      const x = body.qx[i]
      const y = body.qy[i]
      const z = body.qz[i]
      const w = body.qw[i]
      right[0] = 1 - 2 * (y * y + z * z)
      right[1] = 2 * (x * y + z * w)
      right[2] = 2 * (x * z - y * w)
      up[0] = 2 * (x * y - z * w)
      up[1] = 1 - 2 * (x * x + z * z)
      up[2] = 2 * (y * z + x * w)
      back[0] = 2 * (x * z + y * w)
      back[1] = 2 * (y * z - x * w)
      back[2] = 1 - 2 * (x * x + y * y)
      return
    }
    wave(body.yaw[i], spin)
    right[0] = spin[1]
    right[1] = 0
    right[2] = spin[0]
    up[0] = up[2] = 0
    up[1] = 1
    back[0] = -spin[0]
    back[1] = 0
    back[2] = spin[1]
  }

  // ---- things ----
  function meet(i, tick) {
    if (!props.length || body.finished[i] === undefined) return
    const x = body.x[i]
    const y = body.y[i]
    const z = body.z[i]
    let s = body.s[i] % total
    if (s < 0) s += total
    // First thing that is not more than 1.3 m behind.
    let lo = 0
    let hi = spots.length
    const start = s - 1.3 < 0 ? s - 1.3 + total : s - 1.3
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (spots[mid].s < start) lo = mid + 1
      else hi = mid
    }
    for (let q = 0; q < spots.length; q++) {
      const k = (lo + q) % spots.length
      const p = spots[k]
      const ahead = p.s - start < 0 ? p.s - start + total : p.s - start
      if (ahead > 2.6) break
      const o = k * THING
      if (state[o]) continue
      const dx = p.x - x
      const dz = p.z - z
      const near = 0.49 + p.reach
      if (dx * dx + dz * dz > near * near) continue
      const over = y - p.y
      if (over > p.h * 0.92 || over < -0.7) continue
      // Most rovers have no nearby prop at all. Only a survivor of
      // the broad phase needs its local axes for a box test.
      axes(i)
      // Both boxes on the ground plane, in the frame of the rover.
      const l = Math.sqrt(right[0] * right[0] + right[2] * right[2]) || 1
      const c = right[0] / l
      const e = right[2] / l
      const px = c * dx + e * dz
      const pz = -e * dx + c * dz
      const a = Math.abs(p.cos * c + p.sin * e)
      const b = Math.abs(p.sin * c - p.cos * e)
      const fx = a * p.w + b * p.l
      const fz = b * p.w + a * p.l
      if (Math.abs(px) > 0.272 + fx || Math.abs(pz) > 0.4 + fz) continue
      const v = Math.sqrt(body.vx[i] * body.vx[i] + body.vz[i] * body.vz[i])
      if (v < 0.25 && state[o + 3]) continue
      const mx = (Math.max(-0.272, px - fx) + Math.min(0.272, px + fx)) / 2
      const mz = (Math.max(-0.4, pz - fz) + Math.min(0.4, pz + fz)) / 2
      const first = tick - state[o + 3] > 10 || !state[o + 3]
      state[o + 3] = tick
      const gone = !p.sway || v >= p.crack
      if (first || gone) struck.push([k, i, v, x + c * mx - e * mz, z + e * mx + c * mz])
      if (p.drag) {
        const slow = 1 - p.drag * DT
        body.vx[i] *= slow
        body.vz[i] *= slow
      }
      if (!gone) continue
      state[o] = tick + 1
      state[o + 1] = i
      state[o + 2] = v
      // The hit costs speed and turns the rover to the side of the thing.
      const keep = 1 - p.loss
      body.vx[i] *= keep
      body.vz[i] *= keep
      const twist = (p.loss * v * mx) / 0.27
      if (body.wy) body.wy[i] -= twist * 1.1
      else body.yawRate[i] += twist * 1.1
      if (p.loss > 0.02) {
        const bump = Math.min(0.5, p.loss * v * 0.22)
        if (body.bump[i] < bump) body.bump[i] = bump
      }
      if (damage && v * p.loss > 0.22) {
        const high = Math.max(0.2, Math.min(0.42, p.h * 0.6) - raised(i))
        const nz = mz < -0.2 ? 1 : mz > 0.2 ? -1 : 0
        const nx = nz ? 0 : mx < 0 ? 1 : -1
        mark(i, nz ? mx : -nx * 0.27, high, nz ? -nz * 0.39 : mz, nx, 0, nz, 6 + v * p.loss * 16, 1)
      }
    }
  }

  // ---- blows ----
  const row = i => rovers + i * ROVER
  const list = i => row(i) + HEAD + PARTS

  /** Remember a dent (kind 0) or a scrape (kind 1). Close ones grow together. */
  function mark(i, x, y, z, nx, ny, nz, s, kind) {
    // Behind the line nobody steers: what happens there costs nothing.
    if (body.finished[i]) return
    version++
    const r = row(i)
    const h = list(i)
    let best = -1
    let near = 1e9
    let weak = 0
    for (let k = 0; k < state[r]; k++) {
      const o = h + k * HIT
      const dx = state[o] - x
      const dy = state[o + 1] - y
      const dz = state[o + 2] - z
      const d = dx * dx + dy * dy + dz * dz + (state[o + 7] === kind ? 0 : 0.03)
      if (d < near) {
        near = d
        best = k
      }
      if (state[o + 6] < state[h + weak * HIT + 6]) weak = k
    }
    const full = state[r] >= HITS
    if (best >= 0 && near < (kind ? 0.016 : 0.0085) * (full ? 6 : 1)) {
      const o = h + best * HIT
      const old = state[o + 6]
      const t = s / (s + old)
      state[o] += (x - state[o]) * t
      state[o + 1] += (y - state[o + 1]) * t
      state[o + 2] += (z - state[o + 2]) * t
      state[o + 3] += (nx - state[o + 3]) * t
      state[o + 4] += (ny - state[o + 4]) * t
      state[o + 5] += (nz - state[o + 5]) * t
      // The same place again: deeper, but never twice as deep.
      const most = Math.max(old, s)
      state[o + 6] = most + Math.max(0, Math.min(old, s) * 0.3 * (1 - most / (kind ? 80 : 100)))
      return
    }
    let k = state[r]
    if (full) {
      if (state[h + weak * HIT + 6] > s) return
      k = weak
    } else state[r]++
    const o = h + k * HIT
    state[o] = x
    state[o + 1] = y
    state[o + 2] = z
    state[o + 3] = nx
    state[o + 4] = ny
    state[o + 5] = nz
    state[o + 6] = Math.min(100, s)
    state[o + 7] = kind
  }

  /** A blow of p m/s that pushes the rover along (nx, ny, nz). */
  function blow(i, tick, x, y, z, nx, ny, nz, p, from) {
    if (body.finished[i]) return
    const r = row(i)
    // One crash touches for many ticks. Only a harder one counts again.
    if (tick - state[r + LAST] < 16 && p < state[r + HARD] * 1.25) return
    state[r + LAST] = tick
    state[r + HARD] = p
    version++
    const wheels = ny > 0.6 && y < 0.2
    const deep = (p - 0.6) * 13
    if (!wheels) mark(i, x, y, z, nx, ny, nz, clamp(deep < 55 ? deep : 30 + deep * 0.45, 3, 100), 0)
    // How much of it comes from which side.
    const front = nz > 0 ? nz : 0
    const rear = nz < 0 ? -nz : 0
    const left = nx > 0 ? nx : 0
    const rightly = nx < 0 ? -nx : 0
    const roof = ny < 0 ? -ny : 0
    const below = ny > 0 ? ny : 0
    const table = limits[i]
    // One crash takes the part that it hits hardest, a very hard one two. What else
    // was hit hard hangs loose and goes with the next one, or at once if nothing holds
    // it any more: a part that is gone always flies.
    let first = -1
    let second = -1
    for (let k = 0; k < names[i].length; k++) {
      const o = r + HEAD + k
      felt[k] = 0
      if (state[o] >= 1) continue
      const t = table[k]
      const share =
        (front * t[1] + rear * t[2] + left * t[3] + rightly * t[4] + roof * t[5] + below * t[6]) /
        t[0]
      const harm = p * share
      if (harm < 0.45) continue
      // Weaker hits loosen it a little, the lid most. It leans before it goes.
      state[o] = Math.min(
        harm < 1 && state[o] < 0.9 ? 0.9 : 1,
        state[o] + (k ? harm * harm * harm * 0.28 : harm * harm * 0.42),
      )
      if (state[o] < 1 && harm < 1) continue
      felt[k] = harm
      if (first < 0 || harm > felt[first]) {
        second = first
        first = k
      } else if (second < 0 || harm > felt[second]) second = k
    }
    for (let k = 0; k < names[i].length; k++) {
      if (!felt[k]) continue
      if (k === first || (k === second && felt[k] >= 1.5) || state[r + HEAD + k] >= 1)
        lose(i, k, nx, ny, nz, p, from)
      else state[r + HEAD + k] = Math.max(state[r + HEAD + k], 0.8)
    }
    // Wheels out of line: a blow low on a front corner, or a bad landing.
    if (p > 2.4) {
      const hard = Math.min(0.25, (p - 2.4) * 0.045)
      if (y < 0.34 && z < -0.12 && (front > 0.3 || left > 0.3 || rightly > 0.3)) {
        const side = x < 0 ? 0 : 1
        const middle = Math.abs(x) < 0.09
        if (!middle) {
          state[r + TOE_L + side] = Math.min(1, state[r + TOE_L + side] + hard)
          state[r + ARM_L + side] = Math.min(1, state[r + ARM_L + side] + hard * 0.7)
        }
      }
      if (wheels && p > 3) {
        const side = x < 0 ? 0 : 1
        state[r + ARM_L + side] = Math.min(1, state[r + ARM_L + side] + (p - 3) * 0.08)
      }
      if (front > 0.5) state[r + NOSE] = Math.min(1, state[r + NOSE] + hard)
    }
    events.push({ kind: 'blow', rover: i, x, y, z, nx, ny, nz, speed: p, with: from })
  }
  function lose(i, k, nx, ny, nz, p, from) {
    const name = names[i][k]
    state[row(i) + HEAD + k] = 1
    if (name === 'lid' && body.lid && body.lid[i] !== 2 && body.lidAngle) {
      // The simulation throws the lid itself: open it past its hinge.
      body.lid[i] = 1
      body.lidAngle[i] = 1.47
      body.lidRate[i] = 9
    }
    events.push({ kind: 'part', rover: i, part: name, nx, ny, nz, speed: p, with: from })
  }

  /** What touched rover i in this tick. The old simulation only shows a jump of its speed. */
  function touch(i, tick) {
    const r = row(i)
    axes(i)
    const dx = body.vx[i] - state[r + VX]
    const dy = (body.vy?.[i] ?? 0) - state[r + VY]
    const dz = body.vz[i] - state[r + VZ]
    const seen = state[r + SEEN]
    state[r + VX] = body.vx[i]
    state[r + VY] = body.vy?.[i] ?? 0
    state[r + VZ] = body.vz[i]
    state[r + SEEN] = 1
    if (!seen) return
    const flat = Math.sqrt(dx * dx + dz * dz)
    if (flat > 0.75) {
      const nx = (right[0] * dx + right[2] * dz) / flat
      const nz = (back[0] * dx + back[2] * dz) / flat
      // The point of the box that looks at the blow.
      const m = Math.max(Math.abs(nx) / 0.272, Math.abs(nz) / 0.39)
      blow(i, tick, -nx / m, 0.26, -nz / m, nx, 0, nz, flat, 'wall')
    } else if (dy > 2.2) blow(i, tick, 0, 0, 0, 0, 1, 0, dy, 'road')
    const edge = track.sample(body.s[i]).width - 0.3
    const v = Math.sqrt(body.vx[i] * body.vx[i] + body.vz[i] * body.vz[i])
    if (Math.abs(body.d[i]) > edge && v > 1.5 && tick % 6 === 0) {
      const side = body.d[i] < 0 ? -1 : 1
      mark(i, side * 0.27, 0.27, tick % 12 ? -0.2 : 0.12, -side, 0, 0, 2 + v * 0.7, 1)
    }
  }

  function step(tick) {
    const contacts = damage && race.contacts
    for (let i = 0; i < n; i++) {
      meet(i, tick)
      if (damage && !contacts) touch(i, tick)
    }
    if (contacts)
      for (const c of contacts) {
        const p = c.power ?? c.speed
        // A wall touches the box of the simulation at its foot. The skin of the hull
        // begins higher, and a hard hit reaches further up.
        const at = c.y - raised(c.rover)
        const flat = c.ny < 0.4 && c.ny > -0.4 && at < 0.24 + p * 0.012
        const y = flat ? 0.24 + p * 0.012 : at
        if (p > 0.9) blow(c.rover, tick, c.x, y, c.z, c.nx, c.ny, c.nz, p, c.with)
        if (c.slide > 1.4 && tick % 6 === c.rover % 6 && !(c.ny > 0.6 && c.y < 0.12))
          mark(c.rover, c.x, y, c.z, c.nx, c.ny, c.nz, 2 + c.slide * 0.7, 1)
      }
    if (damage) for (let i = 0; i < n; i++) drive(i)
  }

  // ---- how it drives ----
  const soft = new Float64Array(8)
  /** pull -1..1, top 1..0.985, drag 1..1.05, soft per wheel 0..1 */
  function feel(i) {
    const r = row(i)
    const lost = state[r + HEAD] >= 1 || body.lid?.[i] === 2
    // A bent wheel on the right points left: the rover pulls to the side of the hit.
    const pull = clamp(state[r + TOE_R] - state[r + TOE_L], -1, 1)
    soft.fill(0)
    const rows = race.cars[i].wheels.length
    soft[0] = state[r + ARM_L]
    soft[1] = state[r + ARM_R]
    if (rows > 4) {
      soft[2] = state[r + ARM_L] * 0.4
      soft[3] = state[r + ARM_R] * 0.4
    }
    return {
      pull,
      top: 1 - 0.015 * state[r + NOSE],
      drag: 1 + (lost && !(sound && state[r + 13]) ? 0.05 : 0),
      soft,
    }
  }
  function drive(i) {
    const f = feel(i)
    if (body.pull) {
      body.pull[i] = f.pull
      body.weak[i] = (1 - f.top) * 2
      body.tow[i] = (f.drag - 1) * 0.12
      if (wheel.give) for (let w = 0; w < per; w++) wheel.give[i * per + w] = f.soft[w]
      return
    }
    // The old simulation has no such doors: a small turn, a small brake.
    const v = body.speed[i]
    if (v > 1 && !body.tipped[i]) body.yawRate[i] += f.pull * 0.9 * DT * Math.min(1, v / 5)
    const slow = 1 - ((1 - f.top) * 0.9 + (f.drag - 1) * 0.12) * DT
    body.vx[i] *= slow
    body.vz[i] *= slow
  }

  // ---- saved damage ----
  function wear(i, value) {
    const r = row(i)
    state.fill(0, r, r + ROVER)
    version++
    state[r + LAST] = -1000
    const data = tidy(value)
    if (!data) return
    const h = list(i)
    data.hits.forEach((hit, k) => {
      const o = h + k * HIT
      wave((hit[3] / 360) * TAU, spin)
      state[o] = hit[0] / 100
      state[o + 1] = hit[1] / 100
      state[o + 2] = hit[2] / 100
      state[o + 3] = -spin[0]
      state[o + 4] = hit[1] > 54 ? -1 : 0
      state[o + 5] = spin[1]
      state[o + 6] = hit[4]
      state[o + 7] = hit[5]
    })
    state[r + MANY] = data.hits.length
    for (const name of data.lost) {
      const k = names[i].indexOf(name)
      if (k >= 0) state[r + HEAD + k] = 2 // was already gone at the start
    }
    // Against the clock a loose lid must not fly off sooner: it costs air.
    data.loose?.forEach((v, k) => {
      if (state[r + HEAD + k] < 1 && !(sound && !k)) state[r + HEAD + k] = v / 100
    })
    if (data.lost.includes('lid') && body.lid) body.lid[i] = 2
    if (sound) state[r + 13] = data.lost.includes('lid') ? 1 : 0
    else
      for (let k = 0; k < 4; k++) {
        state[r + TOE_L + k] = data.bent[k] / 100
        // A crushed nose comes back from the dents in front.
        if (!k)
          for (const hit of data.hits)
            if (!hit[5] && hit[2] < -20 && (hit[3] < 45 || hit[3] > 315))
              state[r + NOSE] = Math.min(1, state[r + NOSE] + hit[4] / 220)
      }
  }
  for (let i = 0; i < n; i++) wear(i, damage ? worn[i] : null)

  const api = {
    state,
    props,
    step,
    feel,
    wear,
    names: i => names[i],
    bare: i => bare[i] ?? [],
    /** Changes with every new mark. Call touched() after the state was loaded. */
    get version() {
      return version
    },
    touched: () => version++,
    /** For tests and pictures: one mark or one blow. */
    test: {
      mark: (i, tick, ...a) => mark(i, ...a),
      blow: (i, tick, ...a) => blow(i, tick, ...a, 'wall'),
    },
    /** Things hit since the last call: [thing, rover, speed, x, z]. */
    struck: () => (struck.length ? struck.splice(0) : struck),
    /** Blows and lost parts since the last call. */
    events: () => (events.length ? events.splice(0) : events),
    hitAt: k => state[k * THING] - 1,
    /** Read-only numbers of rover i for the picture. */
    marks(i) {
      const r = row(i)
      return { many: state[r], at: list(i), size: HIT, state }
    },
    /** 0..1 how close part k is to coming off, >= 1 gone. */
    stress: (i, k) => state[row(i) + HEAD + k],
    bent: (i, k) => state[row(i) + TOE_L + k],
    lost(i) {
      const out = []
      names[i].forEach((name, k) => {
        if (state[row(i) + HEAD + k] >= 1) out.push(name)
      })
      if (body.lid?.[i] === 2 && !out.includes('lid')) out.unshift('lid')
      return out
    },
    /** The damage of rover i as plain data that can be saved. */
    data(i) {
      const r = row(i)
      const hits = []
      for (let k = 0; k < state[r]; k++) {
        const o = list(i) + k * HIT
        const a = (Math.atan2(-state[o + 3], state[o + 5]) * 360) / TAU
        hits.push([
          whole(state[o] * 100),
          whole(state[o + 1] * 100),
          whole(state[o + 2] * 100),
          a,
          state[o + 6],
          state[o + 7],
        ])
      }
      const old = sound ? tidy(worn[i])?.bent : null
      const bent = [0, 1, 2, 3].map(k => Math.max(state[r + TOE_L + k] * 100, old?.[k] ?? 0))
      const loose = PIECES.map((_, k) => {
        const v = state[r + HEAD + k]
        return v >= 0.05 && v < 1 ? v * 100 : 0
      })
      return tidy({ hits, lost: api.lost(i), bent, loose })
    },
  }
  return api
}
