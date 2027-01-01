// The time of day on a circuit. It follows the clock of the race, so everybody in
// an online race and every replay sees the same sky. No browser code here.
//
import { EVENTS, showLength } from '../course/events.mjs'

// One line per circuit: the hour at the start and the hour at the flag. A circuit
// without a line keeps the light it always had. In a time attack nothing changes
// during the run, because lap times are compared: it keeps the brighter end.
export const HOURS = {
  // Garden Quay
  0: [17.2, 20.6], // Sunshade Loop: afternoon into the blue hour
  2: [18.3, 21.6], // Glass Walk: golden hour, last lap in the dark
  4: [4.8, 7.6], // Leaf Exchange: first light into the morning
  6: [19.6, 22.2], // Wet Arcade: sunset into the night, wet all the time
  7: [17.8, 20.2], // Timber Slip: the sun goes down behind the sails
  9: [15.4, 18.9], // Orchard Run: long shadows, no night
  // Sandbar
  10: [5.6, 8.4], // Low Tide: sunrise over the water
  12: [18.0, 21.4], // Wreck Salvage: the lighthouse takes over from the sun
  13: [16.6, 19.6], // Red Bluffs: the rock turns red
  16: [18.6, 21.9], // Salt Steps: golden hour into a moonlit beach
  17: [3.9, 6.9], // Breaker Point: night into dawn
  18: [11.2, 14.6], // Lime Quarry: the shadows cross at noon
  // Fern Hollow
  20: [7.4, 10], // Pine Ford: morning sun between the trunks
  22: [16.8, 20.0], // Birch Lane: the light leaves the forest from below
  25: [18.4, 21.5], // Muddy Boots: mud by headlight
  27: [20.4, 23.4], // Moss Tunnel: night outside, lamps inside
  28: [5.0, 8.0], // Cedar Rise: out of the fog into the sun
  // Blue Hour
  30: [16.4, 19.8], // Snow Lanterns: the lanterns are lit one after another
  31: [15.2, 17.8], // Mirror Lake: low winter sun on the ice
  33: [21.0, 23.8], // Frost Hill: night, only lanterns and headlights
  35: [4.2, 6.8], // Grey Melt: the town before it wakes up
  37: [17.4, 20.7], // Glacier Path: blue ice, then stars
  39: [3.6, 6.6], // Blue Summit: the first sun reaches the top
  // Port Ember
  40: [17.6, 21.0], // Dock Crane: flood lights over the stacks
  41: [18.8, 21.8], // Night Bazaar: the market opens at dusk
  44: [16.2, 19.4], // Signal Hill: evening over the port
  45: [21.2, 24.0], // Neon Canal: night all the way
  47: [13.0, 17.0], // Dry Freight: one long hot afternoon
  49: [18.2, 21.7], // Ember Crown: sunset on the way up, lamps on the way down
  ...Object.fromEntries(Object.entries(EVENTS).map(([id, event]) => [id, event.hours])),
}

// Keys of a clear day: hour, sky above, sky at the horizon, sun or moon, light from
// above, light from the ground, power of the sun, power of the sky, fog, brightness
// of the drawn sky, glow around the sun, lamps, stars, exposure.
const KEYS = [
  [0, 0x060c22, 0x18264c, 0xaec4ff, 0x4f69b4, 0x20243a, 0.62, 0.72, 0.015, 0.62, 0.05, 1, 1, 1.22],
  [
    4.2, 0x070f2a, 0x1f2f5c, 0xaec4ff, 0x566fb8, 0x242840, 0.5, 0.75, 0.016, 0.62, 0.05, 1, 0.9,
    1.2,
  ],
  [
    5.2, 0x16254f, 0x8a86b4, 0xffb48a, 0x8f9cd4, 0x4c4452, 0, 1.0, 0.018, 0.7, 0.2, 0.75, 0.25,
    1.12,
  ],
  [
    6.1, 0x3d5794, 0xffb48c, 0xff9a62, 0xc0b8e0, 0x7a6152, 1.1, 1.25, 0.017, 0.86, 0.6, 0.2, 0,
    1.14,
  ],
  [7.3, 0x5a7cb8, 0xffd9b0, 0xffc48c, 0xd3d8ee, 0x92795e, 2.9, 1.35, 0.013, 1.0, 0.9, 0, 0, 1.06],
  [9.5, 0x3a6fb9, 0xe9ecee, 0xffe6c4, 0xc9dcf2, 0xa08a68, 3.9, 1.22, 0.011, 1.04, 1, 0, 0, 1],
  [12.5, 0x1e77c2, 0xdce9ff, 0xfff0d8, 0xc6ddff, 0xac9373, 4.3, 1.18, 0.01, 1.04, 1, 0, 0, 0.98],
  [15.5, 0x3a72b4, 0xf2e6d2, 0xffe0b0, 0xc4d6f8, 0xa4875f, 4.4, 1.18, 0.011, 1.04, 1, 0, 0, 1],
  [17.4, 0x4577b6, 0xffd9a6, 0xffc67e, 0xc6cdf4, 0x9c7550, 4.0, 1.15, 0.012, 1.02, 1, 0, 0, 1],
  [
    18.6, 0x3b5a9c, 0xffb06e, 0xff9f52, 0xc2b2ee, 0x8a5a42, 2.8, 1.1, 0.013, 0.95, 0.85, 0.15, 0,
    1.08,
  ],
  [
    19.4, 0x2b417e, 0xff9468, 0xff7a3c, 0xaea4dc, 0x6e4a48, 1.1, 1.05, 0.015, 0.86, 0.6, 0.6, 0.05,
    1.14,
  ],
  [
    20.2, 0x182a5a, 0x9c7a98, 0xff8a5a, 0x8d9ad6, 0x4a4056, 0, 0.98, 0.017, 0.74, 0.25, 0.9, 0.35,
    1.13,
  ],
  [
    21.2, 0x0b1636, 0x33457e, 0xaec4ff, 0x6680c4, 0x2a2c46, 0.42, 0.82, 0.016, 0.66, 0.08, 1, 0.8,
    1.2,
  ],
  [24, 0x060c22, 0x18264c, 0xaec4ff, 0x4f69b4, 0x20243a, 0.62, 0.72, 0.015, 0.62, 0.05, 1, 1, 1.22],
]
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const rgb = hex => [16, 8, 0].map(s => linear(((hex >> s) & 255) / 255))
const COLOURS = ['zenith', 'horizon', 'beam', 'above', 'below']
const POWERS = ['sun', 'sky', 'fog', 'bright', 'flare', 'lamps', 'stars', 'exposure']
const TABLE = KEYS.map(([hour, ...rest]) => ({
  hour,
  colours: rest.slice(0, 5).map(rgb),
  powers: rest.slice(5),
}))
const mix = (a, b, k) => a + (b - a) * k
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease = v => v * v * (3 - 2 * v)

export const RISE = 5.75
export const SET = 19.75

export function blank() {
  const out = { hour: 0, dir: [0, 1, 0], moon: 0, ceiling: 0, cover: -0.03 }
  for (const c of COLOURS) out[c] = [0, 0, 0]
  for (const p of POWERS) out[p] = 0
  return out
}

/** The light of a clear day at an hour from 0 to 24. Writes into `out`. */
export function clear(hour, out = blank()) {
  const h = ((hour % 24) + 24) % 24
  let k = 0
  while (k < TABLE.length - 2 && TABLE[k + 1].hour <= h) k++
  const a = TABLE[k]
  const b = TABLE[k + 1]
  const t = ease(clamp((h - a.hour) / (b.hour - a.hour)))
  out.hour = h
  for (let i = 0; i < 5; i++)
    for (let q = 0; q < 3; q++) out[COLOURS[i]][q] = mix(a.colours[i][q], b.colours[i][q], t)
  for (let i = 0; i < 8; i++) out[POWERS[i]] = mix(a.powers[i], b.powers[i], t)
  // Between sun and moon there is a short time without a beam. The direction
  // changes there, so no shadow ever jumps.
  const day = h > RISE - 0.35 && h < SET + 0.35
  out.ceiling = 0
  out.moon = day ? 0 : clamp((h > 12 ? h - SET - 0.45 : RISE - 0.45 - h) / 0.8)
  if (day) out.sun *= clamp((h - RISE + 0.1) / 0.6) * clamp((SET + 0.1 - h) / 0.6)
  else out.sun *= clamp(h > 12 ? (h - SET - 0.45) / 0.8 : (RISE - 0.45 - h) / 0.8)
  return out
}

/**
 * Where the sun or the moon stands. `side` is the angle that the circuit was
 * drawn for. The sun crosses the sky slower than a real one, so that shadows
 * turn during a race but do not run.
 */
export function towards(hour, side, dir = [0, 1, 0]) {
  const h = ((hour % 24) + 24) % 24
  const day = h > RISE - 0.35 && h < SET + 0.35
  const middle = day ? 12.75 : h > 12 ? 24 : 0
  const angle = side + (h - middle) * (day ? 0.1 : 0.07) + (day ? 0 : 1.9)
  let high
  if (day) high = 0.1 + 0.86 * Math.sin(Math.PI * clamp((h - RISE + 0.35) / (SET - RISE + 0.7)))
  else high = 0.62 - 0.03 * Math.abs(h - middle)
  dir[0] = Math.sin(angle) * Math.cos(high)
  dir[1] = Math.sin(high)
  dir[2] = -Math.cos(angle) * Math.cos(high)
  return dir
}

/** Where the sun itself is, also below the horizon: the glow in the air stands there. */
export function sunAt(hour, side, dir = [0, 1, 0]) {
  const h = ((hour % 24) + 24) % 24
  if (h > RISE - 0.35 && h < SET + 0.35) return towards(h, side, dir)
  const angle = side + (h - 12.75) * 0.1
  const high = 0.1 - 0.12 * (h > 12 ? h - SET - 0.35 : RISE - 0.35 - h)
  dir[0] = Math.sin(angle) * Math.cos(high)
  dir[1] = Math.sin(high)
  dir[2] = -Math.cos(angle) * Math.cos(high)
  return dir
}

/** Seconds that a race takes, from data that every client has. */
export const spell = (length, laps) => Math.max(30, (length / 6.6) * Math.max(1, laps))

/**
 * The hour of a circuit at a moment of the race, or null when its light does not
 * change. `still`: a run against the clock.
 */
export function hourOf(id, seconds, length, laps, still = false) {
  const line = HOURS[id]
  if (!line) return null
  const [from, to] = line
  if (still) return Math.abs(from - 12.5) < Math.abs(to - 12.5) ? from : to
  // A show can cross midnight. Leave the hours unwrapped, so shadows
  // advance smoothly as the light passes through midnight into dawn.
  if (EVENTS[id]) return mix(from, to, clamp(seconds / showLength(length)))
  // It goes on a little after the flag of the last rover, more and more slowly.
  const t = Math.max(0, seconds) / spell(length, laps)
  return from + (to - from) * (t < 1 ? t : 1 + 0.12 * (1 - Math.exp((1 - t) * 4)))
}

/** Does a circuit see lamps switched on? Then they have to be built. */
export const evening = id => !!HOURS[id] && HOURS[id].some(h => h > 18.4 || h < 6)

/** What the air of a circuit does to the light of a clear day. */
export const AIRS = {
  // Share of the sun, share of the sky light, how grey, fog, snow on the ground.
  clear: { sun: 1, sky: 1, grey: 0, fog: 1, white: 0 },
  rain: { sun: 0.5, sky: 1.3, grey: 0.45, fog: 1.35, white: 0 },
  frost: { sun: 0.72, sky: 1.05, grey: 0.12, fog: 1, white: 1 },
  overcast: { sun: 0.4, sky: 1.12, grey: 0.4, fog: 1.25, white: 1 },
  blue: { sun: 0.7, sky: 1.02, grey: 0.05, fog: 1.1, white: 1 },
}
const luma = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
function grey(c, k, tint = 1.08) {
  const y = luma(c)
  c[0] = mix(c[0], (y * 1.92) / (1 + tint), k)
  c[1] = mix(c[1], y, k)
  c[2] = mix(c[2], (y * 1.92 * tint) / (1 + tint), k)
}
export function through(light, air) {
  const g = air.grey
  grey(light.zenith, g)
  grey(light.horizon, g)
  grey(light.above, g)
  grey(light.beam, g * 0.7)
  if (air.white)
    for (let q = 0; q < 3; q++)
      light.below[q] = mix(light.below[q], light.above[q] * 0.85, 0.75 * air.white)
  light.sun *= air.sun
  light.sky *= air.sky
  light.fog *= air.fog
  light.flare *= mix(1, 0.35, g / 0.45)
  light.stars *= 1 - g
  return light
}

const DUST = [1.42, 0.94, 0.52]
const WET = [0.9, 1.0, 1.12]
/**
 * The weather over it. `now` is pack.weather.now: cover, gloom, sun, dust, fogbank.
 * The ceiling takes its brightness from the sky behind it, so night stays night.
 */
export function under(light, now) {
  const k = clamp(Math.max(now.cover, now.dust, now.fogbank * 0.8))
  if (k < 0.002 && now.sun > 0.998) return light
  const dust = clamp(now.dust * 1.5)
  const sky = luma(light.zenith) * 0.45 + luma(light.horizon) * 0.55
  const top = sky * mix(0.95, 0.22, now.gloom)
  const low = sky * mix(1.15, 0.5, now.gloom)
  const power = light.sun
  const above = luma(light.above)
  for (let q = 0; q < 3; q++) {
    const tint = mix(WET[q], DUST[q], dust)
    light.zenith[q] = mix(light.zenith[q], top * tint, k)
    light.horizon[q] = mix(light.horizon[q], low * tint, k * 0.95)
    light.above[q] = mix(light.above[q], above * tint, k * 0.8)
  }
  light.sun *= now.sun
  // What the clouds take from the sun comes back in part from the whole sky.
  light.sky *= 1 + k * (0.1 * Math.min(3, power) * (1 - now.gloom) - 0.25 * now.gloom)
  light.flare *= now.sun * now.sun
  light.stars *= 1 - k
  light.moon *= 1 - 0.9 * k
  light.lamps = Math.max(light.lamps, clamp(now.gloom * 1.3 - 0.45), clamp(now.fogbank - 0.35))
  light.ceiling = clamp(now.cover * (0.35 + 0.65 * now.gloom))
  light.cover = mix(light.cover, 0.46, k)
  return light
}

const PARTS = [
  [4.4, 'Night'],
  [6.2, 'Dawn'],
  [11, 'Morning'],
  [14, 'Noon'],
  [17.2, 'Afternoon'],
  [19, 'Evening'],
  [20.4, 'Dusk'],
  [25, 'Night'],
]
/** The light of a circuit in a few words for the menus, or null if it has no hours. */
export function wordsOf(id, still = false) {
  if (!HOURS[id]) return null
  if (!still && HOURS[id][1] - HOURS[id][0] >= 24) return 'A full day in one lap'
  const name = h => PARTS.find(([end]) => h % 24 < end)[1]
  const from = name(hourOf(id, 0, 90, 3, still))
  const to = name(hourOf(id, 1e5, 90, 3, still))
  return from === to ? from : `${from} into ${to.toLowerCase()}`
}
