import { AMBER, STEEL, TAU, WHITE, phase, radial, ring, wave } from './stage.mjs'

const FIRE = 0xe64720
const ICE = 0x8fdff2

function balloons({ start, move, low }) {
  for (let i = 0; i < (low ? 2 : 3); i++) {
    const p = start(32 + i * 15, [-7, 6, 1][i], 6 + 1.9 * i)
    const color = [FIRE, 0x027d9e, 0xfdac20][i]
    move(
      p,
      k => {
        const tiers = [
          [0.34, 0.9],
          [1.6, 2.1],
          [3.54, 2.48],
          [5, 1.71],
          [5.53, 0.51],
        ]
        const slice = (j, r, y) => [r * Math.cos((j * TAU) / 12), y, r * Math.sin((j * TAU) / 12)]
        for (let j = 0; j < 12; j++) {
          for (let l = 1; l < tiers.length; l++) {
            const [y, r] = tiers[l - 1]
            const [h, w] = tiers[l]
            k.quad(
              slice(j, r, y),
              slice(j, w, h),
              slice(j + 1, w, h),
              slice(j + 1, r, y),
              j % 2 ? color : WHITE,
              14,
            )
          }
          if (j % 3 === 0) k.rod(slice(j, 0.53, -0.76), slice(j, 0.94, 0.51), 0.023, STEEL)
        }
        k.box(0, -1, 0, 1.09, 0.74, 1.09, 0x985824, 19)
        k.rod([0, -0.47, 0], [0, 0.63, 0], 0.15, AMBER, 0.36)
      },
      (t, m, place) => {
        place(2.9 * wave(t + i * 2, 19), 2.3 + 2.4 * wave(t + i, 13), 0)
        m.rotation.z = 0.051 * wave(t + 4 * i, 5)
      },
    )
  }
}

// The cable rises across all four terraces. Even at its lowest point the
// floor of either cabin clears the road by several rover heights.
function cable({ fixed, move }) {
  const p = { x: 7, y: 0, z: 0, yaw: 0 }
  const height = z => 20 + z * 0.162
  const k = fixed(p)
  for (const z of [-73, -27, 18, 70]) {
    const y = height(z)
    k.rod([0, -4, z], [0, y, z], 0.46, STEEL, 0.22)
    k.box(0, y, z, 6.4, 0.36, 0.5, FIRE)
    for (const x of [-2.15, 2.15]) k.rod([0, y - 2.2, z], [x, y, z], 0.095, STEEL)
  }
  for (const sign of [-1, 1]) {
    const x = sign * 2.15
    k.rod([x, height(-73), -73], [x, height(70), 70], 0.038, STEEL)
    move(
      p,
      q => {
        q.rod([0, 0, 0], [0, -1, 0], 0.081, STEEL)
        q.box(0, -2, 0, 2.64, 2.12, 2.74, sign < 0 ? FIRE : 0x188ac0)
        q.box(0, -1.89, 0, 2.67, 1.08, 2.77, 0x1a3948, 10)
        for (const side of [-1, 1]) {
          q.box(1.32 * side, -1.87, 0, 0.12, 1.2, 0.12, WHITE)
          q.box(0, -1.87, 1.38 * side, 0.12, 1.2, 0.12, WHITE)
        }
        q.box(0, -0.94, 0, 2.72, 0.16, 2.88, WHITE)
      },
      (t, m, place) => {
        const z = sign * 66 * wave(t - 8, 34) - 1
        place(x, height(z), z)
        m.rotation.z = 0.045 * wave(t, 3)
      },
      false,
      146,
    )
  }
}

function quarry({ start, fixed, move, low }) {
  const p = start(43, -10, 6, 0.42)
  const k = fixed(p)
  k.rod([-3, -11, -1], [0, 0, -1], 0.43, STEEL)
  k.rod([3, -11, -1], [0, 0, -1], 0.43, STEEL)
  k.rod([-16, -4, -1], [0, 0, -1], 0.79, AMBER)
  k.rod([-16, -1.5, -1], [0, 1.6, -1], 0.22, AMBER)
  for (let j = 1; j < 9; j++)
    k.rod([-j * 2, -j * 0.5, -1], [2 - j * 2, 1.6 - j * 0.38, -1], 0.11, AMBER)
  move(
    p,
    q => {
      const n = low ? 10 : 16
      ring(q, 4.3, 0.39, [STEEL], 0, n)
      ring(q, 3.8, 0.15, [AMBER], 0.34, n)
      q.rod([0, 0, -1], [0, 0, 0.98], 1.21, AMBER, 1.24, 12)
      for (let i = 0; i < n; i++) {
        const a = (TAU * i) / n
        q.rod([0, 0, 0], radial(4.1, a), 0.14, STEEL)
        q.rod(radial(4.36, a), radial(5.3, a + 0.13), 0.49, i % 2 ? FIRE : AMBER, 0.64, 5)
        q.rod(radial(5.28, a + 0.13), radial(5.34, a + 0.19), 0.54, STEEL)
      }
    },
    (t, m) => {
      m.rotation.z = -0.57 * t
    },
  )
}

function radio({ start, fixed, move, low }) {
  const stations = [
    [52, -8],
    [167, 8],
    [494, -9],
  ]
  for (const [s, x] of stations) {
    if (low && s === 167) continue
    const p = start(s, x, 6)
    const k = fixed(p)
    k.rod([0, -11, 0], [0, -2.15, 0], 1.06, 0x85919d, 0.63, 8, 9)
    k.rod([0, -2.25, 0], [0, 0, 0], 0.47, FIRE, 0.38, 8, 10)
    move(
      p,
      d => {
        for (let i = 0; i < 16; i++) {
          const a = (TAU * i) / 16
          const b = (TAU * (i + 1)) / 16
          const left = radial(3.57, a, 1.26)
          const right = radial(3.57, b, 1.26)
          const c = i % 2 ? WHITE : 0xa9bfcd
          d.tri(left, right, [0, 0, 0], c)
          d.tri(right, left, [0, 0, 0], 0x677686)
          if (!(i % 4)) d.rod(left, [0, 0, 2.92], 0.033, STEEL)
        }
        ring(d, 3.57, 0.075, [WHITE], 1.26, 16)
        d.rod([0, 0, 2.8], [0, 0, 3.25], 0.31, FIRE)
      },
      (t, m) => {
        m.rotation.y = -p.yaw + 0.82 * wave(t + s, 12)
        m.rotation.x = -0.39 + 0.18 * wave(t + s, 7)
      },
    )
  }
}

function mill({ start, fixed, move, low }) {
  const p = start(81, 6.41, 2.42, 1.06)
  const k = fixed(p)
  k.box(0, 0.03, -2.6, 6.3, 7, 3.6, 0xe9dabf, 9)
  k.box(0, 3.7, -2.6, 6.9, 0.39, 4.2, 0x8e321f, 19)
  for (const x of [-2, 2]) {
    k.box(x, 1.68, -0.78, 0.87, 1.2, 0.12, 0x225977, 10)
    k.box(x, 1.67, -0.69, 0.12, 1.2, 0.11, 0x743410, 19)
  }
  k.rod([0, 0, -1.3], [0, 0, 1.3], 0.29, STEEL, 0.29, 9)
  move(
    p,
    q => {
      for (const z of [-0.44, 0.44]) {
        ring(q, 2.42, 0.14, [0x85442a], z, 16)
        for (let i = 0; i < 8; i++)
          q.rod([0, 0, z], radial(2.42, (i * TAU) / 8, z), 0.088, 0x885331)
      }
      for (let j = 0; j < 16; j++) {
        const a = (j * TAU) / 16
        q.rod(radial(2.5, a, -0.61), radial(2.5, a, 0.61), 0.26, 0x894427, 0.26, 4, 19)
      }
    },
    (t, m) => {
      m.rotation.z = -1.18 * t
    },
  )
  if (!low)
    move(
      p,
      d => {
        for (let j = 0; j < 30; j++) {
          const x = Math.cos(j * 3.8) * 0.88 + 2.12
          const z = Math.sin(j * 2.32) * 0.87 + 0.65
          const y = -1.28 - Math.cos(j) * 0.84
          d.rod([x, y, z], [x + 0.08, y - 0.14, z + 0.07], 0.036, ICE, 0.046, 4)
        }
      },
      (t, _, place) => place(0.21 * wave(t, 0.85), 0.36 * wave(t, 0.78), 0),
      true,
    )
}

function portals({ start, fixed, move }) {
  for (const [s, c, side] of [
    [164, 0xff4920, 1],
    [344, 0x26cbff, -1],
  ]) {
    const p = start(s, 0, 0)
    const frame = fixed(p)
    const light = fixed(p, 'light')
    for (const z of [-4, 0, 4]) {
      // Faceted portals one body-length apart, outside the tunnel mouth.
      const points = [
        [-4.91, -0.6, z],
        [-4.91, 2.7, z],
        [-3, 4.7, z],
        [3, 4.7, z],
        [4.91, 2.7, z],
        [4.91, -0.6, z],
      ]
      for (let i = 1; i < points.length; i++) {
        frame.rod(points[i - 1], points[i], 0.23, STEEL)
        const front = a => [a[0], a[1], a[2] + 0.18]
        light.rod(front(points[i - 1]), front(points[i]), 0.096, c)
      }
    }
    move(
      p,
      k => {
        for (const z of [-3, 0, 3]) {
          for (const j of [-1, 1])
            k.rod([side * 1.55 + j * 0.48, 4.28, z - 0.33], [side * 1.55, 3.75, z], 0.101, c)
        }
      },
      (t, _, place) => place(0, 0.12 * wave(t, 1.25), 1.6 * wave(t, 3)),
      true,
    )
  }
}

function windFarm({ start, fixed, move, low }) {
  // Two rotors face across the opposing gusts on the upper ridge.
  for (const [s, d] of [
    [48, -11],
    [461, -14],
    [509, 13],
  ]) {
    if (low && s === 509) continue
    const p = start(s, d, 11.4)
    const k = fixed(p)
    k.rod([0, -18, 0], [0, 0, 0], 0.54, WHITE, 0.23, 8)
    k.box(0, 0, 0, 0.94, 0.92, 2.54, WHITE)
    k.box(0, 0.16, -1.07, 0.96, 0.34, 0.44, FIRE)
    move(
      p,
      q => {
        q.rod([0, 0, 1.27], [0, 0, 2.2], 0.61, WHITE, 0.14, 10)
        for (let i = 0; i < 3; i++) {
          const a = (TAU * i) / 3
          q.rod(radial(0.41, a, 1.5), radial(2.44, a, 1.5), 0.144, WHITE, 0.51)
          q.rod(radial(2.44, a, 1.5), radial(6.56, a + 0.058, 1.5), 0.51, WHITE, 0.17)
          q.rod(radial(6.56, a + 0.058, 1.5), radial(7.22, a + 0.066, 1.5), 0.17, FIRE, 0.116)
        }
      },
      (t, m) => {
        m.rotation.z = s + t * 0.93 + 0.31 * wave(t, 5)
      },
    )
  }
}

function eruption({ start, fixed, move, low }) {
  const p = start(67, -21, 13)
  const k = fixed(p)
  const glow = fixed(p, 'light')
  const count = 20
  const next = j => radial(2.4 + 0.66 * Math.sin(j * 5), (j * TAU) / count)
  for (let i = 0; i < count; i++) {
    const rim = j => [next(j)[0], 0.64 * Math.sin((j * TAU * 4) / count), next(j)[1]]
    const foot = j => [14 * Math.cos((j * TAU) / count), -16, 14 * Math.sin((j * TAU) / count)]
    k.quad(foot(i), rim(i), rim(i + 1), foot(i + 1), i % 2 ? 0x4c3131 : 0x623c30, 12)
    glow.rod(rim(i), rim(i + 1), 0.18, 0xff6217, 0.13, 6)
    if (i % 3 === 0) glow.rod(rim(i), foot(i), 0.15, 0xff5d14, 0.31, 5)
  }
  const waves = low ? 2 : 3
  for (let j = 0; j < waves; j++)
    move(
      p,
      q => {
        for (let i = 0; i < 15; i++) {
          const a = i * 2.43 + j
          const x = Math.cos(a) * (2 + i * 0.16)
          const z = Math.sin(a) * (2 + i * 0.16)
          const y = Math.sin(6 * a) * 1.33
          q.rod([x, y, z], [x * 0.87, y + 0.69, z * 0.87], 0.14, i % 3 ? 0xff6015 : AMBER, 0.06, 5)
        }
      },
      (t, m, place) => {
        const u = phase(t + (3 * j) / waves, 3)
        const radius = 0.15 + 1.5 * u
        place(0, 34 * u * (1 - u) - 0.74, 0)
        m.scale.set(radius, 1, radius)
        m.rotation.y = u * 0.42
      },
      true,
    )
}

function avalanche({ start, fixed, move, low }) {
  const p = start(83, -12)
  const k = fixed(p)
  // A snowshed and a steep snow chute outside the safety barrier. The
  // front wall catches all the falling snow before it reaches the lane.
  for (const z of [-10, -5, 0, 5, 10]) {
    k.box(6, -0.24, z, 0.48, 6.3, 0.34, 0x454c56, 10)
    k.rod([6, 2.53, z], [-9, 15, z], 0.22, STEEL)
  }
  k.quad([6, 1.3, 11], [6, 1.3, -11], [-9, 14, -11], [-9, 14, 11], WHITE, 5)
  k.box(6.23, 0.47, 0, 0.37, 3.41, 21.6, 0xaebec9, 9)
  k.box(6.42, 2.19, 0, 0.4, 0.31, 21.6, FIRE)
  const waves = low ? 2 : 3
  for (let j = 0; j < waves; j++)
    move(
      p,
      q => {
        for (let i = 0; i < 14; i++) {
          const z = Math.sin(i * 2.4 + j) * 9.8
          const x = Math.sin(i * 1.75) * 1.35
          const r = 0.47 + (i % 5) * 0.17
          const c = i % 3 ? 0xe9f4fb : 0xb4cfe1
          q.rod([x, -x * 0.78 - 0.39, z], [x, -x * 0.78 + 0.69, z], r, c, r * 0.38, low ? 4 : 7, 5)
        }
      },
      (t, m, place) => {
        const u = phase(t + (4.7 * j) / waves, 4.7)
        const x = 13 * u * u
        place(x - 8.7, 15.7 - 0.84 * x - 4 * Math.pow(u, 12), 0)
        m.scale.setScalar(Math.min(1, u * 8, (1 - u) * 7))
      },
    )
}

function crown({ start, fixed, move, low }) {
  for (const s of [46, 498, 1142]) {
    const p = start(s)
    const k = fixed(p)
    const lights = fixed(p, 'light')
    for (const x of [-5.5, 5.5]) {
      k.rod([x, -3, 0], [x, 4.2, 0], 0.51, 0x152b46, 0.33, 8)
      k.rod([x, 2.5, 0], [x * 0.69, 4.2, 0], 0.14, AMBER)
      lights.rod([x, 0.6, 0.46], [x, 3.71, 0.34], 0.05, ICE)
    }
    k.box(0, 4.4, 0, 11.7, 0.61, 0.72, 0x203757)
    for (let i = -3; i <= 3; i++) {
      const x = i * 1.51
      const h = Math.abs(i) % 2 ? 5.51 : i === 0 ? 8.6 : 7
      k.rod([x, 4.63, 0], [x, h, 0], 0.67, AMBER, 0.034, 6)
      lights.rod([x, 4.5, 0.48], [x, h, 0.32], 0.1, WHITE, 0.034)
    }
    lights.rod([-5.9, 4.5, 0.38], [5.9, 4.5, 0.38], 0.064, ICE)
    if (!low) {
      const p = start(s, 0, 7.18)
      move(
        p,
        q => {
          ring(q, 0.8, 0.055, [ICE, WHITE], 0.6, 8)
          q.rod([0, -0.5, 0.6], [0, 0.5, 0.6], 0.31, ICE, 0.05, 6)
        },
        (t, m) => {
          m.rotation.z = t * 0.54
        },
        true,
      )
    }
  }
}

export const PASS = {
  61: balloons,
  62: cable,
  63: quarry,
  64: radio,
  65: mill,
  66: portals,
  67: windFarm,
  68: eruption,
  69: avalanche,
  70: crown,
}
