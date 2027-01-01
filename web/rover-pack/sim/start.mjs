// Work backwards from the line in track space and check each footprint
// in world space. A hairpin shortens the row on its inside. A bridge can
// put two sections of track above each other.
const ROW = 1.37
const COLUMN = 1.06
const BACK = 12
const round = x => Math.round(x * 4096) / 4096

function open(track, s, d, point) {
  if (Math.abs(round(point.bank)) > 0.28 || Math.abs(round(point.grade)) > 0.3) return false
  // Holes, launch lips, ledges, planks and steps. Both axles and both sides
  // must start on the same piece of road.
  for (const along of [-0.5, 0.5])
    for (const side of [-0.34, 0.34]) {
      const corner = track.sample(s + along, d + side)
      if (
        Math.abs(round(corner.y - point.y)) > 0.21 ||
        Math.abs(d + side) > round(corner.width) - 0.15
      )
        return false
    }
  for (const b of track.solids ?? []) {
    const x = point.x - b.x
    const z = point.z - b.z
    if (Math.abs(x) + Math.abs(z) > b.hx + b.hz + 2) continue
    const c = Math.cos(b.yaw)
    const a = Math.sin(b.yaw)
    if (Math.abs(round(x * c + z * a)) < b.hx + 0.8 && Math.abs(round(x * a - z * c)) < b.hz + 0.8)
      return false
  }
  return true
}

// Separating axes of two boxes, allowing for every chassis in the garage.
// A small margin also covers the rounded nodes used by the simulation.
function clear(list, q) {
  for (let j = list.length - 1; j >= 0; j--) {
    const b = list[j]
    const x = q.x - b.x
    const z = q.z - b.z
    if (Math.abs(x) > 1.6 || Math.abs(z) > 1.6 || Math.abs(q.y - b.y) > 1.5) continue
    const c = Math.abs(q.tx * b.tx + q.tz * b.tz)
    const a = Math.abs(q.tx * b.tz - q.tz * b.tx)
    const wide = 0.46 + 0.4 * c + 0.6 * a
    const long = 0.67 + 0.6 * c + 0.4 * a
    if (Math.abs(x * q.tx + z * q.tz) > wide || Math.abs(x * b.tx + z * b.tz) > wide) continue
    if (Math.abs(x * q.tz - z * q.tx) > long || Math.abs(x * b.tz - z * b.tx) > long) continue
    return false
  }
  return true
}

function position(track, length, progress, d) {
  const s = length + progress
  const p = track.sample(s, d)
  if (!open(track, s, d, p)) return null
  return {
    progress,
    d,
    x: round(p.x),
    y: round(p.y),
    z: round(p.z),
    tx: round(Math.cos(p.yaw)),
    tz: round(Math.sin(p.yaw)),
  }
}

// A moving gate might sweep across the road as the lights go out.
function moving(track, s, length, wide) {
  return track.shapes?.some(l => {
    const h = s - l.s + 1.4
    const occupies = l.moving || (wide ? l.clock : l.wait || l.least)
    return occupies && h - length * Math.floor(h / length) < l.length + 2.8
  })
}

// Mark the full width of a splitter, even where the ends taper. A recovery
// should land on the carriageway and leave room for the tires and the lid.
function islands(track, reserve) {
  const list = []
  const n = track.nodes.length
  for (const l of track.shapes ?? []) {
    if (l.type !== 'split') continue
    const left = round(l.item.d - l.item.width / 2),
      right = round(l.item.d + l.item.width / 2)
    const first = Math.floor((l.s - 0.65) / track.step)
    const last = Math.ceil((l.s + l.length + 0.65) / track.step)
    for (let m = first; m <= last; m++) {
      const k = (m + n) % n
      reserve.left[k] = left - 0.72
      reserve.right[k] = right + 0.72
    }
    list.push({ left, right, from: l.s - 1, size: l.length + 2 })
  }
  return list
}

// Normal rooms have two columns. Leave every safe slot and its exact Wasm
// coordinates untouched. If the grid reaches a splitter, run a column down
// the middle of each free lane. On the inside of a bend consecutive rows
// can then be too close. Move this row and following starters farther back.
const pairs = new WeakMap()
function paired(track, islands) {
  if (pairs.has(track)) return pairs.get(track)
  const length = round(track.length)
  const list = []
  let shift = 0
  for (let seat = 0; seat < 31; seat++) {
    const side = seat % 2 ? 1 : -1
    const mark = 0.48 + Math.floor(seat / 2) * 1.28 + (seat % 2) * 0.18
    let q
    for (; mark + shift < length - 3; shift += 0.12) {
      const progress = -round(mark + shift)
      const s = length + progress
      if (moving(track, s, length, false)) continue
      const split = islands.find(b => {
        const distance = s - b.from
        return distance - Math.floor(distance / length) * length < b.size
      })
      let d = side * 0.67
      if (split) {
        const width = round(track.sample(s).width)
        d = round((side * width + (side < 0 ? split.left : split.right)) * 0.5)
      }
      const candidate = position(track, length, progress, d)
      if (!candidate) continue
      if (!shift && !split) {
        // Existing starting rows are already staggered and use the exact
        // nominal chassis sizes, so do not widen clear rows on curves.
        if (
          list.some(
            o =>
              (o.x - candidate.x) ** 2 + (o.z - candidate.z) ** 2 < 1.06 ** 2 &&
              Math.abs(o.y - candidate.y) < 1.5,
          )
        )
          continue
        candidate.stock = true
      } else if (!clear(list, candidate)) continue
      q = candidate
      break
    }
    if (!q) break
    list.push(q)
  }
  pairs.set(track, list)
  return list
}

const grids = new WeakMap()
function spots(track, count) {
  const list = []
  const length = round(track.length)
  for (let row = 0; list.length < count; row++) {
    const behind = round(0.66 + ROW * row)
    if (behind > length - 3)
      throw RangeError('This road has too little space for the starting grid.')
    const s = length - behind
    if (moving(track, s, length, true)) continue
    const middle = track.sample(s)
    const columns = Math.min(9, Math.floor(((round(middle.width) - 0.69) * 2) / COLUMN) + 1)
    for (let k = 0; k < columns && list.length < count; k++) {
      // Fill the middle first so even the last partial row can get away.
      const lane = (columns & 1 ? Math.ceil(k / 2) : Math.floor(k / 2) + 0.5) * (k % 2 ? 1 : -1)
      const d = round(lane * COLUMN)
      const progress = -round(behind + k * 0.018)
      const q = position(track, length, progress, d)
      if (q && clear(list, q)) list.push(q)
    }
  }
  grids.set(track, list)
  return list
}

export function startingGrid(track, data, count) {
  const { slot, reserve } = data
  const blocked = islands(track, reserve)
  const two = count <= 31 ? paired(track, blocked) : null
  const old = grids.get(track)
  const list =
    two && two.length >= count ? two : old && old.length >= count ? old : spots(track, count)
  // Keep the player in the pack, never half a lap behind on the short
  // circuits. A centre slot gives a long view even in a full row.
  let player = count <= 31 ? count - 1 : 0
  let best = Infinity
  if (count > 31)
    for (let k = 0; k < Math.ceil(count * 0.72); k++) {
      const gap = Math.abs(-list[k].progress - BACK) + Math.abs(list[k].d) * 2
      if (gap < best) {
        best = gap
        player = k
      }
    }
  for (let k = 0; k < count; k++) {
    if (list[k].stock) continue
    const i = k === player ? 0 : k < player ? k + 1 : k
    slot.position[i] = k + 1
    slot.progress[i] = list[k].progress
    slot.lane[i] = list[k].d
  }
}
