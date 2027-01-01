// Thin the original rows only after the road, collectibles and props have
// been laid out. Every kept position has already passed the course's tests
// for obstacles, overhangs, ramps, start lines and room at the edges.
// Metres per credit by surface. Calibrated against full Courier runs,
// not a nominal top speed, so slow snow isn't punished for a long lap.
const METRES = [69, 68, 66, 56, 56, 57, 57, 66, 63]
// Hand-picked landmarks on split, banked and winter layouts. Locations
// are metres along the lap, never a player position or a frame number.
// Choose their nearest original row. This keeps rewards on the correct
// side of a fork instead of drawing a line across a barrier or snowbank.
const LANDMARKS = {
  9: [116, 304],
  13: [79, 284],
  25: [34, 215],
  29: [119, 283],
  31: [19, 122],
  33: [53, 211],
  34: [144, 205],
  37: [111, 243],
  47: [92, 228],
  50: [14, 217],
}
const span = (a, b, length) => {
  const distance = Math.abs(a - b)
  return Math.min(distance, length - distance)
}

// Packed streets have a faster clean line than open snow and soft ground.
// Length prevents a setup, number of laps, title or editor ID from changing
// the budget. Keep complete groups on the shortest valid custom circuits.
export function allowance(track) {
  const nodes = track.nodes ?? []
  let count = 0
  for (const p of nodes) count += 1 / (METRES[p.surface] ?? METRES[0])
  // On long loops a larger share of the lap is spent at cruising speed.
  const cruise = 1 - Math.max(0, Math.min(0.12, (track.length - 415) / 2000))
  const budget = track.length * cruise * (count ? count / nodes.length : 1 / METRES[0])
  return Math.max(2, Math.floor(budget + 0.25))
}

function strip(track, items) {
  const groups = new Map()
  for (const item of items)
    if (item.kind === 'cell') {
      let row = groups.get(item.row)
      if (!row) groups.set(item.row, (row = []))
      row.push(item)
    }
  const rows = []
  for (const row of groups.values()) {
    if (row.length < 2) continue
    const mid = row[row.length >> 1]
    const width = track.sample(mid.s).width
    const side = row.reduce((a, p) => a + Math.abs(p.d), 0) / (width * row.length)
    const flight = row.some(p => p.up > 0.3)
    rows.push({ items: row, s: mid.s, side, flight })
  }
  return rows
}

export function gold(track, items) {
  const rows = strip(track, items)
  if (!rows.length) return items
  const budget = Math.min(allowance(track), rows.length * 4)
  const count = Math.min(
    rows.length,
    Math.floor(budget / 2),
    budget === 4 ? 2 : Math.max(1, Math.round(budget / 3)),
  )
  const charge = Math.min(1.1, rows.length / budget)
  const spacing = track.length / count
  const marks = LANDMARKS[track.id]
  const selected = []
  for (let row = 0; row < count; row++) {
    // Revisit the driving line regularly. A row at the outside of a bend
    // can still be worth taking, but a full lap shouldn't require zigzags.
    const mark = marks?.length === count ? marks[row] : null
    const target = mark ?? (row + 0.5) * spacing
    let best = Infinity,
      index = 0
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k]
      const gap = span(r.s, target, track.length) / spacing
      const score = mark !== null ? gap : gap + r.side * 0.44 - (r.flight && count > 1 ? 0.23 : 0)
      if (score < best) {
        best = score
        index = k
      }
    }
    const [choice] = rows.splice(index, 1)
    const source = choice.items
    const size = Math.min(
      source.length,
      Math.floor(budget / count) + (row < budget % count ? 1 : 0),
    )
    // The red coin can crown a jump between the two centre positions.
    // Retain its launch and landing points when selecting that row.
    const stride =
      !choice.flight &&
      source.length >= size * 2 - 1 &&
      source.every((p, i) => !i || span(p.s, source[i - 1].s, track.length) < 1.54)
        ? 2
        : 1
    const start = Math.floor((source.length - 1 - (size - 1) * stride) / 2)
    for (let step = 0; step < size; step++)
      selected.push({ ...source[start + step * stride], row, step, size, charge })
  }
  for (const item of items) if (item.kind === 'nut') selected.push(item)
  return selected
}
