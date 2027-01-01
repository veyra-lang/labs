// The collection is a row of actual parking bays, measured in metres. The
// player and every neighbour stay still as the camera travels between them.
import { appearance } from './rover-rack.mjs'
import { apron } from './apron.mjs'

export const BAY = 1.22
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const keyOf = (id, stock) => (stock ? 'stock:' : 'mine:') + id

/** Short taps interrupt a running dolly at its precise position and speed.
 * For a long jump we only need the two groups of visible bays. Re-index
 * the next three offscreen stalls rather than loading up to 40 vehicles. */
export function rail() {
  let slots = new Map(),
    goal = null
  let position = 0,
    velocity = 0,
    start = 0,
    tangent = 0,
    time = 1,
    duration = 0
  let initialLift = 0
  const lift = () => {
    if (time === 1) return 0
    const arc = Math.sin(Math.PI * time) ** 2
    return arc + (1 - arc) * initialLift * (1 - time) ** 2 * (1 + 2 * time)
  }
  const visible = () => {
    const here = position
    return [...slots.values()].filter(s => Math.abs(s.bay - here) < 1.97)
  }
  function select(list, id, stock, instant = false, single = false) {
    const index = list.findIndex(r => r.id === id)
    if (index < 0) return false
    const key = keyOf(id, stock)
    const was = goal
    const current = visible()
    const nearby = current.find(s => s.key === key)
    let bay = nearby?.bay ?? was?.bay ?? 0
    if (was && !nearby && was.key !== key) {
      const dir = was.stock === stock ? Math.sign(index - was.index) || 1 : stock ? 1 : -1
      const natural = was.bay + index - was.index
      const connected =
        was.stock === stock &&
        !single &&
        Math.abs(natural - position) <= 3.2 &&
        current.every(
          s =>
            Math.abs(s.bay - natural) > 1 ||
            (s.stock === stock && list[index + s.bay - natural]?.id === s.record.id),
        )
      bay = connected ? natural : Math.round(position) + dir * 3
    }
    slots = new Map()
    // Retain the outgoing bank during a dolly. A duplicate of a model is
    // allowed, but a second copy of the very same garage instance is not.
    const radius = single ? 0 : 1
    const desired = new Set()
    for (let i = index - radius; i <= index + radius; i++) {
      const record = list[i]
      if (!record) continue
      const entry = { record, stock, key: keyOf(record.id, stock), index: i, bay: bay + i - index }
      slots.set(entry.bay, entry)
      desired.add(entry.key)
      if (i === index) goal = entry
    }
    if (instant || !was) {
      position = bay
      time = 1
      velocity = 0
      return true
    }
    if (position !== bay) {
      for (const s of current) if (!desired.has(s.key) && !slots.has(s.bay)) slots.set(s.bay, s)
    }
    if (was.bay === bay) return true
    initialLift = lift()
    start = position
    time = 0
    duration = clamp(0.38 + Math.abs(bay - start) * 0.176, 0.36, 0.88)
    // Bound the stopping distance when the driver reverses mid-slide.
    const sign = Math.sign(bay - start)
    tangent = sign * clamp(sign * velocity * duration, -0.38, Math.abs(bay - start) * 2.1)
    return true
  }
  function advance(dt, instant = false) {
    if (time === 1 || !goal) return false
    time = instant ? 1 : Math.min(1, time + Math.max(0, dt) / duration)
    const t = time,
      u = 1 - t,
      d = goal.bay - start
    position = time === 1 ? goal.bay : start + d * t * t * (3 - 2 * t) + t * u * u * tangent
    velocity = (6 * d * t * u + tangent * u * (1 - 3 * t)) / duration
    return true
  }
  return {
    select,
    advance,
    visible,
    get position() {
      return position
    },
    get moving() {
      return time < 1
    },
    get target() {
      return goal
    },
    get lift() {
      return lift()
    },
  }
}

/** View from a moving camera. A higher shoulder on a side-on orbit keeps
 * the other rovers below the gaze, without removing them or fading them. */
export function carriage(pose, yaw, position, amount, lift) {
  const angle = pose.angle + yaw
  const side = clamp((Math.abs(Math.sin(angle)) - 0.65) / 0.35)
  const raised = side * side * (3 - 2 * side) * amount
  const far = pose.far - 0.83 * raised + 0.22 * lift
  const high = pose.high + 1.64 * raised + 0.2 * lift
  return {
    x: -BAY * position - Math.sin(angle) * far,
    y: high,
    z: -Math.cos(angle) * far,
    target: -BAY * position,
    aim: pose.aim + 0.034 * lift,
  }
}

export function parking(host, pack) {
  let line = rail(),
    on = false,
    row = false,
    amount = 0,
    apronView = null,
    room = null
  const parked = new Map()
  let dirty = false,
    first = false
  function remove(entry) {
    parked.delete(entry.bay)
    entry.model.root.removeFromParent()
    entry.model.dispose()
  }
  function detach() {
    for (const entry of parked.values()) remove(entry)
    apronView?.dispose()
    apronView = null
  }
  function clear() {
    detach()
    line = rail()
    room = null
    row = on = false
    amount = 0
  }
  function select(list, id, stock = false) {
    first = list.length > 1 && list[0].id === id
    line.select(list, id, stock, host.settings().reduced)
    dirty = true
  }
  function open(page, owns) {
    if (
      !owns ||
      ![
        'home',
        'garage',
        'rover',
        'upgrades',
        'style',
        'repair',
        'parts',
        'service',
        'tune',
        'skins',
      ].includes(page)
    ) {
      clear()
      return
    }
    on = true
    row = page === 'rover'
    room = page
    if (!row) {
      const g = pack.garage
      if (g && !g.first)
        line.select(g.list, g.current, false, page === 'home' || host.settings().reduced, true)
    }
    dirty = true
  }
  function step(dt) {
    if (!on) return false
    const instant = host.settings().reduced
    const before = amount
    amount = instant ? +row : clamp(amount + (row ? 1 : -1) * dt * 2.7)
    const redraw = line.advance(dt, instant) || before !== amount || dirty
    dirty = false
    return redraw
  }
  function create(scene, spot) {
    const { kit, art, decal, wear } = appearance(host, pack.garage, spot.record, spot.stock)
    // A rival owns a small private wrap and never replaces the active
    // paint sheet. The chassis, wheelbase, bolt-ons and flag are real.
    const graphics = decal ?? host.paint3d?.cache?.get(art)
    const quality = host.stage().quality > 0 && !pack.touch?.handheld ? 1 : 0
    const model = host.rackModel({
      loadout: kit,
      hero: false,
      parked: quality > 0,
      quality,
      decal: graphics,
    })
    const pose = {
      x: -BAY * spot.bay,
      speed: 0,
      mastExtension: 0.61,
      lid: wear?.lid ?? 0,
      lidAngle: wear?.lid === 1 ? 0.08 : 0,
      wheels: wear?.wheels,
    }
    model.root.name = 'Parked ' + spot.key
    model.root.userData.bay = spot.bay
    scene.add(model.root)
    const instance = { ...spot, pose, model }
    parked.set(spot.bay, instance)
    if (art && !graphics)
      pack.paint3d
        ?.load(art)
        .then(wrap => {
          if (wrap && parked.get(spot.bay) === instance) {
            model.setDecal(wrap)
            dirty = true
          }
        })
        .catch(() => {})
    return instance
  }
  function draw(scene, sun, pose, yaw, view, clock) {
    const camera = host.stage()?.camera
    if (!on || !pose || !camera) return false
    const shot = carriage(pose, yaw, line.position, amount, line.lift)
    camera.position.set(shot.x, shot.y, shot.z)
    camera.lookAt(shot.target, shot.aim, 0)
    camera.updateMatrixWorld()
    const visible = row || line.moving ? line.visible() : []
    for (const entry of parked.values())
      if (
        entry.bay === line.target?.bay ||
        !visible.some(s => s.bay === entry.bay && s.key === entry.key)
      )
        remove(entry)
    for (const spot of visible) {
      if (spot.bay === line.target?.bay) continue
      const c = parked.get(spot.bay) ?? create(scene, spot)
      c.model.update(c.pose, clock, 0)
    }
    apronView ??= apron(host, scene, sun, BAY)
    apronView.show(shot.target, amount, visible, line.position)
    pack.workshop?.frame?.(room, view, pose, yaw, line.position, amount)
    return true
  }
  return {
    draw,
    step,
    open,
    select,
    clear,
    detach,
    get active() {
      return on
    },
    get first() {
      return row && first
    },
    get x() {
      return -BAY * (line.target?.bay ?? 0)
    },
    pose(car) {
      car.x = on ? -BAY * (line.target?.bay ?? 0) : 0
      if (on) car.yaw = 0
    },
  }
}
