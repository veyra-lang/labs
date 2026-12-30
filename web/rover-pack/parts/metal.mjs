// The materials of the kit and small pieces that many parts use.
import { LIGHT, blend, lit, stuff } from './forge.mjs'

export const STEEL = stuff('#b9bec2', 0.3, 0.86)
export const CHROME = stuff('#dfe4e8', 0.14, 0.95)
export const CAST = stuff('#8b8f93', 0.58, 0.55)
export const ALLOY = stuff('#c5c9cc', 0.4, 0.72)
export const IRON = stuff('#4a4d51', 0.62, 0.5)
export const DARK = stuff('#26282b', 0.5, 0.35)
export const BLACK = stuff('#141517', 0.62, 0.1)
export const SOOT = stuff('#0b0b0c', 0.85, 0)
export const RUBBER = stuff('#17181a', 0.82, 0)
export const BRASS = stuff('#d8a54a', 0.28, 0.85)
export const COPPER = stuff('#d0743c', 0.32, 0.82)
export const GOLD = stuff('#e2b04a', 0.26, 0.88)
export const RED = stuff('#c8281e', 0.36, 0.1)
export const ORANGE = stuff('#ff6a1a', 0.45, 0)
export const YELLOW = stuff('#f2c414', 0.38, 0.05)
export const LIME = stuff('#d9f000', 0.4, 0)
export const WHITE = stuff('#e8e8e4', 0.42, 0)
export const CARBON = stuff('#3a3d42', 0.3, 0.12, 0, 21)
export const BRAID = stuff('#a9adb2', 0.34, 0.7, 0, 22)
export const CLOTH = stuff('#33363a', 0.6, 0.1, 0, 22)

// Colours that titanium takes in the heat, from cool to hot.
const TEMPER = [
  [0, stuff('#b4b8ba', 0.3, 0.8)],
  [0.22, stuff('#c9b184', 0.3, 0.8)],
  [0.38, stuff('#c08a45', 0.3, 0.8)],
  [0.52, stuff('#9a4f63', 0.3, 0.8)],
  [0.66, stuff('#5a3f9a', 0.3, 0.8)],
  [0.82, stuff('#2f62bb', 0.3, 0.8)],
  [1, stuff('#5fa6c9', 0.32, 0.8)],
]
/** The colour of a pipe that got hot: 0 cool, 1 the hottest place. */
export function temper(t) {
  for (let k = 1; k < TEMPER.length; k++) {
    const [b, m] = TEMPER[k]
    const [a, l] = TEMPER[k - 1]
    if (t <= b) return blend(l, m, (t - a) / (b - a))
  }
  return TEMPER.at(-1)[1]
}
// The outside of a turbine: cast iron that has burnt brown and blue towards the mouth.
export const BURNT = stuff('#4d4743', 0.5, 0.62)
const SCALE = [
  BURNT,
  stuff('#50392a', 0.44, 0.7),
  stuff('#37303f', 0.42, 0.72),
  stuff('#22262e', 0.5, 0.6),
]
/** 0 cool, 1 the mouth. */
export function burnt(t) {
  const k = Math.min(2, Math.floor(t * 3))
  return blend(SCALE[k], SCALE[k + 1], t * 3 - k)
}
export const glowing = (m, k, kind = 'heat') => lit(m, LIGHT[kind](k))

/** A bell around the y axis from y = 0 to `long`: outside, lip and inside. */
export function bell(
  f,
  { throat, lip, long, sides = f.round, from = 0, bulge = 0.5, wall = 0.0035 },
) {
  const n = [1, 2, 3, 8][f.detail]
  const size = t => throat + (lip - throat) * Math.pow(t, bulge)
  const rows = []
  for (let k = 0; k <= n; k++) {
    const t = k / n
    rows.push([long * t, size(t) + wall, burnt(from + (1 - from) * t)])
  }
  f.lathe(rows, STEEL, sides, { open: true })
  // The lip is thick enough to catch the light, but the fire has made it black.
  f.lathe(
    [
      [long, lip + wall],
      [long + wall * 0.6, lip + wall * 0.6],
      [long + wall * 0.6, lip],
      [long, lip - wall * 0.2],
    ],
    stuff('#1b1b1d', 0.55, 0.5),
    sides,
    { open: true },
  )
  const inside = []
  for (let k = n; k >= 0; k--) {
    const t = k / n
    inside.push([long * t, size(t), glowing(stuff('#241c19', 0.7, 0.2), 0.12 + 0.62 * (1 - t))])
  }
  f.lathe(inside, SOOT, sides, { open: true })
}
