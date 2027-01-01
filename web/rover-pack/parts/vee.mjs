// The three additional V engines share a crank cradle. The angle, cylinder
// pitch, front drive, collectors and inlet assemblies belong to the engine.
import { stuff } from './forge.mjs'
import {
  ALLOY,
  BLACK,
  BRAID,
  BRASS,
  CARBON,
  CAST,
  CHROME,
  CLOTH,
  COPPER,
  DARK,
  GOLD,
  IRON,
  ORANGE,
  RED,
  SOOT,
  STEEL,
  WHITE,
  temper,
} from './metal.mjs'

const teal = stuff('#00cfbe', 0.26, 0.42)
const violet = stuff('#9052ff', 0.26, 0.38)
const oxblood = stuff('#a92131', 0.28, 0.45)
const pearl = stuff('#f6e7bb', 0.22, 0.55)
const back = Math.PI / 2
const shapes = {
  v6: {
    half: 3,
    angle: Math.PI / 6,
    pitch: 0.048,
    length: 0.154,
    ink: teal,
    trim: ALLOY,
    weight: 3.1,
  },
  v10: {
    half: 5,
    angle: Math.PI / 5,
    pitch: 0.037,
    length: 0.191,
    ink: violet,
    trim: CARBON,
    weight: 4.4,
  },
  v12: {
    half: 6,
    angle: Math.PI / 6,
    pitch: 0.033,
    length: 0.209,
    ink: BLACK,
    trim: GOLD,
    weight: 5.2,
  },
}

function plenum(f, stage, N, { fan }) {
  if (stage === 0) {
    f.box(0, 0.087, 0, 0.066, 0.038, 0.124, ALLOY, 0.009)
    for (let k = -3; k <= 3; k++) f.box(0, 0.108, 0.015 * k, 0.048, 0.005, 0.006, teal, 0.001)
  } else if (stage === 1) {
    f.both(s => f.box(s * 0.019, 0.092, 0, 0.033, 0.044, 0.135, CLOTH, 0.009))
    for (const z of [-0.048, 0.048]) f.rod([-0.037, 0.102, z], [0.037, 0.102, z], 0.006, CHROME, 9)
  } else {
    // A pair of compressor housings, viewed from the front, with separate
    // spinning rotors. The cooler and its two hoses sit between the banks.
    f.both(s => {
      const x = s * 0.04,
        y = 0.116
      f.at(x, y, -0.027, back, 0, 0, () => {
        f.drum(0, 0.029, 0.049, ALLOY, 15, 0.005)
        f.hoop(-0.026, 0.026, 0.014, 0.006, stage === 3 ? teal : CHROME, 16)
        f.drum(-0.026, 0.018, 0.005, SOOT, 14)
      })
      f.hose(
        [
          [x, y + 0.019, -0.024],
          [x * 1.25, y + 0.023, 0.012],
          [x * 0.88, y - 0.005, 0.042],
          [x * 0.44, 0.094, 0.058],
        ],
        0.008,
        stage === 3 ? RED : COPPER,
        8,
        4,
      )
      if (f.detail) fan(f, x, y, -0.06, 0.018, 6, stage === 3 ? CHROME : DARK)
    })
    f.box(0, 0.098, 0.044, 0.068, 0.047, 0.055, stage === 3 ? teal : STEEL, 0.006)
    for (let z = 0.028; z <= 0.067; z += 0.008) f.box(0, 0.123, z, 0.056, 0.004, 0.003, BLACK)
  }
  for (const z of N)
    f.both(s =>
      f.rod([s * 0.021, 0.077, z], [s * 0.046, 0.071, z], 0.009, stage ? CHROME : CAST, 7),
    )
}

function sprint(f, stage, N, { trumpet, scoopTop }) {
  if (!stage) {
    f.both(s => f.box(s * 0.022, 0.091, 0, 0.036, 0.047, 0.167, CARBON, 0.008))
    for (const z of [-0.06, 0.06]) f.box(0, 0.115, z, 0.082, 0.006, 0.008, STEEL, 0.002)
    f.box(0, 0.114, 0, 0.016, 0.008, 0.105, violet, 0.002)
    return
  }
  f.box(0, 0.083, 0, 0.076, 0.021, 0.181, stage === 2 ? BLACK : ALLOY, 0.003)
  if (stage === 3) {
    f.at(0, 0.091, -0.004, 0, 0, 0, () => scoopTop(f, 0.079, 0.065, 0.162, violet, 3))
    f.box(0, 0.166, -0.039, 0.019, 0.004, 0.045, WHITE, 0.001)
    f.both(s => f.box(s * 0.044, 0.109, 0, 0.008, 0.019, 0.15, CARBON, 0.003))
    return
  }
  for (const z of N)
    f.both(s => {
      f.at(s * 0.021, 0.09, z, 0, 0, -s * 0.21, () =>
        trumpet(f, stage === 2 ? 0.056 : 0.045, 0.0135, stage === 2 ? GOLD : CHROME),
      )
    })
  f.box(0, 0.112, 0, 0.013, 0.047, 0.175, stage === 2 ? CARBON : violet, 0.004)
}

function touring(f, stage, N, { trumpet }) {
  if (stage === 3) {
    f.box(0, 0.085, 0, 0.079, 0.021, 0.196, CARBON, 0.004)
    for (const z of N)
      f.both(s => {
        f.at(s * 0.02, 0.093, z, 0, 0, -s * 0.23, () => trumpet(f, 0.057, 0.0128, GOLD))
      })
    f.box(0, 0.115, 0, 0.011, 0.058, 0.195, oxblood, 0.004)
    return
  }
  f.both(s => {
    f.box(
      s * 0.025,
      0.096,
      0,
      0.032,
      0.039,
      0.185,
      stage === 2 ? oxblood : stage ? BRASS : CHROME,
      0.009,
    )
    f.box(s * 0.025, 0.116, 0, 0.019, 0.004, 0.17, stage ? GOLD : BLACK, 0.001)
    for (const z of N) {
      if (stage === 1) {
        f.hose(
          [
            [s * 0.052, 0.071, z],
            [s * 0.04, 0.106, z],
            [s * 0.009, 0.121, z],
            [-s * 0.011, 0.104, z + 0.009],
          ],
          0.006,
          CHROME,
          7,
          4,
        )
      } else if (f.detail) {
        f.box(s * 0.025, 0.119, z, 0.017, 0.003, 0.009, stage === 2 ? BLACK : BRASS, 0.001)
      }
    }
  })
  if (stage === 2) {
    f.at(0, 0.09, -0.076, 0, 0, 0, () => f.drum(0.016, 0.019, 0.063, BRASS, 15, 0.003))
    f.both(s =>
      f.hose(
        [
          [s * 0.01, 0.119, -0.076],
          [s * 0.04, 0.131, -0.052],
          [s * 0.06, 0.111, -0.015],
          [s * 0.059, 0.076, 0.032],
        ],
        0.005,
        BRAID,
        7,
        6,
      ),
    )
    f.box(0, 0.105, 0.018, 0.016, 0.022, 0.135, GOLD, 0.003)
  } else f.box(0, 0.088, 0, 0.023, 0.025, 0.16, IRON, 0.004)
}

export function vee(f, build, own, capped, tools) {
  const { engine: id, stage } = build
  const family = shapes[id]
  if (!family) return
  const { half, angle, pitch, length, ink, trim, weight } = family
  const N = Array.from({ length: half }, (_, k) => (k - (half - 1) / 2) * pitch)
  const fast = stage > 1,
    race = stage === 3
  const { well, pulley, belt, exhaust, hot } = tools
  const reach = length * 0.5
  const zDrive = -reach - 0.013
  f.part('engine', { ...own, title: id.toUpperCase(), mass: weight, breaks: 10 }, () => {
    well(f, 0.218, length + 0.039)
    f.shake(() => {
      f.box(0, 0.007, 0, 0.104, 0.052, length, IRON, 0.007)
      f.box(0, 0.054, 0, 0.063, 0.036, length - 0.018, ALLOY, 0.004)
      f.both(s => {
        f.at(s * 0.04, 0.035, 0, 0, 0, -s * angle, () => {
          f.box(0, 0, 0, 0.056, 0.047, length, CAST, 0.003)
          f.box(0, 0.027, 0, 0.061, 0.023, length + 0.003, fast ? CHROME : ALLOY, 0.003)
          f.box(0, 0.047, 0, 0.048, 0.022, length, ink, 0.007)
          f.box(0, 0.059, 0, 0.012, 0.003, length - 0.012, trim, 0.001)
          // A separate plug and its lead mark every cylinder.
          if (f.detail)
            for (const z of N) {
              f.at(s * 0.013, 0.059, z, 0, 0, 0, () =>
                f.drum(0.002, 0.0047, 0.005, fast ? GOLD : STEEL, 6),
              )
              if (f.detail > 1)
                f.hose(
                  [
                    [s * 0.013, 0.062, z],
                    [s * 0.025, 0.066, z],
                    [s * 0.034, 0.05, z - 0.005],
                    [s * 0.03, 0.026, z - 0.005],
                  ],
                  0.0022,
                  id === 'v6' ? ORANGE : id === 'v10' ? BLACK : COPPER,
                  5,
                  3,
                )
            }
          f.both(end => f.box(0, 0.06, end * (reach - 0.008), 0.036, 0.003, 0.006, trim))
        })
      })
      f.box(0, 0.028, zDrive + 0.01, 0.112, 0.078, 0.012, BLACK, 0.004)
    })
    const pulleys = [
      [0, 0.006, 0.022],
      [0.058, 0.054, 0.015],
      [-0.058, 0.054, 0.015],
    ]
    if (half === 6) pulleys.splice(2, 0, [0, 0.067, 0.012])
    for (const [x, y, r] of pulleys) pulley(f, x, y, zDrive, r, fast ? CHROME : STEEL)
    if (f.detail) belt(f, zDrive, pulleys)
  })
  if (!capped)
    f.part(
      'engine-top',
      {
        ...own,
        title: half === 3 ? 'Intake cooler' : half === 5 ? 'Ram induction' : 'Inlet rails',
        mass: 0.49,
        breaks: 5.8,
      },
      () => {
        f.shake(() => {
          if (half === 3) plenum(f, stage, N, tools)
          else if (half === 5) sprint(f, stage, N, tools)
          else touring(f, stage, N, tools)
        })
      },
    )
  f.both(s => {
    // Leave a clear path above a full bottle rack or inside a roll cage.
    const close = f.plan.steep || f.plan.up || f.plan.ram
    const x = s * (close ? 0.108 : 0.139)
    // Short lids tuck the final bend forward to clear a wide rear wing.
    const tight = f.plan.wingNose - f.zc < 0.18 * f.k
    const open = half === 5 && race
    const twin = half === 6
    const zPort = 0.038
    f.part(
      s < 0 ? 'exhaust-left' : 'exhaust-right',
      {
        ...own,
        title: open ? 'Open headers' : twin ? 'Twin collectors' : 'Collector',
        mass: 0.73,
        breaks: 4.5,
      },
      () => {
        for (const z of N) {
          const port = [s * 0.075, 0.041, z]
          if (open) {
            exhaust(
              f,
              [
                port,
                [s * 0.1, 0.046, z],
                [x, 0.09, z + (tight ? -0.004 : 0.006)],
                [x + s * 0.006, 0.133, z + (tight ? -0.012 : 0.012)],
              ],
              0.0095,
              hot(1, 0.37),
              temper(0.82),
            )
          } else {
            f.hose(
              [
                port,
                [s * 0.094, 0.039, z],
                [x, 0.056, z + 0.003],
                [x, 0.075, twin ? Math.sign(z) * zPort : zPort * 0.16 + z * 0.44],
              ],
              fast ? 0.007 : 0.006,
              fast ? hot(0.97, 0.37) : STEEL,
              7,
              4,
            )
          }
        }
        if (open) return
        for (const z of twin ? [-zPort, zPort] : [0.019]) {
          const r = twin ? 0.0125 : fast ? 0.016 : 0.014
          const top = half === 3 ? 0.116 : half === 5 ? 0.129 : 0.123
          const h = top + (race ? 0.012 : 0) + (twin && z > 0 ? 0.012 : 0)
          exhaust(
            f,
            [
              [x, 0.074, z - (twin ? 0.026 : 0.061)],
              [x, 0.074, z],
              [x, 0.093, z + 0.012],
              [x + s * 0.002, h, z + (tight ? 0.006 : 0.017)],
            ],
            r,
            stage ? hot(0.8, 0.24) : CAST,
            half === 6 ? GOLD : half === 5 ? temper(0.68) : CHROME,
          )
        }
      },
    )
  })
}
