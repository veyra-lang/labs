// The scene contains settings and event names only. Cues never name
// an external file or carry executable code.
export const effects = Object.freeze([
  'jump',
  'land',
  'spark',
  'return',
  'spring',
  'click',
  'gate',
  'finish',
  'lock',
])
export const stageSounds = Object.freeze({
  volume: 0.65,
  stereo: 0.8,
  distance: 6,
  cues: Object.freeze({
    JUMPED: 'jump',
    LANDED: 'land',
    COLLECTED: 'spark',
    RESPAWNED: 'return',
    LAUNCHED: 'spring',
    SAVED: 'click',
    OPENED: 'gate',
    FINISHED: 'finish',
    LOCKED: 'lock',
  }),
})
export function level(value, name = 'Volume', max = 1) {
  if (!Number.isFinite(value) || value < 0 || value > max)
    throw RangeError(name + ' must be from 0 to ' + max + '.')
  return value
}
function object(v, keys) {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    (keys && Object.keys(v).some(k => !keys.includes(k)))
  )
    throw TypeError('Expected sound settings with known fields.')
}
export function readSounds(data, names, distance = 6) {
  object(data, ['volume', 'stereo', 'distance', 'cues'])
  object(data.cues)
  const cues = {}
  for (const [event, value] of Object.entries(data.cues)) {
    if (
      !event ||
      !names.includes(event) ||
      ['__proto__', 'constructor', 'prototype'].includes(event)
    )
      throw TypeError('Unknown sound event ' + event + '.')
    const cue = typeof value === 'string' ? { effect: value } : value
    object(cue, ['effect', 'volume'])
    if (!effects.includes(cue.effect))
      throw TypeError('Choose a built-in effect for ' + event + '.')
    cues[event] =
      cue.volume === undefined
        ? cue.effect
        : { effect: cue.effect, volume: level(cue.volume, event + ' volume') }
  }
  const range =
    data.distance === undefined ? distance : level(data.distance, 'Sound distance', 65536)
  if (range < 0.01) throw RangeError('Sound distance must be at least 0.01.')
  return {
    volume: data.volume === undefined ? 0.65 : level(data.volume),
    stereo: data.stereo === undefined ? 0.8 : level(data.stereo, 'Stereo width'),
    distance: range,
    cues,
  }
}
