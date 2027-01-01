// The stage still indexes every driver by the original race index. A handful
// get the articulated, deformable model. The rest share instanced chassis.
import { full } from './flag.mjs'
import { light, phase } from './flag/beat.mjs'
import { nearest } from './nearby.mjs'
import { traffic } from './traffic.mjs'

export const BATCH_AT = 16
export const leftAtFinish = (car, seconds) =>
  car.finished > 0 ? Math.min(1, Math.max(0, (car.finished + 4 - seconds) / 0.6)) : 1

export function fieldSize(quality, handheld, ultra = false) {
  if (handheld || quality === 0) return { solid: 3, pack: 9 }
  if (ultra) return { solid: 8, pack: 20 }
  return quality > 1 ? { solid: 5, pack: 15 } : { solid: 4, pack: 12 }
}

/** Camera-space depth with a generous margin for flags, shadows and cuts. */
export function visibleDepth(camera, car) {
  const m = camera.matrixWorldInverse.elements,
    p = camera.projectionMatrix.elements
  const { x, y, z } = car
  const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14])
  if (depth < -1.4 || depth > camera.far + 1) return -1
  const side = m[0] * x + m[4] * y + m[8] * z + m[12]
  if (Math.abs(side * p[0] - depth * p[8]) > depth + 1.4 * p[0]) return -1
  const up = m[1] * x + m[5] * y + m[9] * z + m[13]
  if (Math.abs(up * p[5] - depth * p[9]) > depth + 1.5 * p[5]) return -1
  return Math.max(0, depth)
}

/** Keep human opponents in the model pool of a bot-filled room. One
 * slot must always be available for a replay or a spectator camera. */
export function reserved(players, hero, cost) {
  const pinned = new Set()
  for (let i = 0; i < players.length; i++) if (i !== hero && !players[i].bot) pinned.add(i)
  if (pinned.size >= cost) pinned.clear()
  return pinned
}

export function massStart(host, pack, scene, camera, quality, players, hero, make, join) {
  const n = players.length
  const phone = !!pack.touch?.handheld || !quality
  const capacity = fieldSize(quality, phone, pack.perf.ultra)
  const cost = capacity.solid
  const models = []
  const active = new Set()
  const occupied = new Set()
  const shields = new Array(n)
  const clocks = new Array(n)
  const opacity = new Float32Array(n)
  const depths = new Float32Array(n)
  const scores = new Float32Array(n)
  const handles = new Int32Array(n)
  const order = []
  const limit = capacity.pack + cost
  const create = i => {
    const p = players[i]
    const model = make({ loadout: p.loadout, hero: i === hero, quality, decal: p.art })
    if (model.kit) model.kit.seat = model.kit.driver = i
    scene.add(model.root)
    return model
  }
  const material = traffic(host, pack, scene, players, hero, phone, i => {
    // Extract once per chassis, without retaining its glass, effects, tyres,
    // damage buffers, private paint sheet or shaders for every grid slot.
    const m = make({ loadout: players[i].loadout, hero: false, quality: 0 })
    try {
      // One buffer per chassis can afford the silhouette of a full
      // exhaust and spoiler, even on the large eight-wheel models.
      return join(host.T, m.root, m.kit, 33000)
    } finally {
      m.dispose()
    }
  })
  for (let i = 0; i < n; i++) {
    const loadout = players[i].loadout
    const { wheel, lid, hull } = pack.types.mounts(loadout)
    shields[i] = { w: wheel.x + 0.05, h: lid.y + 0.06, l: Math.max(-hull.z0, hull.z1) + 0.07 }
    clocks[i] = full(loadout.flag).beat
    if (i === hero) {
      models[i] = create(i)
      active.add(i)
    } else {
      // This isn't added to the scene. It is an identity for the other
      // systems that can be promoted to a full model and back.
      const idle = new host.T.Group()
      idle.visible = false
      models[i] = {
        root: idle,
        idle,
        batched: true,
        solid: null,
        dispose() {
          this.solid?.dispose()
          this.solid = null
        },
      }
    }
  }
  let changes = 0,
    last = -Infinity,
    allow = -Infinity
  const add = (i, initial = false) => {
    const entry = models[i]
    const model = create(i)
    entry.solid = model
    entry.root = model.root
    occupied.add(i)
    active.add(i)
    if (!initial) {
      pack.smash?.attach(i, model)
      model.kit?.prepare?.()
      changes++
    }
  }
  const drop = i => {
    const entry = models[i]
    pack.smash?.attach(i, null)
    entry.dispose()
    entry.root = entry.idle
    occupied.delete(i)
    active.delete(i)
  }
  const initial = host.race()?.race?.cars
  const pinned = reserved(players, hero, cost)
  for (const i of pinned) add(i, true)
  if (initial?.length === n)
    for (const i of nearest(cost + 1, 8)(initial, hero, initial[hero]))
      if (i !== hero && !active.has(i) && occupied.size < cost) add(i, true)

  function frame(cars, focus, time, dt, only, cut) {
    camera.updateMatrixWorld()
    const at = camera.position
    const lens = Math.max(1, camera.projectionMatrix.elements[5] / 1.8)
    const snap = cut || time < last || time - last > 0.75
    const refresh = snap || focus !== lastFocus
    if (refresh) allow = -Infinity
    lastFocus = focus
    last = time
    const reduced = host.settings().reduced
    material.begin(cars[focus])
    order.length = 0
    handles.fill(-1)
    for (let i = 0; i < n; i++) {
      const model = models[i]
      model.root.visible = false
      const car = cars[i]
      depths[i] = -1
      if (!car || i === hero || (only && i !== focus)) continue
      const fade = i === focus || n <= 31 ? 1 : leftAtFinish(car, time)
      if (!fade) continue
      const depth = i === focus ? 0 : visibleDepth(camera, car)
      if (depth < 0) continue
      depths[i] = depth
      opacity[i] = fade
      if (depth > lens * (phone ? 17 : 21)) continue
      const d = (car.x - at.x) ** 2 + (car.y - at.y) ** 2 + (car.z - at.z) ** 2
      // Keep a close rival detailed through small overtakes. Following a
      // new driver is immediate, even from the other end of the circuit.
      const score = i === focus ? -1 : d * (model.solid ? 0.68 : 1) * (players[i].bot ? 1 : 0.45)
      if (order.length >= limit && score >= scores[order[limit - 1]]) continue
      scores[i] = score
      let slot = Math.min(limit - 1, order.length)
      while (slot > 0 && score < scores[order[slot - 1]]) {
        order[slot] = order[slot - 1]
        slot--
      }
      order[slot] = i
    }
    for (let k = 0; k < order.length; k++) handles[order[k]] = k
    // One newly detailed car per promotion interval. Rewind, camera changes
    // and countdown frames must not build a new row of models at once.
    let promote = -1,
      candidate = -1,
      worst = 0
    for (let k = 0; k < Math.min(cost, order.length); k++) {
      const i = order[k]
      if (i !== focus && (scores[i] > 45 * lens * lens || opacity[i] < 1)) continue
      // An elaborate engine and its damage buffers can take an entire
      // frame to construct. Keep a shared version for those passing bots.
      if (!occupied.has(i) && promote === -1 && (i === focus || material.quick(i))) promote = i
    }
    if (promote !== -1 && (promote === focus || (time >= allow && pack.perf.level > 0.72))) {
      if (occupied.size >= cost) {
        for (const index of occupied) {
          const k = handles[index]
          if (index === focus || pinned.has(index)) continue
          if (promote !== focus && k >= 0 && k < cost && opacity[index] === 1) continue
          const priority = k < 0 ? 1e5 : 1 + scores[index]
          if (priority > worst) {
            candidate = index
            worst = priority
          }
        }
        if (candidate >= 0) drop(candidate)
      }
      if (occupied.size < cost) {
        add(promote)
        allow = time + (phone ? 0.38 : 0.22)
      }
    }
    for (let i = 0; i < n; i++) {
      const model = models[i]
      const car = cars[i]
      if (!car) continue
      if (i === hero) {
        model.root.visible = !only || i === focus
        model.update(car, time, dt)
        continue
      }
      const k = handles[i]
      if (depths[i] < 0) continue
      if (model.solid && k >= 0 && k < limit && opacity[i] === 1) {
        model.root.visible = true
        model.solid.update(car, time, dt)
        // A detached lid and broken panels need their actual silhouette.
        if (!car.lid && !(car.lidAngle > 0.012) && !model.solid.missing && !car.tipped)
          material.caster(i, model.root)
      } else {
        const left = pack.veil?.batch(i, car, shields[i], dt, refresh) ?? 1
        const on = pack.smash?.pennantLost(i) ? 0 : light(clocks[i], time + phase(i), reduced)
        material.place(i, car, k >= 0, opacity[i] * left, on)
      }
    }
    material.end()
  }
  let lastFocus = hero
  return {
    models,
    active,
    frame,
    pass: material.pass,
    get time() {
      return last
    },
    report: () => ({ drivers: n, active: [...active], changes, ...material.report() }),
    dispose() {
      material.dispose()
      active.clear()
      occupied.clear()
    },
  }
}
