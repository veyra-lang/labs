// How much of the sky a rover hides from the ground around it.
//
// The answer depends only on the shape of the rover, so it is worked out once,
// as a small picture seen from above: the right half of the rover and the ground
// around it. The shader of the road looks it up. Three heights are kept, because
// a rover that jumps darkens the ground less and more softly.
export const WIDE = 40
export const LONG = 80
/** Metres from the middle of the rover to the edge of the picture: sideways, along. */
export const REACH = [0.82, 0.92]
export const LIFTS = [0, 0.09, 0.3]

/** The rover of the game. `types` passes other shapes with the same names. */
export const COURIER = {
  // The box: half width, front, back, belly, lid.
  body: { x: 0.215, z0: -0.375, z1: 0.375, y0: 0.15, y1: 0.58 },
  // The frame between the wheels hangs lower than the box.
  frame: { x: 0.165, z0: -0.36, z1: 0.36, y0: 0.1, y1: 0.16 },
  wheels: [-0.286, 0, 0.286].map(z => ({
    x: 0.235,
    z,
    r: 0.105,
    half: 0.034,
  })),
}

// Directions over the ground, more of them near the top: every one counts the same
// for light that falls on a flat surface.
const RAYS = 128
const rays = new Float32Array(RAYS * 3)
for (let k = 0; k < RAYS; k++) {
  const r = Math.sqrt((k + 0.5) / RAYS)
  const a = k * 2.399963229728653
  rays[k * 3] = r * Math.cos(a)
  rays[k * 3 + 1] = Math.sqrt(1 - r * r)
  rays[k * 3 + 2] = r * Math.sin(a)
}

/** Does a ray from the ground at (x, z) hit a box? `lift` raises the box. */
function box(b, x, z, dx, dy, dz, lift) {
  // The ground is always below the box, so the ray enters through its height first.
  let near = (b.y0 + lift) / dy
  let far = (b.y1 + lift) / dy
  const a = (-b.x - x) / dx
  const c = (b.x - x) / dx
  near = Math.max(near, Math.min(a, c))
  far = Math.min(far, Math.max(a, c))
  const e = (b.z0 - z) / dz
  const f = (b.z1 - z) / dz
  near = Math.max(near, Math.min(e, f))
  far = Math.min(far, Math.max(e, f))
  return far > near
}
/** The same for a wheel. Its axis lies across the rover. */
function wheel(w, side, x, z, dx, dy, dz, lift) {
  const cz = z - w.z
  const cy = -(w.r + lift)
  const a = dz * dz + dy * dy
  const b = cz * dz + cy * dy
  const c = cz * cz + cy * cy - w.r * w.r * 0.998
  const d = b * b - a * c
  if (d <= 0) return false
  const root = Math.sqrt(d)
  const near = (-b - root) / a
  const far = (-b + root) / a
  if (far <= 0) return false
  const middle = side * w.x
  const p = x + dx * Math.max(0, near) - middle
  const q = x + dx * far - middle
  // Between the two points the ray is inside the round; is it also inside the width?
  return Math.min(p, q) < w.half && Math.max(p, q) > -w.half
}

/**
 * Hidden sky from 0 to 1 for the three heights, and in the fourth channel how
 * much of it a wheel hides: that part also keeps the sun and reflections away.
 */
export function bake(shape = COURIER) {
  const work = baker(shape)
  while (!work.step());
  return work.out
}

/** The same work in rows, so that the menu can do it between two frames. */
export function baker(shape = COURIER) {
  const out = new Uint8Array(WIDE * LONG * 4)
  const boxes = [shape.body, shape.frame].filter(Boolean)
  // A box around everything: most rays miss it, and that is quick to see.
  const all = { x: 0, z0: 0, z1: 0, y0: 0, y1: 0 }
  for (const b of boxes) {
    all.x = Math.max(all.x, b.x)
    all.z0 = Math.min(all.z0, b.z0)
    all.z1 = Math.max(all.z1, b.z1)
    all.y1 = Math.max(all.y1, b.y1)
  }
  for (const w of shape.wheels) {
    all.x = Math.max(all.x, w.x + w.half)
    all.z0 = Math.min(all.z0, w.z - w.r)
    all.z1 = Math.max(all.z1, w.z + w.r)
    all.y1 = Math.max(all.y1, w.r * 2)
  }
  const hits = (x, z, dx, dy, dz, lift) => {
    for (const w of shape.wheels)
      if (wheel(w, 1, x, z, dx, dy, dz, lift) || wheel(w, -1, x, z, dx, dy, dz, lift)) return true
    return false
  }
  const row = j => {
    const z = ((j + 0.5) / LONG) * 2 * REACH[1] - REACH[1]
    for (let i = 0; i < WIDE; i++) {
      const x = (i / (WIDE - 1)) * REACH[0]
      const to = (j * WIDE + i) * 4
      // Fade to nothing at the border of the picture.
      const edge = Math.min(1, (REACH[0] - x) / 0.2, (REACH[1] - Math.abs(z)) / 0.2)
      for (let l = 0; l < 3; l++) {
        const lift = LIFTS[l]
        let hidden = 0
        let round = 0
        for (let k = 0; k < RAYS; k++) {
          const dx = rays[k * 3]
          const dy = rays[k * 3 + 1]
          const dz = rays[k * 3 + 2]
          if (!box(all, x, z, dx, dy, dz, lift)) continue
          if (!l && hits(x, z, dx, dy, dz, lift)) {
            round++
            hidden++
          } else if (
            boxes.some(b => box(b, x, z, dx, dy, dz, lift)) ||
            (l && hits(x, z, dx, dy, dz, lift))
          )
            hidden++
        }
        out[to + l] = Math.round((hidden / RAYS) * 255 * edge)
        if (!l) out[to + 3] = Math.round((round / RAYS) * 255 * edge)
      }
    }
  }
  let j = 0
  return {
    out,
    /** One row. True when the picture is complete. */
    step() {
      if (j < LONG) row(j++)
      return j >= LONG
    },
  }
}
