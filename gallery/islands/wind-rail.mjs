import { Geometry, Vec3 } from '../../packages/engine/render/index.mjs'

// Sweep each air lane through the very same samples the glider follows.
// Project the previous cross-section onto the current tangent plane to
// avoid twisting a square rail when the wind bends through a turn.
export function windRail(points, radius) {
  const count = points.length
  if (count < 2 || !Number.isFinite(radius) || radius <= 0)
    throw RangeError('Check rail dimensions')
  const positions = new Float32Array(count * 12)
  const indices = new Uint32Array((count - 1) * 24)
  const direction = new Vec3(1, 0, 0),
    up = new Vec3(0, 1, 0)
  const tangent = new Vec3(),
    side = new Vec3()
  let cursor = 0
  for (let i = 0; i < count; i++) {
    const centre = points[i]
    tangent.copy(points[Math.min(count - 1, i + 1)]).sub(points[Math.max(0, i - 1)])
    if (tangent.lengthSq() > 1e-12) direction.copy(tangent).normalize()
    side.crossVectors(direction, up)
    if (side.lengthSq() < 1e-10) {
      if (Math.abs(direction.x) < 0.8) up.set(1, 0, 0)
      else up.set(0, 0, 1)
      side.crossVectors(direction, up)
    }
    side.normalize()
    up.crossVectors(side, direction).normalize()
    for (let j = 0; j < 4; j++) {
      const normal = j & 1 ? side : up
      const step = j < 2 ? radius : -radius
      const p = i * 4 + j
      positions[p * 3] = centre.x + step * normal.x
      positions[p * 3 + 1] = centre.y + step * normal.y
      positions[p * 3 + 2] = centre.z + step * normal.z
      if (i === 0) continue
      const q = i * 4 + ((j + 1) & 3)
      indices[cursor++] = p - 4
      indices[cursor++] = q - 4
      indices[cursor++] = p
      indices[cursor++] = p
      indices[cursor++] = q - 4
      indices[cursor++] = q
    }
  }
  return new Geometry({ positions, indices })
}
