import { STEEL, TAU, WHITE } from './stage.mjs'

// Stripes follow the actual racing surface. A node at a time matters on
// banked turns, where a chord would cut through the asphalt.
function kerbs({ track, W, n, event }) {
  const { nodes, length, step } = track
  const count = nodes.length
  const edge = (node, side, offset) =>
    W.up(track.sample(node.s, side * (node.width - offset)), 0.014)
  for (let k = 0; k < count; k++) {
    const a = nodes[k]
    if (Math.abs(a.curve) < 0.026 || a.under || n.covered(a.s)) continue
    const b = nodes[(k + 1) % count]
    const side = Math.sign(a.curve)
    const colour = Math.floor(a.s / Math.max(0.95, step * 2)) % 2 ? WHITE : event.colour
    const p = edge(a, side, 0.48)
    const q = edge(a, side, 0.055)
    const r = edge(b, side, 0.055)
    const t = edge(b, side, 0.48)
    const out = n.batch('structure', p)
    if (side > 0) out.quad(p, q, r, t, colour)
    else out.quad(q, p, t, r, colour)
  }
  // Braking markers count down in tens of metres into the fastest bends.
  for (const [i, turn] of track.corners.entries()) {
    const previous = track.corners[(i + track.corners.length - 1) % track.corners.length]
    const run = (turn.enter - previous.exit + length) % length
    if (run < 42) continue
    for (let j = 1; j <= 3; j++) {
      const s = turn.enter - 10 * j
      if (s < 3 || n.covered(s)) continue
      const p = n.edge(s, -Math.sign(turn.angle), 0.36)
      const box = (x, y, z, w, h, d, c) =>
        n.batch('structure', p).box(W.turn(p, x, y, -z), w, h, d, p.yaw, c, 16)
      box(0, 0.59, 0, 0.065, 1.2, 0.065, STEEL)
      box(0, 1.1, 0, 0.77, 0.6, 0.1, WHITE)
      for (let k = 0; k < j; k++)
        box((k - (j - 1) / 2) * 0.18, 1.1, 0.053, 0.1, 0.37, 0.013, j === 1 ? 0xdb2528 : STEEL)
    }
  }
}

function pits({ start, fixed, event, low, track }) {
  // Three teams per side. Their shutters, glass race control floor and
  // roof colours remain readable approaching the flag at full speed.
  for (const side of [-1, 1]) {
    if (side === 1 && [52, 54].includes(track.id)) continue
    for (let i = 0; i < 3; i++) {
      const p = start((i - 1) * 7.3 + 4, side * 8.3)
      const k = fixed(p)
      const c = [event.colour, 0x205eb3, 0xe54a22][(i + (side > 0 ? 0 : 1)) % 3]
      k.box(0, -0.8, 0, 3.8, 2.4, 7.28, 0x777b7a, 9)
      if (side === 1) {
        k.box(0.14, 1.45, 0, 3.5, 2.4, 7.26, WHITE, 9)
        k.box(-1.63, 1.29, 0, 0.07, 1.9, 6.62, STEEL, 10)
        k.box(-1.69, 1.15, 0, 0.07, 1.63, 6.36, 0x758799, 10)
        k.box(-1.75, 1.16, 0, 0.2, 1.82, 0.2, WHITE, 10)
        k.box(-1.84, 2.37, 0, 0.8, 0.23, 7.23, c)
        k.box(0, 3.25, 0, 3.71, 1.42, 7.2, 0x344e62, 10)
        k.box(0, 4.04, 0, 4.3, 0.2, 7.29, WHITE)
        for (const z of [-3.49, 0, 3.49]) k.box(-1.86, 3.26, z, 0.08, 1.41, 0.08, 0x94abba, 10)
        fixed(p, 'light').box(-1.92, 2.24, 0, 0.24, 0.045, 6.72, 0xffdb84)
      } else {
        for (let j = 0; j < 5; j++) {
          const x = 1.4 - 0.67 * j
          k.box(x, 0.43 + j * 0.32, 0, 0.68, 0.27, 7.26, 0x555e67, 9)
          k.box(x, 0.61 + j * 0.32, 0, 0.48, 0.1, 7.21, j % 2 ? WHITE : c)
          if (!low)
            for (let seat = 0; seat < 8; seat++) {
              const z = -3.05 + seat * 0.88
              k.box(x - 0.13, 0.76 + j * 0.32, z, 0.09, 0.29, 0.69, j % 2 ? WHITE : c)
            }
        }
        for (const z of [-3.45, 3.45]) {
          k.rod([-1.8, 0.24, z], [-1.8, 4.6, z], 0.075, STEEL)
          k.rod([-1.8, 4.6, z], [0.87, 3.8, z], 0.046, STEEL)
        }
        k.box(0, 3.76, 0, 4.4, 0.11, 7.27, WHITE)
        k.box(2.18, 3.69, 0, 0.14, 0.29, 7.27, c)
        fixed(p, 'light').box(2.1, 3.54, 0, 0.1, 0.07, 7.1, 0xffecc6)
      }
    }
  }
}

export function paddock(kit) {
  kerbs(kit)
  pits(kit)
}

// Two irregular skylines around the route. Every column starts beyond
// its supporting plane of the road, including the edges of switchbacks.
// The windward side keeps more snow and the steep faces expose their rock.
function ridges({ n, track, low, W }) {
  const out = n.batch('ridge')
  const roll = W.dice(track.id * 7349)
  const count = low ? 168 : 320
  const rows = low ? 5 : 8
  const floor = n.seaLevel - 4
  const ash = track.id === 68
  const snow = ash ? 0xce8354 : 0xf6fbff
  const blue = ash ? 0x9c5542 : 0x73869b
  const dark = ash ? 0x563134 : 0x425666
  const top = Math.max(...track.nodes.map(p => p.floor))
  const phase = roll() * TAU
  const support = Array.from({ length: count }, (_, j) => {
    const a = (TAU * j) / count
    const x = Math.cos(a),
      z = Math.sin(a)
    let outer = 0
    for (const q of track.nodes)
      outer = Math.max(outer, (q.x - n.center.x) * x + (q.z - n.center.z) * z)
    return { outer, x, z, a }
  })
  for (let layer = 0; layer < 2; layer++) {
    const mass = support.map(({ x, z, a, outer }) => {
      const wave = (k, v = 0) => Math.sin(k * a + phase + v + layer * 2)
      const high =
        7 * wave(5, 0.4) + 6 * wave(9) + 3.6 * wave(14, 1) + 2.7 * wave(23) + 1.25 * wave(40)
      const summit = top * (layer ? 0.9 : 0.45) + (layer ? 26 : 12) + high + roll() * 3
      const lee = 1.8 * wave(9) + wave(22) + 3 * wave(14, 2)
      const drift = wave(7) * 4 + wave(24) * 2 + roll() * 1.3
      const pass = Math.max(floor + 4, summit)
      const foot = outer + (layer ? 29 : 8) + 2 * wave(14)
      const above = top * 0.73 + 18 + drift
      return Array.from({ length: rows + 1 }, (_, k) => {
        const t = k / rows
        const v = k > 0 && k < rows ? t + ((roll() - 0.5) * 0.42) / rows : t
        const reach = foot + (layer ? 26 : 19) * v + (k ? lee + roll() * 2 : 0)
        const y = floor + (pass - floor) * v
        const p = W.vec(n.center.x + reach * x, y, n.center.z + reach * z)
        // Smooth across the snow line and share the normals at each ridge.
        const snowline = Math.max(0, Math.min(1, (y - above + 4.2) / 7))
        const c = W.tone(layer ? blue : dark)
          .clone()
          .lerp(W.tone(snow), snowline)
        c.multiplyScalar(0.82 + 0.23 * wave(24) + roll() * 0.09)
        return out.vertex(p, c, 12, a * (n.radius + 30) * 0.18, y * 0.17 + wave(14) * 0.3)
      })
    })
    for (let j = 0; j < count; j++) {
      const a = mass[j],
        b = mass[(j + 1) % count]
      for (let k = 0; k < rows; k++) {
        out.face(a[k], b[k], b[k + 1], a[k + 1])
      }
    }
  }
}

// The same firs as on winter roads. Draw them in the existing tree
// batches, leaving room to read the outside of the next bend.
function treeLine({ n, W, track, low }) {
  const roll = W.dice(2301 + track.id * 17)
  const spacing = low ? 10 : 6
  const ash = track.id === 68
  for (let s = 8; s < track.length; s += spacing * (0.76 + roll() * 0.55)) {
    if (n.covered(s)) continue
    const side = roll() < 0.5 ? 1 : -1
    const marker = n.edge(s, side, 0.21)
    const out = n.batch('structure', marker)
    out.rod(W.up(marker, -0.18), W.up(marker, 1.09), 0.049, STEEL, 10, 0.043, 5)
    out.box(W.up(marker, 0.92), 0.145, 0.38, 0.12, marker.yaw, WHITE, 16)
    out.box(W.up(marker, 1), 0.158, 0.16, 0.134, marker.yaw, side > 0 ? 0xe53919 : 0xf7ac21, 16)
    if (ash || (track.theme === 'pit' && roll() < 0.7)) continue
    const edge = n.edge(s, side, 2.4 + roll() * 6.7)
    if (!n.clear(edge, 1.7)) continue
    edge.y = n.height(edge.x, edge.z)
    const h = 3.8 + roll() * 4.2
    const snow = track.id === 69 || edge.y > 15
    W.tree(n, edge, h, snow ? 4 : 3)
    if (!low && roll() < 0.42) {
      const smaller = n.edge(s + 2.1, side, 6.5 + roll() * 4)
      if (n.clear(smaller, 1.5)) {
        smaller.y = n.height(smaller.x, smaller.z)
        W.tree(n, smaller, h * 0.78, snow ? 4 : 3)
      }
    }
  }
}

export function massif(kit) {
  ridges(kit)
  treeLine(kit)
}
