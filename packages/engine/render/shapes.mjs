import { shapeBytes, shapeLayout } from './shapes-bytes.mjs'
const tau = 2 * Math.PI
const MAX_VERTICES = 1048576
const PLANE = 0,
  SIDE = 1,
  BALL = 2,
  DISC = 3,
  HEAD = 4,
  FOOT = 5,
  TUBE = 6,
  SPIN = 7
let cache
function kernel() {
  if (cache) return cache
  const bytes = Uint8Array.from(atob(shapeBytes), c => c.charCodeAt(0))
  const api = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math }).exports
  const a = {}
  for (const [name, [start, n]] of Object.entries(shapeLayout)) {
    const View = name === 'indices' ? Int32Array : Float32Array
    a[name] = new View(api.memory.buffer, start, n)
  }
  return (cache = { api, a, capacity: a.positions.length / 3 })
}
function number(x, minimum = -1e9, max = 1e9) {
  if (!Number.isFinite(x) || x < minimum || x > max)
    throw RangeError('Geometry dimension outside the supported range')
  return x
}
const positive = x => number(x, 1e-7)
const div = (n, min = 1, max = 16384) => Math.max(min, Math.floor(number(n, 0, max)))
const revolution = n => div(n, 3)
const arc = n => number(n, 0.000001, tau + 0.000001)
function allocate(count, tris) {
  if (!Number.isSafeInteger(count) || count > MAX_VERTICES || count < 1)
    throw RangeError('Use at most 1,048,576 vertices per primitive')
  const I = count <= 65536 ? Uint16Array : Uint32Array
  return {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    uv: new Float32Array(count * 2),
    indices: new I(tris * 3),
  }
}
// The host only schedules slices and copies completed rows. Indices may
// refer to the next slice, so the two sides of a seam always stay aligned.
function grid(patches) {
  let count = 0,
    tris = 0
  for (const [, u, v] of patches) {
    count += (u + 1) * (v + 1)
    tris += u * v * 2
  }
  const mesh = allocate(count, tris)
  const { a, api, capacity } = kernel()
  let base = 0,
    used = 0
  for (const [
    shape,
    u,
    v,
    x,
    y,
    z = 0,
    begin = 0,
    span = tau,
    start = 0,
    length = Math.PI,
    bevel = 0,
  ] of patches) {
    api.patch(shape, u, v, x, y, z, begin, span, start, length, bevel)
    const size = (u + 1) * (v + 1)
    for (let i = 0; i < size; i += capacity) {
      const n = Math.min(capacity, size - i)
      const end = api.emit(i, n, base)
      mesh.positions.set(a.positions.subarray(0, n * 3), (base + i) * 3)
      mesh.normals.set(a.normals.subarray(0, n * 3), (base + i) * 3)
      mesh.uv.set(a.uv.subarray(0, n * 2), (base + i) * 2)
      mesh.indices.set(a.indices.subarray(0, end), used)
      used += end
    }
    base += size
  }
  mesh.indices = mesh.indices.subarray(0, used)
  return mesh
}
export function plane(width = 1, height = 1, xSegments = 1, ySegments = 1) {
  return grid([[PLANE, div(xSegments), div(ySegments), positive(width), positive(height)]])
}
function cuboid(width, height, depth, nx, ny, nz, edge) {
  const sizes = [positive(width), positive(height), positive(depth), 0, tau, 0, Math.PI, edge]
  return grid([
    [8, nx, ny, ...sizes],
    [9, nx, ny, ...sizes],
    [10, nz, ny, ...sizes],
    [11, nz, ny, ...sizes],
    [12, nx, nz, ...sizes],
    [13, nx, nz, ...sizes],
  ])
}
export function box(w = 1, h = 1, d = 1, xSegments = 1, ySegments = 1, zSegments = 1) {
  return cuboid(w, h, d, div(xSegments), div(ySegments), div(zSegments), 0)
}
export function roundedBox(w = 1, h = 1, d = 1, segments = 2, radius = 0.08) {
  const steps = 2 * div(segments, 1, 128) + 1
  // Keep a finite central strip even when a caller requests a hemisphere.
  const edge = Math.min(number(radius, 0), Math.min(w, h, d) * 0.4999)
  return edge ? cuboid(w, h, d, steps, steps, steps, edge) : box(w, h, d)
}
export function cylinder(
  top = 1,
  bottom = 1,
  height = 1,
  segments = 12,
  heightSegments = 1,
  open = false,
  start = 0,
  length = tau,
) {
  number(top, 0)
  number(bottom, 0)
  positive(height)
  positive(Math.max(top, bottom))
  const n = revolution(segments),
    h = div(heightSegments),
    angle = number(start),
    span = arc(length)
  const patches = [[SIDE, n, h, top, bottom, height, angle, span]]
  if (!open && top > 0) patches.push([HEAD, n, 1, top, 0, height, angle, span])
  if (!open && bottom > 0) patches.push([FOOT, n, 1, bottom, 0, height, angle, span])
  return grid(patches)
}
export function cone(
  radius = 1,
  height = 1,
  segments = 12,
  heightSegments = 1,
  open = false,
  start = 0,
  length = tau,
) {
  return cylinder(0, radius, height, segments, heightSegments, open, start, length)
}
export function sphere(
  radius = 1,
  segments = 32,
  rings = 16,
  start = 0,
  length = tau,
  theta = 0,
  sweep = Math.PI,
) {
  const limit = number(theta, 0, Math.PI)
  return grid([
    [
      BALL,
      revolution(segments),
      div(rings, 2),
      positive(radius),
      0,
      0,
      number(start),
      arc(length),
      limit,
      positive(Math.min(sweep, Math.PI - limit)),
    ],
  ])
}
export function ring(inner = 0.5, outer = 1, segments = 32, bands = 1, start = 0, length = tau) {
  number(inner, 0)
  positive(outer)
  if (inner >= outer) throw RangeError('The inner radius must be smaller')
  return grid([
    [DISC, revolution(segments), div(bands), inner, outer, 0, number(start), arc(length)],
  ])
}
export function circle(radius = 1, segments = 32, start = 0, length = tau) {
  return ring(0, radius, segments, 1, start, length)
}
export function torus(radius = 1, tube = 0.4, radial = 12, tubular = 48, length = tau) {
  return grid([
    [
      TUBE,
      revolution(tubular),
      revolution(radial),
      positive(radius),
      positive(tube),
      0,
      0,
      arc(length),
    ],
  ])
}
export function lathe(profile, segments = 12, start = 0, length = tau) {
  const { a } = kernel()
  if (!Array.isArray(profile) || profile.length < 2 || profile.length > a.profileR.length)
    throw RangeError('Expected 2 to 1024 profile points')
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i]
    a.profileR[i] = number(p?.x ?? p?.[0], 0)
    a.profileY[i] = number(p?.y ?? p?.[1])
    if (i > 0 && a.profileR[i] === a.profileR[i - 1] && a.profileY[i] === a.profileY[i - 1])
      throw RangeError('Profile points must be distinct')
  }
  return grid([
    [SPIN, revolution(segments), profile.length - 1, 0, 0, 0, number(start), arc(length)],
  ])
}
function regular(sides, radius, detail) {
  positive(radius)
  const { a, api, capacity } = kernel()
  const n = 2 ** Math.floor(number(detail, 0, 8))
  const count = api.regular(sides) * n * n
  const mesh = allocate(count * 3, count)
  const chunk = Math.floor(capacity / 3)
  for (let i = 0; i < count; i += chunk) {
    const size = Math.min(chunk, count - i)
    api.subdivide(i, size, n, radius)
    mesh.positions.set(a.positions.subarray(0, size * 9), i * 9)
    mesh.normals.set(a.normals.subarray(0, size * 9), i * 9)
    mesh.uv.set(a.uv.subarray(0, size * 6), i * 6)
    mesh.indices.set(a.indices.subarray(0, size * 3), i * 3)
  }
  return mesh
}
export const tetrahedron = (radius = 1, detail = 0) => regular(4, radius, detail)
export const octahedron = (radius = 1, detail = 0) => regular(8, radius, detail)
export const icosahedron = (radius = 1, detail = 0) => regular(20, radius, detail)
export const dodecahedron = (radius = 1, detail = 0) => regular(12, radius, detail)
/** Weld coincident corners of adjacent patches before testing the angle.
 * The sparse edge lookup lives on the host. Face normals and the angle
 * comparison run in the same fixed-size Veyra scratch space as generation. */
export function edges(data, thresholdDegrees = 1) {
  const { positions: p, indices: index } = data
  const vertices = p.length / 3,
    entries = index?.length ?? vertices
  if (!Number.isInteger(vertices) || entries % 3 || vertices > MAX_VERTICES)
    throw TypeError('Expected a triangle mesh')
  const { a, api, capacity } = kernel()
  const chunk = Math.floor(capacity / 3)
  const limit = Math.cos((number(thresholdDegrees, 0, 180) * Math.PI) / 180)
  const points = new Map(),
    table = new Map(),
    ids = new Int32Array(vertices)
  let scale = 0
  for (const x of p) {
    if (!Number.isFinite(x)) throw TypeError('Expected finite vertex coordinates')
    scale = Math.max(scale, Math.abs(x))
  }
  const snap = scale === 0 ? 1 : 1e6 / scale
  const key = v => Math.round(v * snap)
  for (let i = 0; i < vertices; i++) {
    const j = i * 3,
      tag = key(p[j]) + ',' + key(p[j + 1]) + ',' + key(p[j + 2])
    let k = points.get(tag)
    if (k == null) points.set(tag, (k = i))
    ids[i] = k
  }
  const lookup = i => {
    const j = index ? index[i] : i
    if (!Number.isInteger(j) || j < 0 || j >= vertices) throw RangeError('Vertex outside the mesh')
    return j
  }
  function side(i, j, f) {
    if (i === j) return
    const key = Math.min(i, j) * vertices + Math.max(i, j)
    const edge = table.get(key)
    if (!edge) {
      table.set(key, {
        i,
        j,
        x: a.normals[f],
        y: a.normals[f + 1],
        z: a.normals[f + 2],
        count: 1,
        sharp: false,
      })
    } else {
      edge.count++
      if (!edge.sharp && (thresholdDegrees === 0 || api.crease(edge.x, edge.y, edge.z, f, limit)))
        edge.sharp = true
    }
  }
  for (let start = 0; start < entries; start += chunk * 3) {
    const n = Math.min(entries - start, chunk * 3)
    for (let i = 0; i < n; i++) {
      const j = lookup(start + i) * 3
      a.positions[i * 3] = p[j]
      a.positions[i * 3 + 1] = p[j + 1]
      a.positions[i * 3 + 2] = p[j + 2]
    }
    api.wireNormals(n / 3)
    for (let i = 0; i < n; i += 3) {
      if (!a.normals[i] && !a.normals[i + 1] && !a.normals[i + 2]) continue
      const u = ids[lookup(start + i)],
        v = ids[lookup(start + i + 1)],
        w = ids[lookup(start + i + 2)]
      side(u, v, i)
      side(v, w, i)
      side(w, u, i)
    }
  }
  let size = 0
  for (const e of table.values()) if (e.count === 1 || e.sharp) size += 6
  const positions = new Float32Array(size)
  let next = 0
  for (const e of table.values())
    if (e.count === 1 || e.sharp) {
      for (const i of [e.i, e.j]) for (let n = 0; n < 3; n++) positions[next++] = p[3 * i + n]
    }
  return { positions }
}
function cleanContour(points) {
  if (!Array.isArray(points) || points.length > 2048)
    throw TypeError('Expected a single closed contour')
  const out = []
  const equal = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) < 1e-6
  for (const point of points) {
    const p = { x: number(point?.x ?? point?.[0]), y: number(point?.y ?? point?.[1]) }
    if (!out.length || !equal(out.at(-1), p)) out.push(p)
  }
  if (out.length > 1 && equal(out[0], out.at(-1))) out.pop()
  if (out.length < 3 || out.length > 192) throw RangeError('Use 3 to 192 contour points')
  return out
}
export class Path2 {
  #steps = []
  moveTo(x, y) {
    this.#steps = [[number(x), number(y)]]
    return this
  }
  lineTo(x, y) {
    this.#steps.push([number(x), number(y)])
    return this
  }
  absarc(x, y, r, start, end, clockwise = false) {
    let length = number(end) - number(start)
    if (Math.abs(length) >= tau) length = clockwise ? -tau : tau
    else if (clockwise && length > 0) length -= tau
    else if (!clockwise && length < 0) length += tau
    if (length !== 0) this.#steps.push([number(x), number(y), positive(r), start, length])
    return this
  }
  closePath() {
    return this
  }
  getPoints(detail = 12) {
    const n = 2 * div(detail, 1, 95),
      { api, a } = kernel(),
      out = []
    for (const step of this.#steps) {
      if (step.length === 2) out.push(step)
      else {
        api.arcPoints(...step, n)
        for (let i = 0; i <= n; i++) out.push([a.positions[2 * i], a.positions[2 * i + 1]])
      }
      if (out.length > 2048) throw RangeError('Reduce the path detail')
    }
    return cleanContour(out)
  }
}
export function extrude(
  path,
  {
    depth = 1,
    bevelEnabled = false,
    bevelSize = 0.01,
    bevelThickness = 0.01,
    bevelSegments = 1,
    curveSegments = 12,
  } = {},
) {
  positive(depth)
  number(bevelSize, 0)
  number(bevelThickness, 0)
  const points = path instanceof Path2 ? path.getPoints(curveSegments) : cleanContour(path)
  const { api, a } = kernel(),
    n = points.length
  for (const [i, p] of points.entries()) {
    a.profileR[i] = p.x
    a.profileY[i] = p.y
  }
  const bevel = bevelEnabled && bevelSize > 0 && bevelThickness > 0
  const steps = bevel ? div(bevelSegments, 1, 16) : 0
  const size = bevel ? bevelSize : 0,
    h = bevel ? bevelThickness : 0
  const bands = steps * 2 + 1
  const mesh = allocate(n * (2 + 4 * bands), 2 * (n - 2) + 2 * n * bands)
  let offset = 0,
    used = 0
  function copy(count, end) {
    if (end < 0)
      throw RangeError('Use a simple contour and a bevel narrower than the shortest edge')
    mesh.positions.set(a.positions.subarray(0, count * 3), offset * 3)
    mesh.normals.set(a.normals.subarray(0, count * 3), offset * 3)
    mesh.uv.set(a.uv.subarray(0, count * 2), offset * 2)
    mesh.indices.set(a.indices.subarray(0, end), used)
    offset += count
    used += end
  }
  copy(n * 2, api.cap(n, depth, h))
  for (let i = 0; i < bands; i++) copy(n * 4, api.sides(i, steps, depth, size, h, offset))
  return mesh
}
export const primitives = Object.freeze({
  box,
  roundedBox,
  cylinder,
  cone,
  sphere,
  circle,
  ring,
  plane,
  torus,
  lathe,
  tetrahedron,
  octahedron,
  icosahedron,
  dodecahedron,
  edges,
  extrude,
})
