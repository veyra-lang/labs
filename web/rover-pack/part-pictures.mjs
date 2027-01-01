import { ENGINES, LINES, TIRES } from './upgrades.mjs'

// Cell names shared with the offline studio. Adding a tier cannot silently
// shift a profile to the next picture: the sheet test checks this order.
export const subjects = [
  ...ENGINES.flatMap(e => e.steps.map((_, i) => e.id + ':' + i)),
  ...TIRES.map(t => 'tires:' + t.id),
  ...LINES.flatMap(l => l.steps.map((_, i) => l.id + ':' + (i + 1))),
]
export const SIDE = 9

export function partPicture(host, key) {
  const n = subjects.indexOf(key)
  if (n < 0) return ''
  const position = v => (v * 100) / (SIDE - 1) + '%'
  return `<i class="part-picture" aria-hidden="true" style="background-image:url('${host.asset('pack/parts.webp')}');background-size:${SIDE * 100}% ${SIDE * 100}%;background-position:${position(n % SIDE)} ${position(Math.floor(n / SIDE))}"></i>`
}
