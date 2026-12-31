// What every element does to the road. `shape(item, at)` returns
//
//   s, length          where it lies
//   f(q, d, w, o, n)   changes o.y (height) and o.g (ground) at q metres from its start,
//                      d metres from the centre line; w is half the width, n the node
//   solids             upright boxes in the road: { q, d, across, along, low, high }
//   pools              water: { from, to, level, drag, deep, inside(q, d, w) }
//   bars               for drivers: { from, to, a, b, cost, least } between d = a and d = b;
//                      no cost = closed, `least` = slowest speed that gets through
//   air                holes to fly over: { ramp, lip, far, a, b, least }
//   clock(t)           moving things at t seconds: { boxes, rows, force, ... }
//   sit, back(w)       where a rover that fell is put back: metres before the start, metres
//                      from the centre line
//
// Heights are relative to the road that the plan gives. Nothing here knows a browser.
import { TAU, around, atan2, clamp, cos, far, mix, sin, smooth, within } from './math.mjs'

const G = 9.81
/** 1 on a strip around `at` that is `wide` metres wide, 0 beside it. */
const strip = (d, at, wide, soft = 0.24) => smooth((wide / 2 - Math.abs(d - at)) / soft + 0.5)
/** 1 on the lane of `lane` metres at the side of the road. */
const edge = (d, w, lane, side, soft = 0.24) =>
  lane > 0 ? smooth((side * d - (w - lane)) / soft + 0.5) : 0
/** The steepest way out of a hole that every rover climbs from standing. */
const CLIMB = 0.3
/** The slowest speed that clears a hole. */
export const needed = (hole, rise, slope, hill = 0) =>
  (1.05 * Math.sqrt((G / 2) * hole * hole)) /
  Math.sqrt(Math.max(0.08, rise + 0.12 + (0.8 * slope + Math.min(0, hill)) * hole - hill * hole))

const shapes = {
  kicker(e) {
    const run = e.length - 0.4
    const wide = e.width || 99
    const f = (q, d, w, o) => {
      const on = strip(d, e.d, wide)
      if (!on) return
      const u = clamp(q / run)
      const down = 1 - clamp((q - run) / 0.35)
      o.y += e.height * (0.12 * u + 0.88 * u * u) * down * on
      if (on > 0.5 && down > 0.4) o.g = e.ground
    }
    return {
      f,
      marks: [{ kind: 'lip', q: run, d: e.width ? e.d : 0, wide: e.width }],
      flights: [{ q: run, slope: (1.88 * e.height) / run, rise: e.height, d: e.d, wide }],
    }
  },

  gap(e, at) {
    const land = 2.6
    const lip = Math.max(2, e.length - e.hole - land)
    const far = lip + e.hole
    const low = 0.2 * e.height
    const slope = (1.88 * e.height) / lip
    const hill = (at.floor(e.s + lip) - at.floor(e.s + lip - 2)) / 2
    const least = needed(e.hole, e.height - low, slope, hill)
    // Who falls in drives out again over a ramp of planks: slower than the lane, never stuck.
    const floor = Math.min(0.9, e.hole * 0.18)
    const deep = Math.min(e.depth, (e.hole - 0.25 - floor) * CLIMB - low)
    const wall = (deep + low) / CLIMB
    // The lane is flat as far as the rail, so that no wheel beside it meets the ramp.
    const flat = e.lane && e.lane + 0.17
    const f = (q, d, w, o) => {
      const safe = edge(d, w, flat, e.side)
      let y
      if (q < lip) {
        const u = q / lip
        y = e.height * (0.12 * u + 0.88 * u * u)
      } else if (q < far) {
        const down = clamp((q - lip) / 0.25)
        const up = clamp((far - q) / wall)
        y = Math.max(mix(e.height, -deep, down), mix(low, -deep, up))
      } else y = low * (1 - smooth((q - far) / land))
      o.y += y * (1 - safe)
      if (safe > 0.5) {
        if (q > 0.6 && q < e.length - 0.6) o.g = e.by
      } else if (q < lip && q > 0.3) o.g = 2
      else if (q > lip && q < far + 0.4) o.g = o.g === 5 || o.g === 6 ? 8 : 2
    }
    const split = w => e.side * (w - e.lane)
    return {
      f,
      pools: [
        {
          from: lip + 0.1,
          to: far - 0.1,
          level: 0.16 - deep,
          deep: true,
          shallow: true,
          drag: 0.9,
          inside: (d, w) => !e.lane || e.side * d < w - e.lane - 0.05,
        },
      ],
      // A rail keeps the slow lane apart from the ramp and the hole.
      solids: e.lane ? rail(1.2, far + 0.4, w => split(w), 0.07, 0.42 + e.height * 0.4) : [],
      air: [{ ramp: 0, lip, far, rise: e.height, least, side: e.side, lane: e.lane }],
      marks: [
        { kind: 'lip', q: lip, d: 0, wide: 0 },
        { kind: 'far', q: far, d: 0, wide: 0 },
      ],
      flights: [{ q: lip, slope, rise: e.height, d: 0, wide: 99 }],
      sit: 6,
      back: w => (e.lane ? e.side * (w - e.lane / 2) : 0),
    }
  },

  table(e) {
    const free = Math.max(2, e.length - e.top)
    const up = free * 0.45
    const f = (q, d, w, o) => {
      const u = clamp(q / up)
      const v = clamp((e.length - q) / (free - up))
      const top = up + e.top
      o.y += e.height * (q < up ? 0.15 * u + 0.85 * u * u : q < top ? 1 : smooth(v) * 0.6 + v * 0.4)
    }
    return {
      f,
      marks: [{ kind: 'lip', q: up, d: 0, wide: 0 }],
      flights: [{ q: up, slope: (1.85 * e.height) / up, rise: e.height, d: 0, wide: 99 }],
    }
  },

  rhythm(e) {
    const pitch = e.length / e.count
    const f = (q, d, w, o) => {
      const calm = 1 - 0.75 * edge(d, w, e.lane, e.side, 0.5)
      o.y += e.height * 0.5 * (1 - cos((TAU * q) / pitch)) * calm
    }
    return { f, bars: e.lane ? [aside(e, e.length * 0.02 * e.height * e.count)] : [] }
  },

  crest(e) {
    const f = (q, d, w, o) => {
      o.y += e.height * 0.5 * (1 - cos((TAU * q) / e.length))
    }
    return { f }
  },

  ledge(e) {
    const f = (q, d, w, o) => {
      const run = e.length - 0.35
      o.y += e.height * (q < run ? smooth(q / run) * 0.35 + (q / run) * 0.65 : 1 - (q - run) / 0.35)
    }
    return { f, marks: [{ kind: 'lip', q: e.length - 0.35, d: 0, wide: 0 }] }
  },

  washboard(e) {
    const f = (q, d, w, o) => {
      const on = within(q, 0, e.length, 1.2) * (1 - edge(d, w, e.lane, e.side, 0.4))
      o.y += e.height * 0.5 * (1 - cos((TAU * q) / e.wave)) * on
    }
    return { f, bars: e.lane ? [aside(e, 0.02 * e.length)] : [] }
  },

  moguls(e) {
    const p = e.pitch
    const f = (q, d, w, o) => {
      const on = within(q, 0, e.length, 1.5)
      const row = cos((TAU * q) / p) * cos((TAU * d) / p)
      o.y += e.height * 0.5 * (1 + row) * on
    }
    return { f }
  },

  logs(e) {
    const pitch = e.length / e.count
    const f = (q, d, w, o) => {
      const x = (around(q, pitch) - pitch / 2) / 0.36
      if (Math.abs(x) >= 1) return
      o.y += e.height * (1 - x * x)
      if (Math.abs(x) < 0.8) o.g = 2
    }
    return {
      f,
      marks: Array.from({ length: e.count }, (_, k) => ({ kind: 'log', q: (k + 0.5) * pitch })),
    }
  },

  steps(e, at) {
    const a = at.floor(e.s)
    const b = at.floor(e.s + e.length)
    const tread = e.length / e.count
    const f = (q, d, w, o, n) => {
      const k = Math.floor(q / tread)
      const x = (q - k * tread) / tread
      const riser = Math.min(0.45, 0.3 / tread)
      // Going up the riser comes first, going down it comes last.
      const part = b > a ? clamp(x / riser) : clamp((x - 1 + riser) / riser)
      const y = a + ((b - a) * (k + part)) / e.count
      const calm = edge(d, w, e.lane, e.side)
      o.y += (y - n.floor) * (1 - calm)
      if (calm < 0.5) o.g = e.ground
    }
    return { f, bars: e.lane ? [aside(e, 0.02 * e.length)] : [], stairs: { tread, up: b > a } }
  },

  patch(e) {
    const f = (q, d, w, o) => {
      const wave = 0.2 * sin(q * 1.3 + e.s) + 0.12 * sin(q * 2.9)
      const soft = Math.min(1, e.length * 0.2)
      const nose = Math.min(q, e.length - q) / soft
      const half = (e.width / 2) * Math.sqrt(clamp(nose)) + (e.width > 1.5 ? wave : 0)
      if (Math.abs(d - e.d) < half) o.g = e.ground
    }
    return { f, patch: { a: e.d - e.width / 2, b: e.d + e.width / 2, ground: e.ground } }
  },

  ford(e) {
    const shore = Math.min(4, e.length * 0.36)
    const f = (q, d, w, o) => {
      const deep = smooth(Math.min(q, e.length - q) / shore)
      const dry = e.bridge ? strip(d, e.d, e.bridge, 0.4) : 0
      o.y += -e.depth * deep * (1 - dry) + 0.1 * dry * sin(((TAU / 2) * q) / e.length)
      if (dry > 0.5) o.g = 2
      else if (deep > 0.1) o.g = e.ground
    }
    return {
      f,
      pools: [
        {
          from: 0,
          to: e.length,
          level: -e.depth * 0.4,
          drag: 0.75 + e.depth,
          inside: () => true,
        },
      ],
      bars: [{ from: 0, to: e.length, a: e.d - e.bridge / 2, b: e.d + e.bridge / 2, bridge: true }],
      marks: e.bridge ? [{ kind: 'bridge', q: 0, d: e.d, wide: e.bridge, long: e.length }] : [],
    }
  },

  narrow(e) {
    // The far end of the water is a ramp of planks. An upright wall there would throw
    // everybody who fell in on the roof.
    const rise = Math.min(e.length * 0.5, e.depth / CLIMB)
    const cut = w => e.side * (w - e.lane + 0.2) // where the lane at the side begins
    const f = (q, d, w, o) => {
      const wall = Math.min(1, (q - 0.8) / 0.4, (e.length - 0.8 - q) / rise)
      const on = strip(d, e.d, e.bridge)
      const by = edge(d, w, e.lane, e.side)
      if (wall > 0) o.y -= e.depth * wall * (1 - Math.max(on, by))
      if (on > 0.5) o.g = e.ground
      else if (by > 0.5) o.g = q > 0.5 && q < e.length - 0.5 ? e.by : o.g
      else if (wall > 0.02) o.g = q > e.length - 1.1 - rise ? 2 : 4
    }
    // Drivers leave a hand free at each edge.
    const low = e.d - e.bridge / 2 + 0.2
    const high = e.d + e.bridge / 2 - 0.2
    const from = 0.2
    const to = e.length - 0.2
    return {
      f,
      pools: [
        {
          from: 0.8,
          to: e.length - 0.8 - rise * 0.45,
          level: -0.45 * e.depth,
          deep: true,
          inside: (d, w) =>
            Math.abs(d - e.d) > e.bridge / 2 - 0.1 && !(e.lane && e.side * d > w - e.lane - 0.1),
        },
      ],
      bars: [
        { from, to, a: e.lane && e.side < 0 ? cut : -99, b: low },
        { from, to, a: high, b: e.lane && e.side > 0 ? cut : 99 },
      ],
      marks: [{ kind: 'bridge', q: 0, d: e.d, wide: e.bridge, long: e.length, deep: true }],
      sit: 4,
      back: () => e.d,
    }
  },

  bowl(e) {
    const soft = Math.min(6, e.length * 0.35)
    const f = (q, d, w, o) => {
      const t = clamp((e.side * d + w * 0.7) / (1.7 * w))
      o.y += e.height * within(q, 0, e.length, soft) * t * t * (0.55 + 0.45 * t)
    }
    return { f }
  },

  halfpipe(e) {
    const soft = Math.min(6, e.length * 0.35)
    const f = (q, d, w, o) => {
      const t = Math.min(1, Math.abs(d) / w)
      o.y += e.height * within(q, 0, e.length, soft) * t * t * (0.4 + 0.6 * t)
    }
    return { f }
  },

  camber(e) {
    const soft = Math.min(5, e.length * 0.4)
    const f = (q, d, w, o) => {
      o.y += e.slope * e.side * d * within(q, 0, e.length, soft)
    }
    return { f }
  },

  ditch(e) {
    const f = (q, d, w, o) => {
      const x = (d - e.d) / (e.width / 2)
      if (Math.abs(x) < 1.35)
        o.y -= e.depth * within(q, 0, e.length, 2) * (1 - smooth((Math.abs(x) - 0.45) / 0.9))
    }
    return { f }
  },

  deck(e) {
    const a = e.d - e.width / 2
    const b = e.d + e.width / 2
    const rise = q => {
      const up = clamp(q / e.ramp)
      return e.height * (0.5 * up + 0.5 * smooth(up))
    }
    const f = (q, d, w, o) => {
      const on = strip(d, e.d, e.width, 0.2)
      if (!on) return
      const end = clamp((e.length - q) / 0.3)
      o.y += rise(q) * end * on
      if (on > 0.5 && end > 0.4) o.g = e.ground
    }
    // Under its top it is one solid block, as wide as it is: nothing gets caught on its edge.
    const under = chain({
      ...{ low: -0.4, high: q => rise(q) - 0.1 },
      from: e.ramp * 0.35,
      to: e.length - 0.3,
      at: () => e.d,
      half: e.width / 2 - 0.05,
      hidden: true,
    })
    return {
      f,
      solids: under,
      bars: [{ from: 0, to: e.length, a, b, deck: true }],
      marks: [{ kind: 'deck', q: 0, d: e.d, wide: e.width, long: e.length }],
      flights: [{ q: e.length - 0.3, slope: 0, rise: e.height, d: e.d, wide: e.width }],
    }
  },

  split(e) {
    const f = (q, d, w, o) => {
      const right = d > e.d
      const hill = right ? e.rightHill : e.leftHill
      const own = right ? e.right : e.left
      const on = within(q, 0.5, e.length - 0.5, Math.max(4, e.length * 0.36))
      // The hill of a lane ends in the island.
      o.y += hill * on * smooth((Math.abs(d - e.d) - e.width * 0.1) / 0.3)
      if (own >= 0 && q > 1.5 && q < e.length - 1.5) o.g = own
    }
    // It begins as a wedge, like the bow of a ship: who comes straight at it slides off.
    const half = e.width / 2
    const bow = clamp(half * 3, 2.4, Math.min(5.4, e.length * 0.3))
    const high = 0.6 + Math.max(e.leftHill, e.rightHill) * 0.5
    const solids = chain({
      from: 1 + bow * 0.3,
      to: e.length - 1,
      at: () => e.d,
      half: q => half * Math.min(clamp((q - 1.45) / bow, 0.06), 0.35 + (e.length - 1 - q) / 3, 1),
      low: -0.4,
      high,
      island: true,
    })
    for (const side of [-1, 1])
      solids.push({
        q: 1 + bow / 2,
        d: () => e.d + side * (half / 2 - 0.06),
        across: 0.08,
        along: far(bow, half) / 2,
        turn: side * atan2(half, bow),
        low: -0.4,
        high: high + 0.04,
        look: 'island',
      })
    solids.push(nose(1, () => e.d, 0.14, high + 0.1))
    return {
      f,
      solids,
      bars: [{ from: 0.2, to: e.length - 0.4, a: e.d - e.width / 2, b: e.d + e.width / 2 }],
      marks: [{ kind: 'nose', q: 1, d: e.d, wide: e.width }],
    }
  },

  blocks(e) {
    const pitch = e.length / e.count
    const list = Array.from({ length: e.count }, (_, k) => ({
      q: (k + 0.5) * pitch,
      side: k % 2 ? -e.first : e.first,
    }))
    // They stand at an angle: who hits one is led to its free end.
    const slant = 0.55
    const half = (e.reach + 0.4) / 2 / cos(slant)
    const tip = half * cos(slant) + 0.4 * sin(slant)
    return {
      f: null,
      solids: list.map(b => ({
        q: b.q,
        d: w => b.side * (w - e.reach + tip),
        across: half,
        along: 0.4,
        turn: b.side * slant,
        low: -0.4,
        high: 0.75,
        look: 'block',
      })),
      bars: list.flatMap(b =>
        [-0.66, 0, 0.66].map(t => ({
          from: b.q + (t - 0.33) * half * sin(slant) - 0.6,
          to: b.q + (t + 0.33) * half * sin(slant) + 0.6,
          wall: b.side,
          reach: e.reach - (0.67 - t) * half * cos(slant),
        })),
      ),
    }
  },

  pillar(e) {
    const pitch = e.length / e.count
    const list = Array.from({ length: e.count }, (_, k) => ({
      q: (k + 0.5) * pitch,
      d: (k % 2 ? -1 : 1) * e.d,
    }))
    const half = e.width / 2
    return {
      f: null,
      solids: list.map(p => ({
        q: p.q,
        d: () => p.d,
        across: half * 0.84,
        along: half * 0.84,
        turn: TAU / 8,
        low: -0.4,
        high: 1.2,
        look: 'post',
      })),
      bars: list.map(p => ({
        from: p.q - half - 0.2,
        to: p.q + half + 0.2,
        a: p.d - half,
        b: p.d + half,
      })),
    }
  },

  tunnel: () => ({ f: null }),

  // ---- moving things. t is the time of the race in seconds.
  gate(e) {
    const mid = e.length / 2
    // 0..1: left closed, both open, right closed, both open
    const state = t => {
      const u = around(t / e.period + e.phase, 1)
      const half = around(u * 2, 1)
      const shut = 1 - e.open
      const lift = 0.35 / e.period // share of the period for one move of the boom
      const down = half < shut ? smooth(Math.min(half, shut - half) / (lift * 2)) : 0
      return { side: u < 0.5 ? -1 : 1, down }
    }
    return {
      f: null,
      state,
      clock(t, w) {
        const { side, down } = state(t)
        return {
          boxes:
            down > 0.75
              ? [
                  {
                    q: mid,
                    d: (side * w) / 2,
                    across: w / 2 - 0.12,
                    along: 0.06,
                    low: 0.12,
                    high: 0.75,
                  },
                ]
              : [],
          boom: { side, down },
        }
      },
      wait: {
        q: mid,
        at: (t, w) => {
          const { side, down } = state(t)
          return down > 0.1 ? [side < 0 ? [-w, 0.1] : [-0.1, w]] : []
        },
      },
    }
  },

  tram(e) {
    const mid = e.length / 2
    const place = (t, w) => {
      const far = w + e.size / 2 + 5
      const u = around(t + e.phase * e.period, e.period)
      const turnNo = Math.floor((t + e.phase * e.period) / e.period)
      const way = turnNo % 2 ? -1 : 1
      return { d: way * (u * e.speed - far), v: way * e.speed, on: u * e.speed < 2 * far, far }
    }
    return {
      f: null,
      place,
      clock(t, w) {
        const p = place(t, w)
        return {
          boxes: p.on
            ? [{ q: mid, d: p.d, across: e.size / 2, along: 0.72, low: 0, high: 1.9, vd: p.v }]
            : [],
          tram: p,
        }
      },
      wait: {
        q: mid,
        at: (t, w) => {
          const p = place(t, w)
          return p.on ? [[p.d - e.size / 2 - 0.3, p.d + e.size / 2 + 0.3]] : []
        },
      },
    }
  },

  swing(e) {
    const mid = e.length / 2
    const at = t => e.reach * sin(TAU * (t / e.period + e.phase))
    const speed = t => ((e.reach * TAU) / e.period) * cos(TAU * (t / e.period + e.phase))
    return {
      f: null,
      clock: t => ({
        boxes: [
          { q: mid, d: at(t), across: e.width / 2, along: 0.42, low: 0.1, high: 1.1, vd: speed(t) },
        ],
        load: { d: at(t), v: speed(t) },
      }),
      wait: { q: mid, at: t => [[at(t) - e.width / 2 - 0.2, at(t) + e.width / 2 + 0.2]] },
    }
  },

  slider(e) {
    const mid = e.length / 2
    // Rests at each side for a moment, so that a driver can read it.
    const at = (t, w) => {
      const u = sin(TAU * (t / e.period + e.phase))
      return clamp(u * 1.25, -1, 1) * (w - e.width / 2 - 0.1)
    }
    return {
      f: null,
      clock(t, w) {
        const d = at(t, w)
        return {
          boxes: [
            {
              q: mid,
              d,
              across: e.width / 2,
              along: 0.45,
              low: 0,
              high: 0.9,
              vd: (at(t + 0.01, w) - d) * 100,
            },
          ],
          crate: { d },
        }
      },
      wait: {
        q: mid,
        at: (t, w) => {
          const d = at(t, w)
          return [[d - e.width / 2 - 0.15, d + e.width / 2 + 0.15]]
        },
      },
    }
  },

  drawbridge(e) {
    const leaf = e.length / 2
    const most = 0.36
    const up = t => {
      const u = around(t / e.period + e.phase, 1)
      const move = 1.3 / e.period
      // down until 1 - open, then up
      const from = 1 - e.open
      return smooth((u - from) / move) * smooth((1 - u) / move)
    }
    const height = (q, a) => {
      const slope = most * a
      const half = (e.hole / 2) * a
      const near = Math.min(q, e.length - q)
      if (half > 0.05 && near > leaf - half) return -1.8 * clamp((near - leaf + half) / 0.22)
      return slope * near
    }
    return {
      f(q, d, w, o) {
        o.y += height(q, 0)
        o.g = 2
      },
      up,
      moving: {
        from: 0,
        to: e.length,
        lift: (q, d, w, t) => height(q, up(t)),
        still: () => 0,
      },
      pools: [
        {
          from: leaf - e.hole / 2,
          to: leaf + e.hole / 2,
          level: -0.7,
          deep: true,
          inside: () => true,
        },
      ],
      least(t) {
        const a = up(t)
        // While it opens, the far leaf comes up in front of whoever flies.
        if (a < 0.97 && up(t + 0.1) > a + 0.01) return 99
        if (a < 0.15) return 0
        // The speed at the foot of the leaf: some of it is lost on the climb.
        return Math.hypot(needed(e.hole * a, 0, most * a) + 0.8, Math.sqrt(5.5 * leaf * most * a))
      },
      clock: t => ({ leaf: up(t) }),
      marks: [{ kind: 'draw', q: 0, long: e.length }],
      flights: [{ q: leaf, slope: most, rise: leaf * most, d: 0, wide: 99 }],
      sit: 5,
    }
  },

  waves(e) {
    const soft = Math.min(4, e.length * 0.25)
    const lift = (q, d, w, t) =>
      e.height * within(q, 0, e.length, soft) * sin(TAU * (q / e.wave - t / e.period))
    return {
      f(q, d, w, o) {
        o.y += lift(q, d, w, 0)
        o.g = 2
      },
      moving: { from: 0, to: e.length, lift, still: (q, d, w) => lift(q, d, w, 0) },
      clock: () => ({}),
      marks: [{ kind: 'float', q: 0, long: e.length }],
    }
  },

  tide(e) {
    const shore = Math.min(6, e.length * 0.36)
    const level = t => -e.depth * (0.5 - 0.62 * sin(TAU * (t / e.period + e.phase)))
    return {
      f(q, d, w, o) {
        const dry = edge(d, w, e.lane, e.side, 0.4)
        o.y -= e.depth * smooth(Math.min(q, e.length - q) / shore) * (1 - dry)
        if (dry < 0.5 && q > 1 && q < e.length - 1) o.g = 3
        else if (dry > 0.5) o.g = 2
      },
      level,
      pools: [
        { from: 0, to: e.length, level: 0, rise: level, drag: 0.95 + e.depth, inside: () => true },
      ],
      bars: [{ from: 1, to: e.length - 1, side: e.side, lane: e.lane, water: 0.08 }],
      clock: t => ({ water: level(t) }),
    }
  },

  belt(e) {
    return {
      f(q, d, w, o) {
        if (strip(d, e.d, e.width) > 0.5) o.g = 1
      },
      belt: { a: e.d - e.width / 2, b: e.d + e.width / 2, speed: e.speed },
      bars: [{ from: 0, to: e.length, a: e.d - e.width / 2, b: e.d + e.width / 2, belt: e.speed }],
      clock: () => ({}),
      marks: [{ kind: 'belt', q: 0, d: e.d, wide: e.width, long: e.length }],
    }
  },

  wind(e) {
    const blow = t => {
      const u = around(t / e.period + e.phase, 1)
      return smooth(Math.min(u, 0.55 - u) / 0.12)
    }
    return {
      f: null,
      gust: t => e.side * e.force * blow(t),
      clock: t => ({ gust: blow(t) }),
    }
  },
}

/** Boxes in a row along the road: { from, to, at(w), half, low, high }. */
function chain(c) {
  const count = Math.max(1, Math.round((c.to - c.from) / 0.9))
  const cell = (c.to - c.from) / count
  return Array.from({ length: count }, (_, k) => {
    const q = c.from + (k + 0.5) * cell
    return {
      ...c,
      q,
      d: c.at,
      across: typeof c.half === 'function' ? c.half(q) : c.half,
      high: typeof c.high === 'function' ? c.high(q - cell / 2) : c.high,
      along: cell / 2 + 0.03,
    }
  })
}
/** A post that stands on its edge: who runs into it slides off to one side. */
const nose = (q, d, half, high) => ({
  q,
  d,
  across: half,
  along: half,
  turn: TAU / 8,
  low: -0.5,
  high,
  look: 'nose',
})
const rail = (from, to, at, half, high) => [
  nose(from, at, 0.15, high + 0.08),
  ...chain({ from, to, at, half, low: -0.5, high, look: 'rail' }),
]
/** Drivers prefer the calm lane when the rest costs more. */
const aside = (e, cost) => ({ from: 0, to: e.length, wall: -e.side, open: e.lane, cost })

export function shape(item, at) {
  return { s: item.s, length: item.length, type: item.type, item, ...shapes[item.type](item, at) }
}
