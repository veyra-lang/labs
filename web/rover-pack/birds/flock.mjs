// Where birds sit, and when a flock takes off, circles and comes back.
import { KINDS } from '../props.mjs'
import { things } from '../rules.mjs'
import { LANDING } from './shader.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const around = (a, b, length) => {
  const d = Math.abs(a - b) % length
  return Math.min(d, length - d)
}
/** Tops of the walls and rails beside the road: [how far out, how high]. */
const SEATS = { planter: [0.12, 0.335], dock: [0.19, 0.348], rail: [0.131, 0.919] }

/** Finds places for the flocks of a circuit. `snow(s, d)` is how deep the snow lies there. */
export function gather(n, kind, roll, snow = () => 0) {
  const { track, quality } = n
  const flocks = []
  const sitting = []
  if (track.theme === 'tunnel') return { flocks, sitting }
  const busy = s =>
    n.covered(s) ||
    // The start, with room behind the line for a grid of 30 rovers.
    s < 9 ||
    s > track.length - 26 ||
    flocks.some(f => around(f.s, s, track.length) < 14) ||
    (track.features ?? []).some(f => around(f.s, s, track.length) < f.length / 2 + 3) ||
    // Jumps, steps, holes with water: only a road that splits is level.
    [...(track.shapes ?? []).filter(l => l.type !== 'split'), ...(track.pools ?? [])].some(
      l => around(l.s + l.length / 2, s, track.length) < l.length / 2 + 2.5,
    )
  const yard = things(track).map(p => [p.s, p.d, Math.max(...KINDS[p.kind].foot) * p.scale + 0.2])
  /** Does nothing stand here that a bird would be inside of? */
  const empty = (s, d, p) =>
    yard.every(
      ([a, b, r]) => Math.hypot(around(a, s, track.length), b - d) > r + kind.walk.reach,
    ) &&
    (track.solids ?? []).every(b => {
      const [x, z] = [p.x - b.x, p.z - b.z]
      const [c, e] = [Math.cos(b.yaw), Math.sin(b.yaw)]
      const r = kind.walk.reach + 0.3
      return Math.abs(x * c + z * e) > b.hx + r || Math.abs(z * c - x * e) > b.hz + r
    })
  /** How the ground rises to x and z. */
  const slope = (s, d) => {
    const [a, b] = [track.sample(s - 0.4, d), track.sample(s + 0.4, d)]
    const [e, f] = [track.sample(s, d - 0.3), track.sample(s, d + 0.3)]
    const [ax, az, ay] = [b.x - a.x, b.z - a.z, b.y - a.y]
    const [bx, bz, by] = [f.x - e.x, f.z - e.z, f.y - e.y]
    const det = ax * bz - az * bx
    if (Math.abs(det) < 1e-4) return [0, 0]
    const lay = [(ay * bz - by * az) / det, (ax * by - bx * ay) / det]
    return lay.map(v => clamp(v, -0.5, 0.5))
  }
  const many = quality ? 4 : 3
  for (let q = 0; q < many; q++) {
    let s = ((q + 0.35 + roll() * 0.5) / many) * track.length
    for (let k = 0; k < 20 && busy(s); k++) s = (s + 4) % track.length
    if (busy(s)) continue
    const { width } = track.sample(s)
    const free = Math.max(0.2, width - kind.walk.reach - 0.12)
    const mid = (roll() - 0.5) * width
    const size = Math.round((kind.size + Math.floor(roll() * 3) - 1) * (quality ? 1 : 0.7))
    const flock = flocks.length
    const own = []
    const add = (p, lay, seat) =>
      own.push({ p, lay, seat, flock, slot: own.length, size: 0.93 + roll() * 0.14, seed: roll() })
    // They stand in twos and threes, but never inside each other.
    const near = p => own.some(o => Math.hypot(o.p.x - p.x, o.p.z - p.z) < kind.apart)
    let group = [s, mid]
    for (let tries = 0; own.length < size && tries < 160; tries++) {
      const loose = 1.15 + kind.apart
      if (tries % 7 === 0)
        group = [s + (roll() - 0.5) * 2.6, clamp(mid + (roll() - 0.5) * 2.6, -free, free)]
      const a = roll() * 6.283
      const far = Math.sqrt(roll()) * loose
      const here = group[0] + Math.sin(a) * far
      const d = clamp(group[1] + Math.cos(a) * far, -free, free)
      const p = track.sample(here, d)
      if (near(p) || !empty(here, d, p)) continue
      p.y += snow(here, d) * 0.8
      add(p, slope(here, d), 0)
    }
    if (!own.length) continue
    const on = own.length
    // Some of them watch from the wall beside the road.
    for (let k = 0; k < (quality ? 5 : 2) && n.edge; k++) {
      const here = (s + (roll() - 0.5) * 7 + track.length) % track.length
      const side = roll() < 0.5 ? 1 : -1
      const seat = SEATS[n.verge(here, side)]
      if (!seat || n.covered(here) || Math.abs(track.sample(here).curve ?? 0) > 0.055) continue
      const p = n.edge(here, side, ...seat)
      const d = side * (track.sample(here).width + seat[0])
      if (!near(p) && empty(here, d, p)) add(p, [0, 0], 1)
    }
    sitting.push(...own)
    const mean = key => own.slice(0, on).reduce((sum, o) => sum + o.p[key], 0) / on
    flocks.push({
      x: mean('x'),
      y: mean('y'),
      z: mean('z'),
      s,
      high: 6.5 + roll() * 2.5,
      away: q % 2 ? 26 : 5,
      gone: 0,
      land: 0,
      stop: 0,
    })
  }
  return { flocks, sitting }
}

/**
 * The decisions of the flocks. They live in two lists of numbers for the shader:
 * `flight` = [gone, x, z, land] and `heed` = [x, z, level, stop].
 */
export function watch(flocks, flight, heed) {
  return (cars, time) => {
    for (let k = 0; k < flocks.length; k++) {
      const flock = flocks[k]
      const at = k * 4
      let far = 1e9
      let who = null
      for (let i = 0; i < cars.length; i++) {
        const d = Math.hypot(cars[i].x - flock.x, cars[i].z - flock.z)
        if (d < far) [far, who] = [d, cars[i]]
      }
      const speed = who ? Math.abs(who.speed) : 0
      heed[at] = who ? who.x : 0
      heed[at + 1] = who ? who.z : 0
      heed[at + 2] = clamp((speed - 0.3) / 1.2)

      // A film that runs backwards takes back what happens later.
      if (flock.gone && time < flock.gone) flock.gone = flock.land = flock.stop = 0
      if (flock.land && time < flock.land) flock.land = flock.stop = 0
      if (flock.stop && time < flock.stop) flock.stop = 0

      const down = !flock.gone || (flock.land && !flock.stop && time - flock.land > LANDING)
      if (down) {
        // Late enough to be seen, but each bird needs 0.6 s to get above a fast rover.
        if (speed > 0.8 && far < Math.min(16, Math.max(4 + 0.5 * speed, 0.95 * speed))) {
          flock.gone = Math.max(1e-3, time)
          flock.land = flock.stop = 0
          flight[at + 1] = who.x
          flight[at + 2] = who.z
        }
      } else if (flock.land && !flock.stop) {
        if (far < 15 && speed > 0.8) flock.stop = time
      } else if (far > 32 && time - flock.gone > 13 && time - flock.stop > 5) {
        // Nobody is near: they come back.
        flock.land = time
        flock.stop = 0
      }
      flight[at] = flock.gone
      flight[at + 3] = flock.land
      heed[at + 3] = flock.stop
    }
  }
}

/** The middle of a circuit and how wide it is. */
export function middle(track) {
  const [low, high] = [
    [1e9, 1e9, 1e9],
    [-1e9, -1e9, -1e9],
  ]
  for (let s = 0; s < track.length; s += 6) {
    const p = track.sample(s)
    for (const [k, v] of [p.x, p.y, p.z].entries()) {
      low[k] = Math.min(low[k], v)
      high[k] = Math.max(high[k], v)
    }
  }
  const [x, , z] = [0, 1, 2].map(k => (low[k] + high[k]) / 2)
  return { x, y: high[1], z, wide: Math.max(high[0] - low[0], high[2] - low[2]) / 2 }
}
