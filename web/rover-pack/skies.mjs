// Light and weather for the special runs. Same shape as the game's own table:
// zenith, horizon, sun, sky light, ground light, sun power, sky power, fog, elevation.
export const PALETTES = {
  gold: [0x3d5fa8, 0xffb765, 0xffb066, 0xc9b6ff, 0x9a5b3a, 3.9, 1.12, 0.012, 0.2],
  night: [0x060c22, 0x1b2c5a, 0x9fbcff, 0x4d68b4, 0x20243a, 0.62, 0.92, 0.015, 0.66],
  storm: [0x20293a, 0x5d6c80, 0xaebfd6, 0x7f93b4, 0x2f3338, 0.8, 1.25, 0.026, 0.6],
  mist: [0x9fb4c9, 0xf3dfcb, 0xffe2bd, 0xdce6f2, 0x8d887c, 1.7, 1.7, 0.05, 0.3],
  aurora: [0x050a20, 0x12344a, 0xa6d6ff, 0x4f8fae, 0x1d2a3c, 0.55, 0.95, 0.014, 0.7],
  // The evening before the New Year: deep blue above, the last rose at the edge.
  fair: [0x0c1c56, 0x6a6fae, 0xb9ccff, 0x9fb2ea, 0x5b5474, 0.92, 1.2, 0.0125, 0.5],
}
/** The game asks how a sky behaves: which built-in light it is closest to. */
export const KIN = {
  gold: 'dusk',
  night: 'blue',
  storm: 'rain',
  mist: 'dawn',
  aurora: 'blue',
  fair: 'blue',
}

// Grading after the race is drawn: exposure, contrast, saturation, tint,
// bloom, shafts of light, vignette.
export const GRADES = {
  default: {
    exposure: 1,
    contrast: 1.05,
    saturation: 1.08,
    tint: [1, 1, 1],
    bloom: 0.55,
    shafts: 0.24,
    vignette: 0.22,
  },
  gold: {
    exposure: 1.04,
    contrast: 1.06,
    saturation: 1.14,
    tint: [1.04, 1, 0.95],
    bloom: 0.8,
    shafts: 0.62,
    vignette: 0.28,
  },
  night: {
    exposure: 1.22,
    contrast: 1.08,
    saturation: 1.1,
    tint: [0.95, 0.99, 1.08],
    bloom: 1.15,
    shafts: 0.05,
    vignette: 0.36,
  },
  storm: {
    exposure: 1.08,
    contrast: 1.1,
    saturation: 0.9,
    tint: [0.96, 1, 1.05],
    bloom: 0.8,
    shafts: 0.05,
    vignette: 0.34,
  },
  mist: {
    exposure: 1.02,
    contrast: 1.02,
    saturation: 0.98,
    tint: [1.02, 1, 0.98],
    bloom: 0.8,
    shafts: 0.5,
    vignette: 0.2,
  },
  aurora: {
    exposure: 1.2,
    contrast: 1.08,
    saturation: 1.16,
    tint: [0.95, 1.02, 1.05],
    bloom: 1.15,
    shafts: 0.05,
    vignette: 0.34,
  },
  fair: {
    exposure: 1.1,
    contrast: 1.06,
    saturation: 1.12,
    tint: [0.99, 1, 1.03],
    bloom: 0.85,
    shafts: 0.05,
    vignette: 0.26,
  },
}
export const DARK = new Set(['night', 'aurora', 'storm', 'fair'])

/** Brightness of the lightning at a moment of the race, from 0 to 1. */
export function lightning(time) {
  const beat = 6.4
  const k = Math.floor(time / beat)
  const at = (k * 0.618034) % 1
  const t = time - k * beat - 0.6 - at * 4.2
  if (t < 0 || t > 0.75) return 0
  return Math.max(0, Math.exp(-t * 14), t > 0.14 ? 0.8 * Math.exp(-(t - 0.14) * 7) : 0)
}
