import { effects } from './settings.mjs'

export const sampleRate = 24000
export const voiceLimit = 16
export function sampleAt(tick, hz) {
  if (
    !Number.isSafeInteger(tick) ||
    tick < 0 ||
    !Number.isSafeInteger(tick * sampleRate) ||
    !Number.isSafeInteger(hz) ||
    hz < 1
  )
    throw RangeError('Expected a nonnegative tick and a positive clock rate.')
  return Math.round((tick * sampleRate) / hz)
}

// Each row describes a short impact or sweep. Duration in milliseconds,
// start/end frequency, inharmonic resonance, noise, filter, decay, level.
// A fixed seed and a polynomial oscillator make the sample bank identical
// in the browser exporter and command-line exporter without decoding files.
const patches = {
  jump: [149, 195, 590, 1.77, 0.19, 0.42, 2, 0.22],
  land: [114, 133, 44, 2.38, 0.89, 0.36, 4, 0.32],
  spark: [214, 1290, 1440, 1.63, 0.14, 0.87, 3, 0.18],
  return: [280, 475, 71, 1.29, 0.52, 0.32, 2, 0.22],
  spring: [221, 109, 435, 2.17, 0.2, 0.54, 2, 0.24],
  click: [52, 817, 420, 1.85, 0.68, 0.95, 4, 0.19],
  gate: [282, 170, 88, 2.07, 0.91, 0.42, 2, 0.23],
  finish: [360, 882, 825, 1.46, 0.32, 0.72, 3, 0.21],
  lock: [106, 189, 131, 1.27, 0.35, 0.61, 3, 0.27],
}
function wave(phase) {
  const x = 2 * (phase - Math.floor(phase)) - 1
  const p = 4 * x * (1 - Math.abs(x))
  return p * (0.775 + 0.225 * Math.abs(p))
}

export function sample(effect) {
  const index = effects.indexOf(effect)
  if (index < 0) throw RangeError('Unknown sound effect.')
  const [ms, from, to, ratio, noise, cutoff, decay, gain] = patches[effect]
  const pcm = new Int16Array((ms * sampleRate) / 1000)
  let seed = 1631 + index,
    phase = 0,
    air = 0
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    air += (seed / 2147483648 - air) * cutoff
    const t = i / pcm.length
    const bend = effect === 'spring' ? 0.12 * wave(4 * t) * (1 - t) : 0
    phase += ((from + (to - from) * t) * (1 + bend)) / sampleRate
    const impact = wave(phase) * 0.63 + wave(phase * ratio) * 0.29 + wave(phase * 2.813) * 0.08
    let body = (1 - noise * 0.68) * impact + noise * air
    if (effect === 'gate') {
      const d = Math.max(0, 1 - Math.abs(t - 0.77) * 18)
      body = body * (1 + 0.38 * wave(13 * t)) + d * d * air * 2.2
    }
    const envelope = Math.min(1, i / 29) * (1 - t) ** decay
    pcm[i] = Math.round(32767 * gain * envelope * body)
  }
  return pcm
}

// A mono source is placed into a stereo field using constant power.
// Quantise once at the output boundary so offline and native mixing
// use exactly the same per-channel gains.
export function gains(settings, volume, dx, dy, dz) {
  const range = settings.distance
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
  const pan = settings.stereo * Math.max(-1, Math.min(1, dx / range))
  const gain = (volume * 32768) / (1 + distance / range)
  return [
    Math.round(gain * Math.sqrt((1 - pan) * 0.5)),
    Math.round(gain * Math.sqrt((1 + pan) * 0.5)),
  ]
}
