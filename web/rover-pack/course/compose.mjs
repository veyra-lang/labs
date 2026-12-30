// From the notes of the designer to a plan. A place on a circuit is written relative to its
// corners, so that a corner can move without counting metres again:
//
//   '3<'     where the third corner begins      '3>'   where it ends      '3'   its middle
//   '3>+2.5' two and a half metres after it     40     metres from the start line
//
// Things that break: [kind, place, d, turn, scale], or a row of them with
// [kind, place, d, { count, gap, out, turn, scale }] where `out` moves each one sideways.
//
// Narrow stretches: `alleys: [[from, to, half], ...]`, with `half` the metres from the middle
// to the edge. The road closes in and opens again over 4 m, and what stands at its edge or
// lies on it moves along.
//
// The result is plain data with numbers only.
import { centre } from './line.mjs'
import { around, clamp, curve } from './math.mjs'

const round = v => Math.round(v * 100) / 100

export function compose(note) {
  const { length, corners } = centre(note)
  const place = at => {
    if (typeof at === 'number') return round(around(at, length))
    const m = /^(\d+)([<>]?)([+-][\d.]+)?$/.exec(at)
    const c = m && corners[m[1] - 1]
    if (!c) throw RangeError(`${note.name}: no place "${at}".`)
    const long = around(c.exit - c.enter, length)
    const s = c.enter + (m[2] === '>' ? long : m[2] === '<' ? 0 : long / 2)
    return round(around(s + Number(m[3] ?? 0), length))
  }
  const knots = list => list && list.map(([at, v]) => [place(at), v]).sort((a, b) => a[0] - b[0])
  const row = ([kind, at, d, turn = 0, scale = 1]) => {
    if (typeof turn !== 'object') return [[kind, place(at), d, turn, scale]]
    const { count = 3, gap = 1, out = 0, turn: way = 0, scale: size = 1 } = turn
    return Array.from({ length: count }, (_, k) => [
      kind,
      round(around(place(at) + k * gap, length)),
      round(d + k * out),
      way,
      size,
    ])
  }
  const { items, height, bank, ground, boosts, props, alleys, ...more } = note
  const { width: wide, idea, places, hint, level, ...rest } = more
  let width = knots(wide)
  const before = curve(width, length)
  for (const [from, to, half] of alleys ?? []) {
    const [a, b] = [place(from), place(to)]
    width = width.filter(([s]) => s <= a || s >= b)
    width.push([a, round(before(a))], [a + 4, half], [b - 4, half], [b, round(before(b))])
  }
  width = width.sort((a, b) => a[0] - b[0]).filter((k, i, all) => !i || k[0] > all[i - 1][0])
  const after = curve(width, length)
  /** Where something d metres from the middle goes when the road is narrower. */
  const inward = (s, d) => round(d * clamp(after(s) / before(s), 0, 1))
  const plan = {
    v: 1,
    ...rest,
    height: knots(height ?? [[0, 0]]),
    width,
    ...(bank ? { bank: knots(bank) } : {}),
    ground: knots(ground),
    items: (items ?? [])
      .map(([type, at, long, numbers]) => ({ type, s: place(at), length: long, ...numbers }))
      .sort((a, b) => a.s - b.s),
    boosts: (boosts ?? []).map(([at, d]) => [place(at), inward(place(at), d)]),
    ...(props
      ? {
          autoProps: false,
          props: props.flatMap(row).map(([k, s, d, ...how]) => [k, s, inward(s, d), ...how]),
        }
      : {}),
    // For menus and loading screens.
    about: { idea, places: places?.map(([at, name]) => [place(at), name]), hint, level },
  }
  return plan
}
