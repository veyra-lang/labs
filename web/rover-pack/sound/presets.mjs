// A Sound Lab file is a bounded description of one voice and its
// surroundings. It never contains code, audio samples, or a garage build.
import { SOUNDS, slotName } from '../slots.mjs'
export const ENGINES = { electric: 'Electric', petrol: 'Petrol', diesel: 'Diesel', v8: 'V8' }
export const MOTIONS = { run: 'Drive cycle', hold: 'Steady', pass: 'Pass by', orbit: 'Orbit' }
export const WEATHER = {
  clear: 'Clear',
  rain: 'Rain',
  storm: 'Thunder',
  snow: 'Snow',
  wind: 'Gusts',
  dust: 'Dust',
}
export const LIMITS = {
  stage: [0, 3],
  turbine: [0, 5],
  throttle: [0, 100],
  speed: [0, 90],
  body: [-100, 100],
  edge: [-100, 100],
  crackle: [-100, 100],
  hurt: [0, 100],
  surface: [0, 8],
  slip: [0, 100],
  wet: [0, 100],
  weatherLevel: [0, 100],
  angle: [-180, 180],
  distance: [1, 16],
  height: [-2, 6],
  engineGain: [0, 100],
  roadGain: [0, 100],
  worldGain: [0, 100],
  level: [0, 100],
}
const CHOICES = { engine: ENGINES, motion: MOTIONS, weather: WEATHER }
const BASE = {
  engine: 'v8',
  stage: 2,
  turbine: 2,
  throttle: 88,
  speed: 46,
  body: 0,
  edge: 0,
  crackle: 0,
  hurt: 0,
  surface: 0,
  slip: 12,
  wet: 0,
  weather: 'clear',
  weatherLevel: 70,
  motion: 'run',
  angle: 0,
  distance: 2,
  height: 0,
  headphones: false,
  doppler: true,
  tunnel: false,
  engineGain: 80,
  roadGain: 81,
  worldGain: 53,
  level: 67,
}

export const SCENES = {
  sprint: ['Grandstand', { engine: 'v8', stage: 2, body: 18, crackle: 28 }],
  rally: [
    'Gravel pass',
    { engine: 'petrol', stage: 3, speed: 69, surface: 8, slip: 52, edge: 32, motion: 'pass' },
  ],
  bog: [
    'Deep mud',
    {
      engine: 'diesel',
      stage: 1,
      surface: 4,
      slip: 69,
      wet: 43,
      weather: 'rain',
      speed: 24,
      motion: 'hold',
    },
  ],
  snow: [
    'Snow drift',
    {
      engine: 'electric',
      stage: 2,
      surface: 5,
      slip: 47,
      weather: 'snow',
      speed: 30,
      motion: 'orbit',
      distance: 4,
    },
  ],
  tunnel: [
    'Storm tunnel',
    {
      engine: 'v8',
      stage: 3,
      surface: 7,
      wet: 82,
      tunnel: true,
      weather: 'storm',
      motion: 'pass',
      speed: 71,
    },
  ],
  skyline: [
    'Ice ridge',
    {
      engine: 'electric',
      stage: 3,
      turbine: 4,
      surface: 6,
      slip: 71,
      weather: 'wind',
      motion: 'hold',
    },
  ],
}
export const preset = (id = 'sprint') => ({ ...BASE, ...SCENES[id][1] })
export const STORE_KEY = slotName(SOUNDS)

function valid(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object') return false
  if (Object.keys(value).length !== Object.keys(BASE).length) return false
  for (const key of Object.keys(BASE)) {
    if (!Object.hasOwn(value, key)) return false
    const v = value[key]
    if (Object.hasOwn(CHOICES, key)) {
      if (typeof v !== 'string' || !Object.hasOwn(CHOICES[key], v)) return false
    } else if (Object.hasOwn(LIMITS, key)) {
      const [a, b] = LIMITS[key]
      if (!Number.isInteger(v) || v < a || v > b) return false
    } else if (typeof v !== 'boolean') return false
  }
  return true
}
const TYPE = 'rover-sound'
export function encodePreset(voice) {
  if (!valid(voice)) throw Error('Invalid sound settings.')
  return JSON.stringify({ type: TYPE, version: 1, voice }, null, 2) + '\n'
}
export function decodePreset(text) {
  if (typeof text !== 'string' || text.length > 4096)
    throw Error('Choose a preset smaller than 4 KB.')
  let data
  try {
    data = JSON.parse(text)
  } catch {}
  if (data?.type !== TYPE || data.version !== 1 || !valid(data.voice))
    throw Error('Choose a Rover Rally sound preset.')
  return data.voice
}

export function soundLibrary(saved) {
  const slots = ['a', 'b'].map((_, i) =>
    valid(saved?.slots?.[i]) ? saved.slots[i] : preset(i ? 'snow' : 'sprint'),
  )
  const tones = {}
  for (const id of Object.keys(ENGINES)) {
    const t = saved?.tones?.[id]
    if (
      t &&
      ['body', 'edge', 'crackle'].every(k => Number.isInteger(t[k]) && Math.abs(t[k]) <= 100)
    )
      tones[id] = { body: t.body, edge: t.edge, crackle: t.crackle }
  }
  return { slots, tones }
}

export function library(storage) {
  let saved = null
  try {
    const text = (storage ?? localStorage).getItem(STORE_KEY)
    if (text && text.length < 12288) saved = JSON.parse(text)
  } catch {}
  const { slots, tones } = soundLibrary(saved)
  return {
    slots,
    tones,
    save() {
      try {
        ;(storage ?? localStorage).setItem(STORE_KEY, JSON.stringify({ slots, tones }))
        return true
      } catch {
        return false
      }
    },
    apply(voice) {
      const { engine, body, edge, crackle } = voice
      tones[engine] = { body, edge, crackle }
      return this.save()
    },
  }
}
