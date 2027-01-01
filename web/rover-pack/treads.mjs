// Tracks of wheels: what every wheel presses into the road, and two maps of it.
//
// The log keeps every short stroke of every wheel with its time. It is the only
// truth: a map can always be painted again for any moment of the race, so a
// replay that jumps back shows no tracks from the future.
//
// The near map covers about 22 m of road around the camera at one centimetre.
// It is a ring: when the camera moves on, old rows go out and the rows that
// come in are painted from the log. The far map covers the whole circuit coarsely.
//
// Road coordinates: s runs along the circuit, d across it, both in metres.
// Surfaces: 0 asphalt, 1 brick, 2 timber, 3 sand, 4 mud, 5 snow, 6 ice,
// 7 wet pavement, 8 stone.

import { nearest } from './nearby.mjs'
import { snowBands } from './snow-bands.mjs'

export const LEVEL = 128 // height 0 in the map
export const UNIT = 0.0004 // metres in one step of height
const TICKS = 120
const SAND = 3
const MUD = 4
const SNOW = 5
const ICE = 6
const WET = 7
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const mod = (v, n) => v - n * Math.floor(v / n)

/** How deep a full wheel sinks, how high the edge rises, how wide the edge is. */
export const SOIL = {
  [SAND]: { depth: 0.014, edge: 0.007, rim: 0.03 },
  [MUD]: { depth: 0.021, edge: 0.012, rim: 0.03 },
  [SNOW]: { depth: 0.036, edge: 0.019, rim: 0.05 },
}
/** Half the width of a tire, the length of one tread block and its shape. */
export const TIRE = [
  { half: 0.034, pitch: 0.045, shape: 'blocks' },
  { half: 0.036, pitch: 0.06, shape: 'lugs' },
  { half: 0.034, pitch: 0.045, shape: 'studs' },
  { half: 0.041, pitch: 0.036, shape: 'belt' },
]
/** After this much fresh snow, in metres, a track is as soft as it gets. */
export const HIDE = 0.022
const SOFT = 0.5 // share of a track that fresh snow can fill: all tracks of a race stay visible
const LOOP = 1.8 // every pitch divides this length

/** The print of a tread at p metres along the tire and x from its middle: 0 gap, 1 block. */
export function tread(kind, p, x, pitch = TIRE[kind].pitch) {
  const a = Math.abs(x)
  if (kind === 1) {
    // Lugs lie like arrows.
    const k = mod(p + a * 0.75, pitch) / pitch
    return k < 0.52 ? 1 : 0
  }
  if (kind === 3) return mod(p, pitch) / pitch < 0.6 ? 1 : 0.12
  const row = a > 0.017 ? 0 : 0.5
  const gap = a > 0.0145 && a < 0.0195 ? 0.45 : 1
  return (mod(p / pitch + row, 1) < 0.62 ? 1 : 0.08) * gap
}

/**
 * How dark a tire marks hard road, 0 to 1: the speed at which rubber slides
 * over the ground, sideways or from a locked or spinning wheel, under its load.
 */
export function burnt(speed, roll, skew, load, surface = 0) {
  const along = speed * Math.cos(skew) - roll
  const across = speed * Math.sin(skew)
  const slide = Math.sqrt(along * along + across * across)
  const grip = surface === WET ? 0.3 : surface === 2 ? 0.7 : 1
  return clamp((slide - 0.35) / 1.5) * clamp(0.35 + load * 0.65, 0, 1.35) * grip
}

/**
 * Where wheel w sits on its rover, metres right of the middle and ahead of it.
 * Kinds of rovers have 4 to 8 wheels, the simulation tells their hubs.
 */
export const hubRight = (wheel, w) => wheel?.hub?.[0] ?? (w % 2 ? 0.235 : -0.235)
export const hubAhead = (wheel, w) => (wheel?.hub ? -wheel.hub[1] : (1 - (w >> 1)) * 0.286)
const ROLL = 0.13 // rubber of one rover that only rolls, its last wheels leave it
export const WHEELS = 8 // the most that one rover has

const grown = (from, size) => {
  const to = new from.constructor(size)
  to.set(from)
  return to
}

/** All strokes of a race. */
export function treadLog(track, { limit = 400000 } = {}) {
  const BIN = 0.25
  const length = track.length
  const bins = Math.max(1, Math.round(length / BIN))
  const first = new Int32Array(bins).fill(-1)
  const last = new Int32Array(bins).fill(-1)
  const log = {
    track,
    length,
    count: 0,
    tick: new Int32Array(2048),
    s0: new Float32Array(2048),
    s1: new Float32Array(2048),
    d0: new Float32Array(2048),
    d1: new Float32Array(2048),
    phase: new Float32Array(2048),
    next: new Int32Array(2048),
    kind: new Uint8Array(2048),
    surface: new Uint8Array(2048),
    press: new Uint8Array(2048),
    slip: new Uint8Array(2048),
    skew: new Int8Array(2048),
    dirt: new Uint8Array(2048),
    wet: new Uint8Array(2048),
    /** Rubber that the tire leaves on hard road. */
    rubber: new Uint8Array(2048),
    /** 1: a wheel behind should roll over this stroke. 2: it did, so a repaint may leave it out. */
    under: new Uint8Array(2048),
    /** 1: here the wheel came down, so the track begins softly. */
    open: new Uint8Array(2048),
    longest: 0.1,
    pens: [],
    seen: -1,
    /** Fresh snow since the start, in metres, by tick. The weather sets it. */
    snowfall: null,
    fresh,
    sample,
    add,
    upTo,
    near,
    clear,
  }
  const FIELDS = [
    'tick',
    's0',
    's1',
    'd0',
    'd1',
    'phase',
    'next',
    'kind',
    'surface',
    'press',
    'slip',
    'skew',
    'dirt',
    'wet',
    'under',
    'open',
    'rubber',
  ]

  function add(stroke) {
    const i = log.count
    if (i >= limit) return -1
    if (i >= log.tick.length) for (const f of FIELDS) log[f] = grown(log[f], i * 2)
    const from = mod(stroke.s0, length)
    log.tick[i] = stroke.tick
    log.s0[i] = from
    log.s1[i] = from + stroke.s1 - stroke.s0
    log.d0[i] = stroke.d0
    log.d1[i] = stroke.d1
    log.phase[i] = stroke.phase || 0
    log.kind[i] = stroke.kind || 0
    log.surface[i] = stroke.surface
    log.press[i] = 255 * clamp((stroke.press ?? 1) / 1.5)
    log.slip[i] = 255 * clamp(stroke.slip || 0)
    log.skew[i] = 100 * clamp(stroke.skew || 0, -1.25, 1.25)
    log.dirt[i] = 255 * clamp(stroke.dirt || 0)
    log.wet[i] = 255 * clamp(stroke.wet || 0)
    log.under[i] = stroke.under ? 1 : 0
    log.open[i] = stroke.open ? 1 : 0
    log.rubber[i] = 255 * clamp(stroke.rubber || 0)
    log.longest = Math.max(log.longest, Math.abs(stroke.s1 - stroke.s0))
    log.next[i] = -1
    const bin = Math.min(bins - 1, Math.floor((from / length) * bins))
    if (last[bin] < 0) first[bin] = i
    else log.next[last[bin]] = i
    last[bin] = i
    return log.count++
  }

  /**
   * Take the state of all rovers at a tick. Wheels draw in strokes of up to
   * 20 cm; what they carry from mud, snow and water wears off along the way.
   */
  const close = nearest(8, 14)
  let writing = null
  let chosen = -Infinity
  function sample(cars, tick) {
    if (tick === log.seen) return
    if (tick < log.seen || tick - log.seen > 60) for (const pen of log.pens) if (pen) pen.on = false
    log.seen = tick
    // A 201-car race would exhaust the lap's stroke book before the first
    // corner. Keep car zero (the local driver) and the pack around it. This
    // uses simulation ticks only, so rewinding never changes a wheel mark.
    if (cars.length > 31) {
      if (!writing || tick < chosen || tick - chosen >= 12) {
        writing = close(cars, 0, cars[0], tick / 120)
        chosen = tick
      }
    } else writing = null
    for (let slot = 0; slot < (writing?.length ?? cars.length); slot++) {
      const c = writing ? writing[slot] : slot
      const car = cars[c]
      const speed = Math.abs(car.speed)
      if (!(speed > 0.03) && log.pens[c * WHEELS]?.on) continue
      const road = track.sample(car.s)
      const turn = car.yaw - road.yaw
      const cos = Math.cos(turn)
      const sin = Math.sin(turn)
      const kind = car.tires || 0
      const bend = Math.abs(car.yawRate || 0) / Math.max(1, speed)
      const many = car.wheels?.length ?? 6
      for (let w = 0; w < many; w++) {
        const k = c * WHEELS + w
        const pen = (log.pens[k] ??= pencil())
        if (writing) {
          if (tick - pen.last > 4) {
            pen.on = false
            pen.wait.length = 0
          }
          pen.last = tick
        }
        const wheel = car.wheels?.[w]
        const load = wheel?.load ?? 1
        const surface = wheel?.surface ?? car.surface ?? 0
        const soft = surface >= SAND && surface <= SNOW
        let hop = 0
        if (load < 0.036) {
          // A wheel that hops for a moment still cuts through loose ground, only less deep.
          hop = (tick - pen.land) / (surface === SNOW ? 14 : 6)
          if (!pen.on || !soft || hop > 1) {
            pen.on = false
            continue
          }
        } else pen.land = tick
        const x = hubRight(wheel, w)
        const z = hubAhead(wheel, w)
        const d = car.d + x * cos + z * sin
        const s = car.s + (z * cos - x * sin) / Math.max(0.34, 1 - d * (road.curve || 0))
        if (pen.on) {
          let ds = mod(s - pen.s + length / 2, length) - length / 2
          const dd = d - pen.d
          const run = Math.hypot(ds, dd)
          if (run > 1.6) pen.on = false
          else {
            if (run < 0.05) continue
            // Front wheels point where they steer.
            const steer = wheel?.turn || 0
            const ahead = steer ? Math.cos(turn + steer) : cos
            const right = steer ? Math.sin(turn + steer) : sin
            const heading = (ahead * ds + right * dd) / run
            const across = (ahead * dd - right * ds) / run
            // Rolling backwards prints the same line, so only the angle of the line counts.
            const skew = Math.atan2(heading < 0 ? -across : across, Math.abs(heading))
            const roll = Number.isFinite(wheel?.omega)
              ? Math.abs(wheel.omega) * (wheel.radius ?? 0.105)
              : speed
            const gap = Math.abs(roll - speed)
            const slip = hop
              ? 0
              : clamp(Math.max(wheel?.slip ?? 0, gap / Math.max(1.5, speed) - 0.12))
            if (soft) pen.dirt += (1 - pen.dirt) * (1 - Math.exp(-run / 0.35))
            else pen.dirt *= Math.exp(-run / (surface === WET ? 1.6 : 3.2))
            if (surface === WET || surface === MUD)
              pen.wet += (1 - pen.wet) * (1 - Math.exp(-run / 0.4))
            else pen.wet *= Math.exp(-run / (soft ? 0.7 : 4.5))
            // A tire that only rolls leaves a faint line as well. Lap by lap they become the racing line.
            const rubber =
              soft || surface === ICE
                ? 0
                : Math.max(
                    w >= many - 2 ? ROLL * Math.min(1.3, load) : 0,
                    burnt(speed, roll, skew, load, surface),
                  )
            const dirt = soft ? 0 : pen.dirt
            const wet = surface === WET ? 0 : pen.wet
            if (soft || surface === ICE || rubber > 0.02 || dirt > 0.03 || wet > 0.03) {
              const i = add({
                tick,
                s0: pen.s,
                s1: pen.s + ds,
                d0: pen.d,
                d1: d,
                phase: pen.phase,
                kind,
                surface,
                press: Math.min(1.5, 0.45 + load * 0.55) * (1 - 0.6 * hop),
                open: soft && pen.run === 0,
                slip,
                skew,
                dirt,
                wet,
                rubber,
                under:
                  w < many - 2 &&
                  Math.abs(hubRight(car.wheels?.[w + 2], w) - x) < 0.01 &&
                  rubber < 0.02 &&
                  slip < 0.3 &&
                  Math.abs(0.57 * skew) + 0.16 * bend < 0.011,
              })
              pen.run += run
              if (w >= many - 2) covered(pen, i, ds)
              else if (i >= 0 && log.under[i]) {
                const rear = (log.pens[c * WHEELS + many - 2 + (w % 2)] ??= pencil())
                if (rear.wait.push(i) > 40) rear.wait.shift()
              }
            } else pen.run = 0
            pen.phase = mod(pen.phase + run * (1 + slip), LOOP)
          }
        }
        if (!pen.on) pen.run = 0
        pen.on = true
        pen.s = mod(s, length)
        pen.d = d
      }
    }
  }

  const pencil = () => ({
    last: -Infinity,
    on: false,
    s: 0,
    d: 0,
    phase: 0,
    dirt: 0,
    wet: 0,
    run: 0, // metres without a gap
    land: 0, // last tick on the ground
    wait: [], // strokes of the wheels ahead that this one may roll over
  })

  /** Stroke i of a rear wheel hides what the wheels ahead of it drew in the same line. */
  function covered(pen, i, ds) {
    const { wait } = pen
    if (ds <= 0) wait.length = 0
    let keep = 0
    for (const k of wait) {
      const past = mod(log.s1[i] - log.s1[k] + length / 2, length) - length / 2
      if (past < 0) wait[keep++] = k
      else {
        const d = log.d1[i] - ((log.d1[i] - log.d0[i]) * past) / ds
        const whole = past + log.s1[k] - log.s0[k] <= pen.run
        if (whole && Math.abs(d - log.d1[k]) < 0.012) log.under[k] = 2
      }
    }
    wait.length = keep
  }

  /** How much of stroke i fresh snow has covered at a tick, 0 to SOFT. */
  function fresh(i, tick) {
    return log.snowfall ? SOFT * clamp((log.snowfall(tick) - log.snowfall(log.tick[i])) / HIDE) : 0
  }

  /** How many strokes were drawn at a tick. */
  function upTo(tick) {
    let a = 0
    let b = log.count
    while (a < b) {
      const m = (a + b) >> 1
      if (log.tick[m] <= tick) a = m + 1
      else b = m
    }
    return a
  }

  /** Strokes that may touch the road from a to b, in the order of driving, below `end`. */
  let list = new Int32Array(1024)
  function near(a, b, end) {
    // Strokes of the last second stay: the rear wheel may not have come yet.
    const fresh = end ? log.tick[end - 1] - TICKS : 0
    const reach = log.longest + 0.1
    const lo = Math.floor(((a - reach) / length) * bins)
    const hi = Math.min(Math.floor(((b + reach) / length) * bins), lo + bins - 1)
    let n = 0
    for (let k = lo; k <= hi; k++)
      for (let i = first[mod(k, bins)]; i >= 0 && i < end; i = log.next[i]) {
        if (log.under[i] === 2 && log.tick[i] < fresh) continue
        if (n === list.length) list = grown(list, n * 2)
        list[n++] = i
      }
    return list.subarray(0, n).sort()
  }

  function clear() {
    writing = null
    chosen = -Infinity
    log.count = 0
    log.seen = -1
    log.longest = 0.1
    log.pens.length = 0
    first.fill(-1)
    last.fill(-1)
  }
  return log
}

/** Rectangles that changed, joined while they lie close together. */
function changes(max) {
  const list = []
  return {
    list,
    add(r0, r1, c0, c1) {
      let best = null
      let cost = Infinity
      for (const q of list) {
        const area =
          (Math.max(r1, q[1]) - Math.min(r0, q[0])) * (Math.max(c1, q[3]) - Math.min(c0, q[2]))
        const more = area - (q[1] - q[0]) * (q[3] - q[2]) - (r1 - r0) * (c1 - c0)
        if (more < cost) {
          cost = more
          best = q
        }
      }
      if (best && (cost < 6000 || list.length >= max)) {
        best[0] = Math.min(best[0], r0)
        best[1] = Math.max(best[1], r1)
        best[2] = Math.min(best[2], c0)
        best[3] = Math.max(best[3], c1)
      } else list.push([r0, r1, c0, c1])
    },
    clear: () => (list.length = 0),
  }
}

/**
 * The near map. Four bytes a texel:
 *   height   128 is the road, one step is 0.4 mm
 *   worked   soft ground: how hard it is pressed. Ice: scratches. Other: rubber
 *   print    soft ground: blocks of the tread. Other: mud, sand or snow from the wheels
 *   wet      soft ground: how often it was driven over. Other: water from the wheels
 * Rows are road along s, columns are road across from -half to +half.
 */
export function nearMap(
  log,
  { cols = 1024, rows = 2048, half = 4.45, cell = 0.0108, lean = false, snow = false } = {},
) {
  const data = new Uint8Array(cols * rows * 4)
  const N = Math.max(rows, Math.round(log.length / cell))
  const cs = log.length / N
  const cd = (half * 2) / cols
  const bands = snow ? snowBands(rows, cols, cd) : null
  // Blocks smaller than four rows would only shimmer.
  const pitches = TIRE.map(t => {
    let p = t.pitch
    while (p < cs * 3.4) p *= 2
    return p
  })
  const dirty = changes(8)
  let start = 0 // first row of the window, not wrapped
  let filled = false
  let filledAt = 0
  let sweep = 0
  let cursor = 0
  let now = 0
  // One native word per RGBA texel. Remember the span actually touched on
  // each ring row so advancing on clean snow does not upload an empty strip.
  const texels = new Uint32Array(data.buffer)
  const blank = new Uint32Array(Uint8Array.of(LEVEL, 0, 0, 0).buffer)[0]
  const first = new Uint16Array(rows).fill(cols)
  const last = new Uint16Array(rows)
  texels.fill(blank)

  function wipe(a, b) {
    let left = cols
    let right = 0
    for (let r = a; r < b; r++) {
      const row = mod(r, rows)
      if (!last[row]) continue
      const base = row * cols
      texels.fill(blank, base + first[row], base + last[row])
      left = Math.min(left, first[row])
      right = Math.max(right, last[row])
      first[row] = cols
      last[row] = 0
      bands?.clear(row)
    }
    if (right > left) dirty.add(a, b, left, right)
  }

  const EDGE = 0.012 // the wall of a track is a slope of about one centimetre

  /** Draw stroke i on the rows from a to b of the window. */
  function stroke(i, a, b) {
    const surface = log.surface[i]
    const kind = log.kind[i]
    const tire = TIRE[kind]
    const soil = SOIL[surface]
    // The copy of the stroke that lies in the window.
    const lap = Math.round(((a + b) * 0.5 * cs - log.s0[i]) / log.length)
    const s0 = log.s0[i] + lap * log.length
    const ds = log.s1[i] - log.s0[i]
    const dd = log.d1[i] - log.d0[i]
    const lowest = (ds < 0 ? s0 + ds : s0) - 0.13
    if (lowest > b * cs || lowest + Math.abs(ds) + 0.26 < a * cs) return
    const run = Math.sqrt(ds * ds + dd * dd)
    if (run < 1e-6) return
    const slip = log.slip[i] / 255
    // Fresh snow fills a track again.
    const left = log.snowfall ? 1 - log.fresh(i, now) : 1
    const dirt = (log.dirt[i] / 255) * left
    const wet = (log.wet[i] / 255) * (1 - clamp((now - log.tick[i]) / (TICKS * 45)))
    const rubber = clamp((log.rubber[i] / 255) * 1.15) * left
    if (!soil && surface !== ICE && dirt < 0.03 && wet < 0.03 && rubber < 0.02) return
    const us = ds / run
    const ud = dd / run
    const skew = log.skew[i] / 100
    const press = (log.press[i] / 255) * 1.5
    const slide = Math.abs(Math.sin(skew))
    const wide = tire.half * Math.cos(skew) + 0.032 * slide
    const rim = soil ? soil.rim * (1 + slide) : 0
    const reach = wide + rim
    const r0 = Math.max(a, Math.floor((Math.min(s0, s0 + ds) - reach * Math.abs(ud)) / cs - 0.5))
    const r1 = Math.min(b, Math.ceil((Math.max(s0, s0 + ds) + reach * Math.abs(ud)) / cs + 0.5))
    if (r0 >= r1) return
    const d0 = log.d0[i] + half
    const crisp = clamp(1 - slip * 1.3 - slide * 1.2)
    const pitch = pitches[kind]
    const phase = log.phase[i]
    const under = log.under[i]
    const open = log.open[i]
    const squeeze = tire.half / wide
    // Heights in steps of the map.
    const depth = soil ? (-soil.depth * press * (1 + slip * 0.55) * left) / UNIT : 0
    const edge = soil ? (soil.edge * press * (1 + slip * 0.8) * left) / UNIT : 0
    const lumpy = surface === SNOW ? 7 : surface === MUD ? 5 : 1.5
    const cut = (kind === 2 ? 0.72 : kind === 3 ? 0.42 : 0.3) + slip * 0.75 + slide * 0.5
    const straight = Math.abs(us) > 0.25
    const span = straight ? reach / Math.abs(us) : 0
    let lowC = cols
    let highC = 0
    for (let r = r0; r < r1; r++) {
      const ps = (r + 0.5) * cs - s0
      let c0
      let c1
      if (straight) {
        const mid = d0 + (ps * ud) / us
        c0 = ((mid - span) / cd) | 0
        c1 = ((mid + span) / cd + 1) | 0
      } else {
        c0 = ((d0 + Math.min(0, dd) - reach) / cd) | 0
        c1 = ((d0 + Math.max(0, dd) + reach) / cd + 1) | 0
      }
      if (c0 < 0) c0 = 0
      if (c1 > cols) c1 = cols
      if (c0 < lowC) lowC = c0
      if (c1 > highC) highC = c1
      if (c1 <= c0) continue
      const row = mod(r, rows)
      const base = row * cols
      first[row] = Math.min(first[row], c0)
      last[row] = Math.max(last[row], c1)
      bands?.mark(row, c0, c1)
      let pd = (c0 + 0.5) * cd - d0
      let t = ps * us + pd * ud
      let x = pd * us - ps * ud
      const dt = ud * cd
      const dx = us * cd
      for (let c = c0; c < c1; c++, t += dt, x += dx) {
        if (t < 0 || t >= run) continue
        const ax = x < 0 ? -x : x
        if (ax >= reach) continue
        const o = (base + c) << 2
        let inside = (wide - ax) / EDGE + 0.4
        if (inside > 1) inside = 1
        const touch = open && t < 0.08 ? (t / 0.08) * (1.4 - (0.4 * ax) / wide) : 1
        if (touch < 1) inside *= touch
        if (soil) {
          let h = data[o]
          const worked = data[o + 1]
          if (inside > 0) {
            const floor =
              LEVEL +
              depth * (0.72 + worked * 0.0011) +
              (grain(r >> 2, c >> 1) - 0.5) * lumpy * left
            // A lighter wheel does not lift the floor of an old track.
            h += (floor - h) * (floor > h && worked > 60 ? 0.3 * inside : inside)
            if (!under) {
              data[o + 1] = worked + (255 * left - worked) * 0.5 * inside
              data[o + 3] += (255 - data[o + 3]) * 0.1 * (1 + 2 * slip + slide) * left * inside
            }
            const block = tread(kind, phase + t, x * squeeze, pitch) * crisp * 255 * left
            data[o + 2] += (block - data[o + 2]) * inside
          }
          if (ax > wide - 0.006) {
            // Ground moves aside: a rounded edge, higher on the outside of a slide.
            let q = (ax - wide + 0.006) / rim
            q = q < 0.35 ? q / 0.35 : (1 - q) / 0.65
            const side = 1 + slide * (x * skew > 0 ? 1.6 : -0.5)
            const top =
              edge *
              side *
              (touch < 1 ? touch : 1) *
              (0.35 + 0.75 * grain(r >> 1, c >> 1) + 0.55 * grain((r >> 3) + 9, c >> 2)) *
              (q < 0 ? 0 : q)
            if (worked < 60 || inside > 0) {
              if (LEVEL + top > h) h = LEVEL + top
            } else if (!under && h < LEVEL) h += top * 0.5
          }
          data[o] = h < 0 ? 0 : h > 255 ? 255 : h + 0.5
        } else if (inside > 0) {
          const block = tread(kind, phase + t, x * squeeze, pitch)
          if (surface === ICE) {
            // Blocks slide over ice and cut thin lines; studs cut most.
            const line = grain(c, 7 + (r >> 6)) > 0.62 - slip * 0.4 ? 1 : 0.16
            const dot = kind === 2 && mod(phase + t, 0.045) > 0.028 ? 0.35 : 1
            const k = Math.min(1, line * cut * dot * inside * press) * 255
            if (k > data[o + 1]) data[o + 1] = k
            const snow = dirt * (0.25 + 0.75 * block) * inside * (0.55 + 0.6 * grain(r, c)) * 255
            if (snow > data[o + 2]) data[o + 2] = snow > 255 ? 255 : snow
          } else {
            const part = (0.22 + 0.78 * block * crisp) * inside
            const mud = dirt * part * (0.7 + 0.5 * grain(r, c)) * 255
            if (mud > data[o + 2]) data[o + 2] = mud > 255 ? 255 : mud
            const drop = wet * (0.45 * inside + 0.55 * part) * 255
            if (drop > data[o + 3]) data[o + 3] = drop
            // Rubber stays and adds up. The ribs of the tire make streaks.
            if (rubber > 0)
              data[o + 1] +=
                (255 - data[o + 1]) * rubber * (0.55 + 0.45 * grain(c, 3 + (r >> 5))) * inside * 0.8
          }
        }
      }
    }
    if (highC > lowC) dirty.add(r0, r1, lowC, highC)
  }

  /** Paint rows a to b again from the log. */
  function restore(a, b) {
    wipe(a, b)
    const list = log.near(a * cs, b * cs, cursor)
    for (let k = 0; k < list.length; k++) stroke(list[k], a, b)
  }

  /** Move the window so that it begins at s, and show the strokes up to a tick. */
  function show(s, tick) {
    const want = Math.floor(s / cs)
    const far = mod(want - start + N / 2, N) - N / 2
    const jump = !filled || Math.abs(far) > rows * 0.6
    const back = tick < now - 2
    now = tick
    const end = log.upTo(tick)
    if (jump || back) {
      if (jump) start = mod(want, N)
      cursor = end
      filled = true
      dirty.clear()
      restore(start, start + rows)
      return
    }
    // Move in blocks of rows, so that most frames only draw new strokes.
    const block = 24
    let left = Math.trunc(far / block)
    while (left > 0) {
      start += block
      restore(start + rows - block, start + rows)
      left--
    }
    while (left < 0) {
      start -= block
      restore(start, start + block)
      left++
    }
    if (start > N * 4 || start < -N * 4) {
      // Keep numbers small. A whole number of windows keeps every row in its place.
      const turns = Math.floor(start / N) * N
      if (turns % rows === 0) start -= turns
    }
    if (log.snowfall && log.snowfall(tick) > filledAt + 0.0004) {
      // It snows: paint the window again, a slice a frame.
      if (sweep >= rows) {
        sweep = 0
        filledAt = log.snowfall(tick)
      } else {
        restore(start + sweep, Math.min(start + rows, start + sweep + block))
        sweep += block
      }
    }
    for (; cursor < end; cursor++)
      if (!lean || !log.under[cursor]) stroke(cursor, start, start + rows)
  }

  return {
    data,
    cols,
    rows,
    N,
    bands,
    cs,
    cd,
    half,
    dirty,
    show,
    source(next) {
      log = next
      filled = false
      filledAt = cursor = sweep = 0
    },
    get start() {
      return start
    },
    /** Values of the texel at a point of the road, for tests. */
    at(s, d) {
      const row = mod(Math.floor(s / cs) - start, N)
      if (row >= rows) return null
      const o = (mod(start + row, rows) * cols + Math.floor((d + half) / cd)) * 4
      return {
        height: (data[o] - LEVEL) * UNIT,
        worked: data[o + 1] / 255,
        print: data[o + 2] / 255,
        wet: data[o + 3] / 255,
      }
    },
  }
}

/** Noise that depends only on the place, so that a repaint gives the same picture. */
function grain(a, b) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** The whole circuit, coarse: how strongly the road is worked, and how dirty or wet it is. */
export function farMap(log, { cols = 192, density = 7, half = 4.45, bands } = {}) {
  const rows = Math.max(8, Math.round(log.length * density))
  const data = new Uint8Array(cols * rows * 2)
  const cs = log.length / rows
  const cd = (half * 2) / cols
  const dirty = changes(8)
  let cursor = 0
  let now = 0

  const spans = bands?.(data, dirty, rows, cols)
  function stroke(i) {
    const surface = log.surface[i]
    const soft = surface >= SAND && surface <= SNOW
    const left = log.snowfall ? 1 - log.fresh(i, now) : 1
    const slip = log.slip[i] / 255
    const hard = (left * Math.max(log.dirt[i], log.wet[i] * 0.7)) / 255
    const amount =
      left * (soft ? 0.4 : surface === ICE ? 0.2 + 0.4 * slip : (log.rubber[i] / 255) * 0.75)
    if (amount < 0.03 && hard < 0.05) return
    const s0 = log.s0[i]
    const ds = log.s1[i] - s0
    const d0 = log.d0[i] + half
    const dd = log.d1[i] - log.d0[i]
    const wide = TIRE[log.kind[i]].half
    const steps = Math.max(1, Math.ceil(Math.abs(ds) / cs), Math.ceil(Math.abs(dd) / cd))
    const share = Math.min(1, Math.hypot(ds, dd) / steps / Math.min(cs, 0.12))
    let r0 = Infinity
    let r1 = -Infinity
    let c0 = cols
    let c1 = 0
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const r = Math.floor((s0 + ds * t) / cs)
      const x = (d0 + dd * t) / cd - 0.5
      const w = wide / cd + 0.5
      const a = Math.max(0, Math.ceil(x - w))
      const b = Math.min(cols - 1, Math.floor(x + w))
      if (b < a) continue
      const row = mod(r, rows)
      spans?.mark(row, a, b + 1)
      for (let c = a; c <= b; c++) {
        const cover = clamp(w - Math.abs(c - x)) * share
        const o = (row * cols + c) * 2
        data[o] += (255 - data[o]) * amount * cover
        data[o + 1] = Math.max(data[o + 1] * (1 - 0.05 * cover), 255 * hard * cover)
      }
      r0 = Math.min(r0, r)
      r1 = Math.max(r1, r + 1)
      c0 = Math.min(c0, a)
      c1 = Math.max(c1, b + 1)
    }
    if (c1 > c0) dirty.add(r0, r1, c0, c1)
  }

  let snow = 0
  function show(tick) {
    const fallen = Math.min(HIDE * 1.4, log.snowfall?.(tick) ?? 0)
    if (fallen > snow + HIDE / 5 && tick >= now - 2) {
      // Every few millimetres of fresh snow the whole map fades a little.
      const keep = 1 - (SOFT * (fallen - snow)) / HIDE
      if (spans) spans.repaint(keep)
      else {
        for (let i = 0; i < data.length; i++) data[i] *= keep
        dirty.clear()
        dirty.add(0, rows, 0, cols)
      }
      snow = fallen
    }
    if (tick < now - 2) {
      snow = fallen
      if (spans) spans.repaint(0)
      else {
        data.fill(0)
        dirty.clear()
        dirty.add(0, rows, 0, cols)
      }
      cursor = 0
    }
    now = tick
    for (const end = log.upTo(tick); cursor < end; cursor++) stroke(cursor)
  }
  return {
    data,
    cols,
    rows,
    cs,
    cd,
    half,
    dirty,
    show,
    source(next) {
      log = next
      now = Infinity // use the normal rewind path to clear the old texture
    },
  }
}
