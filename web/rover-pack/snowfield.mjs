// How deep the snow lies on a road, in metres above the hard road below it.
//
// The rovers drive on the hard road, so their wheels sink into the snow by this
// depth. The picture of the depth is made once per circuit: thin where one
// drives, deep at the sides, drifts on the side the wind comes over, a tongue
// across the inside of a bend, round edges beside paving. No browser code.
//
// In a town the snow is thin and wet: asphalt shows through, and every wheel cuts
// a dark line into it. Open country has deep white snow.
//
// A circuit may change it: track.snow = { depth, wind, thaw, town, at }
//   depth  factor for the thickness, 1 is a normal winter road
//   wind   direction in radians, from which the snow is blown
//   thaw   0 frost to 1 slush
//   town   0 open country to 1 town, a number or a function of s
//   at(s, d, metres, road) returns the metres it wants instead

export const DEEP = 0.2 // metres at the largest value of the picture
export const HALF = 4.45 // metres on each side of the middle
const MOST = 0.125 // a wheel is 21 cm high
const THAW = { Snowdrift: 0.3, 'Grey Melt': 0.9 }
const SNOW = 5
const ICE = 6
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const soft = (a, b, v) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Smooth noise from 0 to 1 that repeats along s after `turns` cells. */
function cloth(seed, turns) {
  const table = new Float32Array(turns * 64)
  for (let k = 0; k < table.length; k++) {
    let h = Math.imul(k + seed * 7919, 374761393)
    h = Math.imul((h ^ (h >>> 13)) + 668265263, 1274126177)
    table[k] = ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  return (a, b) => {
    const i = Math.floor(a)
    const j = Math.floor(b)
    let x = a - i
    let y = b - j
    x = x * x * (3 - 2 * x)
    y = y * y * (3 - 2 * y)
    const here = (((i % turns) + turns) % turns) * 64
    const next = ((((i + 1) % turns) + turns) % turns) * 64
    const low = j & 63
    const high = (j + 1) & 63
    const p = table[here + low] + (table[next + low] - table[here + low]) * x
    const q = table[here + high] + (table[next + high] - table[here + high]) * x
    return p + (q - p) * y
  }
}

/** Does any part of the road have snow? */
export function snowy(track) {
  for (const node of track.nodes)
    for (const d of [-0.8, 0, 0.8])
      if (track.sample(node.s, d * node.width).surface === SNOW) return true
  return false
}

/** 0 frost to 1 slush. */
export function thawOf(track) {
  return track.snow?.thaw ?? THAW[track.name] ?? { slush: 0.75, lights: 0.1 }[track.theme] ?? 0
}

/** Where a circuit runs through a town, 0 to 1 along s. */
export function townOf(track) {
  const own = track.snow?.town
  if (typeof own === 'function') return own
  if (own !== undefined) return () => own
  if (track.name === 'Snowdrift' || !['lights', 'slush'].includes(track.theme)) return () => 0
  if (track.theme === 'slush') return () => 1
  // A town around the start and one or two quarters more, with fields between them.
  const parts = track.length > 220 ? 3 : 2
  return s => soft(-0.35, 0.15, Math.cos((s / track.length) * Math.PI * 2 * parts))
}

/** The hard ground that shows where wheels have worn the snow away. */
export function bedOf(track) {
  const votes = new Map()
  for (let k = 0; k < track.nodes.length; k += 3) {
    const surface = track.sample(track.nodes[k].s, 0).surface
    if (surface < 3 || surface > 5) votes.set(surface, (votes.get(surface) ?? 0) + 1)
  }
  let best = track.theme === 'ice' ? ICE : 0
  let most = 0
  for (const [surface, count] of votes)
    if (count > most) {
      most = count
      best = surface
    }
  return best
}

/**
 * The picture: four bytes for every 12 cm of road.
 *   red    depth, 255 is DEEP
 *   green  slope across the road, 128 is flat, 255 is a slope of one
 *   blue   slope along the road
 *   alpha  on bare road: how close the snow is, 255 at its edge, 0 from half a metre
 */
export function snowField(track, { cols = 72 } = {}) {
  const cell = (HALF * 2) / cols
  const rows = Math.max(8, Math.round(track.length / cell))
  const cs = track.length / rows
  const size = cols * rows
  const groomed = track.plan?.groomed === true
  const taste = track.snow ?? {}
  const thaw = thawOf(track)
  const amount = (taste.depth ?? 1) * (1 - 0.45 * thaw)
  const town = townOf(track)
  const wind = taste.wind ?? (track.id ?? 0) * 2.399 + 0.7
  const on = new Uint8Array(size)
  const width = new Float32Array(rows)
  const yaw = new Float32Array(rows)
  const bend = new Float32Array(rows)
  for (let r = 0; r < rows; r++) {
    const s = (r + 0.5) * cs
    const road = track.sample(s)
    width[r] = road.width
    yaw[r] = road.yaw
    bend[r] = road.curve || 0
    for (let c = 0; c < cols; c += 2) {
      const d = (c + 1) * cell - HALF
      // Beyond the edge the snow goes on as it is at the edge.
      const w = road.width - 0.02
      const i = r * cols + c
      on[i] = on[i + 1] = track.sample(s, clamp(d, -w, w)).surface === SNOW ? 1 : 0
    }
  }
  // Turbo pads stay free.
  for (const pad of track.boosts ?? []) {
    const a = Math.floor((pad.s - pad.length / 2 - 0.1) / cs)
    const b = Math.ceil((pad.s + pad.length / 2 + 0.1) / cs)
    for (let r = a; r < b; r++)
      for (let c = 0; c < cols; c++)
        if (Math.abs((c + 0.5) * cell - HALF - pad.d) < pad.width / 2 + 0.1)
          on[(((r % rows) + rows) % rows) * cols + c] = 2
  }
  const inside = distance(on, false) // from snow to the nearest bare cell
  const outside = distance(on, true) // from bare road to the nearest snow

  /** Metres to the nearest cell with this value, along rows, columns and diagonals. */
  function distance(field, value) {
    const far = 99
    const out = new Float32Array(size).fill(far)
    for (let i = 0; i < size; i++) if ((field[i] === 1) === value) out[i] = 0
    const slant = Math.hypot(cell, cs)
    const at = (r, c) => (c < 0 || c >= cols ? far : out[(((r % rows) + rows) % rows) * cols + c])
    // Two turns, because the road is a ring.
    for (let k = 0; k < rows * 2; k++) {
      const r = k % rows
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        out[i] = Math.min(
          out[i],
          at(r, c - 1) + cell,
          at(r - 1, c) + cs,
          at(r - 1, c - 1) + slant,
          at(r - 1, c + 1) + slant,
        )
      }
    }
    for (let k = rows * 2 - 1; k >= 0; k--) {
      const r = k % rows
      for (let c = cols - 1; c >= 0; c--) {
        const i = r * cols + c
        out[i] = Math.min(
          out[i],
          at(r, c + 1) + cell,
          at(r + 1, c) + cs,
          at(r + 1, c + 1) + slant,
          at(r + 1, c - 1) + slant,
        )
      }
    }
    return out
  }

  const turns = metres => Math.max(1, Math.round(track.length / metres))
  const id = (track.id ?? 0) + 1
  const [tongues, waves, lumps, rough] = [3.4, 1.7, 0.62, 0.26].map((m, k) => {
    const n = turns(m)
    const noise = cloth(id * 5 + k, n)
    return (s, d) => noise((s / track.length) * n, d / m + 40)
  })
  const deep = new Float32Array(size)
  const wave = new Float32Array(size)
  for (let r = 0; r < rows; r++) {
    const s = (r + 0.5) * cs
    // Wind across the road: the side it comes from lies in the shelter of the bank.
    const across = Math.sin(wind) * Math.cos(yaw[r]) - Math.cos(wind) * Math.sin(yaw[r])
    const curve = Math.min(1, Math.abs(bend[r]) * 7)
    const inner = Math.sign(bend[r])
    const line = Math.min(s, track.length - s)
    const streets = town(s)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const d = (c + 0.5) * cell - HALF
      wave[i] = waves(s, d)
      // The edge wanders: tongues of snow on the paving, bays in the snow.
      const small = rough(s, d) - 0.5
      const lump = lumps(s, d) - 0.5
      const edge =
        (on[i] === 1 ? inside[i] - cell * 0.5 : cell * 0.5 - outside[i]) +
        0.5 * (wave[i] - 0.5) +
        0.42 * lump +
        0.1 * small
      if (on[i] === 2 || edge <= 0 || outside[i] > 0.62) continue
      // On a ploughed road this texture is just a snow coverage mask.
      // Leave soft colour edges but do not grow mounds or arch the sides.
      if (groomed) {
        deep[i] = 0.013 * soft(0, 0.16, edge)
        continue
      }
      const u = d / width[r]
      const side = Math.abs(u)
      let h = 0.026 + 0.052 * soft(0.42, 0.95, side + 0.2 * (wave[i] - 0.5))
      const lee = soft(0.1, 1, u * across)
      h += 0.075 * lee * soft(0.35, 0.8, tongues(s - u * 1.6, d * 0.4))
      h += 0.05 * curve * soft(0.45, 0.95, u * inner)
      h += 0.02 * (wave[i] - 0.5) + 0.017 * lump * (0.6 + side)
      h = Math.max(0.012, h * amount)
      if (streets > 0) {
        // Swept to the sides, trodden down, melted in patches.
        const thin =
          0.0115 +
          0.012 * (wave[i] - 0.5) +
          0.012 * lump +
          0.045 * soft(0.78, 1, side + 0.12 * (wave[i] - 0.5))
        h += (Math.max(0.002, thin * (taste.depth ?? 1)) - h) * streets
      }
      // The bank beside the road slides over the edge: here a hand wide, there half a metre.
      const slid = 0.06 + 0.5 * soft(0.35, 0.85, tongues(s * 1.7 + 9, d > 0 ? 3 : 8))
      h += 0.055 * soft(slid, -0.05, width[r] - Math.abs(d)) * (1 - 0.35 * thaw)
      if (line < 0.5) h = Math.min(h, 0.006 + 0.02 * soft(0.25, 0.5, line))
      const wanted = taste.at?.(s, d, h, { width: width[r], curve: bend[r] })
      h = wanted ?? (h > 0.07 ? 0.07 + (MOST - 0.07) * Math.tanh((h - 0.07) / (MOST - 0.07)) : h)
      // A round edge, broken here and there.
      const lip = 0.16 + h * 3.4
      const t = clamp(edge / lip + small * 0.4)
      deep[i] = clamp(h, 0, DEEP) * Math.sqrt(1 - (1 - t) * (1 - t))
    }
  }

  // The wind rounds what the cells left square.
  const row = new Float32Array(cols)
  for (let turn = 0; turn < 2; turn++) {
    for (let r = 0; r < rows; r++) {
      const o = r * cols
      for (let c = 0; c < cols; c++) row[c] = deep[o + c]
      for (let c = 1; c < cols - 1; c++)
        deep[o + c] = row[c] * 0.5 + (row[c - 1] + row[c + 1]) * 0.25
    }
    for (let c = 0; c < cols; c++) {
      const first = deep[c]
      let before = deep[(rows - 1) * cols + c]
      for (let r = 0; r < rows; r++) {
        const i = r * cols + c
        const here = deep[i]
        deep[i] = here * 0.5 + (before + (r + 1 < rows ? deep[i + cols] : first)) * 0.25
        before = here
      }
    }
  }
  for (let i = 0; i < size; i++) if (on[i] === 2) deep[i] = 0

  const data = new Uint8Array(size * 4)
  const height = (r, c) =>
    deep[(((r % rows) + rows) % rows) * cols + Math.max(0, Math.min(cols - 1, c))]
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const o = i * 4
      const dx = (height(r, c + 1) - height(r, c - 1)) / (2 * cell)
      const dy = (height(r + 1, c) - height(r - 1, c)) / (2 * cs)
      data[o] = Math.round((deep[i] / DEEP) * 255)
      data[o + 1] = Math.round(128 + clamp(dx, -1, 1) * 127)
      data[o + 2] = Math.round(128 + clamp(dy, -1, 1) * 127)
      // Wind and wheels carry some snow onto bare road, most of it to the sides.
      const side = Math.abs(((c + 0.5) * cell - HALF) / width[r])
      const blown = 0.72 * soft(0.45, 1, side + 0.5 * (wave[i] - 0.5))
      const close = clamp(1 - (outside[i] - cell * 0.5) / 0.5)
      data[o + 3] = on[i] === 1 ? 255 : Math.round(255 * Math.max(close, blown))
    }

  return {
    data,
    cols,
    rows,
    thaw,
    groomed,
    /** 1 when some part of the circuit runs through a town. */
    town: track.nodes.some(node => town(node.s) > 0.5) ? 1 : 0,
    /** Metres of snow at a place. */
    at(s, d) {
      if (groomed) return 0 // no lift at the wheels or the road-to-bank seam
      const y = (s / track.length) * rows - 0.5
      const x = clamp((d + HALF) / cell - 0.5, 0, cols - 1.001)
      const r = Math.floor(y)
      const c = Math.floor(x)
      const a = height(r, c) + (height(r, c + 1) - height(r, c)) * (x - c)
      const b = height(r + 1, c) + (height(r + 1, c + 1) - height(r + 1, c)) * (x - c)
      return a + (b - a) * (y - r)
    },
  }
}
