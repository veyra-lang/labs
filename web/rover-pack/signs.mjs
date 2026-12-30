// Boards at bends. Only a bend where one must slow down has a board, at most
// four a lap: one, two or three arrows for wide, tight and very tight. Every
// island has a board of its own.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const MOST = 4
const TIGHT = 1 / 6 // a radius of six metres
const LEAST = 0.36 // radians: a kink is not a bend

/** Bends that need a board: [{ s, side, arrows }], in the order of the lap. */
export function bends(track) {
  const { nodes, length, step } = track
  const found = []
  let bend = null
  for (const n of nodes) {
    const curve = n.curve || 0
    // One bend goes on while it turns the same way, also where it opens for a moment.
    if (bend && (Math.sign(curve) !== bend.way || Math.abs(curve) < TIGHT * 0.6)) bend = null
    if (!bend && Math.abs(curve) > TIGHT)
      found.push((bend = { from: n.s, way: Math.sign(curve), most: 0, angle: 0, width: n.width }))
    if (!bend) continue
    bend.to = n.s
    bend.most = Math.max(bend.most, Math.abs(curve))
    bend.angle += Math.abs(curve) * step
  }
  return found
    .filter(b => b.angle > LEAST && b.from > 8 && b.to < length - 4)
    .sort((a, b) => b.angle * b.most - a.angle * a.most)
    .slice(0, MOST)
    .sort((a, b) => a.from - b.from)
    .map(b => {
      // Where a rover that goes straight on would meet the edge of the road.
      const r = 1 / b.most
      const reach = r * Math.acos(r / (r + b.width))
      return {
        s: Math.min(b.from + reach, (b.from + b.to) / 2 + 1.5),
        from: b.from,
        way: b.way,
        width: b.width,
        side: -b.way,
        arrows: r < 4 ? 3 : r < 5.1 ? 2 : 1,
      }
    })
}

/** Where the boards stand, for reserve(): [x, z, room]. */
export const boardSpots = (track, list) =>
  list.map(b => {
    const p = track.sample(b.s, b.side * (b.width + 0.62))
    return [p.x, p.z, 0.75]
  })

/** Build the boards with the tools of the game. */
export function signs(n, W, list = bends(n.track)) {
  const { track } = n
  const design = BOARDS[track.region] ?? BOARDS[0]
  for (const b of list) {
    if (n.covered(b.s)) continue
    const p = n.edge(b.s, b.side, 0.62)
    // It looks at the driver who comes, not at the road beside it.
    const before = track.sample(b.from - 2).yaw
    const turn = Math.atan2(Math.sin(p.yaw - before), Math.cos(p.yaw - before))
    p.yaw = before + turn * 0.45
    const low = n.height(p.x, p.z) - p.y
    design(board(n, W, p, clamp(low, -1.4, 0.3)), b.arrows, b.way)
  }
}

/** Tools in the frame of a board: u to the right, v up, w towards the driver. */
function board(n, W, p, low) {
  const at = (u, v, w = 0) => W.turn(p, u, v, -w)
  const main = n.batch('structure', p)
  return {
    n,
    W,
    at,
    low,
    main,
    lit: n.batch('light', p),
    box: (u, v, w, a, b, c, colour, kind = 16, out = main) =>
      out.box(at(u, v, w), a, b, c, p.yaw, colour, kind),
    beam: (a, b, w, h, colour, kind = 16, out = main) =>
      out.beam(at(...a), at(...b), w, h, colour, kind),
    rod: (a, b, r, colour, kind = 16, end = r, sides = 8, out = main) =>
      out.rod(at(...a), at(...b), r, colour, kind, end, sides),
  }
}

/** Arrows side by side. `way` is 1 when they point to the right. */
function arrows(k, many, way, { v, size, gap, thick, w, colour, kind = 16, out }) {
  for (let q = 0; q < many; q++) {
    const u = (q - (many - 1) / 2) * gap
    const tip = [u + (way * size) / 2, v, w]
    for (const up of [-1, 1])
      k.beam(tip, [u - (way * size) / 2, v + up * size * 0.8, w], thick, 0.03, colour, kind, out)
  }
}

/** Garden Quay: white enamel in a steel frame on two stone feet. */
function garden(k, many, way) {
  const wide = 0.5 + many * 0.52
  for (const u of [-wide * 0.36, wide * 0.36]) {
    k.box(u, (k.low + 0.34) / 2, 0, 0.3, 0.34 - k.low, 0.3, 0xd9d4c8, 9)
    k.rod([u, 0.3, 0], [u, 1.32, 0], 0.03, 0x39424a, 10)
  }
  k.box(0, 0.98, 0.05, wide + 0.08, 0.72, 0.04, 0x39424a, 10)
  k.box(0, 0.98, 0.075, wide, 0.64, 0.03, 0xf6f3ea, 16)
  arrows(k, many, way, { v: 0.98, size: 0.3, gap: 0.5, thick: 0.1, w: 0.1, colour: 0xe2601e })
}

/** Sandbar: three old planks on crooked posts, and a net float on a rope. */
function beach(k, many, way) {
  const wide = 0.62 + many * 0.54
  const posts = [-wide * 0.38, wide * 0.38]
  posts.forEach((u, q) => {
    const top = [u + (q ? 0.07 : -0.04), 1.5 - q * 0.16, -0.02]
    k.rod([u, k.low - 0.4, 0], top, 0.062, 0xa88a68, 11, 0.05, 7)
    for (let r = 0; r < 3; r++)
      k.rod([u, 1.24 + r * 0.035, 0], [u, 1.27 + r * 0.035, 0], 0.075, 0xe6d8b8, 14)
  })
  for (let q = 0; q < 3; q++) {
    const lean = (q - 1) * 0.02
    k.beam(
      [-wide / 2 - (q % 2) * 0.07, 0.72 + q * 0.225 - lean, 0.07],
      [wide / 2 + (q === 1 ? 0.09 : 0), 0.72 + q * 0.225 + lean, 0.07],
      0.045,
      0.2,
      [0x3f9d98, 0x57b0a6, 0x378c8c][q],
      19,
    )
  }
  arrows(k, many, way, { v: 0.95, size: 0.3, gap: 0.52, thick: 0.095, w: 0.11, colour: 0xfff6e2 })
  const u = way * (wide * 0.38 + 0.02)
  k.rod([u, 1.34, 0.08], [u, 0.62, 0.12], 0.008, 0xe6d8b8, 14)
  const rows = [
    [0.03, 0.62],
    [0.12, 0.54],
    [0.13, 0.42],
    [0.08, 0.32],
    [0.02, 0.29],
  ]
  for (let q = 0; q + 1 < rows.length; q++)
    k.rod(
      [u, rows[q][1], 0.13],
      [u, rows[q + 1][1], 0.13],
      rows[q][0],
      q === 1 ? 0xf4efe2 : 0xe4572e,
      16,
      rows[q + 1][0],
      10,
    )
}

/** Fern Hollow: a split log with a point, on two trunks with moss. */
function forest(k, many, way) {
  const wide = 0.5 + many * 0.52
  for (const u of [-wide * 0.34, wide * 0.34]) {
    k.rod([u, k.low - 0.4, -0.06], [u, 1.36, -0.06], 0.09, 0x7a5a3e, 11, 0.075, 9)
    k.rod([u, 1.35, -0.06], [u, 1.42, -0.06], 0.1, 0x5c7a35, 13, 0.05, 9)
  }
  const y = 0.96
  k.box(0, y, 0.05, wide, 0.52, 0.09, 0xb98a55, 19)
  // The end in the direction of the bend is cut to a point.
  const tip = [way * (wide / 2 + 0.27), y, 0.05]
  for (const up of [-1, 1])
    k.beam([way * (wide / 2 - 0.02), y + up * 0.17, 0.05], tip, 0.18, 0.088, 0xb98a55, 19)
  k.box(0, y + 0.275, 0.05, wide * 0.98, 0.045, 0.12, 0x5c7a35, 13)
  arrows(k, many, way, { v: y, size: 0.27, gap: 0.5, thick: 0.085, w: 0.11, colour: 0xfaf0da })
}

/** Blue Hour: a red cloth between two poles, as on a ski run. */
function snow(k, many, way) {
  const wide = 0.44 + many * 0.5
  for (const u of [-1, 1]) {
    k.rod([(u * wide) / 2, k.low - 0.2, 0], [(u * wide) / 2, 1.62, 0], 0.028, 0xf4f4f2, 16)
    k.rod([(u * wide) / 2, 1.3, 0], [(u * wide) / 2, 1.62, 0], 0.031, 0xd3302a, 16)
    k.rod([(u * wide) / 2, k.low - 0.1, 0], [(u * wide) / 2, 0.22, 0], 0.2, 0xffffff, 5, 0.05, 9)
  }
  // The cloth hangs in a shallow fold.
  const parts = 6
  for (let q = 0; q < parts; q++) {
    const a = q / parts - 0.5
    const b = (q + 1) / parts - 0.5
    const deep = t => -0.09 * Math.cos(t * Math.PI)
    k.beam(
      [a * wide, 0.94, deep(a)],
      [b * wide, 0.94, deep(b)],
      0.012,
      0.66,
      q % 2 ? 0xd4322b : 0xcb2c27,
      14,
    )
  }
  arrows(k, many, way, { v: 0.94, size: 0.3, gap: 0.48, thick: 0.095, w: 0.03, colour: 0xffffff })
}

/** Port Ember: arrows of light in a steel frame on a concrete block. */
function port(k, many, way) {
  const { W, n, lit, at } = k
  const wide = 0.44 + many * 0.54
  k.box(0, (k.low + 0.36) / 2, 0, wide * 0.8, 0.36 - k.low, 0.42, 0x9a9c9d, 9)
  k.box(0, 0.4, 0, wide * 0.8, 0.06, 0.43, 0xe7b325, 10)
  for (const u of [-wide * 0.3, wide * 0.3]) k.box(u, 0.8, -0.05, 0.07, 0.9, 0.07, 0x2c3238, 10)
  k.box(0, 1.04, 0, wide, 0.74, 0.08, 0x191d21, 10)
  k.box(0, 1.44, 0.03, wide + 0.08, 0.05, 0.2, 0x2c3238, 10)
  const colour = W.tone(0xffa62b, 2.7)
  arrows(k, many, way, { v: 1.04, size: 0.32, gap: 0.52, thick: 0.06, w: 0.06, colour, out: lit })
  n.spark(at(0, 1.04, 0.1), 0xffa62b, 0.5 + many * 0.28, 0.2)
}

/** The New Year island: red boards under snow with small bulbs along the arrows. */
function fair(k, many, way) {
  const { W, n, lit, at } = k
  const wide = 0.5 + many * 0.52
  for (const u of [-wide * 0.36, wide * 0.36]) {
    k.rod([u, k.low - 0.3, -0.05], [u, 1.4, -0.05], 0.055, 0x6b4a32, 11, 0.05, 8)
    k.rod([u, 1.4, -0.05], [u, 1.48, -0.05], 0.075, 0xffffff, 5, 0.03, 8)
  }
  for (let q = 0; q < 3; q++)
    k.box(0, 0.73 + q * 0.215, 0.03, wide, 0.205, 0.05, [0xa82a24, 0xb4302a, 0x9f2722][q], 19)
  k.box(0, 1.3, 0.02, wide + 0.05, 0.1, 0.14, 0xffffff, 5)
  arrows(k, many, way, { v: 0.95, size: 0.3, gap: 0.5, thick: 0.075, w: 0.07, colour: 0xfff3dc })
  const glow = W.tone(0xffc46a, 2.6)
  for (let q = 0; q < many; q++)
    for (const [a, b] of [
      [0.5, 0],
      [0, 0.4],
      [-0.5, 0.8],
      [0, -0.4],
      [-0.5, -0.8],
    ]) {
      const u = (q - (many - 1) / 2) * 0.5 + way * a * 0.3
      const c = at(u, 0.95 + b * 0.3, 0.1)
      lit.box(c, 0.03, 0.03, 0.03, 0, glow, 16)
    }
  n.spark(at(0, 0.95, 0.12), 0xffb45c, 0.4 + many * 0.2, 0.2)
}

const BOARDS = [garden, beach, forest, snow, port, fair]
