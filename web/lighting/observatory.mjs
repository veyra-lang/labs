import * as shapes from '../../packages/engine/render/shapes.mjs'
import * as R from '../../packages/engine/render/index.mjs'
import {
  pi,
  tau,
  group,
  part,
  box,
  ball,
  cylinder,
  turn,
  torus,
  orbit,
  rod,
  merge,
  compass,
  star,
} from './form.mjs'
import { randomSeed } from '../../packages/engine/lighting/fields.mjs'

function arch(g, m, x, z, r, spring) {
  const window = group(g, x, 0, z)
  const frame = group(window, 0, spring, 0)
  const depth = 0.35,
    width = 0.33
  const crown = new shapes.Path2()
  crown.moveTo(-1.55, 0)
  crown.lineTo(-r - 0.12, 0)
  crown.absarc(0, 0, r + 0.12, pi, 0, true)
  crown.lineTo(1.55, 0)
  crown.lineTo(1.55, 2.1)
  crown.lineTo(-1.55, 2.1)
  crown.closePath()
  part(
    frame,
    m.stone,
    new R.Geometry(shapes.extrude(crown, { depth: 0.23, curveSegments: 18 })),
    0,
    0,
    -0.08,
  )
  for (let i = 0; i < 19; i++) {
    const a = (pi * i) / 19 + 0.004
    const b = (pi * (i + 1)) / 19 - 0.004
    const outer = r + width + (i === 9 ? 0.075 : 0)
    const shape = new shapes.Path2()
    shape.moveTo(r * Math.cos(a), r * Math.sin(a))
    shape.absarc(0, 0, r, a, b, false)
    shape.lineTo(outer * Math.cos(b), outer * Math.sin(b))
    shape.absarc(0, 0, outer, b, a, true)
    shape.closePath()
    part(
      frame,
      i % 3 === 0 ? m.stone : m.trim,
      new R.Geometry(
        shapes.extrude(shape, {
          depth: depth + (i === 9 ? 0.09 : 0),
          bevelSize: 0.014,
          bevelThickness: 0.012,
          bevelSegments: 1,
          curveSegments: 2,
        }),
      ),
    )
  }
  for (const [rad, w, y] of [
    [r - 0.05, 0.068, 0.15],
    [r + 0.04, 0.026, 0.376],
    [r + width, 0.056, 0.373],
    [r + 0.219, 0.009, 0.39],
  ])
    torus(frame, w > 0.04 ? m.stone : m.brass, rad, w, 0, 0, y, 64, 7, pi)
  for (const side of [-1, 1]) {
    const pillar = group(window, side * (r + 0.146), 0, 0.19)
    const edge = spring - 0.22
    const profile = [
      [0, 0],
      [0.31, 0],
      [0.304, 0.12],
      [0.265, 0.17],
      [0.245, 0.24],
      [0.24, 0.32],
      [0.175, 0.42],
      [0.191, 0.96],
      [0.137, edge - 0.16],
      [0.162, edge - 0.08],
      [0.194, edge - 0.04],
      [0.18, edge],
      [0.265, edge + 0.09],
      [0.281, edge + 0.135],
      [0.25, edge + 0.18],
      [0.24, spring],
      [0, spring],
    ]
    turn(pillar, m.trim, profile, 0, 0, 0, 32)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * tau
      cylinder(
        pillar,
        m.stone,
        0.023,
        0.049,
        edge - 0.57,
        0.163 * Math.sin(a),
        (0.48 + edge - 0.09) * 0.5,
        0.163 * Math.cos(a),
        8,
      )
    }
    for (const [y, rad] of [
      [0.28, 0.25],
      [0.415, 0.19],
      [edge - 0.056, 0.196],
      [edge + 0.13, 0.273],
    ])
      orbit(pillar, m.brass, rad, 0.024, y, 32)
    box(pillar, m.trim, 0.576, 0.103, 0.58, 0, spring - 0.05, 0, 0.026)
  }
  for (let i = -2; i <= 2; i++) {
    const q = i * 0.305 * r
    const top = spring + Math.sqrt(r * r - q * q)
    cylinder(window, m.iron, 0.024, 0.024, top - 0.24, q, (top + 0.24) * 0.5, 0.08, 8)
    ball(window, m.brass, 0.051, q, spring, 0.084, 12)
    ball(window, m.brass, 0.043, q, 1.34, 0.084, 12)
  }
  for (const h of [1.32, spring]) box(window, m.iron, 2 * r, 0.035, 0.04, 0, h, 0.08)
  for (const sign of [-1, 1]) {
    const offset = 0.34 * sign * r
    torus(window, m.iron, r * 0.34, 0.02, offset, spring, 0.069, 40, 6, pi)
    torus(window, m.brass, r * 0.179, 0.016, offset, spring + 0.124, 0.092, 24, 6)
    star(window, m.brass, r * 0.098, offset, spring + 0.124, 0.101)
  }
  torus(window, m.iron, r * 0.173, 0.024, 0, spring + 0.627 * r, 0.071, 32)
  star(window, m.brass, r * 0.135, 0, spring + 0.627 * r, 0.1)
  box(window, m.trim, r * 2 + 0.66, 0.23, 0.74, 0, 0.32, 0.151, 0.02)
  box(window, m.stone, r * 2 + 0.3, 0.185, 0.53, 0, 0.107, 0.081, 0.017)
}

function leaf(g, m, x, y, z, width, height, angle, tilt, twist) {
  const vertices = [],
    uv = [],
    indices = []
  for (let j = 0; j <= 7; j++) {
    const t = j / 7,
      r = Math.sin(pi * t) ** 0.68 * width
    for (let k = 0; k < 3; k++) {
      const lateral = k - 1
      vertices.push(
        lateral * r,
        height * t,
        0.27 * height * t * t + r * (1 - Math.abs(lateral)) * 0.32,
      )
      uv.push(k / 2, t)
      if (j && k < 2) {
        const p = j * 3 + k
        indices.push(p - 3, p - 2, p, p, p - 2, p + 1)
      }
    }
  }
  const geo = new R.Geometry()
  geo.setAttribute('position', new R.FloatAttribute(vertices, 3))
  geo.setAttribute('uv', new R.FloatAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const shoot = part(g, m, geo, x, y, z)
  shoot.rotation.set(tilt, twist, angle, 'YXZ')
}
function garden(g, m, rng, x, y, z, scale, side) {
  const bouquet = group(g, x, y, z)
  bouquet.scale.setScalar(scale)
  for (let j = 0; j < 12; j++) {
    const start = new R.Vec3((rng() - 0.5) * 0.8, 0, (rng() - 0.5) * 0.68)
    let previous = start.clone()
    const length = 0.53 + rng() * 0.94,
      direction = (rng() * 0.7 + 0.34) * side
    const curl = rng() * 0.53 + 0.53,
      front = 0.56 * rng() - 0.22
    for (let i = 0; i <= 7; i++) {
      const t = i / 7
      const position = start
        .clone()
        .add(new R.Vec3(direction * t, length * (t - 0.56 * curl * t * t), front * t))
      if (i) rod(bouquet, m.stem, previous.toArray(), position.toArray(), 0.012 - 0.007 * t, 5)
      const blade = (0.22 + 0.12 * rng()) * (1 - 0.5 * t)
      for (const sign of [-1, 1]) {
        leaf(
          bouquet,
          rng() > 0.58 ? m.leaf : m.moss,
          ...position.toArray(),
          blade * 0.26,
          blade,
          sign * (1.17 - 0.33 * t),
          rng() - 0.25,
          rng() * 0.84 - 0.5,
        )
      }
      if (i === 7 && j % 3 === 0)
        for (let k = 0; k < 4; k++) {
          ball(
            bouquet,
            m.berry,
            0.035 + rng() * 0.024,
            position.x + (rng() - 0.5) * 0.14,
            position.y + rng() * 0.11,
            position.z + (rng() - 0.5) * 0.14,
            12,
          )
        }
      previous = position
    }
  }
}
function hanging(root, m, x, z, length, base) {
  const g = group(root, x, base, z)
  cylinder(g, m.brass, 0.008, 0.008, length, 0, length * 0.5, 0, 6)
  for (let i = 0; i < 8; i++) {
    const y = 0.18 + 0.076 * i
    const r = i === 2 ? 0.042 : i % 2 ? 0.013 : 0.019
    ball(g, i === 2 ? m.lapis : m.gold, r, 0, y, 0, 12)
  }
  torus(g, m.brass, 0.17, 0.011, 0, 0, 0, 36)
  star(g, m.gold, 0.15, 0, 0, 0.006)
  ball(g, m.lapis, 0.041, 0, 0, 0.015, 18)
  cylinder(g, m.gold, 0.03, 0.002, 0.2, 0, -0.243, 0, 8)
}

export function observatory(scene, m) {
  const root = group(scene),
    rng = randomSeed(2828)
  const floor = part(scene, m.floor, R.plane(9.42, 8.35), 0, 0, 0.64)
  floor.rotation.x = -pi * 0.5
  floor.castShadow = false
  for (const x of [-3.1, 0, 3.1]) arch(root, m, x, -3.56, 1.24, 2.38)
  for (const x of [-4.65, -1.55, 1.55, 4.65]) {
    box(root, m.stone, 0.324, 5, 0.42, x, 2.5, -3.54, 0.02)
    box(root, m.stone, 0.82, 1.1, 0.42, x, 3.99, -3.54, 0.02)
    box(root, m.stone, 1.1, 0.96, 0.4, x, 4.08, -3.54, 0.02)
  }
  box(root, m.stone, 12, 0.31, 0.89, 0, 4.02, -3.52)
  box(root, m.stone, 13, 1.4, 8, 0, 4.89, -0.42)
  for (const side of [-1, 1]) {
    const end = group(root, side * 4.68, 0, 0.485)
    end.rotation.y = -pi * 0.5 * side
    for (const x of [-2.58, 0.51]) arch(end, m, x * side, 0, 1.24, 2.38)
    const near = group(root, side * 3.48, 0, 1)
    turn(
      near,
      m.dark,
      [
        [0.54, 0],
        [0.45, 0.25],
        [0.416, 0.31],
        [0.417, 0.57],
        [0.315, 0.73],
        [0.252, 3.16],
        [0.43, 3.33],
        [0.4, 3.65],
        [0.51, 3.8],
        [0.44, 4.23],
      ],
      0,
      0,
      0,
      48,
    )
    for (const [r, w, y] of [
      [0.44, 0.026, 0.32],
      [0.4, 0.032, 0.6],
      [0.326, 0.024, 0.72],
      [0.34, 0.016, 3.26],
      [0.411, 0.038, 3.64],
    ])
      orbit(near, m.brass, r, w, y, 36)
    const barrier = group(root, side * 2.7, 0.1, -2.36)
    barrier.rotation.y = side * 0.067
    const baseWidth = 2.1
    box(barrier, m.trim, baseWidth, 0.32, 0.65, 0, 0.06, 0, 0.03)
    for (let j = 0; j < 9; j++) {
      const x = (j * baseWidth) / 9 - baseWidth * 0.44
      turn(
        barrier,
        m.stone,
        [
          [0.08, 0.22],
          [0.06, 0.27],
          [0.076, 0.31],
          [0.039, 0.42],
          [0.047, 0.58],
          [0.095, 0.68],
          [0.083, 0.72],
          [0.024, 0.81],
        ],
        x,
        0,
        0,
        12,
      )
    }
    box(barrier, m.trim, baseWidth + 0.15, 0.12, 0.43, 0, 0.82, 0, 0.022)
  }
  for (const [x, z, height] of [
    [-2.41, -0.49, 2.23],
    [-2.09, -0.92, 2.92],
    [2.12, -0.67, 1.77],
    [2.51, -0.42, 2.44],
    [1.84, -1.71, 2.76],
  ])
    hanging(root, m, x, z, 4 - height, height)
  const circle = group(root, 0, 0.003, 0)
  circle.rotation.x = -pi * 0.5
  for (const r of [1.28, 1.32, 1.52, 1.535, 1.92, 2.64])
    torus(circle, m.brass, r, 0.0041, 0, 0, 0, 128, 5)
  compass(circle, m.gold, 1.52, 180, 0.101, 0.006)
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24
    star(
      circle,
      m.brass,
      i % 3 ? 0.04 : 0.13,
      Math.cos(a) * 1.726,
      Math.sin(a) * 1.726,
      0.006,
      i % 3 ? 4 : 8,
    )
  }
  garden(root, m, rng, -3.04, 0.04, 0.45, 1.33, 1)
  garden(root, m, rng, 3.1, 0.05, -0.65, 1.15, -1)
  garden(root, m, rng, -2.5, 0.07, 2.42, 0.84, 1)
  garden(root, m, rng, 2.69, 0.035, 1.72, 0.87, -1)
  merge(root)
  return floor
}
