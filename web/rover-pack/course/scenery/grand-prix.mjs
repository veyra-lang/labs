import { AMBER, STEEL, TAU, WHITE, radial, ring, wave } from './stage.mjs'
import { showLength } from '../events.mjs'

const RED = 0xe93929
const AZURE = 0x0595dd
const GOLD = 0xffc247

// A three-plane formation banks through the opening bend. The painted
// streamers are part of the same mesh, even at full quality.
function airShow({ start, move, low }) {
  const pivot = start(34, 0, 6.5)
  move(
    pivot,
    k => {
      for (const j of [-1, 0, 1]) {
        const x = j * 3.7
        const z = j ? -3 : 0
        const colour = [RED, WHITE, AZURE][j + 1]
        k.rod([x, 0, z - 2.1], [x, 0, z + 1.65], 0.15, colour, 0.35, 8)
        k.rod([x, 0, z + 1.65], [x, 0, z + 2.44], 0.35, WHITE, 0.045, 8)
        k.rod([x, 0.19, z + 0.12], [x, 0.21, z + 0.92], 0.22, STEEL, 0.15)
        for (const sign of [-1, 1]) {
          k.rod([x, 0, z + 0.45], [x + sign * 1.92, 0.05, z - 0.68], 0.47, WHITE, 0.1, 5)
          k.rod([x, 0, z - 1.12], [x + sign * 0.81, 0.05, z - 1.67], 0.29, colour, 0.13, 5)
        }
        k.rod([x, 0, z - 1.5], [x, 0.88, z - 1.91], 0.38, colour, 0.1, 5)
        k.rod([x, 0, z - 1.91], [x, 0.12, z - (low ? 9 : 15)], 0.055, colour, 0.27, 5)
      }
    },
    (t, mesh, place) => {
      const a = (TAU * (t - 0.2)) / 13
      place(20 * Math.sin(a), 3.8 * (1 - Math.cos(a)), 29 * Math.sin(2 * a))
      mesh.rotation.y = -pivot.yaw + Math.atan2(20 * Math.cos(a), 58 * Math.cos(2 * a))
      mesh.rotation.z = -0.43 * Math.sin(a)
    },
  )
}

function lanterns({ start, fixed, move, low }) {
  const p = start(36)
  for (const side of [-1, 1]) {
    const k = fixed(p)
    for (const z of [-14, 0, 14]) {
      k.rod([side * 5.1, -1, z], [side * 5.1, 6, z], 0.12, RED, 0.08)
      k.rod([side * 5.1, 6, z], [side * 5.1, 6, z + 14], 0.06, GOLD)
      if (side === 1) k.rod([-5.1, 5.5, z], [5.1, 5.5, z], 0.025, STEEL)
    }
  }
  // Every group drifts by a different amount, without individual lights.
  for (let u = 0; u < (low ? 2 : 3); u++) {
    const pivot = start(25 + 13 * u, 0, 5.1)
    move(
      pivot,
      k => {
        for (let i = 0; i < (low ? 10 : 18); i++) {
          const x = Math.sin(i * 4.7 + u) * 7.5
          const y = (i * 1.73) % 5
          const z = Math.sin(i * 0.89) * 7
          const c = i % 3 === 2 ? GOLD : 0xff5027
          k.rod([x, y, z], [x, y + 0.58, z], 0.21, c, 0.29, 8)
          k.rod([x, y - 0.03, z], [x, y + 0.09, z], 0.22, 0xffdf79, 0.23)
          k.rod([x, y + 0.58, z], [x, y + 0.66, z], 0.29, 0xfb9527, 0.25)
        }
      },
      (t, _, place) =>
        place(1.8 * wave(t + u, 8), 1 + 1.2 * wave(t + u * 1.7, 12), 2 * wave(t, 15)),
      true,
    )
  }
}

function glass({ start, fixed, move, low }) {
  const colours = [0x59c7de, 0x7777ee, 0x3fce9e, 0xd05a9f]
  for (const s of [27, 42, 57, 72, 192, 212]) {
    const p = start(s)
    const k = fixed(p)
    const top = fixed(p, 'light')
    for (const side of [-1, 1]) {
      const x = side * 5.4
      const colour = colours[(s + (side > 0 ? 0 : 1)) % 4]
      k.rod([x, -1, 0], [x, 2.4, 0], 0.69, colour, 0.95, 5)
      k.rod([x, 2.4, 0], [side * 2.9, 5.8, 0], 0.95, colour, 0.04, 5)
      top.rod([x, 2.4, 0.5], [side * 2.9, 5.8, 0.5], 0.07, WHITE)
      if (!low) k.rod([x * 1.4, -1, 0], [x * 1.63, 4, 0], 0.87, colour, 0.06, 5)
    }
  }
  const p = start(49, 0, 6.15)
  move(
    p,
    k => {
      for (let i = 0; i < 6; i++) {
        const a = radial(1.34, (TAU * i) / 6)
        const b = radial(1.34, (TAU * (i + 1)) / 6)
        k.tri(a, b, [0, 0, 1.4], colours[i % 4])
        k.tri(b, a, [0, 0, -1.4], colours[(i + 2) % 4])
      }
    },
    (t, m, push) => {
      push(0, 0.36 * wave(t, 5), 0)
      m.rotation.y = -p.yaw + t * 0.94
      m.rotation.z = t * 0.38
    },
    true,
  )
}

function breakwater({ start, move, fixed }) {
  // The spreader moves with the box, above the drivers' clearance.
  for (const s of [36, 466]) {
    const p = start(s)
    const k = fixed(p)
    for (const side of [-1, 1]) {
      for (const z of [-1.5, 1.5]) {
        k.rod([side * 6, -3, z], [side * 6, 8, z], 0.28, 0xf0a627, 0.26, 6, 10)
        k.rod([side * 6, 5, z], [side * 3.6, 8, z], 0.13, 0xe35a21)
        k.rod([-8, 8, z], [8, 8, z], 0.21, AMBER)
      }
      if (side > 0) k.box(0, 8, 0, 18, 0.46, 3.4, 0xc34320)
      k.box(side * 6, 7, 0, 1.8, 1.35, 2.8, 0xffc127)
      k.box(side * 6, 7.12, 0.1, 1.86, 0.67, 2.79, 0x284355)
    }
    move(
      p,
      k => {
        k.box(0, 7.75, 0, 4, 0.65, 2.57, STEEL)
        k.box(0, 5.5, 0, 4.8, 2, 2.1, 0x13688d, 10)
        for (const x of [-1.71, 1.71]) k.rod([x, 6.5, 0], [x, 7.61, 0], 0.045, STEEL)
        for (let i = -7; i <= 7; i++) k.box(i * 0.31, 5.5, 1.06, 0.08, 1.9, 0.055, 0x2688ad, 10)
        for (const y of [4.55, 6.45]) k.box(0, y, 1.08, 4.86, 0.1, 0.11, WHITE)
      },
      (t, _, place) => place(3.35 * wave(t + s, 12), 0, 0),
    )
  }
}

function wheel({ start, fixed, move, low }) {
  const p = start(22, -10, 7.8, 0.35)
  const stand = fixed(p)
  for (const sign of [-1, 1]) {
    stand.rod([sign * 3.5, -9, 0], [0, 0, -0.4], 0.34, STEEL, 0.21)
    stand.rod([sign * 2.6, -9, 0], [0, 0, 0.85], 0.17, RED, 0.11)
  }
  const c = [RED, AMBER, AZURE, 0xf7c4ed]
  move(
    p,
    k => {
      ring(k, 6.7, 0.13, [WHITE], 0, 24)
      ring(k, 6.3, 0.063, c, 0.06, 24)
      ring(k, 1.49, 0.21, [GOLD], 0, 12)
      k.rod([0, 0, -0.5], [0, 0, 1], 0.59, WHITE, 0.56, 12)
      for (let i = 0; i < 12; i++) {
        const a = (TAU * i) / 12
        k.rod([0, 0, 0], radial(6.7, a), 0.061, c[i % 4])
        k.rod(radial(6.65, a, 0.12), radial(6.65, a, 0.98), 0.71, c[i % 4], 0.7, low ? 6 : 10)
        k.rod(radial(6.65, a, 0.96), radial(6.65, a, 1.03), 0.42, STEEL, 0.48, 6)
      }
    },
    (t, mesh) => {
      mesh.rotation.z = t * 0.21
    },
  )
  move(
    p,
    k => {
      ring(k, 5.32, 0.063, [0xff7d23, GOLD, 0x4bdeff, WHITE], 0.24, 24)
      for (let i = 0; i < 12; i++)
        k.rod(radial(2, (TAU * i) / 12, 0.25), radial(5.5, (TAU * i) / 12 + 0.26, 0.25), 0.04, GOLD)
    },
    (t, m) => {
      m.rotation.z = t * 0.21
    },
    true,
  )
}

// Monumental sundials mark the apexes. The sky and the lamps during
// totality are driven from this same race clock in light/hours.mjs.
function eclipse({ start, fixed, move }) {
  for (const [s, side] of [
    [40, -1],
    [99, 1],
    [442, -1],
    [570, 1],
  ]) {
    const p = start(s, side * 7.6, 5.25)
    const k = fixed(p)
    k.rod([0, -8, 0], [0, -2, 0], 1.18, STEEL, 0.67, 8)
    ring(k, 3.8, 0.1, [STEEL], 0, 24)
    for (let j = 0; j < 12; j++)
      k.rod(radial(3.5, (TAU * j) / 12), radial(4.15, (TAU * j) / 12), 0.075, GOLD)
    const sun = fixed(p, 'light')
    ring(sun, 2.72, 0.23, [GOLD, 0xffd16c], 0.1)
    sun.rod([0, 0, -0.08], [0, 0, 0.05], 2.64, 0xff8b17, 2.64, 24)
    k.rod([0, -3.76, 0], [0, -1.71, 0], 0.6, STEEL)
    move(
      p,
      q => q.rod([0, 0, 0.31], [0, 0, 0.38], 2.53, 0x142135, 2.53, 24),
      (t, _, place) => place(1.28 * wave(t - 2, 9), 0.06, 0),
    )
  }
}

function monorail({ start, fixed, move }) {
  for (const s of [35, 305]) {
    const p = start(s)
    const k = fixed(p)
    k.box(0, 4.45, 0, 40, 0.54, 1.9, 0x9faab4, 9)
    k.box(0, 4.83, 0, 40, 0.26, 0.54, STEEL, 10)
    for (const x of [-16, -7, 7, 16]) {
      k.box(x, 1.35, 0, 0.65, 6, 1.45, 0x9faab4, 9)
      k.box(x, 4, 0, 3.3, 0.5, 1.83, 0x8799a6, 9)
    }
    fixed(p, 'light').box(0, 4.29, 1, 40, 0.1, 0.11, 0x60eaff)
    move(
      p,
      k => {
        for (const j of [-1, 0, 1]) {
          const x = j * 4.6
          k.box(x, 5.61, 0, 4.4, 1.48, 1.73, WHITE)
          k.box(x, 5.78, 0, 4.48, 0.62, 1.74, 0x152f43)
          k.box(x, 5.34, 0, 4.44, 0.18, 1.77, RED)
          for (const b of [-1.5, -0.6, 0.6, 1.5]) k.box(x + b, 5.79, 0.88, 0.13, 0.64, 0.03, WHITE)
          k.box(x, 6.36, 0, 2.36, 0.28, 1.36, 0x63778a, 10)
        }
      },
      (t, _, place) => place(12 * wave(t + 1, 12), 0, 0),
    )
  }
}

function leaves({ start, fixed, move, low }) {
  for (const s of [26, 40, 54, 131, 147]) {
    const p = start(s)
    const k = fixed(p)
    for (const x of [-5.4, 5.4]) {
      k.rod([x, -0.8, 0], [x * 0.96, 5.5, 0], 0.23, RED, 0.19)
      k.rod([x, -0.8, 0], [x, 0.59, 0], 0.31, STEEL)
      k.rod([x * 0.98, 4.2, 0], [x * 0.74, 5.39, 0], 0.11, RED)
    }
    k.box(0, 4.46, 0, 12, 0.21, 0.27, RED)
    k.box(0, 5.35, 0, 13.5, 0.39, 0.54, RED)
    k.box(0, 5.6, 0, 14, 0.16, 0.61, STEEL)
    k.box(0, 4.86, 0, 0.88, 0.84, 0.56, AMBER)
  }
  for (const i of [-1, 1]) {
    const p = start(i < 0 ? 24 : 44, 4.7 * i)
    move(
      p,
      k => {
        for (let j = 0; j < (low ? 40 : 86); j++) {
          const a = j * 2.47
          const y = (j * 0.736) % 5.5
          const r = 0.7 + y * 0.37
          const x = r * Math.sin(a)
          const z = r * Math.cos(a)
          k.tri(
            [x, y, z],
            [x + 0.14, y + 0.27, z - 0.06],
            [x + 0.19, y + 0.04, z + 0.08],
            [RED, GOLD, 0xff7217][j % 3],
          )
        }
      },
      (t, m, place) => {
        place(0, 0.26 * wave(t, 4), 0)
        m.rotation.y = t * i * 2.1
        m.rotation.z = 0.18 * wave(t, 3)
      },
    )
  }
}

function regatta({ start, move, n, low }) {
  for (let i = 0; i < (low ? 2 : 3); i++) {
    const p = start(31 + i * 17, -13 - i * 3)
    p.y = n.seaLevel
    const c = [0xe25131, 0x008abf, 0xf4b219][i]
    move(
      p,
      k => {
        k.box(0, 0, 0, 2.35, 1.1, 8.2, WHITE)
        k.box(0, 0.4, 0, 2.39, 0.22, 8.3, c)
        k.rod([0, 0, 0], [0, 11.2, 0], 0.105, STEEL, 0.05)
        k.rod([0, 1.6, 0], [-3.7, 1.6, 0.5], 0.081, WHITE)
        for (const flip of [-1, 1]) {
          const a = [0, 1.6, 0.2],
            b = [-3.7, 1.6, 0.5],
            d = [0, 10.9, 0]
          k.tri(a, flip > 0 ? b : d, flip > 0 ? d : b, WHITE, 14)
          const e = [0.22, 1.6, -0.2],
            f = [2.87, 1.6, -1.1],
            g = [0.22, 9.95, 0]
          k.tri(e, flip > 0 ? f : g, flip > 0 ? g : f, c, 14)
        }
        k.rod([0, 1.96, 0.2], [-3.6, 1.96, 0.5], 0.15, c)
      },
      (t, m, place) => {
        place(0, 0.12 * wave(t + i, 4), 12 * wave(t + 3 * i, 31))
        m.rotation.z = 0.22 + 0.1 * wave(t + i, 6)
      },
    )
  }
}

function relay({ start, move, fixed, track }) {
  // The two hands follow accelerated local time. The lamp ticks sit in
  // the static light batch, so the clock costs two moving meshes.
  const p = start(38, 0, 8.04)
  const k = fixed(p)
  for (const x of [-5.63, 5.63]) {
    k.rod([x, -11, 0], [x, -3.41, 0], 0.31, STEEL, 0.26)
    k.rod([x, -5.9, 0], [0.57 * x, -3.41, 0], 0.13, STEEL)
  }
  k.box(0, -3.41, 0, 12.3, 0.48, 0.9, RED)
  k.rod([0, 0, -0.37], [0, 0, 0.1], 3.54, STEEL, 3.54, 36)
  const lit = fixed(p, 'light')
  for (const z of [0.16, -0.44]) {
    ring(lit, 3.35, 0.09, [WHITE, AZURE], z, 36)
    for (let i = 0; i < 12; i++)
      lit.rod(
        radial(i % 3 ? 2.8 : 2.49, (i * TAU) / 12, z),
        radial(3.05, (i * TAU) / 12, z),
        0.065,
        i % 3 ? WHITE : GOLD,
      )
  }
  const day = showLength(track.length)
  for (const i of [0, 1])
    move(
      p,
      k => {
        k.box(
          0,
          i ? 1.38 : 0.93,
          0.24 + 0.08 * i,
          i ? 0.14 : 0.25,
          i ? 2.72 : 1.92,
          0.09,
          i ? WHITE : GOLD,
        )
        k.box(
          0,
          i ? 1.38 : 0.93,
          -0.56 - 0.08 * i,
          i ? 0.14 : 0.25,
          i ? 2.72 : 1.92,
          0.09,
          i ? WHITE : GOLD,
        )
      },
      (t, m) => {
        m.rotation.z = (-TAU * (11 + 24 * Math.min(1, t / day))) / (i ? 1 : 12)
      },
      true,
    )
}

export const GP = {
  51: airShow,
  52: lanterns,
  53: glass,
  54: breakwater,
  55: wheel,
  56: eclipse,
  57: monorail,
  58: leaves,
  59: regatta,
  60: relay,
}
