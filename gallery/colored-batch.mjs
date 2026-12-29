import { Geometry, RGB } from '../packages/engine/render/index.mjs'

// A static landmark only needs one draw. Keep the existing shared corners,
// synthesize indices for triangle lists and write each part's colour once.
export function coloredBatch(parts) {
  let vertices = 0,
    indices = 0
  for (const { geometry } of parts) {
    const count = geometry.attributes.position.count
    vertices += count
    indices += geometry.index?.count ?? count
  }
  const positions = new Float32Array(vertices * 3)
  const normals = new Float32Array(vertices * 3)
  const colors = new Float32Array(vertices * 3)
  const Type = vertices > 65535 ? Uint32Array : Uint16Array
  const order = new Type(indices)
  const tint = new RGB()
  let vertex = 0,
    cursor = 0
  for (const { geometry, color } of parts) {
    const { position, normal } = geometry.attributes
    positions.set(position.array, 3 * vertex)
    normals.set(normal.array, 3 * vertex)
    tint.set(color)
    for (let i = 0; i < position.count; i++) tint.toArray(colors, 3 * (vertex + i))
    if (geometry.index) {
      for (const i of geometry.index.array) order[cursor++] = vertex + i
    } else {
      for (let i = 0; i < position.count; i++) order[cursor++] = vertex + i
    }
    vertex += position.count
  }
  return new Geometry({ positions, normals, colors, indices: order })
}
