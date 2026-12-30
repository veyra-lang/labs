// The road closes in: barriers on both sides, their lamps, dust when they stop.
// It draws what the rule says at a tick and remembers nothing, so a replay can
// jump to any moment.
import { LOOKS, paint, shade, shape } from './barrier.mjs'
import { REST, rows } from './row.mjs'
import { ALL } from './rule.mjs'

const DARK = new Set(['night', 'aurora', 'blue', 'storm', 'fair'])

export function closing(host, { scene, track, quality }, plan) {
  const { T, W } = host
  const level = quality > 0 ? 1 : 0
  const look = LOOKS[track.region] ?? LOOKS[0]
  const night = DARK.has(track.sky) || DARK.has(track.theme) ? 0.16 : 0.02
  const { material, uniforms } = paint(T, W.Standard, look, { level, night })
  const depth = level && host.yard3d ? shade(T, host.yard3d.Depth, uniforms) : null
  const geometry = shape(T, level)
  geometry.computeBoundingSphere()
  const root = new T.Group()
  root.name = 'Closing road'
  const { cells, count } = rows(track, plan)
  const meshes = cells.map(cell => {
    const g = new T.Geometry()
    for (const name of ['position', 'normal', 'bit'])
      g.setAttribute(name, geometry.getAttribute(name))
    g.setIndex(geometry.index)
    const mesh = new T.Instanced(g, material, cell.count)
    mesh.userData.go = new T.InstancedAttribute(new Float32Array(cell.count * 4), 4)
    mesh.userData.mood = new T.InstancedAttribute(new Float32Array(cell.count * 4), 4)
    g.setAttribute('go', mesh.userData.go)
    g.setAttribute('mood', mesh.userData.mood)
    // It never leaves this ball, so a cell out of sight costs nothing.
    const ball = geometry.boundingSphere.clone()
    ball.center.copy(cell.centre)
    ball.radius = cell.radius
    mesh.boundingSphere = g.boundingSphere = ball
    mesh.castShadow = !!depth
    mesh.receiveShadow = true
    if (depth) mesh.customDepthMaterial = depth
    root.add(mesh)
    return mesh
  })
  scene.add(root)

  let shown = -1
  function set(k) {
    if (k === shown) return
    shown = k
    cells.forEach((cell, c) => {
      const mesh = meshes[c]
      mesh.instanceMatrix.array.set(cell.poses[k])
      mesh.instanceMatrix.needsUpdate = true
      const from = cell.more[k]
      const { go, mood } = mesh.userData
      for (let i = 0; i < cell.count; i++)
        for (let q = 0; q < 4; q++) {
          go.array[i * 4 + q] = from[i * REST + q]
          mood.array[i * 4 + q] = from[i * REST + 4 + q]
        }
      go.needsUpdate = mood.needsUpdate = true
    })
  }
  set(0)

  return {
    root,
    count,
    uniforms,
    /** `rule` is race.survival, `tick` what the picture shows, `time` runs on in a break. */
    update(rule, tick, time) {
      const k = rule.stepAt(tick)
      set(k)
      const since = k ? tick - rule.closedAt(k) : -1
      const { clock } = uniforms
      clock.value.x = since
      clock.value.y = time
      // Lamps run while something is going to move or moves, and glow after it.
      clock.value.z = ALL
      clock.value.w = k ? 0.32 : 0
      return since
    },
    hit(x, z, power) {
      uniforms.knock.value.set(x, z, 0, power)
    },
    dispose() {
      scene.remove(root)
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        mesh.dispose?.()
      }
      geometry.dispose()
      material.dispose()
      depth?.dispose()
    },
  }
}
