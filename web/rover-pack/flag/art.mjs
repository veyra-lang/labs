// Small drawings of pennants for buttons: the same outlines as on the rover.
import { colours } from '../flag.mjs'
import { outlines } from './shapes.mjs'

const { LEAF, DART, DISC, HEART, BOLT, KITE } = outlines
/** Points of the flag in centimetres, y down, as a path. */
const line = (list, dx = 0) =>
  'M' +
  list.map(([x, y]) => `${((x + dx) * 100).toFixed(1)} ${(-y * 100).toFixed(1)}`).join('L') +
  'Z'
const wave = (long, y0, y1, slim = 0) => {
  const [a, b] = [-y1 * 100, -y0 * 100]
  const [c, d] = [a + slim * 100, b - slim * 100]
  const q = long * 100
  return `M0 ${a}C${q * 0.3} ${a - 2.4} ${q * 0.6} ${c + 2.6} ${q} ${c - 0.6}L${q} ${d - 0.6}C${q * 0.6} ${d + 2.6} ${q * 0.3} ${b - 2.4} 0 ${b}Z`
}
const mast = (top, x = 0) => `<path class="mast" d="M${x} 1V${-top * 100}"/>`
const checks = Array.from({ length: 6 }, (_, i) =>
  Array.from({ length: 4 }, (_, j) =>
    (i + j) % 2 ? '' : `M${i * 3.4} ${-18.2 + j * 3.4 + Math.sin(i * 1.1) * 0.7}h3.4v3.4h-3.4z`,
  ).join(''),
).join('')
// [middle of the picture, half its width, drawing]
const ART = {
  leaf: [4, `${mast(0.05)}<path d="${line(LEAF)}"/>`],
  dart: [9, `${mast(0.05)}<path d="${line(DART)}"/>`],
  square: [9.5, `${mast(0.19)}<path d="${wave(0.19, 0.05, 0.178)}"/>`],
  swallow: [
    11,
    `${mast(0.19)}<path d="M0 -17.8C7 -20 14 -15.4 22.6 -18.4L14.6 -11.4L22.6 -5.6C14 -2.6 7 -7.4 0 -5Z"/>`,
  ],
  streamer: [
    15,
    `${mast(0.18)}<path d="M0 -17.4C6 -21 11 -12 17 -15.4S27 -14 31 -16.4L31 -12.4C27 -10 23 -12.6 17 -10.4S7 -14 0 -9.2Z"/>`,
  ],
  checks: [
    10,
    `${mast(0.19)}<path class="ground" d="M0 -18.6h20.4v13.6h-20.4z"/><path d="${checks}"/>`,
  ],
  disc: [0, `${mast(0.05)}<path d="${line(DISC, -0.072)}"/>`],
  heart: [0, `${mast(0.05)}<path d="${line(HEART, -0.076)}"/>`],
  bolt: [3, `${mast(0.03)}<path d="${line(BOLT, -0.03)}"/>`],
  kite: [
    13,
    `${mast(0.105)}<path class="tail" d="M15 -10.5C22 -14 25 -5 32 -8"/><path d="${line(KITE)}M20 -13.4l3.2 3.6v-3.6l-3.2 3.6zM26.4 -9.6l3.2 3.6v-3.6l-3.2 3.6z"/>`,
  ],
  ball: [0, `${mast(0.03)}<circle cy="-8.6" r="6"/>`],
  duck: [
    0,
    `${mast(0.03)}<path d="M-8.6 -7.4C-7 -1.6 6.6 -1.4 9 -9.8C5.6 -8 3.6 -8.6 2.6 -10A4 4 0 1 0 -4.8 -11.6C-4.4 -9.6 -7 -9.6 -8.6 -7.4Z"/><path class="beak" d="M-4.8 -13.4L-9 -12L-4.4 -10.8Z"/><circle class="eye" cx="-2.4" cy="-13.4" r=".8"/>`,
  ],
}
/** A drawing of a shape. */
export const portrait = id => {
  const [middle, art] = ART[id] ?? ART.leaf
  return `<svg class="pennant" aria-hidden="true" viewBox="${middle - 17} -24 34 25">${art}</svg>`
}
/** How a lamp beats, as a line over two seconds. */
const BEATS = {
  blink: 'M1 17C2.6 17 2 4 4.4 4H14C15 13 17 16 23 17C24.6 17 24 4 26.4 4H36C37 13 39 16 45 17',
  pulse: 'M1 17C9 17 10 4 17 4S25 17 32 17S40 8 45 4.6',
  steady: 'M1 6H45',
  rainbow: 'M1 6H45',
  off: 'M1 17H45',
}
export const beat = id =>
  `<svg class="pennant-beat is-${id}" aria-hidden="true" viewBox="0 0 46 21"><path d="${BEATS[id]}"/></svg>`

export { colours }
