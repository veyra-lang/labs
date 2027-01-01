import { ENGINES, LINES, TIRES } from './upgrades.mjs'

// Cell names shared with the offline studio. Adding a tier cannot silently
// shift a profile to the next picture: the sheet test checks this order.
const engines = rows => rows.flatMap(e => e.steps.map((_, i) => e.id + ':' + i))
export const subjects = [
  ...engines(ENGINES.slice(0, 4)),
  ...TIRES.map(t => 'tires:' + t.id),
  ...LINES.flatMap(l => l.steps.map((_, i) => l.id + ':' + (i + 1))),
  // New sectors follow all 81 original cells.
  ...engines(ENGINES.slice(4)),
]
export const SIDE = Math.ceil(Math.sqrt(subjects.length))

export function partPicture(host, key) {
  const n = subjects.indexOf(key)
  if (n < 0) return ''
  const position = v => (v * 100) / (SIDE - 1) + '%'
  return `<i class="part-picture" aria-hidden="true" style="background-image:url('${host.asset('pack/parts.webp')}');background-size:${SIDE * 100}% ${SIDE * 100}%;background-position:${position(n % SIDE)} ${position(Math.floor(n / SIDE))}"></i>`
}
