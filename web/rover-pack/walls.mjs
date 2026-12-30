// The walls of a house that do not face the road: a circuit turns back, and then
// one sees them. Windows with sills, a back door, a drainpipe, firewood, a vent.
// Everything is flat parts in the mesh of the house, about 20 triangles a window.

const SNOW = 0xf2f6fc
const DARK = 0x33424f

/**
 * Dress one wall. `b` is a batch, `to(a, y, out)` gives a point: `a` along the wall
 * from its middle, `y` up from the ground, `out` in front of the wall.
 * o: { wide, high, roll, lit, warm, frame, snow, door, wood, fine }.
 */
export function dress(b, to, o) {
  const { wide, high, roll, lit = 0.35, warm, frame = 0xe4dfd2, snow = false, fine = true } = o
  /** A flat part from (a0, y0) to (a1, y1), `out` in front of the wall. */
  const flat = (a0, y0, a1, y1, out, colour, matter) =>
    b.quad(to(a0, y0, out), to(a1, y0, out), to(a1, y1, out), to(a0, y1, out), colour, matter)
  /** A part that stands out of the wall: front, top, bottom and ends. */
  const slab = (a, y, w, h, out, colour, matter, top = colour, topMatter = matter) => {
    const [a0, a1, y0, y1] = [a - w / 2, a + w / 2, y - h / 2, y + h / 2]
    flat(a0, y0, a1, y1, out, colour, matter)
    b.quad(to(a0, y1, 0), to(a1, y1, 0), to(a1, y1, out), to(a0, y1, out), top, topMatter)
    b.quad(to(a0, y0, 0), to(a1, y0, 0), to(a1, y0, out), to(a0, y0, out), colour, matter)
    for (const e of [a0, a1])
      b.quad(to(e, y0, 0), to(e, y0, out), to(e, y1, out), to(e, y1, 0), colour, matter)
  }
  const pane = (a, y, w, h, on) => {
    flat(a - w / 2 - 0.08, y - h / 2 - 0.08, a + w / 2 + 0.08, y + h / 2 + 0.08, 0.025, frame, 10)
    flat(a - w / 2, y - h / 2, a + w / 2, y + h / 2, 0.045, on ? warm : DARK, on ? 23 : 17)
    if (fine) {
      flat(a - 0.025, y - h / 2, a + 0.025, y + h / 2, 0.065, frame, 10)
      flat(a - w / 2, y + h * 0.16 - 0.025, a + w / 2, y + h * 0.16 + 0.025, 0.065, frame, 10)
    }
    const sill = y - h / 2 - 0.1
    slab(a, sill, w + 0.26, 0.09, 0.17, 0xb9b4a8, 9, snow ? SNOW : 0xb9b4a8, snow ? 5 : 9)
    // A little heap of snow lies on the sill, not a flat board.
    if (snow)
      b.quad(
        to(a - w / 2 - 0.08, sill + 0.04, 0.16),
        to(a + w / 2 + 0.08, sill + 0.04, 0.16),
        to(a + w / 2 - 0.02, sill + 0.15, 0.03),
        to(a - w / 2 + 0.02, sill + 0.15, 0.03),
        SNOW,
        5,
      )
  }

  const across = Math.max(1, Math.round((wide - 0.5) / 1.75))
  const step = (wide - 0.4) / across
  const place = q => (q + 0.5) * step - (wide - 0.4) / 2
  const floors = Math.max(1, Math.floor((high - 0.5) / 2.15))
  const way = o.door ? Math.floor(roll() * across) : -1
  for (let f = 0; f < floors; f++) {
    const y = 1.55 + f * ((high - 0.7) / floors)
    for (let q = 0; q < across; q++) {
      if (f === 0 && q === way) continue
      // Some places stay empty, so that no two walls are the same.
      const luck = roll()
      if (luck < 0.14 && across > 1) continue
      const small = luck > 0.8
      pane(place(q), y + (small ? 0.2 : 0), small ? 0.55 : 0.85, small ? 0.6 : 1.15, roll() < lit)
    }
  }
  if (way >= 0) {
    const a = place(way)
    const colour = [0x6b2f28, 0x2c4c40, 0x33465f, 0x5d4228][Math.floor(roll() * 4)]
    flat(a - 0.56, -0.3, a + 0.56, 2.14, 0.03, frame, 10)
    slab(a, 0.88, 0.94, 2.36, 0.06, colour, 19)
    flat(a - 0.26, 1.3, a + 0.26, 1.8, 0.075, warm, 23)
    slab(a, 0.02, 1.35, 0.24, 0.75, 0x9a9894, 8, snow ? SNOW : 0x9a9894, snow ? 5 : 8)
    slab(a, 2.36, 1.5, 0.1, 0.7, 0x5a4a3e, 19, snow ? SNOW : 0x5a4a3e, snow ? 5 : 19)
    slab(a + 0.78, 1.95, 0.13, 0.22, 0.16, warm, 16)
  }
  // The gutter, and the pipe that comes down from it at one end.
  slab(0, high - 0.12, wide + 0.1, 0.1, 0.13, 0x59615f, 10)
  const end = (roll() < 0.5 ? -1 : 1) * (wide / 2 - 0.22)
  slab(end, high / 2 - 0.2, 0.09, high + 0.1, 0.12, 0x6a716e, 10)
  if (!fine) return
  for (const y of [high * 0.3, high * 0.72]) slab(end, y, 0.17, 0.05, 0.135, 0x474d4b, 10)
  if (o.wood) {
    // Firewood under a small roof.
    const a = -Math.sign(end) * (wide / 2 - 0.95)
    slab(a, 0.42, 1.3, 1.1, 0.42, 0x8a6a48, 19, 0x6e5238, 19)
    for (let q = 0; q < 5; q++)
      flat(a - 0.62, 0.02 + q * 0.2, a + 0.62, 0.05 + q * 0.2, 0.435, 0x3b2a1e, 16)
    slab(a, 1.08, 1.5, 0.08, 0.6, 0x4d4640, 10, snow ? SNOW : 0x4d4640, snow ? 5 : 10)
  } else {
    slab(-Math.sign(end) * (wide / 2 - 0.6), 0.9, 0.42, 0.55, 0.2, 0x8d938f, 10)
    slab(-Math.sign(end) * (wide / 2 - 0.45), high - 0.75, 0.3, 0.22, 0.1, 0x4a5150, 10)
  }
}

/**
 * Dress the back and both ends of a house from the game's own maker of houses.
 * r: its frame, `at(along, up, deep)`; the front stands at depth `front`.
 */
export function around(r, { w, h, deep, front = 0, ends = true, ...o }) {
  dress(r.main, (a, y, out) => r.at(a, y, deep + out), { wide: w, high: h, door: true, ...o })
  if (!ends) return
  const mid = (front + deep) / 2
  for (const q of [-1, 1])
    dress(r.main, (a, y, out) => r.at(q * (w / 2 + out), y, mid + a), {
      wide: deep - front,
      high: h,
      wood: false,
      ...o,
      door: false,
    })
}
