// What is wrong with a plan, in plain English, with the place where it is wrong.
//
//   check(plan)          -> [] or [{ s, what, text, stop }]
//   check(plan, track)   the same when the circuit is built already
//
// `stop: true` means that the circuit cannot be driven like this. The rest is advice.
import { build } from './build.mjs'
import { issue } from './limits.mjs'
import { FIRST_GP } from './catalog.mjs'
import { known, plan as original } from './plans.mjs'
import { KINDS } from './kinds.mjs'
import { SLOPE, STEP } from '../sim/climb.mjs'
import { around, far } from './math.mjs'

const end = (v, w) => (typeof v === 'function' ? v(w) : v)

export const LIMITS = {
  length: [50, 520],
  radius: 3,
  slope: 0.45,
  slippery: 0.25,
  apart: 1.5, // metres between two roads on one level
  above: 1.7, // metres between two roads over each other
  items: 40,
}

export function check(plan, track) {
  const list = []
  const say = (s, what, text, stop = false) =>
    list.push({ s: Math.round(s * 10) / 10, what, text, stop })
  if (!track) {
    const problem = issue(plan)
    if (problem)
      return [
        {
          s: 0,
          what: problem,
          text:
            problem === 'line'
              ? 'Draw a closed line first.'
              : 'Check the circuit ' + problem + ' and try again.',
          stop: true,
        },
      ]
  }
  if (!(plan.path?.length >= 3 || plan.line?.length >= 16))
    return [{ s: 0, what: 'line', text: 'Draw a closed line first.', stop: true }]
  if ((plan.items?.length ?? 0) > LIMITS.items)
    say(0, 'items', `At most ${LIMITS.items} elements fit on a circuit.`, true)
  for (const a of plan.items ?? [])
    if (!KINDS[a.type])
      return [{ s: a.s, what: 'items', text: `Unknown element "${a.type}".`, stop: true }]
  if (!track)
    try {
      track = build(plan)
    } catch (e) {
      return [{ s: 0, what: 'plan', text: 'The circuit cannot be built: ' + e.message, stop: true }]
    }
  const { nodes, length, step, items } = track
  const n = nodes.length
  if (length < LIMITS.length[0]) say(0, 'length', `Too short: ${length.toFixed(0)} m.`, true)
  // Only the actual shipped plans use the endurance window. A copied plan
  // with the same ID from the editor still gets the untrusted-length limit.
  const grand = plan.id >= FIRST_GP && known(plan.id) && original(plan.id) === plan
  if (length > (grand ? 1350 : LIMITS.length[1]))
    say(0, 'length', `Too long: ${length.toFixed(0)} m.`, true)
  if (n > 1536) say(0, 'length', 'Too long for the simulation.', true)

  // One message for a stretch, at its worst place.
  const stretch = (what, test, text, stop) => {
    let worst = 0
    let place = 0
    let quiet = 99
    const tell = () => worst > 0 && say(place, what, text(worst, place), stop)
    for (let k = 0; k < n; k++) {
      const v = test(nodes[k], k)
      if (v > 0) {
        if (v > worst) {
          worst = v
          place = nodes[k].s
        }
        quiet = 0
      } else if ((quiet += step) > 3 && worst) {
        tell()
        worst = 0
      }
    }
    tell()
  }
  stretch(
    'corner',
    a => Math.abs(a.curve) * LIMITS.radius - 1.08,
    v => `This bend is too tight: ${(LIMITS.radius / (v + 1.08)).toFixed(1)} m. The limit is 3 m.`,
    true,
  )
  stretch(
    'slope',
    (a, k) => {
      const rise = Math.abs(nodes[(k + 1) % n].floor - nodes[(k + n - 1) % n].floor) / (2 * step)
      return rise - (a.surf === 6 || a.surf === 4 ? LIMITS.slippery : LIMITS.slope) - 0.01
    },
    () => 'This hill is too steep for its ground.',
    true,
  )
  // With a run-up a rover gets up more than from standing.
  stretch(
    'stand',
    (a, k) => {
      const rise = (nodes[(k + 2) % n].floor - nodes[(k + n - 2) % n].floor) / (4 * step)
      return rise - (SLOPE.wet[a.surface] ?? 0.32)
    },
    () => 'A rover that stops on this hill in the rain does not get up it any more.',
  )
  near(nodes, step, say)

  const nodeAt = s => nodes[Math.floor(around(s, length) / step) % n]
  const bent = (from, to) => {
    let most = 0
    for (let s = from; s < to; s += 0.5) most = Math.max(most, Math.abs(nodeAt(s).curve))
    return most
  }
  for (const a of items) {
    const { label, needs } = KINDS[a.type]
    if (needs.straight) {
      if (bent(a.s, a.s + a.length) > 0.07)
        say(a.s, a.type, `${label}: put it on a straight piece of road.`)
      else if (needs.runup && bent(a.s - needs.runup, a.s) > 0.12)
        say(a.s, a.type, `${label}: it needs ${needs.runup} m of straight road before it.`)
    }
    if (a.type === 'steps') {
      const rise = Math.abs(nodeAt(a.s + a.length).floor - nodeAt(a.s).floor) / a.count
      if (rise > 0.2) say(a.s, a.type, `${label}: ${rise.toFixed(2)} m a step is too high.`, true)
      else if (rise > STEP + 0.005)
        say(
          a.s,
          a.type,
          `${label}: small wheels climb ${STEP} m a step, this is ${rise.toFixed(2)}.`,
        )
    }
    // Onto a bridge one has to come straight.
    if ((a.type === 'ford' && a.bridge && a.bridge < 2.4) || a.type === 'narrow') {
      if (bent(a.s - 4, a.s + 2) > 0.07)
        say(a.s, a.type, `${label}: it needs 4 m of straight road before it.`)
    }
    if (needs.width && nodeAt(a.s + a.length / 2).width < needs.width)
      say(a.s, a.type, `${label}: the road is too narrow here.`)
    const over = around(a.s + a.length, length)
    if (around(a.s + 5, length) < 8 || over < a.length || around(over + 5, length) < 5)
      if (a.type !== 'wind' && a.type !== 'tunnel')
        say(a.s, a.type, `${label}: too close to the start line.`)
  }
  // Two things that fight for the same road.
  const LOUD = new Set(
    'kicker gap table rhythm steps ford narrow deck split blocks pillar gate tram swing slider drawbridge waves tide'.split(
      ' ',
    ),
  )
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const [a, b] = [items[i], items[j]]
      if (!LOUD.has(a.type) || !LOUD.has(b.type)) continue
      const gap = around(b.s - a.s, length)
      if (gap < a.length - 0.05 || around(a.s - b.s, length) < b.length - 0.05)
        say(
          gap < a.length ? b.s : a.s,
          b.type,
          `${KINDS[a.type].label} and ${KINDS[b.type].label} lie on each other.`,
        )
    }
  // Is there a way through?
  let shut = -99
  for (let s = 0; s < length; s += 0.5) {
    const w = nodeAt(s).width
    const closed = track.shapes.flatMap(l => {
      const q = around(s - l.s, length)
      return q > l.length
        ? []
        : (l.bars ?? [])
            .filter(b => q >= b.from && q <= b.to && b.cost === undefined && !b.bridge && !b.deck)
            .filter(b => b.belt === undefined && b.water === undefined)
            .map(b =>
              b.wall === undefined
                ? [end(b.a, w), end(b.b, w)]
                : b.wall > 0
                  ? [w - b.reach, 99]
                  : [-99, b.reach - w],
            )
    })
    if (!closed.length) continue
    closed.sort((a, b) => a[0] - b[0])
    let from = -w
    let free = 0
    for (const [a, b] of closed) {
      free = Math.max(free, a - from)
      from = Math.max(from, b)
    }
    free = Math.max(free, w - from)
    if (free < 0.85 && s - shut > 4) {
      say(s, 'way', 'There is no way through: a rover needs 0.9 m.', true)
      shut = s
    }
  }
  return list.sort((a, b) => b.stop - a.stop || a.s - b.s)
}

/** Roads that touch: on one level, or over each other without room for a rover. */
function near(nodes, step, say) {
  const n = nodes.length
  const cell = 5
  const map = new Map()
  const key = (x, z) => Math.floor(x / cell) * 65536 + Math.floor(z / cell)
  const each = Math.max(1, Math.round(0.6 / step))
  for (let k = 0; k < n; k += each) {
    const at = key(nodes[k].x, nodes[k].z)
    if (!map.has(at)) map.set(at, [])
    map.get(at).push(k)
  }
  let told = -99
  for (let k = 0; k < n; k += each) {
    const a = nodes[k]
    if (a.s - told < 6) continue
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (const m of map.get(key(a.x, a.z) + i * 65536 + j) ?? []) {
          const apart = Math.min(around(k - m, n), around(m - k, n)) * step
          const b = nodes[m]
          if (apart < 3.4 * (a.width + b.width) || m < k || a.s - told < 6) continue
          const gap = far(a.x - b.x, a.z - b.z) - a.width - b.width
          const drop = Math.abs(a.floor - b.floor)
          if (gap > LIMITS.apart - 0.05 || (drop > LIMITS.above - 0.02 && gap > -99)) continue
          // Beside each other a wall of earth is enough, over each other a rover must fit.
          if (gap > 0.7 && drop > 0.9) continue
          told = a.s
          say(
            a.s,
            'near',
            gap < 0
              ? `The road crosses itself at ${b.s.toFixed(0)} m. Lift one of them by 1.7 m.`
              : `The road comes too close to itself at ${b.s.toFixed(0)} m.`,
            true,
          )
        }
  }
}
