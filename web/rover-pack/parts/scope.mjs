// The lidar on top: every step is a taller one. It stands around the sensor of the
// body, or on the roof of a kind that has none. What it tells the driver is in
// scout.mjs; the numbers are in upgrades.mjs.
import { stuff } from './forge.mjs'
import { ALLOY, BLACK, CARBON, DARK, STEEL } from './metal.mjs'

const BACK = Math.PI / 2
// Where it stands: height, depth, radius of the sensor that it covers, and whether the
// roof there is a lid that opens. A head that turns takes it along.
const SPOT = {
  courier: { y: 0.713, z: -0.248, r: 0.052 },
  rookie: { y: 0.578, z: 0.19, r: 0.05, through: true },
  loaf: { y: 0.686, z: 0.175, r: 0.048 },
  pebble: { y: 0.507, z: -0.238, r: 0.034, lid: true },
  picnic: { y: 0.645, z: -0.274, r: 0.034, lid: true },
  pip: { y: 0.575, z: -0.262, r: 0.036 },
  barrow: { y: 0.732, z: 0.235, r: 0.045 },
  cupid: { y: 0.603, z: -0.168, r: 0.036 },
  goose: { y: 0.763, z: -0.2, r: 0.04, head: true },
}
/** Does it sit on the lid, and go with it? */
export const lidded = id => !!SPOT[id]?.lid

export function scope(body, lid, build, accent) {
  const n = build.lidar
  if (!n) return
  const spot = SPOT[body.places.id] ?? { y: body.places.lid.y, z: body.places.mast.z, r: 0.04 }
  const f = spot.lid ? lid : body
  // The shader turns region 18 with the head.
  const on = m => (spot.head ? { ...m, region: 18 } : m)
  const [black, dark, alloy, steel] = [BLACK, DARK, ALLOY, STEEL].map(on)
  const carbon = spot.head ? on(stuff('#26292d', 0.3, 0.2)) : CARBON
  const line = on(accent)
  const glass = on(stuff('#0c1c33', 0.07, 0.72))
  const eye = on(stuff('#2f6fc4', 0.1, 0.5, 0.25))
  const mark = on(stuff('#58b4ff', 0.25, 0, 1.3))
  const { r } = spot
  const turning = make => (spot.head ? make() : f.spin('fan', 'y', make))
  /** One drum: foot, dark glass with a turning eye behind it, a cap with fins. */
  const drum = (y, size, tall) => {
    f.lathe(
      [
        [y, size * 0.96],
        [y + tall * 0.16, size],
        [y + tall * 0.2, size * 0.95],
      ],
      dark,
      30,
      { open: true },
    )
    f.lathe(
      [
        [y + tall * 0.18, size * 0.94],
        [y + tall * 0.76, size * 0.94],
      ],
      glass,
      30,
      { open: true },
    )
    f.at(0, y + tall * 0.47, 0, 0, 0, 0, () =>
      turning(() => {
        for (const a of f.detail ? [0, 2.1, 4.2] : [0])
          f.at(0, 0, 0, 0, a, 0, () =>
            f.box(0, 0, size * 0.93, size * 0.42, tall * 0.4, 0.004, eye),
          )
      }),
    )
    f.lathe(
      [
        [y + tall * 0.74, size * 0.96],
        [y + tall * 0.78, size * 1.02],
        [y + tall * 0.94, size],
        [y + tall, size * 0.86],
        [y + tall, 0.0005],
      ],
      alloy,
      30,
      { open: true },
    )
  }
  f.part(
    'scope',
    { line: 'lidar', where: 'top', title: 'Lidar', mass: 0.4 + n * 0.25, breaks: 8 },
    () =>
      f.at(0, spot.y, spot.z, 0, 0, 0, () => {
        const base = y =>
          f.lathe(
            [
              [y - 0.012, r * 1.24],
              [y + 0.004, r * 1.2],
              [y + 0.008, r * 1.02],
            ],
            black,
            28,
            { open: true },
          )
        base(0)
        if (n === 1) {
          drum(0.004, r * 1.12, 0.062)
          f.torus(0.0175, r * 1.13, 0.0028, line, 28, 5)
        } else if (n === 2) {
          drum(0.004, r * 1.16, 0.062)
          f.torus(0.0675, r * 1.02, 0.0036, line, 28, 6)
          drum(0.07, r * 1.02, 0.054)
        } else if (n === 3) {
          // A dome over two rows of eyes, and an arm with a sensor on each side.
          drum(0.004, r * 1.2, 0.05)
          f.torus(0.0555, r * 1.2, 0.0038, line, 30, 6)
          const rows = [0, 0.25, 0.5, 0.75, 1].map(t => [
            0.058 + Math.sin(t * BACK) * r * 1.12,
            Math.max(0.0005, Math.cos(t * BACK) * r * 1.2),
          ])
          f.lathe(rows, glass, 30, { open: true })
          f.at(0, 0.058 + r * 1.12, 0, 0, 0, 0, () => f.drum(0.001, 0.011, 0.008, alloy, 14, 0.002))
          f.both(s => arm(s, r * 1.2, 0.03, r * 1.2 + 0.05))
        } else {
          // A head on a mast of carbon, held by three stays.
          const tall = 0.115
          f.rod([0, 0, 0], [0, tall, 0], r * 0.62, carbon, 18, r * 0.42)
          f.torus(0.012, r * 0.66, 0.005, line, 24, 6)
          for (const a of f.detail ? [0.52, 2.62, 4.71] : [])
            f.rod(
              [Math.cos(a) * r * 1.12, 0.004, -Math.sin(a) * r * 1.12],
              [Math.cos(a) * r * 0.46, tall * 0.8, -Math.sin(a) * r * 0.46],
              0.0035,
              alloy,
              6,
            )
          f.at(0, tall, 0, 0, 0, 0, () => {
            const [w, h, d] = [0.108, 0.034, 0.042]
            const shape = [
              [-w * 0.55, -d],
              [w * 0.55, -d],
              [w, -d * 0.25],
              [w * 0.94, d],
              [-w * 0.94, d],
              [-w, -d * 0.25],
            ]
            f.at(0, h / 2, 0, BACK, 0, 0, () => f.plate(shape, h, carbon, 0.006))
            // One dark band of glass all along the front, and light in it.
            f.box(0, h * 0.5, -d - 0.001, w * 1.06, h * 0.52, 0.004, glass)
            f.box(0, h * 0.5, -d - 0.0034, w * 0.9, 0.0034, 0.002, mark)
            f.both(s => {
              f.at(s * w * 0.775, h * 0.5, -d * 0.63, 0, -s * 0.592, 0, () =>
                f.box(0, 0, -0.002, w * 0.42, h * 0.52, 0.004, glass),
              )
              f.box(s * w * 0.98, h * 0.5, d * 0.36, 0.006, h * 0.7, d * 0.8, line, 0.002)
            })
            drum(h + 0.002, r * 1.02, 0.046)
          })
        }
        function arm(s, from, y, to) {
          f.rod([s * from * 0.9, y, 0], [s * to, y, 0], 0.0058, alloy, 8)
          f.at(s * to, y - 0.018, 0, 0, 0, 0, () => {
            f.drum(0.018, 0.0165, 0.036, black, 18, 0.003)
            f.lathe(
              [
                [0.009, 0.0171],
                [0.027, 0.0171],
              ],
              glass,
              18,
              { open: true },
            )
            f.drum(0.038, 0.0155, 0.004, line, 18)
          })
          f.at(s * (to + 0.0172), y, 0, 0, 0, -s * BACK, () => f.disc(0.0006, 0.0078, eye, 14))
        }
        if (f.detail > 1 && n < 4)
          f.at(0, 0.003, 0, 0, 0, 0, () => f.bolts(0.002, r * 1.14, 6, 0.0032, steel))
      }),
  )
}
