// How a road closes in, for the survival rule: half widths per node and lap.
//
// Only arithmetic on the circuit, no browser, no clock and no random numbers:
// page and server get the same bits.
//
//   const plan = closing(track, steps)
//   plan.half[k * plan.nodes + i]   half width that is left at node i after step k (0 = all of it)
//   plan.share                      part of the lap that closes at all
export const LAST = 0.92 // half width at the end on a straight: two rovers side by side
export const LEAST = 0.75 // never less than this, whatever a circuit asks for

// How much of the way from full to narrow is done after each step: big steps first.
const progress = (k, steps) => {
  const rest = 1 - k / steps
  return 1 - rest * (0.4 + 0.6 * rest)
}

// Funnels: a road gets narrower slowly and wider quickly, in metres per metre.
const INTO = 0.16
const OUT = 0.4

const near = v => Math.round(v * 4096) / 4096
const around = (n, m) => n - m * Math.floor(n / m)
const smooth = v => ((v = Math.max(0, Math.min(1, v))), v * v * (3 - 2 * v))

/**
 * What elements of a circuit allow.
 *   open    the road stays as it is: lanes, islands, bridges and things that move need all of it
 *   least   half width that has to stay
 *   before, after   metres of the road that belong to it: the run for a jump, the landing
 */
const lanes = { open: true, before: 5, after: 3 }
const flight = { open: true, before: 16, after: 5 }
const RULES = {
  // Circuits of course/: see kinds.mjs there.
  gap: flight,
  drawbridge: flight,
  narrow: { open: true, before: 9, after: 3 },
  split: lanes,
  ford: lanes,
  deck: lanes,
  blocks: lanes,
  pillar: lanes,
  gate: lanes,
  tram: lanes,
  swing: lanes,
  slider: lanes,
  tide: lanes,
  kicker: { least: 1.5, before: 5, after: 8, whole: 'width' },
  table: { least: 1.5, before: 5, after: 7 },
  crest: { least: 1.3, before: 2, after: 5 },
  ledge: { least: 1.5, before: 3, after: 7 },
  rhythm: { least: 1.4, before: 3, after: 5 },
  logs: { least: 1.2, before: 1, after: 1 },
  moguls: { least: 1.3, before: 1, after: 1 },
  washboard: { least: 1.1, before: 1, after: 0 },
  steps: { least: 1.25, before: 1, after: 1 },
  bowl: { least: 1.3, before: 1, after: 0 },
  halfpipe: { least: 1.3, before: 1, after: 0 },
  camber: { least: 1.15, before: 1, after: 0 },
  ditch: { least: 1.3, before: 1, after: 0, reach: true },
  belt: { least: 1.3, before: 1, after: 0, reach: true },
  waves: { least: 1.3, before: 1, after: 0 },
  wind: { least: 1.4, before: 1, after: 0 },
  // The circuits from the start: a lane with stones in the middle, a shortcut
  // inside a bend, stairs and a small ramp on one side of the road.
  fork: lanes,
  cut: { least: 1.25, before: 1, after: 0 },
  jump: { least: 1.5, before: 4, after: 6 },
}

/** Elements of a circuit of either kind: from, to, rule. */
function elements(track) {
  const list = []
  for (const e of track.items ?? []) {
    const rule = RULES[e.type]
    if (!rule) continue
    const beside = rule.whole && e[rule.whole] > 0
    const least = rule.reach
      ? Math.max(rule.least, Math.abs(e.d ?? 0) + (e.width ?? 0) / 2 + 0.3)
      : rule.least
    list.push({ from: e.s, to: e.s + e.length, ...rule, least, open: rule.open || beside })
  }
  if (!track.items)
    for (const f of track.features ?? []) {
      const rule = RULES[f.type]
      if (rule) list.push({ from: f.s - f.length / 2, to: f.s + f.length / 2, ...rule })
    }
  return list
}

/** 1 inside from..to, falling to 0 within `soft` metres on both sides. */
function inside(s, from, to, soft, length) {
  const long = to - from
  const q = around(s - from + soft, length) - soft
  if (q < -soft || q > long + soft) return 0
  return smooth(1 - Math.max(0, -q, q - long) / Math.max(soft, 0.01))
}

const kept = new WeakMap()
export function closing(track, steps) {
  let plans = kept.get(track)
  if (!plans) kept.set(track, (plans = new Map()))
  if (!plans.has(steps)) plans.set(steps, work(track, steps))
  return plans.get(steps)
}

function work(track, steps) {
  const { nodes, length } = track
  const n = nodes.length
  const step = length / n
  const width = Float64Array.from(nodes, q => near(q.width))
  const list = elements(track)

  // The sharpest bend within 1.5 metres of each node, 0 straight .. 1 hairpin.
  const reach = Math.round(1.5 / step)
  const bend = Float64Array.from(nodes, (_, i) => {
    let most = 0
    for (let o = -reach; o <= reach; o++)
      most = Math.max(most, Math.abs(near(nodes[around(i + o, n)].curve ?? 0)))
    return Math.min(1, most / 0.28)
  })

  const last = new Float64Array(n) // half width at the end
  const late = new Float64Array(n) // 0..1: how much a place waits for the others
  for (let i = 0; i < n; i++) {
    const s = i * step
    // A bend needs room to turn in and to come out; straights go first.
    let least = LAST + 0.42 * bend[i]
    let hard = 0.9 * bend[i]
    let open = 0
    for (const e of list) {
      if (e.open) open = Math.max(open, inside(s, e.from - e.before, e.to + e.after, 2, length))
      else {
        const on = inside(s, e.from - e.before, e.to + e.after, 3, length)
        least = Math.max(least, LAST + (e.least - LAST) * on)
        hard = Math.max(hard, on)
      }
    }
    least = Math.max(LEAST, least)
    last[i] = Math.min(width[i], least + (width[i] - Math.min(width[i], least)) * open)
    late[i] = hard
  }

  const half = new Float32Array((steps + 1) * n)
  half.set(width)
  const row = new Float64Array(n)
  let before = width
  for (let k = 1; k <= steps; k++) {
    for (let i = 0; i < n; i++) {
      // Everything has arrived after the last step.
      const at = Math.max(0, k - late[i] * Math.min(1, steps - k))
      row[i] = width[i] - (width[i] - last[i]) * progress(at, steps)
    }
    // Funnels. They only ever leave more room.
    for (let o = 0; o < 2 * n; o++) {
      const i = o % n
      row[i] = Math.max(row[i], row[(i + n - 1) % n] - INTO * step)
    }
    for (let o = 2 * n; o-- > 0;) {
      const i = o % n
      row[i] = Math.max(row[i], row[(i + 1) % n] - OUT * step)
    }
    for (let i = 0; i < n; i++) row[i] = Math.min(row[i], before[i])
    before = Float64Array.from(row, near)
    half.set(before, k * n)
  }

  let shut = 0
  for (let i = 0; i < n; i++) if (width[i] - half[steps * n + i] > 0.35) shut++
  const share = shut / n
  return { steps, nodes: n, step, length, half, share }
}

// Metres per second of a good driver on each ground.
const PACE = [9.4, 9.2, 9, 8, 7.8, 7.8, 7.2, 8.9, 9.1]
/** About how many seconds one lap takes, from the circuit alone. */
export function lapTime(track) {
  let time = 0
  const step = track.length / track.nodes.length
  for (const q of track.nodes) time += step / (PACE[q.surface] ?? 7)
  return time
}

/** About how long a race takes: a road that closes in costs time. Measured with bots. */
export const raceTime = (track, laps) => lapTime(track) * laps * 1.17

/** Laps of a race: one rover leaves with every lap, after one or two for everybody. */
export function lapsFor(track, rovers) {
  const out = Math.max(1, rovers - 1)
  const free = raceTime(track, out + 2) < 175 ? 2 : raceTime(track, out + 1) < 225 ? 1 : 0
  return Math.max(2, out + free)
}

/** Is a circuit good for this rule? Long enough, short enough, and most of it can close. */
export function suits(track, rovers = 6) {
  const laps = lapsFor(track, rovers)
  const time = raceTime(track, laps)
  return time > 145 && time < 240 && closing(track, laps - 1).share > 0.45
}
