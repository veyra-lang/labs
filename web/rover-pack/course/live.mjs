// Everything on a circuit that acts on a rover and is not the ground itself: walls inside
// the road, things that move, water, belts and wind.
//
//   race = live(race, track, options)
//
// wraps a race of the simulation. It looks at the clock of the race (race.tick) and at
// the state of the rovers, nothing else, and what it remembers travels in save(). So a
// race can go back to any tick and repeat itself exactly.
//
// A simulation with the arrays race.data.solid and race.data.outer gets them filled in
// and does the contacts itself. For the older one the contacts are worked out here.
import { around, clamp, cos, far, sin } from './math.mjs'
import { WIDE } from './build.mjs'
import { guide, pilots } from './pilot.mjs'
import { neighbours } from './traffic.mjs'

const HZ = 120
const DT = 1 / HZ
const FALL = 84 // ticks in the water before a rover is put back
// fallen since (ticks), element, number of falls, water at the wheels; of the driver: ticks
// of backing off that are left, number of tries at one place, the place, ticks until it may
// back off from a wall again, ticks of crawling
const FIELDS = 9
const SOLIDS = 48
const ROUND = 0.27 // a rover is two circles ...
const HALF = 0.13 // ... this far before and behind its middle
const REST = { steer: 0, throttle: 0, brake: 0, recover: false }

/** Things that have to be moved along with the clock. */
export const moves = track => track.shapes.some(l => l.clock)

/** Elements by metre of the road, so that a tick looks at near ones only. */
function atlas(track) {
  if (track.atlas) return track.atlas
  const cells = Math.ceil(track.length)
  const table = () => Array.from({ length: cells }, () => [])
  const solids = table()
  const shapes = table()
  const pools = table()
  const put = (list, from, to, value) => {
    for (let m = Math.floor(from); m <= Math.floor(to); m++) {
      const cell = list[around(m, cells)]
      if (cell.at(-1) !== value) cell.push(value)
    }
  }
  for (const b of track.solids) put(solids, b.s - 1.3 - b.hz, b.s + 1.3 + b.hz, b)
  for (const l of track.shapes) if (l.clock) put(shapes, l.s - 4, l.s + l.length + 2, l)
  for (const p of track.pools) put(pools, p.s - 0.6, p.s + p.length + 0.6, p)
  return Object.defineProperty(track, 'atlas', { value: { solids, shapes, pools, cells } }).atlas
}

/** A box of a moving thing in the world: { q, d, across, along, low, high, vd }. */
export function boxed(track, l, b) {
  const p = l.frame
  const base = l.base.floor + l.base.slope * b.d
  const c = cos(p.yaw)
  const z = sin(p.yaw)
  return {
    item: l.no,
    x: p.x + c * b.d,
    z: p.z + z * b.d,
    yaw: p.yaw,
    hx: b.across,
    hz: b.along,
    y0: base + b.low,
    y1: base + b.high,
    vx: c * (b.vd ?? 0),
    vz: z * (b.vd ?? 0),
  }
}

export function live(race, track, options = {}) {
  const { body, control, ground, solid, outer } = race.data
  const n = race.cars.length
  const map = atlas(track)
  // On large grids steering decisions are staggered. Wheels, collisions,
  // weather and progress still run at 120 Hz. Held commands are race state:
  // a seek between two decisions must resume the same steering input.
  const large = n > 31
  const nearby = large ? neighbours(body.s, n, track.length) : null
  const held = n * FIELDS
  const state = new Float32Array(held + (large ? 5 * n : 0))
  const commands = large ? Array.from({ length: n }, () => ({ ...REST })) : null
  const inputs = Array(n).fill(null)
  const put = new Int32Array(n)
  const drive =
    options.pilots === false
      ? null
      : pilots(track, race, {
          ...options,
          falls,
          memo: (i, k, v) =>
            v === undefined ? state[i * FIELDS + 4 + k] : (state[i * FIELDS + 4 + k] = v),
          help(i) {
            nearby?.reset()
            if (!race.aid) return place(i, body.s[i], guide(track, body.s[i], body.d[i]))
            race.aid(i)
          },
        })
  const rows = track.shapes.filter(l => l.moving)
  const boxes = track.solids.length || track.shapes.some(l => l.clock)
  const occupied = new Set()
  const limit = large && solid ? solid.x.length : SOLIDS
  const shown = rows.map(() => '')
  const { heights, across } = track.grid
  const wrap = d => d - Math.round(d / track.length) * track.length

  function falls(i, item) {
    return state[i * FIELDS + 1] === item + 1 ? state[i * FIELDS + 2] : 0
  }

  /** The ground of a drawbridge or a floating road at t seconds. */
  function lift(t) {
    let moved = false
    for (const [k, l] of rows.entries()) {
      let near = false
      for (let i = 0; i < n; i++) {
        const q = wrap(body.s[i] - l.s - l.length / 2)
        if (Math.abs(q) < l.length / 2 + 6) {
          near = true
          break
        }
      }
      if (!near) continue
      const key = l.up ? l.up(t) : t
      if (shown[k] === key) continue
      shown[k] = key
      const from = Math.ceil(l.s / track.step)
      const count = Math.floor((l.s + l.length) / track.step) - from + 1
      for (let r = 0; r < count; r++) {
        const row = (from + r) % track.nodes.length
        const q = clamp((from + r) * track.step - l.s, 0, l.length)
        const by = l.moving.lift(q, 0, 0, t) - l.moving.still(q, 0, 0)
        for (let c = 0, at = row * WIDE; c <= across; c++, at++) ground.y[at] = heights[at] + by
      }
      race.surveyed?.(from, count)
      moved = true
    }
    return moved
  }

  /** Boxes near the rover i, moving ones where they are at t seconds. */
  function near(i, t) {
    const cell = around(Math.floor(body.s[i]), map.cells)
    if (!map.shapes[cell].length) return map.solids[cell]
    const list = map.solids[cell].slice()
    for (const l of map.shapes[cell]) {
      const now = l.clock(t, l.frame.width)
      if (now.boxes) for (const b of now.boxes) list.push(boxed(track, l, b))
    }
    return list
  }

  /** Push the rover i out of the boxes. The contact follows the walls of the simulation. */
  function collide(i, list) {
    for (let round = 0; round < 4; round++) {
      const fx = sin(body.yaw[i])
      const fz = -cos(body.yaw[i])
      let deep = 0.0005
      let hit = null
      let nx = 0
      let nz = 0
      let arm = 0
      for (const b of list) {
        if (b.y0 > body.y[i] + 0.55 || b.y1 < body.y[i] + 0.1) continue
        if (Math.abs(b.x - body.x[i]) + Math.abs(b.z - body.z[i]) > b.hx + b.hz + 1.2) continue
        const c = cos(b.yaw)
        const s = sin(b.yaw)
        for (const off of [HALF, -HALF]) {
          const dx = body.x[i] + fx * off - b.x
          const dz = body.z[i] + fz * off - b.z
          const u = dx * c + dz * s
          const w = dx * s - dz * c
          const cu = clamp(u, -b.hx, b.hx)
          const cw = clamp(w, -b.hz, b.hz)
          let nu = u - cu
          let nw = w - cw
          const gap = far(nu, nw)
          let pen = ROUND - gap
          if (gap < 1e-6) {
            // The middle of the circle is inside: leave by the nearest face.
            const a = b.hx - Math.abs(u)
            const e = b.hz - Math.abs(w)
            nu = a < e ? (u < 0 ? -1 : 1) : 0
            nw = a < e ? 0 : w < 0 ? -1 : 1
            pen = ROUND + Math.min(a, e)
          } else {
            nu /= gap
            nw /= gap
          }
          if (pen <= deep) continue
          deep = pen
          hit = b
          nx = nu * c + nw * s
          nz = nu * s - nw * c
          arm = off
        }
      }
      if (!hit) return
      body.x[i] += nx * deep
      body.z[i] += nz * deep
      const vx = body.vx[i] - (hit.vx ?? 0)
      const vz = body.vz[i] - (hit.vz ?? 0)
      const into = -(vx * nx + vz * nz)
      if (into <= 0) continue
      const tx = vx + nx * into
      const tz = vz + nz * into
      const along = far(tx, tz)
      const keep = 1 - Math.min(1, (0.4 * into) / Math.max(0.002, along))
      body.vx[i] = (hit.vx ?? 0) + tx * keep + nx * into * 0.12
      body.vz[i] = (hit.vz ?? 0) + tz * keep + nz * into * 0.12
      const side = nx * -fz + nz * fx // push to the right of the rover
      body.yawRate[i] += clamp(Math.sign(arm) * side * into * 0.3, -2, 2)
      body.bump[i] = Math.max(body.bump[i], clamp((into - 0.49) * 0.22))
      const { hit: hits, side: sides } = race.data.frame ?? {}
      if (hits && into > hits[i]) {
        hits[i] = into
        sides[i] = -side
      }
    }
  }

  /** Water, belts and wind around the rover i. */
  function floor(i, t) {
    const cell = around(Math.floor(body.s[i]), map.cells)
    const at = i * FIELDS
    let drag = 0
    let wet = 0
    for (const p of map.pools[cell]) {
      const q = around(body.s[i] - p.s, track.length)
      if (q > p.length || !p.inside(body.d[i], widthAt(body.s[i]))) continue
      if (p.deep && !p.shallow) {
        const road = track.nodes[Math.floor(body.s[i] / track.step) % track.nodes.length]
        if (!state[at] && body.y[i] < road.floor + road.slope * body.d[i] - 0.3) {
          state[at + 2] = state[at + 1] === p.item + 1 ? state[at + 2] + 1 : 1
          state[at + 1] = p.item + 1
          state[at] = 1
        }
      } else {
        const depth = p.y + (p.rise ? p.rise(t) : 0) - body.y[i]
        if (depth > 0.01) {
          wet = Math.min(1, depth / 0.3)
          drag = Math.max(drag, p.drag * Math.min(1, depth / 0.22))
        }
      }
    }
    state[at + 3] = state[at] ? 1 : wet
    let ax = 0
    let az = 0
    let bx = 0
    let bz = 0
    for (const l of map.shapes[cell]) {
      const q = around(body.s[i] - l.s, track.length)
      if (q > l.length) continue
      const yaw = track.nodes[Math.floor(body.s[i] / track.step) % track.nodes.length].yaw
      if (l.gust) {
        const a = l.gust(t)
        ax += a * cos(yaw)
        az += a * sin(yaw)
      }
      if (l.belt && body.d[i] > l.belt.a && body.d[i] < l.belt.b && body.grounded[i] > 1) {
        bx += l.belt.speed * sin(yaw)
        bz -= l.belt.speed * cos(yaw)
      }
    }
    if (outer) {
      outer.ax[i] = ax
      outer.az[i] = az
      outer.bx[i] = bx
      outer.bz[i] = bz
      outer.drag[i] = drag
      return
    }
    const keep = 1 - drag * DT
    body.vx[i] = (body.vx[i] + ax * DT) * keep
    body.vz[i] = (body.vz[i] + az * DT) * keep
    body.x[i] += bx * DT
    body.z[i] += bz * DT
  }
  const widthAt = s => track.nodes[Math.floor(s / track.step) % track.nodes.length].width

  /** Whoever is put forward has passed the marks of the lap that lie between. */
  function pass(i) {
    if (!body.next) return
    const lap = track.length * body.lap[i]
    while (body.next[i] < 16 && body.progress[i] > lap + (track.length * body.next[i]) / 16)
      body.next[i]++
    // The finish line counts with the next metre that it drives.
    const end = lap + track.length
    if (body.next[i] === 16 && body.progress[i] > end) body.progress[i] = end - 0.01
  }

  /** Put the rover i on the road at s, d: at rest and straight. */
  function place(i, s, d) {
    nearby?.reset()
    s = around(s, track.length)
    if (race.place) {
      const done = race.place(i, s, d)
      pass(i)
      return done
    }
    const p = track.sample(s, d)
    body.progress[i] += wrap(s - body.s[i])
    pass(i)
    body.s[i] = s
    body.d[i] = d
    body.x[i] = p.x
    body.z[i] = p.z
    body.y[i] = p.y
    body.yaw[i] = p.yaw
    body.vx[i] = body.vy[i] = body.vz[i] = 0
    // The simulation ends a recovery on the next tick: it straightens everything else.
    body.tipped[i] = 1
    body.recovery[i] = 1
    control.recover[i] = 1
    state[i * FIELDS] = -1
    return true
  }

  function steer(i, tick) {
    if (!large) return drive(i)
    const at = held + i * 5
    const last = state[at]
    const age = tick + 1 - last
    // A nearby rival responds in 25 ms, other drivers in at most 50 ms.
    const close = Math.abs(wrap(body.s[i] - body.s[0])) < 7
    const spacing = close || body.speed[i] > 11 ? 3 : 6
    if (!last || age >= spacing || (tick + i) % spacing === 0) {
      const next = drive(i, last ? age : 1, nearby)
      state[at] = tick + 1
      state[at + 1] = next.steer
      state[at + 2] = next.throttle
      state[at + 3] = next.brake
      state[at + 4] = next.recover ? 1 : 0
    }
    const c = commands[i]
    c.steer = state[at + 1]
    c.throttle = state[at + 2]
    c.brake = state[at + 3]
    c.recover = state[at + 4] !== 0
    return c
  }

  function step(list = race.inputs) {
    const t = race.tick * DT
    lift(t + DT)
    nearby?.reset()
    for (let i = 0; i < n; i++) {
      const at = i * FIELDS
      let input = list?.[i] ?? null
      if (large && (input || state[at])) state[held + i * 5] = 0
      if (state[at] < 0) {
        input = { ...REST, recover: true }
        state[at] = 0
      } else if (state[at]) {
        input = REST
        state[at]++
        body.vx[i] *= 0.95
        body.vz[i] *= 0.95
        if (state[at] > FALL) {
          const item = state[at + 1] - 1
          const l = track.shapes[item]
          // The first place on the way there where nobody stands.
          // Who fell in twice goes on behind the thing.
          const over = state[at + 2] > 1
          let s = over ? Math.min(l.s + l.length + 1, track.length - 9) : l.s - (l.sit ?? 4)
          const on = over ? 1.4 : -1.4
          let d = 0
          if (over) state[at + 2] = 0
          for (let tries = 0; tries < 6; tries++, s += on) {
            const w = widthAt(around(s, track.length))
            d = l.back && !over ? l.back(w) : guide(track, s, 0)
            const taken = body.s.subarray(0, n).some((o, j) => {
              return (
                j !== i &&
                !(state[j * FIELDS] > 0) &&
                Math.abs(wrap(o - s)) < 1.3 &&
                Math.abs(body.d[j] - d) < 0.9
              )
            })
            if (!taken) break
          }
          place(i, s, d)
          input = { ...REST, recover: true }
          state[at] = 0
        }
      } else if (!input && drive && !body.finished[i]) input = steer(i, race.tick)
      inputs[i] = input
      if (!body.finished[i]) floor(i, t)
    }
    if (solid && boxes) {
      let count = 0
      if (occupied.size) occupied.clear()
      for (let i = 0; i < n; i++)
        for (const b of near(i, t + DT)) {
          const key = b.vx === undefined ? b : b.item
          if (occupied.has(key) || count >= limit) continue
          occupied.add(key)
          for (const name of ['x', 'z', 'yaw', 'hx', 'hz', 'y0', 'y1']) solid[name][count] = b[name]
          solid.vx[count] = b.vx ?? 0
          solid.vz[count++] = b.vz ?? 0
        }
      solid.count[0] = count
    }
    for (let i = 0; i < n; i++) put[i] = body.falls?.[i] ?? 0
    const result = race.step(inputs)
    // The simulation put a rover back: it knows the road, but not what stands on it.
    if (race.aid)
      for (let i = 0; i < n; i++) {
        if (body.falls[i] === put[i]) continue
        const d = guide(track, body.s[i], body.d[i])
        if (Math.abs(d - body.d[i]) > 0.2) race.place(i, body.s[i], d)
      }
    if (!solid)
      for (let i = 0; i < n; i++) {
        if (body.finished[i]) continue
        const list = near(i, t + DT)
        if (list.length) collide(i, list)
      }
    return result
  }

  // Start somewhere else: the first lap is shorter and ends at the line as always.
  if (options.from)
    for (let i = 0; i < n; i++) {
      const s = around(options.from, track.length) + body.progress[i]
      place(
        i,
        s,
        clamp(
          body.d[i],
          0.4 - widthAt(around(s, track.length)),
          widthAt(around(s, track.length)) - 0.4,
        ),
      )
      body.progress[i] = s
      if (body.next) body.next[i] = clamp(Math.ceil((s / track.length) * 16), 1, 16)
    }

  const extra = state.byteLength
  const mine = {
    data: race.data,
    step,
    place,
    /** 0 dry, 1 deep in the water, for sound and spray. */
    wet: i => state[i * FIELDS + 3],
    /** For a test: metres per second along the careful and the bold way. */
    plan: i => drive?.plan(i),
    pace: drive?.pace,
    fallen: i => state[i * FIELDS] > 0,
    falls: i => state[i * FIELDS + 2],
    get tick() {
      return race.tick
    },
    get contacts() {
      return race.contacts
    },
    save() {
      const base = race.save()
      const all = new Uint8Array(base.length + extra)
      all.set(base)
      all.set(new Uint8Array(state.buffer), base.length)
      return all
    },
    load(bytes) {
      const cut = bytes.length - extra
      race.load(bytes.slice(0, cut))
      new Uint8Array(state.buffer).set(bytes.subarray(cut))
      shown.fill('')
      // Loading reads the ground under the wheels, so it has to stand where it stood.
      if (rows.length && lift(race.tick * DT)) race.load(bytes.slice(0, cut))
      return this
    },
  }
  // Everything else stays what it is, also what the race works out anew on every look.
  for (const [name, how] of Object.entries(Object.getOwnPropertyDescriptors(race)))
    if (!(name in mine)) Object.defineProperty(mine, name, how)
  return mine
}

/** The height of a moving road at t seconds, for pictures. */
export const lifted = (l, q, t) => l.moving.lift(clamp(q, 0, l.length), 0, 0, t)
