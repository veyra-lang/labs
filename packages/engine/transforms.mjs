// Column-major linear maps. The simulation owns the moving origins.
// A rotation below a non-uniform scale can shear. Keep the full product.
import { playerSize } from './stage-layout.mjs'
export const identity = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1])
const deg = Math.PI / 180
const angles = ['rotationX', 'rotationY', 'rotationZ']
const sizes = ['scaleX', 'scaleY', 'scaleZ']
const keys = new Set([...angles, ...sizes, 'scale'])

export function readTransform(input, id) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some(k => !keys.has(k)) ||
    ('scale' in input && sizes.some(k => k in input))
  )
    throw TypeError('Expected rotationX/Y/Z and either scale or scaleX/Y/Z for ' + id + '.')
  const result = {}
  for (const key of [...angles, ...sizes]) {
    const size = sizes.includes(key)
    const value = input[size && 'scale' in input ? 'scale' : key]
    if (value === undefined) continue
    const [min, max] = size ? [0.05, 16] : [-360, 360]
    if (!Number.isFinite(value) || value < min || value > max)
      throw RangeError(id + '.transform.' + key + ' must be between ' + min + ' and ' + max + '.')
    if (size ? value !== 1 : value % 360 !== 0) result[key] = value
  }
  return Object.keys(result).length ? result : undefined
}

export function hasDepthTransform(n) {
  return !!(n.transform?.rotationX || n.transform?.rotationY)
}

function basis(t, side) {
  if (!t) return identity
  const x = side ? 0 : (t.rotationX ?? 0) * deg
  const y = side ? 0 : (t.rotationY ?? 0) * deg
  const z = (t.rotationZ ?? 0) * deg
  const cx = Math.cos(x),
    sx = Math.sin(x),
    cy = Math.cos(y),
    sy = Math.sin(y)
  const cz = Math.cos(z),
    sz = Math.sin(z)
  const a = t.scaleX ?? t.scale ?? 1,
    b = t.scaleY ?? t.scale ?? 1,
    c = side ? 1 : (t.scaleZ ?? t.scale ?? 1)
  // Rx Ry Rz S, matching the engine's XYZ Euler rotations.
  return [
    a * cy * cz,
    a * (cx * sz + sx * sy * cz),
    a * (sx * sz - cx * sy * cz),
    -b * cy * sz,
    b * (cx * cz - sx * sy * sz),
    b * (sx * cz + cx * sy * sz),
    c * sy,
    -c * sx * cy,
    c * cx * cy,
  ]
}
const clean = v => (Math.abs(v) < 1e-12 ? 0 : v)
const columns = m => [m.slice(0, 3), m.slice(3, 6), m.slice(6)]
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a]
}
function product(a, b) {
  if (b === identity) return a
  return columns(b)
    .flatMap(([x, y, z]) => [
      a[0] * x + a[3] * y + a[6] * z,
      a[1] * x + a[4] * y + a[7] * z,
      a[2] * x + a[5] * y + a[8] * z,
    ])
    .map(clean)
}
export function inverse(m) {
  const [a, b, c] = columns(m)
  const x = cross(b, c),
    y = cross(c, a),
    z = cross(a, b)
  const determinant = dot(a, x)
  return [0, 1, 2].flatMap(k => [x[k], y[k], z[k]]).map(v => v / determinant)
}
// Mat4.set accepts rows. The compact stored basis uses columns.
export function setBasis(matrix, [xx, xy, xz, yx, yy, yz, zx, zy, zz]) {
  return matrix.set(xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, 0, 0, 0, 1)
}
export function worldVector(m, { x, y, z = 0 }) {
  if (!m) return { x, y, z }
  return {
    x: m[0] * x + m[3] * y + m[6] * z,
    y: m[1] * x + m[4] * y + m[7] * z,
    z: m[2] * x + m[5] * y + m[8] * z,
  }
}
export function localVector(m, point) {
  return worldVector(m && inverse(m), point)
}

// Nodes arrive in parent-first order. A player inherits its spawn point.
// Its upright controller, including its mesh, stays in world units.
export function bases(nodes, side) {
  const result = new Map()
  for (const n of nodes) {
    if (n.kind === 'player') continue
    const parent = result.get(n.parent)
    if (!parent && !n.transform) continue
    const m = product(parent ?? identity, basis(n.transform, side))
    if (m.every((v, k) => Math.abs(v - identity[k]) < 1e-12)) continue
    if ([...m, ...inverse(m)].some(v => !Number.isFinite(v) || Math.abs(v) > 64 + 1e-8))
      throw RangeError('Combined scale is too large or small at ' + n.id + '.')
    result.set(n.id, m)
  }
  return result
}

// The editor preserves the world pose when changing parent. Rotations
// and per-axis scales cannot encode a residual shear in a single node.
export function relativeTransform(parent, world, id) {
  const m = product(parent ? inverse(parent) : identity, world ?? identity)
  const axes = columns(m)
  const scale = axes.map(v => Math.hypot(...v))
  const [u, v, w] = axes.map((a, i) => a.map(x => x / scale[i]))
  if ([dot(u, v), dot(v, w), dot(w, u)].some(t => Math.abs(t) > 1e-7))
    throw Error(
      'This change would shear ' +
        id +
        '. Use a uniformly scaled parent or keep the group together.',
    )
  const y = Math.asin(Math.max(-1, Math.min(1, w[0])))
  const lock = Math.abs(Math.cos(y)) < 1e-8
  const x = lock ? Math.atan2(v[2], v[1]) : Math.atan2(-w[1], w[2])
  const z = lock ? 0 : Math.atan2(-v[0], u[0])
  const values = [...[x, y, z].map(a => a / deg), ...scale]
  return readTransform(
    Object.fromEntries([...angles, ...sizes].map((k, i) => [k, +values[i].toFixed(10)])),
    id,
  )
}

export function envelope(n, m = identity) {
  const [a, b, c] = columns(m)
  const h = n.height * (n.kind === 'floor' ? -0.5 : 0.5)
  const radii = [0, 1, 2].map(
    k => (Math.abs(a[k]) * n.width + Math.abs(b[k]) * n.height + Math.abs(c[k]) * n.depth) / 2,
  )
  return { center: b.map(v => v * h), radii }
}

// Intersect a world vertical with a floor in its local frame. Used by
// the contact shadow under the player, including the corners of ramps.
export function floorSurface(n, inv, x, z) {
  let lo = -Infinity,
    hi = Infinity
  const widths = [n.width / 2, n.height / 2, n.depth / 2]
  for (let k = 0; k < 3; k++) {
    const d = inv[k + 3],
      offset = inv[k] * x + inv[k + 6] * z + (k === 1 ? n.height / 2 : 0)
    if (Math.abs(d) < 1e-10) {
      if (Math.abs(offset) > widths[k]) return -Infinity
    } else {
      const a = (-widths[k] - offset) / d,
        b = (widths[k] - offset) / d
      lo = Math.max(lo, Math.min(a, b))
      hi = Math.min(hi, Math.max(a, b))
      if (lo > hi) return -Infinity
    }
  }
  return hi
}

// A transformed box against the fixed upright player is a Minkowski
// sum of six segments. Each pair of edges supplies a possible separating
// plane. World axes already form the broad phase. Keep only the other
// unique directions and bake their support distances once per scene.
export function planes(n, m, side) {
  const axes = columns(identity),
    shape = columns(m)
  const edges = [...axes, ...shape]
  const half = [...playerSize, n.width, n.height, n.depth].map(d => d / 2)
  const directions = [...axes]
  const result = []
  for (let j = 3; j < edges.length; j++)
    for (let i = 0; i < j; i++) {
      const normal = cross(edges[i], edges[j])
      const length = Math.hypot(...normal)
      if (length < 1e-12) continue
      const axis = normal.map(v => clean(v / length))
      if ((side && axis[2]) || directions.some(d => Math.abs(dot(d, axis)) > 1 - 1e-14)) continue
      directions.push(axis)
      result.push([
        ...axis,
        edges.reduce((total, e, k) => total + Math.abs(dot(e, axis)) * half[k], 0),
      ])
    }
  return result
}

export function transformSource(nodes, side, literal) {
  const frames = bases(nodes, side)
  const lines = new Map()
  let count = 0
  for (const [i, n] of nodes.entries()) {
    const m = frames.get(n.id)
    if (!m) continue
    const call = (name, args) => '    ' + name + '(' + args.join(', ') + ')'
    const setup = [call('stageSetBasis', [i, ...m.map(literal)])]
    if (!['group', 'decor', 'tree', 'grass'].includes(n.kind)) {
      const { center, radii } = envelope(n, m)
      const cuts = planes(n, m, side)
      setup.push(
        call('stageSetEnvelope', [
          i,
          ...[...center, ...radii].map(literal),
          count,
          count + cuts.length,
        ]),
      )
      for (const cut of cuts) setup.push(call('stageSetPlane', [count++, ...cut.map(literal)]))
    }
    lines.set(i, setup)
  }
  return { lines, count }
}
