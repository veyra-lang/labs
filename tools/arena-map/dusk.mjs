// An authored level uses the same engine representation as an imported
// level. No boundary or collision box is inferred from a finished picture.
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { load } from '../../src/index.mjs'
import assert from 'node:assert/strict'

const sub = (a, b) => a.map((v, k) => v - b[k])
const dot = (a, b) => a.reduce((n, x, k) => n + x * b[k], 0)
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const length = v => Math.hypot(...v)
const snap = v => Math.round(v * 10000) / 10000
const quads = [
  [0, 1, 2, 3],
  [5, 4, 7, 6],
  [4, 0, 3, 7],
  [1, 5, 6, 2],
  [3, 2, 6, 7],
  [4, 5, 1, 0],
]
const tileSizes = new Map([
  [11, 4.0],
  [12, 7.2],
  [13, 7.2],
  [18, 2.4],
  [24, 3.8],
  [29, 2.0],
  [35, 3.0],
  [41, 4.6],
  [45, 3.2],
  [34, 2.6],
  [2, 1.8],
  [3, 1.8],
  [8, 2.0],
])
export const authoredSources = ['layout', 'dusk', 'dusk-light'].map(
  x => 'tools/arena-map/' + x + '.vey',
)
export function authored() {
  const units = authoredSources.map(path => ({ name: path, source: read(path, 'utf8') }))
  const source = units.map(u => u.source).join('\n;\n')
  const vm = load(units)
  const { arrays: a, exports: e } = vm
  const used = e.main()
  assert.ok(used > 0, 'A slab or clearance budget was exceeded.')
  const unit = 40,
    nx = 192,
    nz = 196,
    cell = 0.4
  const offsets = a.offsets.slice(0, nx * nz + 1)
  const spans = Float32Array.from(a.spans.subarray(0, used * 2), v => v * unit)
  const grid = { offsets, spans, nx, nz, cell, x0: -38.4, z0: -48 }
  function readRows(table, count, columns) {
    return Array.from({ length: count }, (_, i) =>
      columns.split(' ').map(key => snap(a[table + '.' + key][i])),
    )
  }
  const sites = readRows('areas', 6, 'x y z')
  const steps = readRows('climb', e.climbs.value, 'x y z top tx ty tz')
  const meta = {
    name: 'Assault · Dusk',
    dusk: true,
    version: 1,
    unit,
    spawns: readRows('actor', e.actors.value, 'x y z team'),
    sites: sites.slice(0, 5),
    bombSite: sites[5],
    ladders: steps.map(s => s.slice(0, 4)),
    links: steps.map(s => [...s.slice(0, 3), ...s.slice(4)]),
    pads: [],
    nx,
    nz,
    x0: grid.x0,
    z0: grid.z0,
    cell,
  }
  const map = {
    digest: createHash('sha256').update(source).digest('hex'),
    sourceBytes: Buffer.byteLength(source),
    vertices: [],
    axes: [],
    bodies: [{ kind: 'worldspawn', move: [0, 0, 0] }],
  }
  const faces = []
  for (const [x, y, z, w, h, d, r, ramp, material] of readRows(
    'slab',
    e.drawn.value,
    'x y z w h d tilt slope material',
  )) {
    const offset = map.vertices.length,
      low = y + (ramp ? r : 0),
      high = y + h + r
    const vertices = [
      [x, y, z],
      [x + w, low, z],
      [x + w, high, z],
      [x, y + h, z],
      [x, y, z + d],
      [x + w, low, z + d],
      [x + w, high, z + d],
      [x, y + h, z + d],
    ]
    map.vertices.push(...vertices.map(([x, y, z]) => [x * unit, -z * unit, y * unit]))
    for (const [index, order] of quads.entries()) {
      if (index === 5 && y <= 0.001) continue
      const [p, q, t, s] = order.map(i => vertices[i])
      const A = sub(q, p),
        B = sub(s, p),
        normal = cross(B, A)
      const dp = length(A),
        dq = length(B),
        norm = length(normal)
      if (norm < 0.00001) continue
      const N = normal.map(v => v / norm)
      const width = Math.max(2, Math.min(96, Math.ceil(dp * 1.65) + 1))
      const height = Math.max(2, Math.min(96, Math.ceil(dq * 1.65) + 1))
      const shift = t[1] - q[1] - s[1] + p[1]
      e.illuminate(width, height, ...p, ...A, ...B, ...N, shift)
      const data = Buffer.from(a.samples.subarray(0, width * height))
      // Dual basis of the two axes. On sloped spans u and v are not
      // necessarily perpendicular, so projecting them independently shears art.
      const project = (vec, steps) => {
        const factors = vec.map(t => (t * (steps - 1) * 16) / (norm * norm))
        return [factors[0] / unit, -factors[2] / unit, factors[1] / unit, -dot(factors, p)]
      }
      const u = project(cross(normal, B), width),
        v = project(cross(A, normal), height)
      const repeat = tileSizes.get(material)
      const draws =
        material === 1
          ? [1, Math.max(1, Math.round(dq / 2.5))]
          : repeat
            ? [Math.max(1, Math.round(dp / repeat)), Math.max(1, Math.round(dq / repeat))]
            : [1, 1]
      const axis = map.axes.length
      if (index < 4) {
        for (const [a, steps] of [
          [u, width],
          [v, height],
        ]) {
          for (let j = 0; j < 3; j++) a[j] *= -1
          a[3] = (steps - 1) * 16 - a[3]
        }
      }
      const color =
        material === 32 || material === 33
          ? index >= 4
            ? material + 16
            : dp < 4
              ? material + 18
              : material
          : material
      map.axes.push({
        u,
        v,
        material: color,
        width: (16 * (width - 1)) / draws[0],
        height: (16 * (height - 1)) / draws[1],
      })
      faces.push({
        part: 0,
        indices: order.map(k => offset + k),
        axis,
        u: { start: 0, n: width },
        v: { start: 0, n: height },
        data,
        measured: true,
      })
    }
  }
  assert.ok(map.vertices.length < 65535 && map.axes.length < 8192 && faces.length * 4 < 65535)
  return { map, meta, faces, grid }
}
