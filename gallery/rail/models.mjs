import * as R from '../../packages/engine/render/index.mjs'
import { coloredBatch } from '../colored-batch.mjs'
import { rng } from '../paint.mjs'
const random = rng(11384)
export const colors = ['#27ab79', '#ffb433', '#ee473a']
const wood = '#8b5042',
  cream = '#fff0c9',
  navy = '#253b4a'
const material = new R.Standard({
  roughness: 0.89,
  flatShading: true,
  vertexColors: true,
})
const parts = []
function add(geometry, color, x, y, z, yaw = 0, roll = 0, pitch = 0) {
  if (pitch) geometry.rotateX(pitch)
  if (roll) geometry.rotateZ(roll)
  if (yaw) geometry.rotateY(yaw)
  geometry.translate(x, y, z)
  parts.push({ geometry, color })
}
function box(x, y, z, w, h, d, c, a = 0, r = 0, p = 0) {
  add(R.box(w, h, d), c, x, y, z, a, r, p)
}
function tube(x, y, z, top, base, h, c, s = 8, p = 0) {
  add(R.cylinder(top, base, h, s), c, x, y, z, 0, 0, p)
}
function ball(x, y, z, r, c, h = 1) {
  add(R.dodecahedron(r).scale(1, h, 1), c, x, y, z)
}
function combine() {
  const m = new R.Mesh(coloredBatch(parts), material)
  parts.length = 0
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function fir(x, z, h, y = 0) {
  const k = h * (0.84 + 0.25 * random())
  tube(x, y + k * 0.17, z, k * 0.043, k * 0.065, k * 0.34, wood, 5)
  const p = Math.floor(random() * 4)
  tube(x, y + k * 0.48, z, 0, k * 0.3, k * 0.62, ['#267766', '#186857', '#136057', '#61a254'][p], 7)
  tube(
    x,
    y + k * 0.7,
    z,
    0,
    k * 0.241,
    k * 0.54,
    ['#419954', '#398c60', '#338269', '#91bd55'][p],
    7,
  )
  tube(
    x,
    y + k * 0.88,
    z,
    0,
    k * 0.165,
    k * 0.45,
    ['#75b847', '#60b565', '#5ca776', '#acca56'][p],
    7,
  )
}
function house(x, z, k = 1, col = '#df5331') {
  box(x, 0.42 * k, z, 1.35 * k, 0.88 * k, 0.96 * k, cream)
  for (const s of [-1, 1]) {
    box(x, 1.04 * k, z + s * 0.343 * k, 1.61 * k, 0.13 * k, 0.89 * k, col, 0, 0, s * 0.6)
    for (const v of [-1, 1])
      box(x + v * 0.42 * k, 0.53 * k, z + s * 0.49 * k, 0.23 * k, 0.3 * k, 0.045, navy)
    box(x, 0.29 * k, z + s * 0.487 * k, 0.26 * k, 0.58 * k, 0.049, wood)
  }
  box(x + 0.46 * k, 1.33 * k, z - 0.08 * k, 0.18 * k, 0.65 * k, 0.2 * k, wood)
}
const pts = [
  [
    [-15, -1],
    [-12, -1],
    [-9, -1],
    [-6, -1],
  ],
  [
    [-6, -1],
    [-2, -1],
    [-3, -6.3],
    [1, -6.3],
    [5.3, -6.3],
  ],
  [
    [-6, -1],
    [-3, -1],
    [-0.5, 1.6],
    [3, 1.6],
  ],
  [
    [3, 1.6],
    [5, 1.6],
    [8, -2.8],
    [10, -3.6],
    [14.5, -3.6],
  ],
  [
    [3, 1.6],
    [5.5, 1.6],
    [7, 5.7],
    [10, 6.2],
    [13.2, 6.2],
  ],
]
// A centripetal Catmull–Rom track passes through every control point. Use
// arc length for motion so a short bend takes less time than a long straight.
function buildTrack(points) {
  const end = points.length - 1
  const extend = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]]
  const controls = [extend(points[0], points[1]), ...points, extend(points[end], points[end - 1])]
  const interval = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1]))
  const spans = []
  for (let i = 0; i < end; i++) {
    const [a, b, c, d] = controls.slice(i, i + 4)
    const h = interval(a, b),
      k = interval(b, c),
      m = interval(c, d)
    function axis(j) {
      const entry = k * ((b[j] - a[j]) / h - (c[j] - a[j]) / (h + k)) + c[j] - b[j]
      const exit = k * ((d[j] - c[j]) / m - (d[j] - b[j]) / (k + m)) + c[j] - b[j]
      const q = 3 * (c[j] - b[j]) - 2 * entry - exit
      const r = 2 * (b[j] - c[j]) + entry + exit
      return {
        at: t => b[j] + t * (entry + t * (q + t * r)),
        slope: t => entry + t * (2 * q + 3 * r * t),
      }
    }
    spans.push([axis(0), axis(1)])
  }
  function evaluate(t) {
    const index = Math.min(end - 1, Math.floor(t))
    const [x, z] = spans[index]
    const u = t - index
    return { x: x.at(u), z: z.at(u), angle: -Math.atan2(z.slope(u), x.slope(u)) }
  }
  const steps = end * 64
  const distance = new Float64Array(steps + 1)
  let previous = evaluate(0)
  for (let i = 1; i <= steps; i++) {
    const p = evaluate((i * end) / steps)
    distance[i] = distance[i - 1] + Math.hypot(p.x - previous.x, p.z - previous.z)
    previous = p
  }
  const length = distance[steps]
  function sample(fraction) {
    const goal = Math.max(0, Math.min(1, fraction)) * length
    let low = 0,
      high = steps
    while (high - low > 1) {
      const mid = (low + high) >>> 1
      if (distance[mid] > goal) high = mid
      else low = mid
    }
    const blend = (goal - distance[low]) / (distance[high] - distance[low])
    return evaluate(((low + blend) * end) / steps)
  }
  return { length, sample }
}

const tracks = pts.map(buildTrack)
const lengths = [9, 12.8, 9, 12.7, 11.2]
const start = [0, 9, 9, 18, 18]
export function locate(path, s) {
  const idx = s < 9 ? 0 : path === 0 ? 1 : s < 18 ? 2 : path === 2 ? 4 : 3
  const { x, z, angle } = tracks[idx].sample((s - start[idx]) / lengths[idx])
  return [x, z, angle]
}

// Sweep the bright turnout marker along the same route as the carriages.
export function linePath(route) {
  const positions = [],
    indices = []
  const a = route < 2 ? 9 : 18
  const destination = route === 0 ? 0 : route === 3 ? 2 : 1
  const sides = 6
  for (let i = 0; i < 36; i++) {
    const [x, z, angle] = locate(destination, a + 0.15 + i * 0.092)
    for (let j = 0; j < sides; j++) {
      const phase = (j * 2 * Math.PI) / sides
      const offset = 0.085 * Math.cos(phase)
      positions.push(
        x + Math.sin(angle) * offset,
        0.23 + 0.085 * Math.sin(phase),
        z + Math.cos(angle) * offset,
      )
      if (!i) continue
      const u = i * sides + j,
        v = i * sides + ((j + 1) % sides)
      indices.push(u - sides, u, v, u - sides, v, v - sides)
    }
  }
  return new R.Geometry({ positions, indices })
}
export function world() {
  const moss = '#98bf58',
    river = '#47b9c9'
  // Painted ash base and inlaid river.
  box(0, -1.23, 0, 33.2, 0.36, 20.2, '#633c38')
  box(0, -0.8, 0, 33, 0.58, 20, '#b9714a')
  box(0, -0.5, 0, 32.96, 0.14, 19.96, '#edb265')
  box(0, -0.292, 0, 32.88, 0.32, 19.87, river)
  for (const s of [-1, 1]) {
    box(s * 8.92, -0.26, 0, 14.95, 0.49, 19.92, moss)
    for (let i = 0; i < 21; i++) {
      const z = -9.44 + i * 0.94
      ball(s * 1.52, -0.04, z, 0.36 + random() * 0.23, i % 3 ? '#648c76' : '#b2b273', 0.5)
      ball(s * 1.92, -0.02, z, 0.31 + random() * 0.38, '#9cc668', 0.48)
    }
  }
  for (let i = 0; i < 75; i++) {
    box(
      random() * 2.2 - 1.08,
      -0.115,
      random() * 19.7 - 9.85,
      0.022,
      0.005,
      0.12 + random() * 0.69,
      i % 3 ? '#88dce5' : '#e0f8e9',
      0.04,
    )
  }
  // Railway embankments and bridges.
  const posts = []
  for (const curve of tracks) {
    const n = Math.ceil(curve.length / 0.36)
    for (let i = 0; i <= n; i++) {
      const { x, z, angle: a } = curve.sample(i / n)
      const t = { x: Math.cos(a), z: -Math.sin(a) }
      posts.push([x, z])
      if (Math.abs(x) < 1.9) {
        box(x, 0.02, z, 0.52, 0.18, 1.07, wood, a)
        if (i % 4 === 0)
          for (const d of [-1, 1])
            box(x - t.z * 0.4 * d, -0.08, z + t.x * 0.4 * d, 0.2, 0.48, 0.2, '#733634', a)
        for (const d of [-1, 1])
          box(x - t.z * 0.52 * d, 0.181, z + t.x * 0.52 * d, 0.55, 0.24, 0.085, '#dc543f', a)
      } else box(x, 0.017, z, 0.56, 0.091, 1.03, '#999081', a)
      box(x, 0.084, z, 0.183, 0.095, 0.85, '#684337', a)
      for (const d of [-1, 1]) {
        const u = x - t.z * 0.258 * d,
          v = z + t.x * 0.258 * d
        box(u, 0.145, v, 0.5, 0.067, 0.067, '#263b4a', a)
        box(u, 0.178, v, 0.51, 0.025, 0.048, '#f8e9bf', a)
      }
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = -15.6 + random() * 11.1,
      z = -7.65 + random() * 3.2,
      r = 1 + random() * 2.2
    tube(x, 1.6, z, 0.11, r, 4.0, '#5e8a79', 6)
    if (i % 2 === 0) tube(x, 3.015, z, 0.026, r * 0.36, 1.24, '#edf6ec', 6)
  }
  for (let i = 0; i < 740; i++) {
    const x = random() * 31.8 - 15.9,
      z = random() * 18.9 - 9.45
    if (
      Math.abs(x) < 1.95 ||
      (x > -13.1 && x < -8.2 && z > -0.5 && z < 1.4) ||
      (x > 2 && z < -4.5 && x < 8) ||
      (x > 11 && z < -1.35 && z > -6) ||
      (x > 9.6 && z > 3.1) ||
      (x < -6 && z > 1.3 && z < 7.8) ||
      (x > 5 && x < 10 && z > -8 && z < -3)
    )
      continue
    if (posts.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 1.46)) continue
    if (i % 3 === 0) fir(x, z, 0.85 + random() * 1.8)
    else if (i % 4 === 1) ball(x, 0, z, 0.21 + random() * 0.25, '#559946', 0.9)
    else tube(x, 0.006, z, 0.15 + random() * 0.4, 0.2, 0.018, i % 2 ? '#76af54' : '#b5cb65', 6)
  }
  for (const [x, z, k] of [
    [-13, 2.1, 1],
    [-10, 2.6, 0.88],
    [-11.6, 4.3, 0.96],
    [-8.9, 5.5, 0.9],
    [-14, 6, 1.2],
    [-12.6, 7.3, 0.75],
    [8.1, -6, 1],
    [9.9, -6.7, 0.78],
    [7.1, -7.8, 0.85],
  ])
    house(x, z, k, k > 0.95 ? '#db4e30' : '#34627a')
  for (let i = 0; i < 10; i++)
    box(-6 + i * 0.34, 0.02, 5.9, 0.28, 0.053, 3.6, i % 2 ? '#e7b738' : '#ffce4d', 0.02)
  for (let i = 0; i < 18; i++)
    box(-7.1, 0.11, 1.8 + i * 0.35, 0.43, 0.075, 0.36, cream, Math.sin(i) * 0.08)
  // Transfer platform along the passenger cars of a stopped service.
  box(-10.9, 0.12, 0.17, 4.36, 0.27, 1.18, '#e3ce9e')
  box(-10.9, 0.26, -0.32, 4.28, 0.046, 0.09, '#f3bb35')
  for (let i = 0; i < 10; i++) box(-12.84 + i * 0.43, 0.27, 0.15, 0.014, 0.025, 0.89, '#b39969')
  for (const x of [-12.9, -8.91]) {
    tube(x, 0.91, 0.62, 0.045, 0.073, 1.32, navy)
    box(x, 1.59, 0.62, 0.39, 0.18, 0.31, '#fbdb88')
    box(x, 1.72, 0.62, 0.49, 0.075, 0.41, navy)
  }
  box(-10.97, 0.45, 0.82, 2.1, 0.42, 0.12, wood)
  box(-10.97, 0.68, 0.82, 2.14, 0.055, 0.15, cream)
  // Portal and clock at the west entrance.
  box(-15, 0.65, -1, 1, 1.3, 1.87, '#46535a')
  box(-14.97, 1.25, -1, 1.25, 0.25, 2.1, '#e1cf9d')
  box(-14.43, 0.57, -1, 0.1, 1.12, 1.08, navy)
  tube(-15, 1.78, -1, 0.08, 1.8, 1.14, '#5d9272', 7)
  for (const [i, [x, z]] of [
    [4.56, -6.3],
    [13.34, -3.6],
    [12.32, 6.2],
  ].entries()) {
    const s = i === 2 ? 1 : -1
    box(x - 0.46, 0.1, z + s * 1.51, 4, 0.28, 1.76, '#ebd3a1')
    box(x - 0.46, 0.32, z + s * 0.73, 4, 0.1, 0.085, colors[i])
    house(x, z + s * 1.58, 1.4, colors[i])
    for (const dx of [-1.76, -1.49]) {
      tube(x + dx, 0.94, z + s * 1.49, 0.05, 0.05, 1.52, navy)
      box(x + dx, 1.64, z + s * 1.49, 0.26, 0.17, 1.28, colors[i])
    }
    for (let j = 0; j < 4; j++)
      ball(x - 1.75 + j * 0.3, 0.58, z + s * 0.96, 0.094, [navy, cream, wood, colors[2]][j], 1.7)
  }
  // Crossing lights and line poles.
  for (const [x, z] of [
    [-6, 0],
    [3, 2.57],
    [-7, -1.96],
    [2, 0.54],
  ]) {
    tube(x, 0.42, z, 0.053, 0.074, 0.9, navy)
    box(x, 0.98, z, 0.31, 0.43, 0.15, navy)
    ball(x, 1.05, z + 0.1, 0.071, '#ffec72')
    ball(x, 0.89, z + 0.1, 0.071, '#ec4634')
  }
  return combine()
}
export function carriage(color, front = false) {
  box(0, 0.327, 0, 1.05, 0.17, 0.654, navy)
  for (const x of [-0.32, 0.32]) tube(x, 0.3, 0, 0.165, 0.165, 0.69, '#192e42', 10, Math.PI / 2)
  box(0, 0.51, 0, 1.03, 0.22, 0.59, color)
  const roof = front ? -0.225 : 0,
    w = front ? 0.54 : 1
  box(roof, 0.747, 0, w, 0.4, 0.576, cream)
  for (let i = 0; i < (front ? 1 : 3); i++)
    box(roof + (i - (front ? 0 : 1)) * 0.3, 0.753, 0, 0.206, 0.244, 0.608, '#364c58')
  box(roof, 0.979, 0, w + 0.09, 0.11, 0.73, color)
  if (front) {
    box(0.253, 0.675, 0, 0.51, 0.27, 0.54, color)
    tube(0.35, 0.91, 0, 0.125, 0.1, 0.33, navy)
    ball(0.536, 0.59, 0, 0.103, '#fffcad')
  }
  return combine()
}

export function passengers() {
  tube(0, 0.23, 0, 0.08, 0.125, 0.32, '#fdfbf4', 6)
  ball(0, 0.47, 0, 0.126, '#ffe4b2')
  tube(0, 0.565, 0, 0.102, 0.139, 0.069, navy, 7)
  for (const x of [-0.045, 0.045]) box(x, 0.068, 0, 0.066, 0.136, 0.083, navy)
  box(0.129, 0.13, 0.048, 0.12, 0.17, 0.08, wood)
  return combine()
}
