// The road closes in: barriers on both sides, their lamps, dust when they stop.
// It draws what the rule says at a tick and remembers nothing, so a replay can
// jump to any moment.
import { LOOKS, paint, shade, shape } from './barrier.mjs'
import { dust } from './dust.mjs'
import { POSE, REST, hides, rows } from './row.mjs'
import { ALL, MOVE, WARN } from './rule.mjs'

const LENS = Math.tan(30 * (Math.PI / 180)) // of the camera behind the rover, at 60 degrees
const DARK = new Set(['night', 'aurora', 'blue', 'storm', 'fair'])

export function closing(host, { scene, camera, track, quality }, plan) {
  const { T, W } = host
  const level = quality > 0 ? 1 : 0
  const look = LOOKS[track.region] ?? LOOKS[0]
  const night = DARK.has(track.sky) || DARK.has(track.theme) ? 0.16 : 0.02
  const { material, uniforms } = paint(T, W.Standard, look, { level, night })
  const depth = level && host.yard3d ? shade(T, host.yard3d.Depth, uniforms) : null
  const root = new T.Group()
  root.name = 'Closing road'
  const { count, poses, more } = rows(track, plan)
  // One simple mesh for the whole circuit. The barriers around the camera are
  // taken out of it and drawn with all their parts by one or two others.
  const afar = instanced(shape(T, -1))
  const there = new T.InstancedAttribute(new Float32Array(count), 1)
  afar.geometry.setAttribute('there', there)
  const near = (level ? [0, 1] : [0]).map(k => instanced(shape(T, k)))
  near.at(-1).castShadow = !!depth
  // Up to how many metres from the camera, with the lens of a race.
  const REACH = level ? [19, 6.5] : [8.5]
  function instanced(g) {
    const mesh = new T.Instanced(g, material, count)
    for (const name of ['go', 'mood'])
      g.setAttribute(name, new T.InstancedAttribute(new Float32Array(count * 4), 4))
    mesh.receiveShadow = true
    // They are all around: nothing to leave out.
    mesh.frustumCulled = false
    if (depth) mesh.customDepthMaterial = depth
    root.add(mesh)
    return mesh
  }
  scene.add(root)

  /** Barrier i of closing k as number o of a mesh. */
  function put(mesh, o, k, i) {
    const to = mesh.instanceMatrix.array
    const pose = poses[k]
    for (let q = 0; q < POSE; q++) to[o * POSE + q] = pose[i * POSE + q]
    const { go, mood } = mesh.geometry.attributes
    const rest = more[k]
    for (let q = 0; q < 4; q++) {
      go.array[o * 4 + q] = rest[i * REST + q]
      mood.array[o * 4 + q] = rest[i * REST + 4 + q]
    }
  }
  function send(mesh, many) {
    const { go, mood } = mesh.geometry.attributes
    for (const [a, size] of [
      [mesh.instanceMatrix, POSE],
      [go, 4],
      [mood, 4],
    ]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, many * size)
      a.needsUpdate = true
    }
  }
  let shown = -1
  function set(k) {
    if (k === shown) return false
    shown = k
    for (let i = 0; i < count; i++) put(afar, i, k, i)
    send(afar, count)
    return true
  }
  set(0)

  // Which barriers are near changes a few times a second.
  const from = { x: 1e9, y: 0, z: 0, lens: 1 }
  const seen = { x: 1e9, z: 0 } // the rover, when that was looked up
  const depths = new Uint8Array(count) // 0 far, then the number of the mesh in `near`
  const HIDDEN = 9
  let showed = null
  function choose(fresh, hero, car, since) {
    const { x, y, z } = camera.position
    // A long lens, as beside the road in a replay, brings far barriers near.
    const lens = Math.min(1, Math.max(0.35, Math.tan(camera.fov * 0.00873) / LENS))
    if (hero !== showed || Math.abs(lens - from.lens) > 0.08) fresh = true
    showed = hero
    const still =
      (x - from.x) ** 2 + (y - from.y) ** 2 + (z - from.z) ** 2 < 0.8 &&
      (car.x - seen.x) ** 2 + (car.z - seen.z) ** 2 < 0.3
    if (!fresh && still) return
    from.x = x
    from.y = y
    from.z = z
    from.lens = lens
    seen.x = car.x
    seen.z = car.z
    const pose = poses[shown]
    const rest = more[shown]
    let changed = fresh
    for (let i = 0; i < count; i++) {
      const o = i * POSE
      const r = i * REST
      const dx = pose[o + 12] + rest[r] * 0.5 - x
      const dy = pose[o + 13] + rest[r + 1] * 0.5 - y
      const dz = pose[o + 14] + rest[r + 2] * 0.5 - z
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz) * lens
      let now = 0
      for (let q = 0; q < REACH.length; q++) if (far < REACH[q]) now = q + 1
      if (hero) {
        const hx = pose[o + 12] + rest[r] - hero.x
        const hz = pose[o + 14] + rest[r + 2] - hero.z
        if (hx * hx + hz * hz < 20) now = HIDDEN
      }
      if (hides(pose, rest, i, since, camera.position, car)) now = HIDDEN
      if (now === depths[i]) continue
      depths[i] = now
      there.array[i] = now ? 1 : 0
      changed = true
    }
    if (!changed) return
    there.needsUpdate = true
    for (let q = 0; q < near.length; q++) {
      const mesh = near[q]
      let n = 0
      for (let i = 0; i < count; i++) if (depths[i] === q + 1) put(mesh, n++, shown, i)
      mesh.count = n
      if (n) send(mesh, n)
    }
  }

  // The barriers of one closing as plain places, for dust and sound.
  const places = []
  function movers(k) {
    if (places[k]) return places[k]
    const list = []
    for (let i = 0; i < count; i++) {
      const p = poses[k].subarray(i * POSE, i * POSE + POSE)
      const m = more[k].subarray(i * REST, i * REST + REST)
      if (!m[7]) continue
      list.push({
        fx: p[12],
        fy: p[13],
        fz: p[14],
        x: p[12] + m[0],
        y: p[13] + m[1],
        z: p[14] + m[2],
        ox: p[8],
        oz: p[10],
        wait: m[3],
      })
    }
    return (places[k] = list)
  }
  const puffs = dust(host, scene)
  const heard = { since: -1, step: 0, roll: 0, knock: 0 }
  let took = -1
  let was = 0

  return {
    root,
    count,
    uniforms,
    /**
     * `rule` is race.survival, `tick` what the picture shows, `time` runs on in a
     * break, `car` the rover on the screen, `hero` the one of the results: nothing
     * stands in front of it. Answers with what one hears of it.
     */
    update(rule, tick, time, car, dt, hero) {
      const k = rule.stepAt(tick)
      const since = k ? tick - rule.closedAt(k) : -1
      choose(set(k), hero, car, since)
      heard.since = since
      heard.step = k
      heard.roll = heard.knock = 0
      const busy = k > 0 && since > WARN && since < ALL + 100
      if (busy) {
        // The rover drives on: every quarter of a second other barriers are near.
        const turn = k * 1000 + Math.floor(since / 30)
        const list = movers(k)
        if (turn !== took) {
          took = turn
          puffs.take(list, car.x, car.z, tick - since, car.wheels[0]?.surface ?? 0)
        }
        for (const b of list) {
          const u = (since - b.wait) / MOVE
          if (u <= 0) continue
          const far = Math.sqrt((b.x - car.x) ** 2 + (b.z - car.z) ** 2)
          if (far > 16) continue
          const near = 1 / (1 + far * far * 0.09)
          if (u < 1) heard.roll += near * 0.2 * 4 * u * (1 - u)
          else if (was >= 0 && was < b.wait + MOVE && since - was < 30)
            heard.knock = Math.max(heard.knock, near)
        }
      }
      puffs.update(tick, busy)
      was = since
      const { clock, knock } = uniforms
      knock.value.z += dt
      clock.value.x = since
      clock.value.y = time
      // Lamps run while something is going to move or moves, and glow after it.
      clock.value.z = ALL
      clock.value.w = k ? 0.32 : 0.06
      return heard
    },
    /** A rover ran into the barriers here. */
    hit(x, z, power) {
      const { value } = uniforms.knock
      if (value.w * Math.exp(-value.z * 5) < power) value.set(x, z, 0, power)
    },
    dispose() {
      puffs.dispose()
      scene.remove(root)
      for (const mesh of root.children) {
        mesh.geometry.dispose()
        mesh.dispose?.()
      }
      material.dispose()
      depth?.dispose()
    },
  }
}
