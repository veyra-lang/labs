// What changes the outline: wings, bumpers, skirts, arches, armour, light frame.
import { ALLOY, BLACK, CARBON, CHROME, DARK, IRON, RED, SOOT, STEEL, YELLOW } from './metal.mjs'
import { stuff } from './forge.mjs'

const BACK = Math.PI / 2
const PLASTIC = stuff('#1b1d20', 0.6, 0.05)

// ---- wings ----
/** The section of a wing, `chord` long: points [z, y], nose at z = 0. */
function section(chord, camber, thick, n) {
  const line = t => -camber * 4 * t * (1 - t) * chord
  const half = t =>
    thick *
    chord *
    (1.48 * Math.sqrt(t) - 0.63 * t - 1.76 * t * t + 1.42 * t ** 3 - 0.51 * t ** 4) *
    1.6
  const top = []
  const low = []
  for (let k = 0; k <= n; k++) {
    const t = (k / n) ** 1.5
    top.push([t * chord, line(t) + half(t)])
    low.push([t * chord, line(t) - half(t) * 0.8])
  }
  return [...top, ...low.reverse().slice(0, -1)]
}
/** A blade across the rover, turned up by `attack`. */
function blade(
  f,
  width,
  chord,
  attack,
  s,
  { camber = 0.12, thick = 0.12, edge = null, sweep = 0 } = {},
) {
  const m = f.detail ? 7 : 3
  const p = section(chord, camber, thick, m)
  const n = p.length
  const cells = f.detail > 1 ? 6 : 2
  f.at(0, 0, 0, -attack, 0, 0, () => {
    for (let c = 0; c < cells; c++) {
      const [a, b] = [-0.5 + c / cells, -0.5 + (c + 1) / cells]
      const at = (u, [z, y]) => [u * width, y, z + sweep * Math.abs(u) * 2]
      const rings = [a, b].map(u =>
        p.map((q, k) => {
          const l = p[(k + n - 1) % n]
          const r = p[(k + 1) % n]
          const d = [r[0] - l[0], r[1] - l[1]]
          // The normal of the outline: it runs along the top to the back edge first.
          return f.vertex(...at(u, q), 0, d[0], -d[1], s)
        }),
      )
      for (let k = 0; k < n; k++) {
        const e = (k + 1) % n
        f.quad(rings[0][k], rings[0][e], rings[1][e], rings[1][k])
      }
    }
    if (edge) {
      // A small upright strip along the back edge.
      const [z, y] = p[m]
      f.box(0, y + 0.005, z - 0.001 + sweep * 0.5, width, 0.012, 0.003, edge)
    }
  })
}
function endPlate(f, x, outline, thick, s, trim) {
  f.at(x, 0, 0, 0, x < 0 ? -BACK : BACK, 0, () => {
    // Local x is -z on the right side, so mirror the outline.
    const k = x < 0 ? 1 : -1
    f.plate(
      outline.map(([z, y]) => [k * z, y]),
      thick,
      s,
      thick * 0.4,
      trim ?? s,
    )
  })
}
const strut = (f, a, b, w, d, s) => {
  // A flat arm from a to b, both [x, y, z].
  const n = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l = Math.hypot(...n)
  f.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(n[2], n[1]), 0, 0, () =>
    f.box(0, 0, 0, w, l, d, s, w * 0.3),
  )
}

export function wings(body, lid, build, accent) {
  const n = build.wing
  if (!n) return
  const own = { line: 'wing', where: 'top' }
  const f = lid
  const { lid: l, roof, hull, wheel } = f.places
  const how = f.plan
  if (n === 1) {
    f.part('lip', { ...own, title: 'Spoiler lip', mass: 0.4, breaks: 5 }, () =>
      f.onLid(
        l.z1 - 0.022,
        () => {
          const w = (how.lip * 2) / roof
          const side = [
            [-0.03, -0.004],
            [0.022, -0.012],
            [0.034, 0.03],
            [0.027, 0.031],
            [0.008, 0.007],
          ]
          f.at(0, 0, 0, 0, -BACK, 0, () =>
            f.plate(
              side.map(([z, y]) => [z, y]),
              w,
              CARBON,
              0,
            ),
          )
          f.box(0, 0.031, 0.031, w * 1.001, 0.003, 0.0066, accent)
          f.both(s => f.box((s * w) / 2, 0.006, 0.004, 0.006, 0.02, 0.05, BLACK, 0.002))
        },
        roof,
      ),
    )
    return
  }
  const { chord, wingZ: zBack, pole } = how
  let width = n === 2 ? hull.w * 2 : n === 3 ? hull.w * 2 + 0.09 : (wheel.x + wheel.w) * 2 + 0.05
  // The mast of a pennant at the tail stands beside the wing, not in it.
  if (pole && pole.z > zBack - chord * 0.7 - 0.03) width = Math.min(width, (pole.x - 0.02) * 2)
  const h = [0, 0, 0.112, 0.128, 0.148][n] * roof
  f.part('wing', { ...own, title: 'Wing', mass: [0, 0, 1.1, 1.6, 2.2][n], breaks: 4.5 }, () => {
    const p = f.places.onLid(zBack)
    f.at(0, p.y, p.z, 0, 0, 0, () => {
      // Its feet stand beside the number plate, in front of nothing.
      const x = how.foot
      const slim = x < 0.1 ? 0.75 : 1
      const nose = -chord * 0.35
      if (n < 4)
        f.both(s => {
          strut(
            f,
            [s * x, -0.004, -0.012],
            [s * x, h + 0.002, nose + chord * 0.4],
            0.006,
            0.034,
            ALLOY,
          )
          f.box(s * x, 0.002, -0.012, 0.026 * slim, 0.006, 0.052 * slim, BLACK, 0.002)
          f.both(k =>
            f.at(s * x, 0.004, -0.012 + k * 0.019, 0, 0, 0, () =>
              f.drum(0.002, 0.0032, 0.004, STEEL, 6),
            ),
          )
        })
      else
        // Swan necks reach over the wing and hold it from above.
        f.both(s => {
          f.hose(
            [
              [s * x, -0.004, -0.012 * slim],
              [s * x, h * 0.55, -0.052],
              [s * x, h * 1.12, -0.056],
              [s * x, h * 1.3, nose + chord * 0.12],
              [s * x, h * 1.12, nose + chord * 0.42],
            ],
            0.0075,
            ALLOY,
            8,
            6,
          )
          f.box(s * x, 0.002, -0.012 * slim, 0.03 * slim, 0.007, 0.046, BLACK, 0.002)
          f.box(s * x, h * 1.07, nose + chord * 0.42, 0.016, 0.014, 0.034, ALLOY, 0.003)
        })
      f.at(0, h, nose, 0, 0, 0, () => {
        blade(f, width, chord, 0.13, CARBON, { edge: n === 2 ? accent : null })
        if (n >= 3)
          f.at(0, chord * 0.3, chord * 0.86, 0, 0, 0, () =>
            blade(f, width, chord * 0.48, 0.5, CARBON, { edge: accent, camber: 0.14 }),
          )
        const tall = [0, 0, 0.024, 0.062, 0.085][n] * roof
        f.both(s => {
          const back = chord * (n >= 3 ? 1.34 : 1.05)
          const outline = [
            [-chord * 0.12, -tall * 0.5],
            [back * 0.78, -tall * 0.72],
            [back, -tall * 0.2],
            [back * 1.02, tall * 0.78],
            [back * 0.42, tall * 0.7],
            [-chord * 0.05, tall * 0.2],
          ]
          endPlate(f, (s * width) / 2, outline, 0.0045, n === 2 ? BLACK : CARBON, accent)
          if (n === 4 && f.detail)
            for (let k = 0; k < 3; k++)
              f.box(
                (s * width) / 2 + s * 0.0028,
                tall * 0.28 - k * tall * 0.22,
                back * 0.72,
                0.002,
                tall * 0.08,
                back * 0.34,
                SOOT,
              )
        })
      })
    })
  })
  if (n < 4) return
  // Small wings beside the nose.
  body.both(s =>
    body.part(
      s < 0 ? 'canard-left' : 'canard-right',
      { ...own, title: 'Nose wing', mass: 0.3, breaks: 4, where: 'front' },
      () => {
        const low = Math.max(
          hull.y0 + 0.1,
          body.places.arch.y + 0.045,
          how.hump && how.hump + 0.028,
        )
        const plated = how.armour ? 0.012 : 0
        for (const [y, w, c] of [
          [low, 0.082, 0.085],
          [low + 0.065, 0.062, 0.066],
        ])
          body.at(s * (hull.w - 0.012 + plated), y, hull.z0 + 0.03, 0.28, 0, s * 0.12, () => {
            const o = [
              [0, 0],
              [s * w * 0.9, c * 0.45],
              [s * w, c],
              [0, c * 1.05],
            ]
            // Flat plates lie in x and z.
            body.at(0, 0, 0, BACK, 0, 0, () => body.plate(o, 0.0045, CARBON, 0.001, accent))
            body.box(s * w, 0.006, c * 0.76, 0.0035, 0.02, c * 0.56, CARBON, 0.001)
          })
      },
    ),
  )
}

// ---- bumpers, skirts, arches, armour ----
export function bodykit(f, build, accent) {
  const n = build.kit
  if (!n) return
  const own = { line: 'kit' }
  const { hull, nose, rear, wheel, axles, arch, number, floor, lamps, front, inner } = f.places
  const { cooler, crowd, belts, ram } = f.plan
  // Under four big turbines there is less room.
  const under = crowd ? tailBottom(f.places, build.turbine) : 9
  const tube = n >= 4 ? BLACK : STEEL
  // Bull bar: two rails and four posts. It stays below the lamps.
  f.part(
    'bumper-front',
    { ...own, where: 'front', title: 'Bull bar', mass: 1.6, breaks: 7 },
    () => {
      const z = Math.min(nose.z - 0.034, front - 0.026) - (cooler ? 0.014 : 0)
      // The ends go to the body, or stop in front of the wheels.
      const end = Math.min(nose.z + 0.01, front - 0.012)
      const low = nose.y0 - 0.012
      const high = Math.min(nose.y1 + 0.004, (lamps ? lamps[1] - lamps[3] : 0.33) - 0.012)
      const w = Math.min(hull.w - 0.02, nose.w + 0.02)
      const rail = (y, r, k) =>
        f.hose(
          [
            [-w * k * 0.93, y, end],
            [-w * k * 0.91, y, z + 0.008],
            [-w * k * 0.8, y, z],
            [0, y, z - 0.006],
            [w * k * 0.8, y, z],
            [w * k * 0.91, y, z + 0.008],
            [w * k * 0.93, y, end],
          ],
          r,
          tube,
          9,
          4,
        )
      rail(low, 0.0105, 1)
      rail(high, 0.0085, 0.86)
      f.both(s => {
        for (const x of [0.42, 0.8]) {
          f.rod([s * w * x, low, z + 0.002], [s * w * x * 0.94, high, z + 0.002], 0.0065, tube, 7)
          f.rod(
            [s * w * x, low, z + 0.002],
            [s * w * x, low + 0.006, nose.z + 0.02],
            0.0065,
            IRON,
            6,
          )
        }
        // Two tow hooks.
        f.at(s * w * 0.6, low - 0.004, z - 0.012, BACK, 0, 0, () =>
          f.torus(0, 0.011, 0.0035, RED, 14, 6),
        )
      })
      // The skid plate under the nose, with slots.
      f.at(0, (floor + low) / 2 + 0.008, z + 0.036, 0.62, 0, 0, () => {
        f.box(0, 0, 0, w * 1.35, 0.005, 0.085, ALLOY, 0.002)
        for (let k = -2; k <= 2; k++)
          f.box(k * w * 0.23, -0.0008, 0, w * 0.1, 0.0052, 0.045, SOOT, 0)
      })
    },
  )
  f.part(
    'bumper-back',
    { ...own, where: 'back', title: 'Back bumper', mass: 1.3, breaks: 7 },
    () => {
      const y = Math.min(under - 0.016, Math.max(floor + 0.035, rear.y0 - 0.032))
      const z = rear.z + 0.03
      const w = Math.min(rear.w + 0.02, inner - 0.012)
      f.hose(
        [
          [-w, y + 0.012, z - 0.05],
          [-w * 0.98, y, z - 0.014],
          [-w * 0.78, y, z],
          [w * 0.78, y, z],
          [w * 0.98, y, z - 0.014],
          [w, y + 0.012, z - 0.05],
        ],
        0.0105,
        tube,
        9,
        4,
      )
      f.both(s => {
        f.rod([s * w * 0.5, y, z], [s * w * 0.5, y + 0.016, z - 0.06], 0.008, IRON, 7)
        if (n < 4)
          f.at(s * w * 0.72, y - 0.004, z + 0.008, BACK, 0, 0, () =>
            f.torus(0, 0.01, 0.0032, RED, 14, 6),
          )
      })
    },
  )
  const side = s => (s < 0 ? 'left' : 'right')
  const wide = n >= 3
  if (n >= 2)
    f.both(s =>
      f.part(
        'skirt-' + side(s),
        { ...own, where: side(s), title: 'Side skirt', mass: 0.9, breaks: 5 },
        () => skirt(f, s, wide, accent, belts),
      ),
    )
  if (wide) {
    f.both(s =>
      axles.forEach((z, k) =>
        f.part(
          `arch-${side(s)}-${k + 1}`,
          { ...own, where: side(s), title: 'Wide arch', mass: 0.35, breaks: 4.5 },
          () => flare(f, s, z, accent),
        ),
      ),
    )
    f.part('splitter', { ...own, where: 'front', title: 'Splitter', mass: 0.7, breaks: 5 }, () => {
      const y = Math.max(0.062, floor - 0.022)
      const w = wheel.x + wheel.w - 0.012
      const z = Math.min(hull.z0, front)
      const mid = inner / w - 0.02
      f.at(0, y, 0, BACK, 0, 0, () => {
        // x and z: a wide blade with cut corners.
        f.plate(
          [
            [-w * (mid + 0.02), z - 0.005],
            [-w, z - 0.007],
            [-w * 0.94, z - 0.036],
            [-w * 0.55, z - 0.068],
            [w * 0.55, z - 0.068],
            [w * 0.94, z - 0.036],
            [w, z - 0.007],
            [w * (mid + 0.02), z - 0.005],
            [w * mid, hull.z0 + 0.05],
            [-w * mid, hull.z0 + 0.05],
          ],
          0.007,
          CARBON,
          0.002,
          accent,
        )
      })
      f.both(q => {
        f.box(q * w * 0.965, y + 0.016, z - 0.026, 0.004, 0.036, 0.036, CARBON, 0.001)
        f.rod(
          [q * w * 0.5, y, z - 0.05],
          [q * w * 0.46, nose.y0 + 0.01, nose.z + 0.006],
          0.0028,
          STEEL,
          6,
        )
      })
    })
  }
  if (n < 4) return
  // Armour: angular plates at the corners, and a diffuser with fins.
  f.both(s => {
    f.part(
      'armour-nose-' + side(s),
      { ...own, where: 'front', title: 'Nose plate', mass: 0.8, breaks: 6 },
      () => {
        const y0 = Math.max(hull.y0 + 0.07, arch.y + 0.004)
        const y1 = hull.y1 + (ram ? -0.022 : 0.01)
        const mid = y0 + (y1 - y0) * 0.55
        const z = hull.z0
        const x = s * hull.w
        const t = s * 0.012
        const list = [
          [x + t, y0, z + 0.02],
          [x + t * 1.5, mid, z + 0.006],
          [x + t * 0.8, y1, z + 0.055],
          [x + t * 0.4, y1 - 0.02, z + 0.17],
          [x + t * 0.4, y0 + 0.05, z + 0.2],
          [x + t * 0.8, y0 + 0.01, z + 0.12],
        ]
        shield(f, list, s, PLASTIC, accent)
        // It runs around the corner in two more planes, outside of the lamps.
        const [low, high] = [
          [x + t, y0, z + 0.02],
          [x + t * 1.5, mid, z + 0.006],
        ]
        const [a, b] = [
          [x - s * 0.02, y0 - 0.006, z - 0.017],
          [x - s * 0.026, mid - 0.018, z - 0.021],
        ]
        const tip = [x - s * 0.085, y0 + 0.012, z - 0.014]
        const top = [x - s * 0.01, y1 - 0.02, z + 0.012]
        for (const [q, shade] of [
          [[low, a, b, high], 0.95],
          [[a, tip, b], 1.1],
          [[high, b, top, [x + t * 0.8, y1, z + 0.055]], 1.25],
        ]) {
          f.face(s > 0 ? q : [...q].reverse(), PLASTIC, shade)
          f.face(s > 0 ? [...q].reverse() : q, SOOT)
        }
        f.tube([low, a, tip], 0.0026, accent, 5, false)
      },
    )
    f.part(
      'armour-tail-' + side(s),
      { ...own, where: side(s), title: 'Tail plate', mass: 0.7, breaks: 6 },
      () => {
        const y0 = Math.max(number.y0, arch.y + 0.03)
        const y1 = hull.y1 - 0.05
        const z = hull.z1
        const x = s * hull.w
        const t = s * 0.012
        const back = f.places.tail(y1)
        shield(
          f,
          [
            [x + t, y0, z - 0.085],
            [x + t * 0.5, y1, back - 0.055],
            [x + t * 0.2, y1 + 0.004, back - 0.01],
            [x - s * 0.02, y1 - 0.02, z + 0.012],
            [x - s * 0.02, y0 + 0.02, z + 0.014],
            [x + t * 0.6, y0, z - 0.01],
          ],
          s,
          PLASTIC,
          accent,
        )
      },
    )
  })
  f.part('diffuser', { ...own, where: 'back', title: 'Diffuser', mass: 0.9, breaks: 5 }, () => {
    const w = Math.min(rear.w, wheel.x - wheel.w - 0.012)
    const y = Math.max(0.07, floor - 0.02)
    const z = rear.z
    const top = Math.max(y + 0.02, Math.min(Math.max(y + 0.05, rear.y0 - 0.052), under - 0.034))
    // It rises to the back.
    const q = [
      [-w, y, z - 0.1],
      [w, y, z - 0.1],
      [w, top, z + 0.055],
      [-w, top, z + 0.055],
    ]
    f.face(q, CARBON)
    f.face([...q].reverse(), CARBON)
    for (let k = -2; k <= 2; k++) {
      const x = k * w * 0.48
      endPlate(
        f,
        x || 1e-6,
        [
          [z - 0.08, y - 0.004],
          [z + 0.055, y - 0.004],
          [z + 0.066, top + 0.004],
          [z + 0.05, top + 0.004],
          [z - 0.08, y + 0.006],
        ],
        0.0045,
        k % 2 ? CARBON : BLACK,
        accent,
      )
    }
    f.box(0, top, z + 0.056, w * 2, 0.005, 0.006, accent, 0.001)
  })
}
/** A plate with flat faces around a middle point that stands out. */
function shield(f, list, s, m, accent) {
  const mid = [0, 1, 2].map(k => list.reduce((a, p) => a + p[k], 0) / list.length)
  mid[0] += s * 0.005
  const n = list.length
  // The points run around the side; which way depends on the side.
  const a = [list[1][1] - mid[1], list[1][2] - mid[2]]
  const b = [list[2][1] - mid[1], list[2][2] - mid[2]]
  const left = (a[0] * b[1] - a[1] * b[0]) * s > 0
  for (let k = 0; k < n; k++) {
    const t = [mid, list[k], list[(k + 1) % n]]
    f.face(left ? t : [t[0], t[2], t[1]], m, 0.86 + 0.28 * ((k * 0.37) % 1))
  }
  f.tube([...list, list[0]], 0.0028, m, 5, false)
  if (f.detail > 1)
    for (let k = 0; k < n; k += 1) {
      const p = list[k].map((v, i) => v + (mid[i] - v) * 0.2)
      f.at(p[0] + s * 0.002, p[1], p[2], 0, 0, -s * BACK, () =>
        f.drum(0.001, 0.0036, 0.004, k === 1 ? accent : STEEL, 6),
      )
    }
}
// A sharp step along the side. Between the wheels it reaches down.
function skirt(f, s, wide, accent, belts) {
  const { hull, axles, wheel, arch, floor } = f.places
  const x = s * (hull.w - 0.004)
  const y = arch.y + 0.002
  const out = s * (wide ? 0.026 : 0.052)
  const lip = 0.0075
  // The long blade above the wheels.
  if (!wide) {
    const [z0, z1] = [axles[0] - wheel.r * 0.92, axles.at(-1) + wheel.r * 0.92]
    f.at(0, y + 0.008, 0, BACK, 0, 0, () =>
      f.plate(
        [
          [x, z0],
          [x + out * 0.55, z0 + 0.004],
          [x + out, z0 + 0.06],
          [x + out, z1 - 0.03],
          [x + out * 0.75, z1 + 0.012],
          [x, z1 + 0.012],
        ],
        lip,
        CARBON,
        0.002,
        accent,
      ),
    )
  }
  // Belts run where the wedges between the wheels would hang.
  if (belts) {
    if (wide) {
      const [z0, z1] = [axles[0] - 0.02, axles.at(-1) + 0.02]
      f.box(
        x + out * 0.4,
        y + 0.004,
        (z0 + z1) / 2,
        Math.abs(out) * 0.8,
        0.008,
        z1 - z0,
        CARBON,
        0.002,
      )
    }
    return
  }
  for (let k = 0; k + 1 < axles.length; k++) {
    const gap = axles[k + 1] - axles[k]
    const z = (axles[k] + axles[k + 1]) / 2
    const w = Math.max(0.03, gap / 2 - wheel.r * (wide ? 0.66 : 0.8))
    const low = Math.max(0.075, floor - 0.016)
    const e = x + out * (wide ? 1.35 : 1)
    const half = gap / 2 - (wheel.r + 0.004)
    // Wheels that almost touch leave no room for a wedge.
    if (half < 0.008) continue
    // A wedge that points down between two wheels and follows both of them.
    const reach = wheel.r + 0.008
    const rows = []
    for (let k = 0; k <= 5; k++) {
      const h = y + ((low - y) * k) / 5
      const room = gap / 2 - Math.sqrt(Math.max(0, reach ** 2 - (h - wheel.y) ** 2))
      const wish = k === 5 ? Math.max(0.012, half * 0.75) : w
      rows.push([e + (s * 0.004 * k) / 5, h, Math.max(0.004, Math.min(wish, room))])
    }
    const face = (list, look) => f.face(s > 0 ? list : [...list].reverse(), look)
    const at = ([px, py, pw], end, deep) => [px - (deep ? s * 0.006 : 0), py, z + end * pw]
    for (let k = 0; k < 5; k++) {
      const [p, q] = [rows[k], rows[k + 1]]
      face([at(p, 1), at(p, -1), at(q, -1), at(q, 1)].reverse(), CARBON)
      face([at(p, 1, 1), at(p, -1, 1), at(q, -1, 1), at(q, 1, 1)], BLACK)
      face([at(p, 1), at(q, 1), at(q, 1, 1), at(p, 1, 1)].reverse(), CARBON)
      face([at(p, -1), at(q, -1), at(q, -1, 1), at(p, -1, 1)], CARBON)
    }
    face([at(rows[5], 1), at(rows[5], -1), at(rows[5], -1, 1), at(rows[5], 1, 1)].reverse(), accent)
    // Two stays to the body.
    for (const dz of [-0.012, 0.012])
      f.rod(
        [e - s * 0.004, Math.max(wheel.y + 0.03, y - 0.12), z + dz],
        [s * (hull.w - 0.07), Math.max(wheel.y + 0.085, y - 0.065), z + dz],
        0.0032,
        STEEL,
        5,
      )
    if (f.detail > 1) f.box(e + s * 0.002, y - 0.024, z, 0.002, 0.005, w * 1.1, accent)
  }
}
/** A wide arch over one wheel, bolted on. */
function flare(f, s, z, accent) {
  const { hull, wheel } = f.places
  const { r: r0, y: cy } = f.plan.flare
  const n = [6, 9, 15, 20][f.detail]
  const x0 = s * (hull.w - 0.028)
  const x1 = s * (wheel.x + wheel.w + 0.026)
  const from = -1.22
  const to = 1.22
  // Across: a flat top, a round shoulder and a lip that turns in, as far as a big
  // wheel leaves room for it.
  const deep = Math.max(0.004, Math.min(0.02, r0 + 0.34 * (cy - wheel.y) - wheel.r - 0.005))
  const rows = [
    [x0, 0.004],
    [x0 + (x1 - x0) * 0.62, 0.006],
    [x0 + (x1 - x0) * 0.9, 0.001],
    [x1, -0.3 * deep],
    [x1 + s * 0.0012, -0.49 * deep],
    [x1 + s * 0.0012, -deep],
    [x1 - s * 0.007, -deep],
    [x1 - s * 0.008, -0.5 * deep],
    [x0, -0.004],
  ]
  const point = (k, q) => {
    const a = from + ((to - from) * k) / n
    // The ends come in and lie closer to the body.
    const end = Math.max(0, Math.abs(a) - 0.75) / 0.47
    const x = rows[q][0] - (rows[q][0] - x0) * end * end * 0.3
    const r = r0 + rows[q][1]
    return [x, cy + Math.cos(a) * r, z + Math.sin(a) * r]
  }
  for (let q = 0; q + 1 < rows.length; q++) {
    // Smooth along the arch, a crease across it.
    const ring = []
    for (let k = 0; k <= n; k++) {
      const a = from + ((to - from) * k) / n
      const d = [rows[q + 1][0] - rows[q][0], rows[q + 1][1] - rows[q][1]]
      // Normal in the plane of x and r.
      const nx = -d[1] * s
      const nr = d[0] * s
      const l = Math.hypot(nx, nr) || 1
      const v = [nx / l, (nr / l) * Math.cos(a), (nr / l) * Math.sin(a)]
      const m = q === 3 ? accent : PLASTIC
      ring.push([
        f.vertex(...point(k, q), v[0] * 1, v[1], v[2], m),
        f.vertex(...point(k, q + 1), v[0], v[1], v[2], m),
      ])
    }
    for (let k = 0; k < n; k++) {
      const [a, b] = ring[k]
      const [c, d] = ring[k + 1]
      if (s > 0) f.quad(a, c, d, b)
      else f.quad(a, b, d, c)
    }
  }
  for (const k of [0, n]) {
    const list = rows.map((_, q) => point(k, q))
    f.face((k === 0) === s > 0 ? list : [...list].reverse(), PLASTIC)
  }
  if (f.detail > 1)
    for (let k = -2; k <= 2; k++) {
      const a = k * 0.44
      const x = x0 + (x1 - x0) * 0.3
      const r = r0 + 0.006
      f.at(x, cy + Math.cos(a) * r, z + Math.sin(a) * r, a, 0, 0, () => {
        f.drum(0.001, 0.0062, 0.002, BLACK, 10)
        f.drum(0.003, 0.0038, 0.0035, STEEL, 6)
      })
    }
}

/** The lowest point of the four turbines at the tail. */
function tailBottom({ middle, back }, level) {
  return middle + (level > 4 ? -0.169 : -0.156) * back
}

// ---- the light frame ----
export function frames(body, lid, build) {
  const n = build.frame
  if (!n) return
  const own = { line: 'frame', where: 'top' }
  const f = lid
  const { lid: l, roof, free } = f.places
  const how = f.plan
  const z0 = Math.max(l.z0 + 0.012, free)
  // They end in front of a lip.
  const z1 = l.z1 - (build.wing === 1 ? 0.062 : 0.014)
  const long = z1 - z0
  const w = l.w - 0.006
  const metal = n >= 2 ? ALLOY : DARK
  if (n < 3 || how.count < 3 || !how.beside)
    f.part(
      'rails',
      { ...own, title: n >= 2 ? 'Alloy edges' : 'Drilled rails', mass: 0.6, breaks: 8 },
      () =>
        f.bent(() => {
          const y = l.y
          const count = f.detail > 1 ? 9 : 5
          f.both(s => {
            // Rails in short pieces, so that they follow the bend.
            const cells = 6
            for (let k = 0; k < cells; k++)
              f.box(
                s * w,
                y + 0.002,
                z0 + (long * (k + 0.5)) / cells,
                0.026,
                0.007,
                long / cells + 0.0005,
                metal,
                0,
              )
            for (let k = 0; k < count; k++)
              f.at(s * w, y + 0.0057, z0 + (long * (k + 0.5)) / count, 0, 0, 0, () => {
                f.disc(0.0005, 0.0098, STEEL, 16)
                f.disc(0.0011, 0.0078, SOOT, 16)
              })
          })
          if (n >= 2)
            for (const z of how.block && how.engine < z0 + 0.15 * roof ? [z1] : [z0, z1])
              f.box(0, y + 0.002, z, w * 2, 0.007, 0.016, metal, 0.001)
        }),
    )
  if (n >= 2 && !how.armour)
    // Corners of raw aluminium at the tail. Armour covers them.
    body.both(s =>
      body.part(
        s < 0 ? 'corner-left' : 'corner-right',
        { ...own, where: 'back', title: 'Alloy corner', mass: 0.4, breaks: 6 },
        () => {
          const p = body.places
          const [y0, y1] = [p.hull.y0 + 0.09, p.hull.y1 - 0.07]
          // An angle of thick aluminium that follows the lean of the tail.
          const w = p.hull.w
          const cells = body.detail > 1 ? 5 : 2
          const line = y => {
            const t = p.tail(y)
            return [
              [w - 0.036, t + 0.0035],
              [w - 0.009, t + 0.0035],
              [w + 0.0035, t - 0.009],
              [w + 0.0035, t - 0.036],
            ].map(([x, z]) => [s * x, y, z])
          }
          const put = q => body.face(s > 0 ? q : [...q].reverse(), ALLOY)
          for (let k = 0; k < cells; k++) {
            const [low, high] = [k, k + 1].map(i => line(y0 + ((y1 - y0) * i) / cells))
            for (let i = 0; i < 3; i++) put([low[i + 1], high[i + 1], high[i], low[i]])
          }
          put(line(y1).reverse())
          put(line(y0))
          for (let k = 0; k < 4; k++) {
            const y = y0 + (y1 - y0) * (0.09 + 0.273 * k)
            const t = p.tail(y)
            body.at(s * (w - 0.022), y, t + 0.0035, BACK, 0, 0, () =>
              body.drum(0.001, 0.0048, 0.003, STEEL, 8),
            )
            body.at(s * (w + 0.0035), y, t - 0.022, 0, 0, -s * BACK, () =>
              body.drum(0.001, 0.0048, 0.003, STEEL, 8),
            )
          }
        },
      ),
    )
  if (n >= 3)
    f.part('carbon-lid', { ...own, title: 'Carbon lid', mass: 0.6, breaks: 7 }, () =>
      f.bent(() => {
        // A frame of carbon; the middle stays free for a picture.
        const y = l.y + 0.0012
        const inner = l.w * 0.6
        const cells = 6
        f.both(s => {
          for (let k = 0; k < cells; k++) {
            const [a, b] = [z0 + (long * k) / cells, z0 + (long * (k + 1)) / cells]
            const [x0, x1] = [s * inner, s * (l.w - 0.018)]
            const q = [
              [x0, y, a],
              [x0, y, b],
              [x1, y, b],
              [x1, y, a],
            ]
            f.face(s > 0 ? q : [...q].reverse(), CARBON)
            f.box(x0, y, (a + b) / 2, 0.0035, 0.002, long / cells + 0.0005, YELLOW)
          }
        })
        for (const [a, b] of [
          [z0, z0 + 0.05],
          [z1 - 0.055, z1],
        ]) {
          f.face(
            [
              [-inner, y, a],
              [-inner, y, b],
              [inner, y, b],
              [inner, y, a],
            ],
            CARBON,
          )
          f.box(0, y, a === z0 ? b : a, inner * 2, 0.002, 0.0035, YELLOW)
        }
      }),
    )
  if (n >= 3)
    body.both(s =>
      body.part(
        s < 0 ? 'panel-left' : 'panel-right',
        { ...own, where: s < 0 ? 'left' : 'right', title: 'Carbon panel', mass: 0.5, breaks: 6 },
        () => {
          // A dagger of carbon under the number.
          const p = body.places
          const x = s * (p.hull.w + 0.0015)
          const lift = how.arches ? 0.03 : 0
          const [y0, y1] = [p.arch.y + 0.008 + lift, p.number.y0 + 0.03 + lift]
          const a = p.hull.z0 + (p.hull.z1 - p.hull.z0) * 0.32
          const b = p.hull.z1 - (how.pods ? 0.19 : how.armour ? 0.09 : 0.03)
          const q = [
            [x, y0, a],
            [x, y1, a + 0.04],
            [x, y1, b],
            [x, y0, b],
          ]
          body.face(s > 0 ? [...q].reverse() : q, CARBON)
          body.box(x, y1, (a + b) / 2 + 0.02, 0.002, 0.0032, b - a - 0.04, YELLOW)
        },
      ),
    )
  if (n >= 4)
    f.part('cage', { ...own, title: 'Tube cage', mass: 1.4, breaks: 9 }, () => {
      const at = (x, z, h) => {
        const p = f.places.onLid(z)
        return [x, p.y + h, p.z]
      }
      const r = 0.0066 * roof
      // Its feet stand on the shoulders of the lid, outside of everything else. The back
      // hoop stays in front of a wing and behind a blower.
      const a = z0 + 0.008
      const tall = !!how.block || how.blown
      const b = Math.max(
        a + 0.12,
        Math.min(z1 - 0.07 * roof, how.wingNose - 0.018),
        tall ? how.engine + (how.blown && !how.block ? 0.106 : 0.13) * roof : -9,
      )
      const mid = (a + b) / 2
      const x = how.cage
      const h = 0.128 * roof
      const back = tall ? 0 : -0.03
      const foot = x > l.w + 0.01 ? -0.014 : -0.004
      // The wing needs the room above the back hoop, a long engine that before the front one.
      const wing = [9, 9, 0.112, 0.128, 0.148][build.wing] * roof
      const high = b > how.wingNose - 0.018 ? Math.min(h * 1.2, wing - 0.048 * roof) : h * 1.2
      const open = tall && how.engine - (how.blown ? 0.165 : 0.142) * roof < a
      const side = open && how.beside ? 0.94 : 0.8
      // Bottles lie right beside the diagonals.
      const lean = how.beside ? 0.95 : 0.86
      const hoop = (z, top, lean) =>
        f.hose(
          [
            at(-x, z, foot),
            at(-x * 0.97, z + lean * 0.4, top * 0.5),
            at(-x * 0.86, z + lean * 0.9, top * 0.93),
            at(-x * 0.66, z + lean, top),
            at(x * 0.66, z + lean, top),
            at(x * 0.86, z + lean * 0.9, top * 0.93),
            at(x * 0.97, z + lean * 0.4, top * 0.5),
            at(x, z, foot),
          ],
          r,
          DARK,
          8,
          4,
        )
      if (open)
        f.both(s =>
          f.hose(
            [
              at(s * x, a, foot),
              at(s * x * 0.96, a, h * 0.5),
              at(s * x * Math.max(0.88, side), a + 0.006, h * 0.86),
              at(s * x * side, a + 0.022, h * 0.98),
            ],
            r,
            DARK,
            8,
            4,
          ),
        )
      else hoop(a, h, tall ? 0.004 : 0.02)
      hoop(b, high, back)
      f.both(s => {
        f.rod(
          at(s * x * side, a + 0.02, h * 0.98),
          at(s * x * 0.8, b + back, high * 0.98),
          r,
          DARK,
          8,
        )
        f.rod(
          at(s * x, mid, foot),
          at(s * x * lean, a + 0.02, h * (how.beside ? 0.7 : 0.92)),
          r * 0.8,
          DARK,
          7,
        )
        f.rod(
          at(s * x, mid, foot),
          at(s * x * lean, b + back, high * (how.beside ? 0.7 : 0.92)),
          r * 0.8,
          DARK,
          7,
        )
        if (z1 - 0.03 > b)
          f.rod(
            at(
              s * x * (how.wingNose < 9 ? 0.94 : 0.88),
              b + back * (how.wingNose < 9 ? 0.6 : 1),
              high * (how.wingNose < 9 ? 0.6 : 0.87),
            ),
            at(s * x, z1, foot),
            r * 0.8,
            DARK,
            7,
          )
        for (const z of [a, b, mid]) {
          const p = at(s * x, z, foot + 0.006)
          f.box(...p, 0.026, 0.006, 0.026, STEEL, 0.002)
        }
      })
    })
}
