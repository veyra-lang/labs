// What a rover carries in front: another nose and more lamps. All of it hangs on the
// body. The nose box of a kind (kinds.mjs) lies below its own lamps, and a bull bar,
// a splitter or a cooler in front of it keep their places: see `front`.
import { stuff } from './forge.mjs'
import { ALLOY, BLACK, CARBON, IRON, RED, SOOT, STEEL } from './metal.mjs'

const BACK = Math.PI / 2
const SATIN = stuff('#34373b', 0.4, 0.08)
const BRUSHED = stuff('#c9ced3', 0.34, 0.82)
const GLASS = stuff('#0d1218', 0.08, 0.5)
// Lamps shine a little by day and four times as much in the dark: see light/shade.mjs.
const WARM = stuff('#fff1d6', 0.22, 0, 2.4)
const WHITE = stuff('#f2f7ff', 0.22, 0, 2.6)
const LASER = stuff('#7db8ff', 0.2, 0, 3.4)
const AMBER = stuff('#ff9a1e', 0.3, 0, 1.6)

/** Where things in front of the body stand, for every line that wants to be there. */
export function front(f, build) {
  const { nose, front: free, lamps, hull } = f.places
  // The same numbers as the bull bar in bodywork.mjs.
  const z = Math.min(nose.z - 0.034, free - 0.026) - (f.plan.cooler ? 0.014 : 0)
  const low = nose.y0 - 0.012
  const high = Math.min(nose.y1 + 0.004, (lamps ? lamps[1] - lamps[3] : 0.33) - 0.012)
  const barred = build.kit > 0
  return { z, low, high, barred, w: Math.min(nose.w, hull.w - 0.04), k: nose.w / 0.2 }
}

/** A panel in the plane of the nose: x across, y up, its face looks forwards. */
const facing = (f, x, y, z, turn, make) =>
  f.at(x, y, z, 0, turn, 0, () => f.at(0, 0, 0, 0, Math.PI, 0, make))

export function noses(f, build, accent) {
  const n = build.nose
  if (!n) return
  const { nose, hull, arch } = f.places
  const how = f.plan
  const own = { line: 'nose', where: 'front' }
  const at = front(f, build)
  const { w, k } = at
  // With a cooler in it, the nose is a frame around the cooler.
  const y0 = nose.y0 + 0.004
  const y1 = at.high - (at.barred ? 0.03 : 0.026)
  const h = y1 - y0
  const y = (y0 + y1) / 2
  const z = nose.z - 0.009
  const skin = [SATIN, SATIN, BRUSHED, CARBON, CARBON][n]
  const mid = w * 0.72
  const side = w * 0.36
  f.part('nose', { ...own, title: 'Nose', mass: 0.8, breaks: 6 }, () => {
    const frame = how.cooler
    if (frame)
      for (const q of [-1, 1])
        facing(f, 0, y + q * (h / 2 - 0.006), z, 0, () =>
          f.box(0, 0, 0, mid * 2, 0.012, 0.01, skin, 0.003),
        )
    else
      facing(f, 0, y, z, 0, () =>
        f.plate(
          [
            [-mid, -h * 0.5],
            [mid, -h * 0.5],
            [mid, h * 0.36],
            [mid * 0.86, h * 0.5],
            [-mid * 0.86, h * 0.5],
            [-mid, h * 0.36],
          ],
          0.012,
          skin,
          0.003,
        ),
      )
    // The cheeks go back around the corners.
    f.both(s =>
      facing(f, s * mid, y, z + 0.0005, -s * 0.5, () =>
        f.plate(
          [
            [0, -h * 0.5],
            [-s * side * 0.8, -h * 0.4],
            [-s * side, h * 0.1],
            [-s * side * 0.8, h * 0.36],
            [0, h * 0.36],
          ],
          0.011,
          skin,
          0.003,
        ),
      ),
    )
    const face = z - 0.0062
    const slot = (x, py, wide, tall, look = SOOT) =>
      f.box(x, py, face - 0.0006, wide, tall, 0.0024, look, 0)
    if (frame) {
      f.box(0, y0 + 0.004, face - 0.002, mid * 1.7, 0.004, 0.003, accent)
    } else if (n === 1) {
      // One wide slot with fins, a thin line in the colour of the rover under it.
      slot(0, y + h * 0.1, mid * 1.62, h * 0.4)
      const many = f.detail > 1 ? 9 : 5
      for (let q = 0; q < many; q++)
        f.box(
          (q / (many - 1) - 0.5) * mid * 1.5,
          y + h * 0.1,
          face - 0.002,
          0.004,
          h * 0.4,
          0.004,
          SATIN,
        )
      f.box(0, y - h * 0.3, face - 0.001, mid * 1.62, 0.0045, 0.003, accent)
    } else if (n === 2) {
      for (const q of [-1, 1]) slot(0, y + q * h * 0.14, mid * 1.3, h * 0.15)
      f.both(s => slot(s * mid * 0.83, y, mid * 0.1, h * 0.44, IRON))
      // Rivets all along the edge.
      const many = f.detail > 1 ? 9 : f.detail ? 5 : 0
      for (let q = 0; q < many; q++)
        for (const up of [-0.41, 0.4])
          f.at((q / (many - 1) - 0.5) * mid * 1.74, y + up * h, face, -BACK, 0, 0, () =>
            f.drum(0, 0.0042, 0.0035, STEEL, 8, 0.001),
          )
    } else {
      // Ducts for the brakes with a ring in the colour of the rover.
      const r = Math.min(h * 0.36, 0.03 * k)
      f.both(s =>
        f.at(s * mid * 0.74, y, face, -BACK, 0, 0, () => {
          f.disc(0.0008, r, SOOT, 22)
          f.torus(0.002, r, 0.0042, accent, 26, 7)
          if (f.detail > 1) f.blades(7, 0.004, r * 0.95, 0.006, 0.7, IRON)
        }),
      )
      if (n === 3) {
        slot(0, y, mid * 0.86, h * 0.42)
        for (const q of [-1, 0, 1])
          f.box(0, y + q * h * 0.13, face - 0.002, mid * 0.86, 0.003, 0.004, CARBON)
      }
    }
  })
  if (n >= 3 && !how.arches && !how.cooler)
    // The lip under it. A splitter is a bigger one.
    f.part('chin', { ...own, title: 'Lip', mass: 0.4, breaks: 4.5 }, () => {
      // Between the wheels.
      const { wheel } = f.places
      const wide = Math.min(w * 1.06, wheel.x - wheel.w - 0.007)
      const out = at.barred ? 0.02 : 0.05
      const py = at.barred ? nose.y0 + 0.008 : nose.y0 - 0.004
      f.at(0, py, 0, BACK, 0, 0, () =>
        f.plate(
          [
            [-wide, nose.z + 0.03],
            [-wide * 0.97, z - out * 0.45],
            [-w * 0.7, z - out],
            [w * 0.7, z - out],
            [wide * 0.97, z - out * 0.45],
            [wide, nose.z + 0.03],
          ],
          0.006,
          CARBON,
          0.002,
          accent,
        ),
      )
    })
  if (n < 4) return
  // The race nose: a wedge with an open mouth between the posts of a bull bar.
  if (!how.cooler)
    f.part('snout', { ...own, title: 'Race nose', mass: 0.5, breaks: 4.5 }, () => {
      const [a, b] = [Math.min(mid * 0.46, w * 0.38), Math.min(mid * 0.4, w * 0.34)]
      const long = at.barred ? Math.max(0.05, z - at.z + 0.012) : 0.052
      const [up, down] = [y + h * 0.44, y - h * 0.42]
      const [u, d] = [y + h * 0.2, y - h * 0.4]
      const [p, q] = [z - 0.002, z - long]
      const top = [[-a, up, p], [a, up, p], [b, u, q], [-b, u, q]] // prettier-ignore
      f.face(top, CARBON, 1.15)
      f.face([[a, down, p], [-a, down, p], [-b, d, q], [b, d, q]], BLACK) // prettier-ignore
      f.both(s => {
        const list = [[s * a, down, p], [s * b, d, q], [s * b, u, q], [s * a, up, p]] // prettier-ignore
        f.face(s > 0 ? list : list.reverse(), CARBON)
      })
      f.face([[b, d, q + 0.004], [-b, d, q + 0.004], [-b, u, q + 0.004], [b, u, q + 0.004]], SOOT) // prettier-ignore
      const mesh = f.detail > 1 ? 6 : 3
      for (let i = -mesh; i <= mesh; i++) {
        const x = (i / (mesh + 0.6)) * b
        for (const s of [-1, 1])
          f.rod(
            [x, d, q + 0.002],
            [Math.max(-b, Math.min(b, x + s * (u - d) * 0.7)), u, q + 0.002],
            0.0011,
            STEEL,
            4,
          )
      }
      const ring = [[-b, d, q], [b, d, q], [b, u, q], [-b, u, q], [-b, d, q]] // prettier-ignore
      f.tube(ring, 0.0036, accent, 6, false)
      // Two stripes run over it.
      f.both(s => {
        const x = [0.3, 0.55].map(v => s * v)
        const strip = [
          [x[0] * a, up + 0.0012, p],
          [x[1] * a, up + 0.0012, p],
          [x[1] * b, u + 0.0012, q],
          [x[0] * b, u + 0.0012, q],
        ]
        f.face(s > 0 ? strip : [...strip].reverse(), accent)
      })
      // A strap to pull it out of the mud.
      f.at(0, d - 0.004, q + 0.006, 0, 0, 0, () =>
        f.box(0, -0.006, 0, 0.016, 0.014, 0.004, RED, 0.001),
      )
    })
  // Small wings at the corners, where neither armour nor the race wing has its own.
  if (!how.armour && !how.canards)
    f.both(s =>
      f.part(
        s < 0 ? 'dive-left' : 'dive-right',
        { ...own, title: 'Canards', mass: 0.15, breaks: 4 },
        () => {
          const low = Math.max(hull.y0 + 0.055, arch.y + 0.03, how.hump && how.hump + 0.016)
          for (const [up, wide, long] of [
            [0, 0.05, 0.075],
            [0.04, 0.036, 0.058],
          ])
            f.at(s * (hull.w - 0.016), low + up, hull.z0 + 0.034, 0.3, 0, s * 0.18, () =>
              f.at(0, 0, 0, BACK, 0, 0, () =>
                f.plate(
                  [
                    [0, 0],
                    [s * wide * 0.85, long * 0.42],
                    [s * wide, long],
                    [0, long * 1.04],
                  ],
                  0.0042,
                  CARBON,
                  0.001,
                  accent,
                ),
              ),
            )
        },
      ),
    )
}

// ---- lamps ----
// The rack above the nose: height, depth, half width, and how far from the middle the
// lamps begin, because nothing stands in front of the eyes or of the sensors.
const RACK = {
  courier: [0.628, -0.352, 0.205, 0.116],
  rookie: [0.487, -0.322, 0.19, 0],
  loaf: [0.52, -0.316, 0.19, 0],
  pebble: [0.545, -0.296, 0.19, 0],
  picnic: [0.682, -0.318, 0.2, 0],
  pip: [0.612, -0.336, 0.175, 0],
  barrow: [0.645, -0.318, 0.185, 0],
  cupid: [0.63, -0.25, 0.18, 0],
  goose: [0.607, -0.312, 0.17, 0],
}
export function lamps(f, build) {
  const n = build.lights
  if (!n) return
  const { hull, nose, id } = f.places
  const own = { line: 'lights', where: 'front' }
  const at = front(f, build)
  const ray = n >= 4 ? LASER : n === 3 ? WHITE : WARM
  // Two bars of small lamps under the eyes, on a bull bar if there is one.
  f.part('led', { ...own, title: 'Light bars', mass: 0.2, breaks: 6 }, () => {
    const z = at.barred ? at.z - 0.0125 : nose.z - 0.0135
    const y = at.high - 0.0145
    const [from, to] = [at.w * 0.16, at.w * 0.94]
    const long = to - from
    f.both(s => {
      const x = s * (from + long / 2)
      f.box(x, y, z, long, 0.018, 0.013, BLACK, 0.003)
      const many = f.detail > 1 ? Math.max(4, Math.round(long / 0.018)) : 1
      for (let q = 0; q < many; q++)
        f.box(
          x + ((q + 0.5) / many - 0.5) * long * 0.94,
          y,
          z - 0.0065,
          (long * 0.94) / many - (many > 1 ? 0.003 : 0),
          0.0105,
          0.003,
          ray,
        )
      if (at.barred)
        for (const q of [-0.3, 0.3])
          f.box(x + q * long, y + 0.01, z + 0.006, 0.008, 0.016, 0.012, IRON)
      else f.box(x, y, z + 0.009, long * 0.6, 0.01, 0.012, IRON)
    })
  })
  if (n < 2) return
  const [y, z, half, gap] = RACK[id] ?? [hull.y1 + 0.09, hull.z0 + 0.03, hull.w - 0.03, 0]
  const side = hull.w + (f.plan.ram ? 0.004 : 0.008)
  const foot = Math.max(z + 0.055, hull.z0 + 0.12)
  // A bent tube, bolted to both sides of the body.
  f.part('lamprack', { ...own, title: 'Lamp rack', mass: 0.5, breaks: 7 }, () => {
    const low = hull.y1 - (f.plan.ram ? 0.045 : 0.03)
    f.hose(
      [
        [-side, low, foot],
        [-side, y - 0.035, foot - 0.02],
        [-half * 0.98, y, z + 0.004],
        [-half * 0.7, y, z],
        [half * 0.7, y, z],
        [half * 0.98, y, z + 0.004],
        [side, y - 0.035, foot - 0.02],
        [side, low, foot],
      ],
      0.0072,
      BLACK,
      9,
      [1, 2, 3, 4][f.detail],
    )
    f.both(s => f.box(s * side, low, foot, 0.006, 0.034, 0.026, STEEL, 0.002))
  })
  const spots = gap ? [gap + 0.024, half - 0.012] : [half * 0.3, half * 0.86]
  const r = 0.0265 * Math.min(1, half / 0.19)
  f.part(
    'spots',
    { ...own, title: n >= 4 ? 'Laser lamps' : 'Spot lamps', mass: 0.8, breaks: 5 },
    () => {
      f.both(s => {
        for (const x of spots) {
          const up = y + r + 0.009
          f.rod([s * x, y, z], [s * x, up - r * 0.6, z + 0.006], 0.0042, IRON, 6)
          f.at(s * x, up, z - 0.012, -BACK - 0.03, 0, 0, () => {
            if (n >= 4) {
              // Square lamps, a cross of light behind dark glass.
              f.box(0, -0.012, 0, r * 2, 0.034, r * 2, BLACK, 0.005)
              f.box(0, 0.006, 0, r * 1.72, 0.003, r * 1.72, GLASS)
              for (const a of [0.785, -0.785])
                f.at(0, 0.0082, 0, 0, a, 0, () => f.box(0, 0, 0, r * 2, 0.002, 0.0062, LASER))
              f.disc(0.0102, r * 0.36, LASER, 14)
            } else {
              // A round pot with a chrome ring and a lens.
              f.lathe(
                [
                  [-0.034, r * 0.34],
                  [-0.028, r * 0.62],
                  [-0.006, r * 0.98],
                  [0.004, r],
                ],
                BLACK,
                22,
              )
              f.torus(0.004, r * 0.97, 0.0032, ALLOY, 24, 6)
              f.lathe(
                [
                  [0.004, r * 0.93],
                  [0.0075, r * 0.6],
                  [0.0085, 0.0005],
                ],
                ray,
                20,
                { open: true },
              )
              if (f.detail > 1)
                for (const q of [-0.4, 0, 0.4])
                  f.box(q * r, 0.0086, 0, 0.0012, 0.0012, r * 1.5 * Math.sqrt(1 - q * q), BLACK)
            }
          })
        }
      })
    },
  )
  if (n < 3) return
  // One long bar in front of the tube, below the lamps.
  f.part('roofbar', { ...own, title: 'Roof bar', mass: 0.7, breaks: 5.5 }, () => {
    const long = half * 1.82
    const [py, pz] = [y - 0.004, z - 0.017]
    f.box(0, py, pz, long, 0.03, 0.02, BLACK, 0.004)
    const rows = n >= 4 ? [-0.0066, 0.0066] : [0]
    const many = f.detail > 1 ? 14 : f.detail ? 7 : 1
    for (const up of rows)
      for (let q = 0; q < many; q++)
        f.box(
          ((q + 0.5) / many - 0.5) * long * 0.95,
          py + up,
          pz - 0.0102,
          (long * 0.95) / many - (many > 1 ? 0.0036 : 0),
          n >= 4 ? 0.0092 : 0.017,
          0.003,
          // The matrix: cool light, a warmer spot in the middle of it.
          n >= 4 && (q + (up > 0 ? 1 : 0)) % 4 === 0 ? WHITE : ray,
        )
    f.both(s => {
      f.box(s * (long / 2 + 0.002), py, pz, 0.006, 0.034, 0.024, n >= 4 ? ALLOY : IRON, 0.002)
      // Side markers: from the side one sees how wide it is.
      f.box(s * (long / 2 + 0.0055), py, pz, 0.002, 0.016, 0.012, AMBER)
    })
  })
}
