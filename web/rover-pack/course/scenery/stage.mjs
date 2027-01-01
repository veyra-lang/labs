// Build scenery in the frame of a place on the track. Local x is across
// the road, y is up, +z points toward the approaching drivers. The same
// tools draw still parts into scenery batches and moving parts into a
// handful of rigid meshes. The latter only change their transform at run time.
export const STEEL = 0x263343
export const WHITE = 0xf5f0dd
export const AMBER = 0xffad24
export const TAU = Math.PI * 2
export const wave = (seconds, period) => Math.sin((TAU * seconds) / period)
export const phase = (seconds, period) => (seconds / period) % 1

function tools(W, out, p) {
  const at = (x, y, z = 0) => W.turn(p, x, y, -z)
  return {
    at,
    box(x, y, z, w, h, d, c, material = 16, yaw = 0) {
      out.box(at(x, y, z), w, h, d, p.yaw + yaw, c, material)
    },
    rod(a, b, r, c, end = r, sides = 6, material = 16) {
      out.rod(at(...a), at(...b), r, c, material, end, sides)
    },
    tri(a, b, d, c, material = 16) {
      out.tri(at(...a), at(...b), at(...d), c, material)
    },
    quad(a, b, d, e, c, material = 16) {
      out.quad(at(...a), at(...b), at(...d), at(...e), c, material)
    },
  }
}

const ORIGIN = { x: 0, y: 0, z: 0, yaw: 0 }
export function stage(W, n, pack, event) {
  const { track } = n
  const actors = []
  const low = n.quality === 0 || (pack.perf?.level ?? 1) < 0.8
  const far = low ? 86 : 136
  const start = (s, d = 0, up = 0, turn = 0) => {
    const p = track.sample(s)
    const q = W.turn(p, d, up, 0)
    q.yaw = p.yaw + turn
    return q
  }
  const fixed = (p, kind = 'structure') => tools(W, n.batch(kind, p), p)
  const move = (p, draw, animate, luminous = false, range = far) => {
    const batch = new (n.batch('structure', p).constructor)()
    draw(tools(W, batch, ORIGIN))
    const mesh = batch.bake(luminous ? n.materials.light : n.materials.structure)
    mesh.name = event.show
    mesh.matrixAutoUpdate = true
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = -p.yaw
    mesh.position.copy(p)
    mesh.receiveShadow = !luminous && !low
    n.root.add(mesh)
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const place = (x, y, z) => mesh.position.set(p.x + c * x - s * z, p.y + y, p.z + s * x + c * z)
    actors.push({ p, mesh, place, animate, range: range ** 2 })
  }
  function update(t, car) {
    for (const a of actors) {
      const dx = car.x - a.p.x
      const dz = car.z - a.p.z
      a.mesh.visible = dx * dx + dz * dz < a.range
      if (a.mesh.visible) a.animate(t, a.mesh, a.place)
    }
  }
  return { W, n, track, event, low, start, fixed, move, update }
}

/** Local points around a wheel in a plane facing the start. */
export const radial = (r, a, z = 0) => [r * Math.cos(a), r * Math.sin(a), z]
export function ring(k, radius, thickness, colours, depth = 0, count = 20) {
  for (let j = 0; j < count; j++) {
    const a = (TAU * j) / count
    const b = (TAU * (j + 1)) / count
    k.rod(
      radial(radius, a, depth),
      radial(radius, b, depth),
      thickness,
      colours[j % colours.length],
      thickness,
      5,
    )
  }
}
