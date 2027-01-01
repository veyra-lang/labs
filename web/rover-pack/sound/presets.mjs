// A Sound Lab file is a bounded description of one voice and its
// surroundings. It never contains code, audio samples, or a garage build.
import { VENUES } from './locations.mjs'
import { SOUNDS, slotName } from '../slots.mjs'
export const ENGINES = {
  electric: 'Electric',
  petrol: 'Petrol',
  diesel: 'Diesel',
  v8: 'V8',
  v6: 'V6',
  v10: 'V10',
  v12: 'V12',
}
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
  reflections: [0, 100],
  lane: [-100, 100],
  engineGain: [0, 100],
  roadGain: [0, 100],
  worldGain: [0, 100],
  level: [0, 100],
}
const CHOICES = { engine: ENGINES, motion: MOTIONS, weather: WEATHER, place: VENUES }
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
  place: 'open',
  reflections: 100,
  lane: 0,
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
      place: 'tunnel',
      weather: 'storm',
      motion: 'pass',
      speed: 71,
    },
  ],
  rallySix: [
    'Rally V6',
    { engine: 'v6', stage: 3, place: 'street', weather: 'rain', surface: 7, slip: 23, speed: 41 },
  ],
  formula: [
    'Formula V10',
    { engine: 'v10', stage: 3, place: 'tour', motion: 'pass', distance: 3, speed: 76 },
  ],
  grandTour: [
    'Touring V12',
    { engine: 'v12', stage: 1, place: 'gallery', motion: 'run', surface: 8, speed: 43 },
  ],
  crossing: [
    'Portal drive',
    {
      engine: 'petrol',
      stage: 2,
      speed: 51,
      surface: 7,
      wet: 68,
      place: 'tour',
      motion: 'hold',
      weather: 'rain',
      weatherLevel: 58,
      lane: 27,
    },
  ],
  service: [
    'Workshop',
    { engine: 'diesel', stage: 2, place: 'garage', motion: 'hold', speed: 0, throttle: 43 },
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
// A legacy export had exactly one boolean for the ceiling. Validate
// the complete old set before extending either saved slot.
function upgrade(value) {
  if (
    !value ||
    typeof value.tunnel !== 'boolean' ||
    !Object.hasOwn(value, 'tunnel') ||
    Array.isArray(value)
  )
    return null
  const { tunnel, ...previous } = value
  if (['place', 'reflections', 'lane'].some(k => Object.hasOwn(previous, k))) return null
  return { ...previous, place: tunnel ? 'tunnel' : 'open', reflections: 100, lane: 0 }
}

const TYPE = 'rover-sound'
export function encodePreset(voice) {
  if (!valid(voice)) throw Error('Invalid sound settings.')
  return JSON.stringify({ type: TYPE, version: 2, voice }, null, 2) + '\n'
}
export function decodePreset(text) {
  if (typeof text !== 'string' || text.length > 4096)
    throw Error('Choose a preset smaller than 4 KB.')
  let data
  try {
    data = JSON.parse(text)
  } catch {}
  const voice = data?.version === 2 ? data.voice : data?.version === 1 ? upgrade(data.voice) : null
  if (data?.type !== TYPE || !valid(voice)) throw Error('Choose a Rover Rally sound preset.')
  return voice
}

export function soundLibrary(saved) {
  const slots = ['a', 'b'].map((_, i) => {
    const value = saved?.slots?.[i]
    const voice = valid(value) ? value : upgrade(value)
    return valid(voice) ? voice : preset(i ? 'snow' : 'sprint')
  })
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
