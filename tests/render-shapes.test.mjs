import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile } from '@veyra-lang/veyra'
import { primitives as p, Path2 } from '../packages/engine/render/shapes.mjs'
import { bytes as shapeBytes } from '../packages/engine/render/shapes-bytes.mjs'
const tau = 2 * Math.PI
const near = (x, y, tol = 1e-5) => assert.ok(Math.abs(x - y) < tol, 'Expected ' + y + ', got ' + x)
function mesh(m, expected) {
  const { positions: v, normals: n, uv, indices: t } = m
  assert.ok(v instanceof Float32Array && n instanceof Float32Array && uv instanceof Float32Array)
  assert.ok(t instanceof Uint16Array || t instanceof Uint32Array)
  assert.ok(t.length > 0 && t.length % 3 === 0)
  if (expected) assert.equal(t.length, expected * 3)
  assert.equal(n.length, v.length)
  assert.equal(uv.length, (v.length * 2) / 3)
  assert.ok(v.every(Number.isFinite) && n.every(Number.isFinite) && uv.every(Number.isFinite))
  let area = 0
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < v.length; i += 3) {
    const norm = Math.hypot(n[i], n[i + 1], n[i + 2])
    if (Math.abs(norm - 1) > 0.00003)
      assert.fail('non-unit vertex normal at ' + i / 3 + ': ' + norm)
    for (let k = 0; k < 3; k++) {
      if (v[i + k] < lo[k]) lo[k] = v[i + k]
      if (v[i + k] > hi[k]) hi[k] = v[i + k]
    }
  }
  for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i],
      b = 3 * t[i + 1],
      c = 3 * t[i + 2]
    if (Math.max(a, b, c) >= v.length) assert.fail('vertex outside mesh')
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2]
    const vx = v[c] - v[a],
      vy = v[c + 1] - v[a + 1],
      vz = v[c + 2] - v[a + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    const magnitude = Math.hypot(x, y, z)
    if (!(magnitude > 1e-11)) assert.fail('degenerate triangle ' + i / 3)
    const dot =
      x * (n[a] + n[b] + n[c]) +
      y * (n[a + 1] + n[b + 1] + n[c + 1]) +
      z * (n[a + 2] + n[b + 2] + n[c + 2])
    if (!(dot > 0)) assert.fail('vertex normals oppose triangle ' + i / 3)
    area += magnitude * 0.5
  }
  return { lo, hi, area }
}
test('the checked-in module is generated from Veyra and uses one scratch page', () => {
  const source = read(new URL('../packages/engine/render/shapes.vey', import.meta.url), 'utf8')
  const saved = Buffer.from(shapeBytes, 'base64')
  const { bytes } = compile(source, { simd: false, metadata: false })
  assert.equal(Buffer.compare(bytes, saved), 0)
  const mod = new WebAssembly.Module(saved)
  assert.ok(WebAssembly.Module.imports(mod).every(m => m.module === 'math'))
  assert.equal(
    new WebAssembly.Instance(mod, { math: Math }).exports.memory.buffer.byteLength,
    65536,
  )
})
test('Fizz primitives face outwards, including the cylinder ends and both poles', () => {
  const result = mesh(p.box(2, 3, 4), 12)
  assert.deepEqual(result.lo, [-1, -1.5, -2])
  assert.deepEqual(result.hi, [1, 1.5, 2])
  near(result.area, 52)
  mesh(p.sphere(290, 48, 30), 48 * 29 * 2)
  mesh(p.sphere(0.5, 18, 8, 0, tau, 0, Math.PI * 0.5), 18 * 15)
  mesh(p.cylinder(0.61, 0.61, 0.06, 16), 64)
  mesh(p.cylinder(0.3, 0.5, 1.2, 17, 3, false, 0.21, 1.12), 17 * 8)
  mesh(p.cone(1.46, 10, 20, 1, true), 20)
  mesh(p.circle(1, 16), 16)
  mesh(p.ring(0.89, 1, 32), 64)
  near(mesh(p.plane(8, 3), 2).area, 24)
})
test('large indexed grids survive batches and switch to 32-bit indices', () => {
  const small = p.plane(250, 250, 146, 146)
  assert.ok(small.indices instanceof Uint16Array)
  near(mesh(small, 146 * 146 * 2).area, 62500, 0.01)
  const wide = p.plane(2, 3, 256, 256)
  assert.ok(wide.indices instanceof Uint32Array)
  near(mesh(wide, 131072).area, 6)
  assert.equal(wide.indices.at(-1), 66048)
  assert.equal(small.positions[0], -125)
})
test('solids keep their face and crease counts after welding', () => {
  for (const [name, triangles, edges] of [
    ['tetrahedron', 4, 6],
    ['octahedron', 8, 12],
    ['icosahedron', 20, 30],
    ['dodecahedron', 36, 30],
  ]) {
    const solid = p[name](2)
    mesh(solid, triangles)
    assert.equal(p.edges(solid).positions.length, 6 * edges)
    const smooth = p[name](1.8, 2)
    mesh(smooth, triangles * 16)
    for (let i = 0; i < smooth.positions.length; i += 3)
      near(Math.hypot(...smooth.positions.subarray(i, i + 3)), 1.8)
  }
  const cube = p.box(2, 3, 4)
  assert.equal(p.edges(cube).positions.length, 12 * 6)
  assert.equal(p.edges(cube, 91).positions.length, 0)
  assert.equal(p.edges(p.plane()).positions.length, 4 * 6)
  const barrel = p.cylinder(1, 1, 1, 12)
  assert.equal(p.edges(barrel).positions.length, 36 * 6)
  assert.equal(p.edges(barrel, 37).positions.length, 24 * 6)
  const collapsed = { positions: new Float32Array(9) }
  assert.equal(p.edges(collapsed).positions.length, 0)
})
test('bevels, lathed profiles and partial torus caps retain finite outward normals', () => {
  mesh(p.torus(2, 0.075, 7, 64, Math.PI), 7 * 64 * 2)
  mesh(p.roundedBox(1, 1, 1, 1, 0.027), 108)
  mesh(p.roundedBox(1, 1, 1, 3, 1))
  mesh(p.roundedBox(0.71, 0.81, 2.1, 3, 0.18))
  mesh(
    p.lathe(
      [
        [0, -0.5],
        [0.29, -0.48],
        [0.45, -0.39],
        [0.5, -0.22],
        [0.46, -0.08],
        [0.36, 0.1],
        [0.21, 0.31],
        [0.096, 0.45],
        [0, 0.5],
      ],
      10,
    ),
    140,
  )
  mesh(
    p.lathe(
      [
        { x: 0, y: 0 },
        { x: 0.31, y: 0 },
        { x: 0.304, y: 0.12 },
        { x: 0.265, y: 0.17 },
        { x: 0.245, y: 0.24 },
        { x: 0.24, y: 0.32 },
      ],
      96,
    ),
  )
})
test('a concave arch, wedge bevels, clockwise contours and a star extrude in Veyra', () => {
  const pi = Math.PI,
    r = 1.15
  const crown = new Path2()
    .moveTo(-1.55, 0)
    .lineTo(-r - 0.12, 0)
    .absarc(0, 0, r + 0.12, pi, 0, true)
    .lineTo(1.55, 0)
    .lineTo(1.55, 2.1)
    .lineTo(-1.55, 2.1)
    .closePath()
  const arch = p.extrude(crown, { depth: 0.23, curveSegments: 18 })
  const result = mesh(arch, 160)
  near(result.lo[2], 0)
  near(result.hi[2], 0.23)
  for (let i = 0; i < 19; i++) {
    const a = (pi * i) / 19 + 0.004,
      b = (pi * (i + 1)) / 19 - 0.004,
      q = r + 0.33 + (i === 9 ? 0.075 : 0)
    const part = new Path2()
      .moveTo(r * Math.cos(a), r * Math.sin(a))
      .absarc(0, 0, r, a, b, false)
      .lineTo(q * Math.cos(b), q * Math.sin(b))
      .absarc(0, 0, q, b, a, true)
      .closePath()
    mesh(
      p.extrude(part, {
        depth: 0.35,
        bevelEnabled: true,
        bevelSize: 0.014,
        bevelThickness: 0.012,
        bevelSegments: 1,
        curveSegments: 2,
      }),
    )
  }
  const star = Array.from({ length: 16 }, (_, i) => {
    const a = (tau * i) / 16,
      r = i % 2 ? 0.24 : i % 4 ? 0.61 : 1
    return [Math.cos(a) * r, Math.sin(a) * r]
  })
  const area = mesh(p.extrude(star, { depth: 0.006 })).area
  near(mesh(p.extrude(star.slice().reverse(), { depth: 0.006 })).area, area)
  const block = mesh(
    p.extrude(
      [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ],
      { depth: 1 },
    ),
  )
  near(block.area, 16)
})
test('invalid input fails before allocating an unbounded grid', () => {
  for (const invoke of [
    () => p.plane(1, 1, 4096, 4096),
    () => p.box(1, 2, NaN),
    () => p.sphere(0),
    () =>
      p.lathe([
        [0, 1],
        [0, 1],
      ]),
    () =>
      p.extrude([
        [0, 0],
        [1, 1],
        [0, 1],
        [1, 0],
      ]),
    () => p.ring(1, 0.5),
    () => p.edges({ positions: new Float32Array(3), indices: [0, 1, 2] }),
  ])
    assert.throws(invoke)
})
