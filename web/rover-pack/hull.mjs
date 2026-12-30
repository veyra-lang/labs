// The shape of the cargo box. In the original the box is as tall at the back as
// at the front, so from behind the rover is a wall. Here the lid falls towards
// the back and the rear wall leans forward. The box, the lid, its number plate
// and the parcel all go through the same bend, so nothing opens or overlaps.
export const DROP = 0.08
export const LEAN = 0.03
const FRONT = -0.12
const BACK = 0.389
const SILL = 0.325
const TOP = 0.6

const clamp = v => Math.min(1, Math.max(0, v))

// New height and depth of a point of the original hull. +z points backwards.
export function bend(y, z) {
  const up = clamp((y - SILL) / (TOP - SILL))
  const back = clamp((z - FRONT) / (BACK - FRONT))
  const end = clamp((z - 0.2) / (BACK - 0.2))
  return [y - DROP * up * back ** 1.3, z - LEAN * up * end * end]
}

// The tail light and the rear camera keep their shape and only move down.
function rigid(x, y, z) {
  if (Math.abs(x) > 0.178 || z < 0.38 || y < 0.48) return 0
  return y > 0.53 ? 0.549 : 0.505
}

// Bends the points of a mesh under construction and turns its normals to match.
export function lower(mesh) {
  const { points: p, normals: n } = mesh
  const h = 1e-4
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]
    const z = p[i + 2]
    if (y <= SILL || z <= FRONT) continue
    const centre = rigid(p[i], y, z)
    if (centre) {
      const to = bend(centre, BACK)
      p[i + 1] += to[0] - centre
      p[i + 2] += to[1] - BACK
      continue
    }
    const at = bend(y, z)
    const [yy, zy] = bend(y + h, z).map((v, k) => (v - at[k]) / h)
    const [yz, zz] = bend(y, z + h).map((v, k) => (v - at[k]) / h)
    const area = yy * zz - yz * zy
    const a = n[i] * area
    const b = n[i + 1] * zz - n[i + 2] * zy
    const c = n[i + 2] * yy - n[i + 1] * yz
    const l = Math.hypot(a, b, c) || 1
    p[i + 1] = at[0]
    p[i + 2] = at[1]
    n[i] = a / l
    n[i + 1] = b / l
    n[i + 2] = c / l
  }
  return mesh
}
