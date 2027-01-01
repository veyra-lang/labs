// Geometric vocabulary for a mechanical dial and its observatory.
// Static parts sharing a finish are merged before upload.
import * as R from '../../packages/engine/render/index.mjs'
import * as shapes from '../../packages/engine/render/shapes.mjs'
import { randomSeed } from '../../packages/engine/lighting/fields.mjs'

export const pi = Math.PI,
  tau = 2 * pi
export const random = randomSeed(411)
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new R.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function part(parent, material, geometry, x = 0, y = 0, z = 0) {
  const m = new R.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}
export function box(g, m, w, h, d, x, y, z, bevel = 0) {
  return part(
    g,
    m,
    bevel ? new R.Geometry(shapes.roundedBox(w, h, d, 1, bevel)) : R.box(w, h, d),
    x,
    y,
    z,
  )
}
export function ball(g, m, r, x, y, z, quality = 24) {
  return part(g, m, R.sphere(r, quality, Math.max(8, Math.round(quality * 0.67))), x, y, z)
}
export function cylinder(g, m, top, bottom, h, x, y, z, segments = 40) {
  return part(g, m, R.cylinder(top, bottom, h, segments), x, y, z)
}
export function annulus(g, m, r, width, z, segments = 100) {
  const p = part(g, m, R.ring(r - width * 0.5, r + width * 0.5, segments), 0, 0, z)
  return p
}
export function torus(g, m, r, width, x = 0, y = 0, z = 0, steps = 80, tube = 8, length = tau) {
  return part(g, m, R.torus(r, width, tube, steps, length), x, y, z)
}
export function orbit(g, m, r, w, y = 0, steps = 90) {
  const ring = torus(g, m, r, w, 0, y, 0, steps)
  ring.rotation.x = pi * 0.5
  return ring
}
export function turn(g, m, profile, x = 0, y = 0, z = 0, n = 96) {
  return part(g, m, R.lathe(profile, n), x, y, z)
}
export function rod(g, m, a, b, r = 0.012, segments = 8) {
  const start = new R.Vec3(...a),
    end = new R.Vec3(...b)
  const length = end.clone().sub(start).length()
  const mid = start.clone().add(end).multiplyScalar(0.5)
  const p = cylinder(g, m, r, r, length, mid.x, mid.y, mid.z, segments)
  const direction = end.sub(start).normalize()
  if (direction.y < -0.999999) p.quaternion.set(1, 0, 0, 0)
  else p.quaternion.set(direction.z, 0, -direction.x, 1 + direction.y).normalize()
  return p
}
export function merge(root) {
  let top = root
  while (top.parent) top = top.parent
  top.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert()
  const byMaterial = new Map()
  root.traverse(node => {
    if (!node.geometry || !node.material) return
    const list = byMaterial.get(node.material) ?? []
    list.push({
      geometry: node.geometry,
      transform: new R.Mat4().multiplyMatrices(inverse, node.matrixWorld),
    })
    byMaterial.set(node.material, list)
  })
  for (const node of [...root.children]) root.remove(node)
  for (const [m, source] of byMaterial) {
    const geometry = joinMeshes(source)
    for (const entry of source) entry.geometry.dispose()
    part(root, m, geometry)
  }
  return root
}

// Pack the static parts into one indexed draw per finish. A normal uses
// the inverse transpose, even on a non-uniformly scaled subassembly.
function joinMeshes(parts) {
  let nv = 0,
    ni = 0
  for (const { geometry: g } of parts) {
    const n = g.attributes.position.array.length / 3
    nv += n
    ni += g.index?.array.length ?? n
  }
  const positions = new Float32Array(3 * nv),
    normals = new Float32Array(3 * nv),
    uv = new Float32Array(2 * nv)
  const indices = nv <= 65536 ? new Uint16Array(ni) : new Uint32Array(ni)
  let vertex = 0,
    offset = 0
  for (const { geometry: g, transform } of parts) {
    const src = g.attributes.position.array,
      normal = g.attributes.normal.array
    const m = transform.elements,
      inv = transform.clone().invert().elements
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i],
        y = src[i + 1],
        z = src[i + 2],
        dest = 3 * vertex + i
      positions[dest] = m[0] * x + m[4] * y + m[8] * z + m[12]
      positions[dest + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      positions[dest + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
      const a = normal[i],
        b = normal[i + 1],
        c = normal[i + 2]
      const p = inv[0] * a + inv[1] * b + inv[2] * c,
        q = inv[4] * a + inv[5] * b + inv[6] * c,
        r = inv[8] * a + inv[9] * b + inv[10] * c
      const length = Math.hypot(p, q, r) || 1
      normals[dest] = p / length
      normals[dest + 1] = q / length
      normals[dest + 2] = r / length
    }
    uv.set(g.attributes.uv.array, vertex * 2)
    if (g.index) for (const index of g.index.array) indices[offset++] = index + vertex
    else for (let j = 0; j < src.length / 3; j++) indices[offset++] = j + vertex
    vertex += src.length / 3
  }
  return new R.Geometry({ positions, normals, uv, indices })
}
export function compass(g, m, r, marks, w, depth = 0.009) {
  for (let i = 0; i < marks; i++) {
    const a = (tau * i) / marks
    const h = (i % 5 === 0 ? 1 : i % 2 === 0 ? 0.52 : 0.32) * w
    const pos = r - h * 0.5
    box(
      g,
      m,
      i % 5 === 0 ? w * 0.13 : w * 0.062,
      h,
      depth,
      -Math.sin(a) * pos,
      Math.cos(a) * pos,
      0.001,
    ).rotation.z = a
  }
}
function numeral(g, m, text, r, s, a) {
  const row = group(g)
  row.rotation.z = a
  for (let i = 0; i < text.length; i++) {
    const x = (i - (text.length - 1) * 0.5) * s * 0.75
    const c = text[i]
    if (c === 'I') box(row, m, s * 0.135, s, 0.005, x, r, 0)
    else {
      const o = c === 'V' ? s * 0.31 : 0
      box(row, m, s * 0.122, s * 1.04, 0.005, x - o * 0.5, r, 0).rotation.z =
        c === 'V' ? 0.31 : 0.46
      box(row, m, s * 0.122, s * 1.04, 0.005, x + o * 0.5, r, 0).rotation.z =
        c === 'V' ? -0.31 : -0.46
    }
    box(row, m, s * 0.59, s * 0.061, 0.005, x, r + s * 0.5, 0)
    box(row, m, s * 0.46, s * 0.061, 0.005, x, r - s * 0.5, 0)
  }
}
export function numerals(g, m, r, s) {
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
  for (let i = 0; i < 12; i++) numeral(g, m, roman[i], r, s, (-tau * i) / 12)
}
export function star(g, m, r, x, y, z, points = 8) {
  const path = new shapes.Path2()
  for (let i = 0; i < points * 2; i++) {
    const a = (tau * i) / (points * 2)
    const n = i % 2 ? r * 0.24 : i % 4 ? r * 0.61 : r
    path[i ? 'lineTo' : 'moveTo'](Math.cos(a) * n, Math.sin(a) * n)
  }
  path.closePath()
  return part(g, m, new R.Geometry(shapes.extrude(path, { depth: 0.006 })), x, y, z)
}
