// Finds the place of the paint under a finger, and where a place of the paint
// is in space. Works on the triangles of the shell as the rover has them.
import { spot, unspot } from './shell.mjs'

const GRID = 48
// The way each surface looks. Walls inside the body share their place on the sheet with the shell.
const OUT = { left: [0, -1], right: [0, 1], lid: [1, 1], back: [2, 1], front: [2, -1] }

/** `root` is the rover in the scene, `shell` its panels (shell.mjs). */
export function picker(root, shell) {
  const parts = []
  root.updateWorldMatrix(true, true)
  root.traverse(mesh => {
    const g = mesh.geometry
    if (!mesh.isMesh || mesh.isInstancedMesh || !g?.index || !g.attributes.uv) return
    if (!/^(Chassis|Hinged)/.test(mesh.name)) return
    const { position: p, uv } = g.attributes
    const t = g.index.array
    const [xyz, st] = [[], []]
    for (let i = 0; i < t.length; i += 3) {
      if (uv.getX(t[i]) < -0.5 || uv.getX(t[i + 1]) < -0.5 || uv.getX(t[i + 2]) < -0.5) continue
      // The number plate is on the sheet as well, but it is no surface to paint.
      if (!unspot(uv.getX(t[i]), 1 - uv.getY(t[i]), shell)) continue
      for (let k = 0; k < 3; k++) {
        const v = t[i + k]
        xyz.push(p.getX(v), p.getY(v), p.getZ(v))
        st.push(uv.getX(v), 1 - uv.getY(v))
      }
    }
    if (xyz.length)
      parts.push({ mesh, xyz: Float32Array.from(xyz), st: Float32Array.from(st), grid: null })
  })

  const inverse = parts.map(({ mesh }) => mesh.matrixWorld.clone().invert())
  const through = (m, [x, y, z], w) => {
    const e = m.elements
    return [0, 1, 2].map(k => e[k] * x + e[k + 4] * y + e[k + 8] * z + e[k + 12] * w)
  }

  /** The first place of the shell on a ray: { side, u, v, far } or null. */
  function hit(from, way) {
    let best = null
    parts.forEach((part, at) => {
      const m = inverse[at].copy(part.mesh.matrixWorld).invert()
      const [ox, oy, oz] = through(m, from, 1)
      const [dx, dy, dz] = through(m, way, 0)
      const p = part.xyz
      for (let i = 0; i < p.length; i += 9) {
        const [ax, ay, az] = [p[i], p[i + 1], p[i + 2]]
        const [ex, ey, ez] = [p[i + 3] - ax, p[i + 4] - ay, p[i + 5] - az]
        const [fx, fy, fz] = [p[i + 6] - ax, p[i + 7] - ay, p[i + 8] - az]
        const [hx, hy, hz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx]
        const det = ex * hx + ey * hy + ez * hz
        if (det < 1e-12) continue // seen from inside
        const [sx, sy, sz] = [ox - ax, oy - ay, oz - az]
        const a = (sx * hx + sy * hy + sz * hz) / det
        if (a < 0 || a > 1) continue
        const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex]
        const b = (dx * qx + dy * qy + dz * qz) / det
        if (b < 0 || a + b > 1) continue
        const far = (fx * qx + fy * qy + fz * qz) / det
        if (far <= 0 || (best && far >= best.far)) continue
        const s = part.st
        const j = (i / 9) * 6
        const c = 1 - a - b
        best = {
          far,
          x: s[j] * c + s[j + 2] * a + s[j + 4] * b,
          y: s[j + 1] * c + s[j + 3] * a + s[j + 5] * b,
        }
      }
    })
    const place = best && unspot(best.x, best.y, shell)
    return place ? { ...place, far: best.far } : null
  }

  const cells = part => {
    if (part.grid) return part.grid
    const grid = Array.from({ length: GRID * GRID }, () => [])
    const s = part.st
    for (let i = 0; i < s.length; i += 6) {
      const cell = v => Math.min(GRID - 1, Math.max(0, Math.floor(v * GRID)))
      const [x0, x1] = [Math.min(s[i], s[i + 2], s[i + 4]), Math.max(s[i], s[i + 2], s[i + 4])]
      const [y0, y1] = [
        Math.min(s[i + 1], s[i + 3], s[i + 5]),
        Math.max(s[i + 1], s[i + 3], s[i + 5]),
      ]
      for (let y = cell(y0); y <= cell(y1); y++)
        for (let x = cell(x0); x <= cell(x1); x++) grid[y * GRID + x].push(i / 6)
    }
    return (part.grid = grid)
  }
  /** Where a place of the paint is in space: [x, y, z], or null where there is no body. */
  function where(side, u, v) {
    const [x, y] = spot(side, u, v, shell)
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return null
    const [axis, sign] = OUT[side]
    let best = null
    for (const part of parts) {
      const s = part.st
      for (const t of cells(part)[Math.floor(y * GRID) * GRID + Math.floor(x * GRID)]) {
        const i = t * 6
        const [ex, ey] = [s[i + 2] - s[i], s[i + 3] - s[i + 1]]
        const [fx, fy] = [s[i + 4] - s[i], s[i + 5] - s[i + 1]]
        const det = ex * fy - ey * fx
        if (Math.abs(det) < 1e-12) continue
        const [px, py] = [x - s[i], y - s[i + 1]]
        const a = (px * fy - py * fx) / det
        const b = (ex * py - ey * px) / det
        if (a < -1e-4 || b < -1e-4 || a + b > 1.0002) continue
        const p = part.xyz
        const j = t * 9
        const c = 1 - a - b
        const at = [0, 1, 2].map(k => p[j + k] * c + p[j + 3 + k] * a + p[j + 6 + k] * b)
        if (!best || at[axis] * sign > best.at[axis] * sign) best = { at, part }
      }
    }
    return best && through(best.part.mesh.matrixWorld, best.at, 1)
  }
  return { hit, where, count: parts.reduce((n, p) => n + p.xyz.length / 9, 0) }
}
