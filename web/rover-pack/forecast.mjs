// The weather of a race: what comes when, what it leaves on the road, and how
// tires hold there. No browser code: the page, the server, bots, replays and
// tests all read this file and get the same numbers.
//
// Everything follows from the circuit, the seed of the race and the race clock
// (tick / 120). Nothing is remembered between ticks, so a snapshot of a race
// does not need the weather. The file uses only + - * /, square roots, whole
// numbers and tables, because sin, cos and exp differ between browsers in the
// last digit. The map of the road is rounded to bytes for the same reason.
import { EVENTS, showLength } from './course/events.mjs'
import { dice } from './race.mjs'

const HZ = 120
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const mix = (a, b, k) => a + (b - a) * k
const ease = k => {
  k = clamp(k)
  return k * k * (3 - 2 * k)
}

// ---- what can come ----
export const KINDS = {
  clear: 'Clear',
  cloud: 'Cloudy',
  wind: 'Windy',
  rain: 'Rain',
  storm: 'Thunderstorm',
  fog: 'Fog',
  dust: 'Dust storm',
  snow: 'Snowfall',
  blizzard: 'Blizzard',
}
const STORMS = new Set(['storm', 'dust', 'blizzard'])

// How often each kind comes to an island, when something comes at all, and
// which storm it knows. The sixth is the winter fair.
const CLIMATE = [
  { rain: 6, fog: 1.5, wind: 1.5, storm: 'storm' },
  { wind: 5, rain: 1, fog: 0.5, storm: 'dust' },
  { rain: 5, fog: 4, storm: 'storm' },
  { snow: 7, fog: 1.5, wind: 1, storm: 'blizzard' },
  { rain: 5, fog: 2.5, wind: 1, storm: 'storm' },
  { snow: 8, fog: 1, storm: 'blizzard' },
  { rain: 5, wind: 2, fog: 0.5, storm: 'storm' },
  { fog: 4, wind: 4, rain: 2, storm: 'storm' },
]
// Circuits where it always drizzles in time attack: the ones with rain in the
// original game.
const DRIZZLE = new Set([4, 21, 26, 29, 42, 45])

/** Seconds that a race takes, in whole numbers. */
export const lengthOf = (track, laps) => Math.max(20, Math.round((track.length * laps) / 6.4))

function choose(roll, table) {
  const list = Object.entries(table).filter(([, w]) => typeof w === 'number')
  let at = roll() * list.reduce((sum, [, w]) => sum + w, 0)
  for (const [kind, w] of list) if ((at -= w) < 0) return kind
  return list[0][0]
}

const ALWAYS = 1e6
/**
 * What comes to a race, as fronts: { kind, from, to, rise, fall, power }.
 * About half of the races stay dry. Most of the others change once. One race
 * in twenty-five gets a storm.
 */
function fronts(track, { seed, laps, mode, kind, sky }) {
  const roll = dice(Math.imul((track.id + 1) * 7919, 40503) ^ Math.imul(seed | 0, 2654435761))
  roll()
  const climate = CLIMATE[track.region] ?? CLIMATE[0]
  const T = lengthOf(track, laps)
  const front = (kind, from, to, more = {}) => ({
    kind,
    from,
    to,
    rise: 6,
    fall: 7,
    power: 0.62 + 0.3 * roll(),
    ...more,
  })
  // A race under a special sky has the weather of that sky from start to end.
  if (sky === 'storm')
    return [front('storm', -ALWAYS, ALWAYS, { power: 0.85, constant: mode === 'trial' })]
  if (sky === 'mist') return [front('fog', -ALWAYS, ALWAYS, { power: 0.8 })]
  if (mode === 'trial') {
    // Every lap of a time attack finds the same road, so times compare.
    const own = dice(track.id * 613 + 5)
    own()
    if (DRIZZLE.has(track.id))
      return [front('rain', -ALWAYS, ALWAYS, { power: 0.42, constant: true })]
    const what = own()
    if (track.region === 3 || track.region === 5)
      return [front('snow', -ALWAYS, ALWAYS, { power: 0.3, constant: true })]
    if (track.region === 2 && what < 0.5) return [front('fog', -ALWAYS, ALWAYS, { power: 0.3 })]
    return what < 0.4 ? [front('cloud', T * 0.2, ALWAYS, { rise: 25, power: 0.5 })] : []
  }
  // A fixed order: the shape of the race first, then the kind, then the times.
  const shape = roll()
  const a = roll()
  const b = roll()
  if (kind === 'clear') return []
  const what = kind ?? choose(roll, climate)
  if (kind ? STORMS.has(kind) : shape > 0.96)
    return [
      front(kind ?? climate.storm, T * (0.14 + 0.16 * a), T * (0.86 + 0.5 * b), {
        rise: 8,
        fall: 9,
        power: 1,
      }),
    ]
  if (!kind && shape < 0.46)
    return a < 0.3 ? [front('cloud', T * b * 0.6, ALWAYS, { rise: 14, power: 0.6 })] : []
  if (shape < 0.54) return [front(what, -ALWAYS, ALWAYS)]
  if (shape < 0.76) return [front(what, T * (0.2 + 0.28 * a), ALWAYS)]
  if (shape < 0.9) return [front(what, -ALWAYS, T * (0.12 + 0.24 * a))]
  return [front(what, T * (0.12 + 0.16 * a), T * (0.5 + 0.14 * b))]
}

/** How strong a front is at a moment, from 0 to its power. */
const strength = (f, t, lead = 0, tail = 0) =>
  f.power *
  ease((t - f.from + lead) / (f.rise + lead * 0.4)) *
  (1 - ease((t - f.to - tail) / f.fall))

// ---- the map of a road ----
export const ACROSS = 32
const maps = new WeakMap()

/** Smooth noise over the road in metres, closed around the circuit. */
function noise(seed, length, size) {
  const n = Math.max(4, Math.round(length / size))
  const roll = dice(seed)
  const W = 24
  const at = Float64Array.from({ length: n * W }, roll)
  return (s, d) => {
    const x = (s / length) * n
    const y = d / size + W / 2
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = ease(x - i)
    const v = ease(y - j)
    const g = (p, q) => at[(((p % n) + n) % n) * W + clamp(q, 0, W - 1)]
    return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v)
  }
}

/** Turn values into their rank from 0 to 255: a third of the road is below 85. */
function ranked(values) {
  const order = Array.from(values, (_, k) => k).sort((a, b) => values[a] - values[b] || a - b)
  const out = new Uint8Array(values.length)
  order.forEach((k, place) => (out[k] = Math.floor((place * 256) / values.length)))
  return out
}

/** The line that fast drivers take: the road pulled tight like a string. */
export function racingLine(track) {
  const N = track.nodes.length
  const every = 3
  const n = Math.floor(N / every)
  const at = Array.from({ length: n }, (_, k) => {
    const q = track.nodes[k * every]
    const p = track.sample(q.s, 1)
    const c = track.sample(q.s, 0)
    return { x: c.x, z: c.z, nx: p.x - c.x, nz: p.z - c.z, room: Math.max(0.1, q.width - 0.75) }
  })
  const o = new Float64Array(n)
  for (const reach of [16, 8, 4, 2, 1])
    for (let turn = 0; turn < 40; turn++)
      for (let k = 0; k < n; k++) {
        const p = at[k]
        const i = (k - reach + n) % n
        const j = (k + reach) % n
        const a = at[i]
        const b = at[j]
        const x = (a.x + a.nx * o[i] + b.x + b.nx * o[j]) / 2 - p.x
        const z = (a.z + a.nz * o[i] + b.z + b.nz * o[j]) / 2 - p.z
        o[k] = clamp(mix(o[k], x * p.nx + z * p.nz, 0.7), -p.room, p.room)
      }
  return Float64Array.from({ length: N }, (_, i) => {
    const x = i / every
    const k = Math.floor(x)
    return mix(o[k % n], o[(k + 1) % n], x - k)
  })
}

/**
 * What the road does with water, snow and sand: four bytes for each of 32
 * points across and every node along. The shader of the road reads the same
 * bytes as a picture, so a dark patch on the screen is a wet patch for a tire.
 *   0 low    how low the place lies: water stands where this is high
 *   1 slow   which patches get wet last
 *   2 line   how close the racing line is
 *   3 sky    255 under the open sky, 0 under a roof
 */
export function roadMap(track) {
  if (maps.has(track)) return maps.get(track)
  const N = track.nodes.length
  const A = ACROSS
  const total = N * A
  const line = racingLine(track)
  const y = new Float64Array(total)
  const roofs = (track.features ?? []).filter(f => f.type === 'tunnel')
  for (let i = 0; i < N; i++) {
    const q = track.nodes[i]
    for (let k = 0; k < A; k++)
      y[i * A + k] = track.sample(q.s, ((k * 2) / (A - 1) - 1) * q.width).y
  }
  // The height without bumps, and the height of the surroundings.
  const blur = (from, along, across) => {
    const half = new Float64Array(total)
    const out = new Float64Array(total)
    for (let k = 0; k < A; k++) {
      let sum = 0
      for (let i = -along; i <= along; i++) sum += from[((i + N) % N) * A + k]
      for (let i = 0; i < N; i++) {
        half[i * A + k] = sum / (along * 2 + 1)
        sum += from[((i + along + 1) % N) * A + k] - from[((i - along + N) % N) * A + k]
      }
    }
    for (let i = 0; i < N; i++)
      for (let k = 0; k < A; k++) {
        let sum = 0
        let n = 0
        for (let q = Math.max(0, k - across); q <= Math.min(A - 1, k + across); q++, n++)
          sum += half[i * A + q]
        out[i * A + k] = sum / n
      }
    return out
  }
  const smooth = blur(y, 2, 1)
  const wide = blur(y, Math.min(N >> 3, 11), 7)
  const wider = blur(y, Math.min(N >> 2, 32), A)
  const big = noise(track.id * 31 + 3, track.length, 1.9)
  const small = noise(track.id * 31 + 4, track.length, 0.62)
  const reach = Math.max(1, Math.round(1.2 / track.step))
  const low = new Float64Array(total)
  const slow = new Float64Array(total)
  const data = new Uint8Array(total * 4)
  for (let i = 0; i < N; i++) {
    const q = track.nodes[i]
    let sky = 1
    for (const f of roofs) {
      let away = q.s - f.s
      away -= Math.round(away / track.length) * track.length
      sky = Math.min(sky, clamp((Math.abs(away) - f.length / 2 + 0.4) / 1.6))
    }
    // Water runs off a climb and snow slides down: half of it stays, and with it the grip.
    const middle = A >> 1
    const rise = smooth[((i + reach) % N) * A + middle] - smooth[((i - reach + N) % N) * A + middle]
    const steep = Math.abs(rise) / (2 * reach * track.step)
    sky *= 1 - 0.48 * ease((steep - 0.06) / 0.12)
    for (let k = 0; k < A; k++) {
      const c = i * A + k
      const d = ((k * 2) / (A - 1) - 1) * q.width
      const hollow = wide[c] - smooth[c] + (wider[c] - smooth[c]) * 0.35
      const lumps = big(q.s, d) * 0.65 + small(q.s, d) * 0.35
      // A tenth of a millimetre, so that every browser sorts alike.
      low[c] = Math.round((hollow + (lumps - 0.5) * 0.05) * 1e4)
      slow[c] = Math.round((lumps * 0.75 + small(q.s + 7.3, d) * 0.25) * 1e4)
      data[c * 4 + 2] = Math.round(255 * (1 - ease((Math.abs(d - line[i]) - 0.3) / 0.75)))
      data[c * 4 + 3] = Math.round(255 * sky)
    }
  }
  const lowRank = ranked(low)
  const slowRank = ranked(slow)
  for (let c = 0; c < total; c++) {
    data[c * 4] = lowRank[c]
    data[c * 4 + 1] = slowRank[c]
  }
  const map = { across: A, nodes: N, data, line }
  maps.set(track, map)
  return map
}

// ---- tires ----
// The grip of the four original tires on: asphalt, brick, timber, sand, mud,
// snow, ice, wet pavement, stone. A new tire brings its own nine numbers.
export const ROWS = [
  [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89],
  [0.91, 0.86, 0.81, 0.78, 0.87, 0.65, 0.34, 0.68, 0.94],
  [0.87, 0.83, 0.77, 0.51, 0.58, 0.92, 0.78, 0.64, 0.81],
  [0.85, 0.79, 0.71, 0.91, 0.94, 0.86, 0.47, 0.62, 0.89],
]
const rowOf = tire =>
  typeof tire === 'number' ? (ROWS[tire] ?? ROWS[0]) : (tire?.grip ?? tire ?? ROWS[0])
// Water makes wood and brick a little more slippery than asphalt.
const SLIP = [0.72, 0.76, 0.84, 0, 0, 0, 0, 0, 0.74]

/**
 * How well a tire holds on a kind of road, and how much the road brakes it.
 * `row` holds the nine grips of the tire. How it copes with water is already in
 * them: the grip on wet pavement against the grip on asphalt. So a rain tire
 * loses almost nothing in the rain and a slick loses more than half.
 * road: { wet, pool, snow, sand }, all from 0 to 1. Writes { grip, drag }, where
 * drag is a factor and `more` is added to it.
 */
export function feel(surface, row, road, out = {}) {
  const { wet, pool, snow, sand } = road
  // The fine cuts that hold snow close in water, so a winter tire is no rain tire.
  const cuts = clamp((row[5] / row[0] - 0.6) / 0.3)
  const water = clamp(row[7] / row[0] - 0.05 * cuts, 0.3, 1)
  // What the water takes from this tire. Bare rubber loses more than its share.
  const slip = (1 - water) * (0.55 + 1.4 * (1 - water))
  let grip = row[surface]
  let drag = 1
  let more = 0
  if (surface === 3) {
    // Wet sand is firm.
    grip *= 1 + 0.12 * wet
    drag -= 0.35 * wet
  } else if (surface === 4) {
    // Mud is hard to climb already: no rover may get stuck because it rains.
    grip *= 1 - 0.04 * wet
    drag += 0.05 * wet
  } else if (surface === 5) {
    grip *= (1 - 0.1 * wet) * (1 - 0.06 * snow)
    drag += 0.25 * snow + 0.15 * wet
  } else if (surface === 6) {
    grip *= 1 - 0.16 * wet
    grip += (row[5] - grip) * 0.75 * snow
    more += 0.03 * snow
  } else {
    if (surface === 7) grip *= 1 - 0.05 * wet
    else grip *= 1 - (0.03 + slip * SLIP[surface]) * wet
    // Standing water lifts a tire that cannot push it away, and brakes every tire.
    grip *= 1 - (0.06 + 0.36 * slip) * pool
    more += 0.075 * pool
    grip += (row[5] - grip) * 0.72 * snow
    more += 0.045 * snow
    grip += (row[3] - grip) * 0.7 * sand
    more += 0.06 * sand
  }
  out.grip = grip
  out.drag = drag
  out.more = more
  return out
}

// ---- the weather of one race ----
const STEP = 0.25 // seconds between two entries of a table
const BEFORE = 40 // seconds before the start that already count
const LEVELS = 6 // film, pool, lane, snow, sand, fallen

/**
 * The weather of a race.
 *   seed  the seed of the race, a whole number
 *   mode  'trial' for time attack, anything else for a race
 *   kind  a kind from KINDS, to force it (tests, pictures, the editor)
 *   sky   the special light of the race: 'storm' and 'mist' bring their weather
 */
export function weatherOf(
  track,
  { seed = 1, laps = track.laps ?? 1, mode = 'race', kind, sky } = {},
) {
  // Laps against the clock compare only in the same wind.
  if (mode === 'trial') seed = 0
  const event = !kind && mode !== 'build' && sky !== 'storm' && sky !== 'mist' && EVENTS[track.id]
  const changes =
    event &&
    event.steps.map(([percent, kind, power]) => ({
      t: Math.round((showLength(track.length) * percent) / 100),
      kind,
      power,
    }))
  // A front fades into the next. Every replay and every racer sees the
  // same changes, even if the race has fewer laps or cars. Never present a
  // player-edited road as one of these official events.
  const list = changes
    ? changes.flatMap(({ t, kind, power }, i) => {
        if (kind === 'clear') return []
        const to = changes[i + 1]?.t ?? ALWAYS
        const rise = Math.min(5, (to - t) / 2)
        const fall = Math.min(5, ((changes[i + 2]?.t ?? ALWAYS) - to) / 2)
        return [{ kind, from: t || -ALWAYS, to, rise, fall, power }]
      })
    : fronts(track, { seed, laps, mode, kind, sky })
  const duration = lengthOf(track, laps)
  const roll = dice(Math.imul(track.id + 77, 48271) ^ Math.imul(seed | 0, 69621))
  roll()
  // A direction without sin and cos.
  const u = roll()
  const flip = roll() < 0.5 ? -1 : 1
  const side = roll() < 0.5 ? -1 : 1
  const way = [(flip * (1 - u * u)) / (1 + u * u), (side * 2 * u) / (1 + u * u)]
  const breeze = 1.2 + 2.2 * roll()
  const gusts = Float64Array.from({ length: 256 }, roll)
  const wave = (t, size) => {
    const x = t / size + 1000
    const i = Math.floor(x)
    return mix(gusts[i & 255], gusts[(i + 1) & 255], ease(x - i))
  }
  const WET = ['rain', 'storm']
  const WHITE = ['snow', 'blizzard']
  // The fronts of each kind are sorted out once: the strongest one counts.
  const only = kinds => list.filter(f => kinds.includes(f.kind))
  const some = {
    wet: only(WET),
    white: only(WHITE),
    dust: only(['dust']),
    fog: only(['fog']),
    wind: only(['wind']),
    cloud: only(['cloud']),
    wild: only(['dust', 'blizzard']),
  }
  const stormy = list.some(f => f.kind === 'storm')
  const sum = (from, t, lead, tail) => {
    let most = 0
    for (let k = 0; k < from.length; k++) most = Math.max(most, strength(from[k], t, lead, tail))
    return most
  }
  const rainAt = t => sum(some.wet, t)
  const snowAt = t => sum(some.white, t)
  const dustAt = t => sum(some.dust, t)

  // The road, a quarter of a second at a time.
  const from = -BEFORE
  const n = Math.ceil((duration * 3 + 60 + BEFORE) / STEP) + 1
  const table = new Float64Array(n * LEVELS)
  const now = new Float64Array(LEVELS)
  if (list[0]?.constant) {
    const wet = list[0].kind === 'rain' ? 1 : list[0].kind === 'storm' ? 1.25 : 0
    now[0] = 0.72 * wet
    now[1] = 0.35 * wet
    for (let k = 0; k < n; k++) table.set(now, k * LEVELS)
  } else {
    for (let k = 0; k < n; k++) {
      table.set(now, k * LEVELS)
      const t = from + k * STEP
      const rain = rainAt(t)
      const snow = snowAt(t)
      const dust = dustAt(t)
      const calm = 1 - clamp(rain * 2.2)
      now[0] = clamp(now[0] + STEP * (rain * 0.24 * (1.12 - now[0]) - 0.03 * calm))
      now[1] = clamp(now[1] + STEP * (rain * now[0] * 0.15 * (1.05 - now[1]) - 0.017 * calm))
      now[2] = clamp(now[2] + STEP * (now[0] > 0 ? 0.085 * calm - rain * 0.3 : -0.1))
      now[3] = clamp(now[3] + STEP * (snow * 0.085 * (1.05 - now[3]) - 0.05 * rain))
      now[4] = clamp(now[4] + STEP * (dust * 0.075 * (1.05 - now[4]) - 0.012 * (1 - dust)))
      now[5] += STEP * snow
    }
  }
  /** One level of the road at a moment. */
  function level(which, t) {
    const x = clamp((t - from) / STEP, 0, n - 1.001)
    const k = Math.floor(x)
    const at = k * LEVELS + which
    return mix(table[at], table[at + LEVELS], x - k)
  }

  // The map takes a tenth of a second. A menu that shows a forecast needs none.
  let map = null
  const theMap = () => (map ??= roadMap(track))
  const cell = new Float64Array(4)
  /** The four bytes of the map at a place, from 0 to 1. */
  function look(s, d, width) {
    const { data } = map ?? theMap()
    const x = (s / track.length - Math.floor(s / track.length)) * map.nodes
    const i = Math.min(map.nodes - 1, Math.floor(x))
    const j = i + 1 === map.nodes ? 0 : i + 1
    const w = width ?? track.nodes[i].width
    const y = clamp((d / w + 1) * 0.5 * (ACROSS - 1), 0, ACROSS - 1.001)
    const k = Math.floor(y)
    const u = x - i
    const v = y - k
    for (let c = 0; c < 4; c++) {
      const p = (i * ACROSS + k) * 4 + c
      const q = (j * ACROSS + k) * 4 + c
      cell[c] =
        ((data[p] * (1 - v) + data[p + 4] * v) * (1 - u) +
          (data[q] * (1 - v) + data[q + 4] * v) * u) /
        255
    }
    return cell
  }

  const levels = new Float64Array(LEVELS)
  let levelsAt = NaN
  /** All levels of a moment: film, pool, lane, snow, sand, fallen. */
  function levelsOf(t) {
    if (t !== levelsAt) {
      for (let k = 0; k < LEVELS; k++) levels[k] = level(k, t)
      levelsAt = t
    }
    return levels
  }

  /**
   * What lies on the road at a place: { wet, pool, snow, sand } from 0 to 1.
   * The same five lines stand in the shader of the road (wetroad.mjs).
   */
  function road(s, d, t, out = {}) {
    const now = levelsOf(t)
    const film = now[0]
    const snow = now[3]
    const sand = now[4]
    if (!film && !snow && !sand) {
      out.wet = out.pool = out.snow = out.sand = 0
      return out
    }
    const here = look(s, d)
    const low = here[0]
    const slow = here[1]
    const line = here[2]
    const sky = here[3]
    const lane = now[2]
    const patch = 0.6 * slow + 0.4 * (1 - low)
    out.wet = clamp((film * sky - 0.75 * lane * line) * 1.7 - 0.7 * patch)
    out.pool = clamp((low - 1 + 0.2 * now[1] * sky) * 14) * (1 - 0.6 * lane * line)
    out.snow = clamp(snow * sky * 1.8 - 0.8 * patch) * (1 - 0.45 * line)
    out.sand = clamp(sand * sky * 1.5 - 0.9 * slow) * (1 - 0.6 * line)
    return out
  }

  const spot = {}
  const felt = {}
  /**
   * How well a tire holds at a place and a moment. The tire is a number from 0
   * to 3, a tire of the garage, or its nine grips. In dry weather this is the
   * grip that the garage shows.
   */
  function grip(s, d, t, tire) {
    const { surface } = track.sample(s, d)
    return feel(surface, rowOf(tire), road(s, d, t, spot), felt).grip
  }

  const bare = track.theme === 'pier' || track.theme === 'beach' || track.theme === 'cliff'
  /** Wind in metres per second. It turns a little and comes in gusts. */
  function wind(t, out = [0, 0]) {
    const gale =
      6.5 * sum(some.wind, t, 4) +
      5 * sum(some.wet, t, 9) * (stormy ? 1.7 : 1) +
      13 * sum(some.wild, t, 5) +
      2 * snowAt(t)
    const speed = (breeze + gale) * (0.55 + 0.7 * wave(t, 2.3) + 0.25 * wave(t + 40, 0.7))
    const turn = (wave(t + 90, 9) - 0.5) * 0.7
    out[0] = (way[0] - way[1] * turn) * speed
    out[1] = (way[1] + way[0] * turn) * speed
    return out
  }
  /**
   * How much of the wind reaches a place, from 0 to 1. Planks are bridges and
   * piers, open to all sides. A hedge or a wall keeps it off elsewhere.
   */
  function exposure(s, d = 0) {
    const { surface } = track.sample(s, d)
    return look(s, d)[3] * (surface === 2 ? 1 : bare ? 0.55 : 0.22)
  }

  /** 1 under the open sky, 0 under a roof. */
  const open = (s, d = 0) => look(s, d)[3]

  // ---- lightning ----
  const bolts = []
  for (const f of list)
    if (f.kind === 'storm') {
      let t = Math.max(f.from, -2) + 3
      while (t < Math.min(f.to + 4, duration * 2)) {
        const near = roll()
        const a = roll() * 2 - 1
        bolts.push({
          t,
          near,
          x: a,
          z: (roll() < 0.5 ? -1 : 1) * (1 - Math.abs(a)),
          twice: roll() < 0.5,
        })
        t += 3.5 + roll() * 8
      }
    }

  /** Moments when something begins or ends, for signs and for the forecast. */
  const turns = []
  if (changes) {
    for (let i = 1; i < changes.length; i++) {
      const { t, kind } = changes[i]
      const on = kind !== 'clear'
      turns.push({ t, kind: on ? kind : changes[i - 1].kind, on })
    }
  } else
    for (const f of list) {
      if (f.constant || f.kind === 'cloud') continue
      if (f.from > 0) turns.push({ t: f.from, kind: f.kind, on: true })
      if (f.to > 0 && f.to < duration * 1.05) turns.push({ t: f.to, kind: f.kind, on: false })
    }
  turns.sort((a, b) => a.t - b.t)
  const first = list.find(f => f.from <= 0)
  const lapOf = t => Math.min(laps, Math.floor((t / duration) * laps) + 1)
  const NAME = { ...KINDS, wind: 'Strong wind' }
  const lower = kind => NAME[kind].toLowerCase()

  /** Steps of the forecast: [{ t, lap, kind, name }], the first one at the start. */
  const forecast = [{ t: 0, lap: 1, kind: first?.kind ?? 'clear' }]
  for (const q of turns)
    forecast.push({
      t: q.t,
      lap: lapOf(q.t),
      kind: q.on
        ? q.kind
        : !changes && (WET.includes(q.kind) || q.kind === 'fog')
          ? 'cloud'
          : 'clear',
      ends: q.on ? undefined : q.kind,
    })
  for (const q of forecast) q.name = NAME[q.kind]
  const whenOf = q => {
    const s = Math.max(5, Math.round(q.t / 5) * 5)
    return q.lap > 1 ? `from lap ${q.lap}` : `after about ${s} seconds`
  }
  const text = (() => {
    if (changes) {
      const names = changes.map(q => KINDS[q.kind])
      if (names.length <= 4) return names.join(' → ')
      const peak = changes.find(q => STORMS.has(q.kind)) ?? changes[1]
      return `${names[0]} → ${KINDS[peak.kind]} → ${names.at(-1)}`
    }
    const start = first ? NAME[first.kind] : 'Dry'
    if (!turns.length)
      return first ? start : list.some(f => f.kind === 'cloud') ? 'Dry, more clouds later' : 'Dry'
    const [a, b] = turns
    if (!a.on) return `${start}, clearing ${whenOf(forecast[1])}`
    const comes = `Dry, ${lower(a.kind)} ${whenOf(forecast[1])}`
    return b ? comes + ', then it passes' : comes
  })()

  const kindOf = t => {
    let best = null
    for (const f of list) {
      const k = strength(f, t)
      if (k > 0.05 && (!best || k > best[1])) best = [f.kind, k]
    }
    return best?.[0] ?? 'clear'
  }

  return {
    track,
    seed,
    laps,
    mode,
    fronts: list,
    /** All kinds that come in this race. */
    kinds: new Set(list.map(f => f.kind)),
    duration,
    get map() {
      return theMap()
    },
    /** True when the road or the wind never changes how a rover drives. */
    idle: !list.some(f => !['cloud', 'fog'].includes(f.kind) && !(f.constant && f.kind === 'snow')),
    levels: levelsOf,
    road,
    grip,
    wind,
    exposure,
    open,
    way,
    bolts,
    turns,
    forecast,
    event: event?.show,
    text,
    kind: kindOf,
    /** Names of the strongest weather of the race: for an icon in a list. */
    main:
      (changes && list.find(f => STORMS.has(f.kind))?.kind) ||
      (list.find(f => f.kind !== 'cloud')?.kind ?? (list.length ? 'cloud' : 'clear')),
    rain: rainAt,
    snowfall: snowAt,
    dust: dustAt,
    fog: t => sum(some.fog, t),
    /** Clouds come before the rain and leave after it. */
    cover: t =>
      clamp(
        Math.max(
          sum(some.cloud, t) * 0.9,
          sum(some.wet, t, 11, 5) * 1.25,
          sum(some.white, t, 9, 5) * 1.05,
          sum(some.fog, t) * 0.55,
          sum(some.dust, t, 5) * 0.8,
        ),
      ),
    /** The sign before the weather turns, or null: { kind, on, in, text, brief }. */
    sign(t) {
      for (const q of turns) {
        const left = q.t - t
        // Rapid changes get one brief countdown, leaving the HUD free
        // and showing the entire forecast at the start.
        if (changes && (t < 2.5 || left > 4 || left < -0.75)) continue
        if (left > 10 || left < -1.5) continue
        const s = Math.ceil(left)
        const what = NAME[q.kind]
        return {
          kind: q.kind,
          on: q.on,
          in: Math.max(0, left),
          text: q.on
            ? s > 0
              ? `${what} in ${s} s`
              : what
            : s > 0
              ? `${what} ends in ${s} s`
              : 'It clears',
          brief: s > 0 ? `in ${s} s` : 'now',
        }
      }
      return null
    },
  }
}

// ---- the race ----
const WIND = 0.034 // m/s² of push for each m/s of wind across the rover

/**
 * Lays the weather under the rovers of a race. The simulation keeps nine grips
 * and nine drags per rover; before each tick this writes them for the place
 * where the rover is. The bots of the simulation read the same numbers and
 * brake earlier in the rain.
 * `hold` holds the grips without weather, nine per rover. Whoever changes a
 * grip during the race (a spoiler, an engine) writes there.
 */
export function underfoot(weather, race) {
  const { body, rubber, outer } = race.data
  const n = race.cars.length
  const hold = Float32Array.from(rubber.grip)
  const drag = Float32Array.from(rubber.drag)
  const road = {}
  const felt = {}
  const air = [0, 0]
  const row = new Float64Array(9)
  return {
    hold,
    lay(tick) {
      const t = tick / HZ
      weather.wind(t, air)
      for (let i = 0; i < n; i++) {
        const s = body.s[i]
        const d = body.d[i]
        weather.road(s, d, t, road)
        for (let c = 0; c < 9; c++) row[c] = hold[i * 9 + c]
        for (let c = 0; c < 9; c++) {
          feel(c, row, road, felt)
          rubber.grip[i * 9 + c] = felt.grip
          rubber.drag[i * 9 + c] = drag[i * 9 + c] * felt.drag + felt.more
        }
        // Only the wind above a breeze pushes, and only on the open road.
        const push = tick > 0 && !body.finished[i] ? WIND * weather.exposure(s, d) : 0
        const px = (air[0] - clamp(air[0], -4, 4)) * push
        const pz = (air[1] - clamp(air[1], -4, 4)) * push
        if (outer) {
          // The simulation in sim/ has a place for forces from outside.
          outer.ax[i] = px
          outer.az[i] = pz
        } else if (push) {
          body.vx[i] += px / HZ
          body.vz[i] += pz / HZ
        }
      }
    },
  }
}

/**
 * What a tire is worth in a race: its mean grip along the racing line from the
 * start to the finish. Bots choose their tires with it and the garage can sort by it.
 */
export function worthOf(weather, tire, { points = 48 } = {}) {
  const { track, laps, duration, map } = weather
  let sum = 0
  for (let k = 0; k < points; k++) {
    const part = (k + 0.5) / points
    const s = (part * laps * track.length) % track.length
    const d = map.line[Math.floor((s / track.length) * map.nodes)]
    // A corner on ice costs more time than good asphalt can win back.
    sum += 1 / Math.max(0.1, weather.grip(s, d, part * duration, tire))
  }
  return points / sum
}
