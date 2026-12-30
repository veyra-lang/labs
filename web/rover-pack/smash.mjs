// Things that break, fall and fly.
//
// props.mjs   what stands beside the road
// yard.mjs    how it moves when it is hit
// stock.mjs   how it is drawn, with the models of wares.mjs
// flecks.mjs  splinters, leaves, snow
import { autoProps, tidyProps } from './props.mjs'
import { EVERY, yard } from './yard.mjs'
import { stock } from './stock.mjs'
import { flecks } from './flecks.mjs'
import { PIECES, wreck } from './wreck.mjs'
import { FLIERS, dents } from './damage.mjs'

const lists = new WeakMap()
/** The things on a circuit: from its plan, else placed by rule. */
export function propsOf(track) {
  let list = lists.get(track)
  if (!list) {
    const own = track.props ?? []
    const auto = track.autoProps === false ? [] : autoProps(track)
    list = tidyProps([...own, ...auto], track)
    lists.set(track, list)
  }
  return list
}

/** Let a race carry its yard: the same steps, the same snapshots. */
export function withYard(race, field) {
  const { step, save, load } = race
  race.yard = field
  race.notes = []
  race.step = inputs => {
    const result = step(inputs)
    const { harm } = race
    if (harm)
      for (const e of harm.events()) {
        const form = e.kind === 'part' ? FLIERS.findIndex(f => f.name === e.part) : -1
        if (form >= 0) field.shed(race.cars[e.rover], e.rover, form, [e.nx, e.ny, e.nz], e.speed)
        if (race.notes.length < 40) race.notes.push(e)
      }
    if (race.tick % EVERY === 0) field.step(race.cars, race.tick, harm?.struck())
    return result
  }
  race.save = () => {
    const a = save()
    const b = field.save()
    const all = new Uint8Array(a.length + b.length + 4)
    all.set(a)
    all.set(b, a.length)
    new DataView(all.buffer).setUint32(a.length + b.length, b.length, true)
    return all
  }
  race.load = bytes => {
    const end = bytes.length - 4
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(end, true)
    load.call(race, bytes.slice(0, end - size))
    field.load(bytes.subarray(end - size, end))
    return race
  }
  return race
}

// What flies away when a thing breaks: [sort, how many, wild].
const SPILL = {
  crate: [['wood', 26, 1.5]],
  pallet: [['wood', 18, 1.3]],
  fence: [['wood', 16, 1.2]],
  planter: [
    ['soil', 40, 1.5],
    ['petal', 22, 1.6],
    ['green', 14, 1.5],
    ['wood', 8, 1.2],
  ],
  hay: [['straw', 90, 1.9]],
  parcels: [
    ['card', 12, 1.2],
    ['paper', 10, 1.3],
  ],
  gifts: [['paper', 26, 1.5]],
  fruit: [
    ['wood', 7, 1.1],
    ['green', 8, 1.2],
  ],
  bin: [['paper', 12, 1.4]],
  sandbags: [['sand', 60, 1.2]],
  barrier: [['plastic', 9, 1.2]],
  sign: [['metal', 7, 1.2]],
  lantern: [['glass', 18, 1.5]],
  tree: [
    ['green', 30, 1.6],
    ['soil', 16, 1],
  ],
  icicles: [['ice', 40, 1.9]],
  snowman: [['snow', 70, 1.8]],
  leaves: [['leaf', 90, 2]],
  snow: [['snow', 110, 2.1]],
  bush: [['green', 12, 1.2]],
}

/** Called once, after the hooks in pack.mjs exist. */
export function smash(host, pack) {
  const heard = new Set()
  const api = {
    on: fn => (heard.add(fn), () => heard.delete(fn)),
    props: propsOf,
  }
  pack.smash = api
  let live = null // the yard of the running race
  let past = null // the yard of its replay
  let view = null // { stock, flecks, track }
  let fresh = true
  let own = 0

  // The rules of a race need the things and the damage. The replay gets the same.
  pack.harm = (track, plan) =>
    (plan.harm ??= {
      wreck,
      props: propsOf(track),
      damage: true,
      worn: [],
      sound: ['trial', 'daily', 'duel'].includes(plan.mode),
    })

  const wrap = pack.wrap
  pack.wrap = (race, track, p, alive, skill) => {
    const field = yard(track, propsOf(track), { parts: FLIERS })
    const all = withYard(wrap(race, track, p, alive, skill), field)
    if (alive) {
      live = { field, track, race: all }
      past = null
    } else past = { field, track, race: all }
    return all
  }

  function clear() {
    if (!view) return
    view.stock.dispose()
    view.flecks.dispose()
    for (const r of view.rovers) r.dispose()
  }
  const mount = pack.mount
  pack.mount = stage => {
    mount(stage)
    clear()
    const { track, scene, camera, quality } = stage
    if (live?.track !== track) live = { field: yard(track, propsOf(track)), track, alone: true }
    view = {
      track,
      camera,
      stock: stock(host, scene, live.field, quality),
      flecks: flecks(host, scene, quality),
      scene,
      rovers: (stage.models ?? []).map((model, i) =>
        dents(host, model, { quality, hero: i === stage.me }),
      ),
      seen: [],
    }
    fresh = true
    api.view = view
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    unmount()
    clear()
    view = api.view = null
    live = past = null
  }
  const resetStage = pack.resetStage
  pack.resetStage = () => {
    resetStage()
    fresh = true
    view?.flecks.reset()
  }

  function show(e, field, near) {
    const { flecks } = view
    const far = near ? Math.hypot(e.x - near.x, e.z - near.z) : 0
    if (far > 45) return
    const less = far > 18 ? 0.4 : 1
    const push = { vx: (e.vx || 0) * 0.42, vz: (e.vz || 0) * 0.42, vy: 0.5 }
    if (e.type === 'break' || e.type === 'burst' || e.type === 'brush') {
      const ground = field.props[e.k].y
      const force = Math.min(1.2, 0.3 + e.speed / 9)
      const y = e.type === 'burst' ? ground + 0.12 : e.y
      for (const [sort, many, wild] of SPILL[e.kind] ?? []) {
        const n = many * force * less * (e.type === 'brush' ? 0.4 : 1)
        flecks.burst(sort, n, e.x, y, e.z, { ...push, wild: wild * force, wide: 0.22, ground })
      }
    } else if (e.type === 'squash') {
      const ground = e.y - 0.034
      flecks.burst('fruit', 14 * less, e.x, e.y, e.z, { ...push, wild: 0.9, wide: 0.03, ground })
    } else if (e.type === 'land' && e.of === 'snow' && e.speed > 1.4) {
      flecks.burst('snow', 9 * less, e.x, e.y - 0.05, e.z, {
        wild: 0.8,
        wide: 0.1,
        ground: e.y - 0.12,
      })
    }
  }

  const Q = new host.T.Quat()
  const one = new host.T.V3(1, 1, 1)
  const spot = new host.T.V3()
  const shift = new host.T.Matrix()
  const out = new Set()
  /** Dents, bent and lost parts of all rovers. */
  function wearRovers(field, harm, quick) {
    const { rovers, seen, scene } = view
    if (!harm) return
    if (seen.harm !== harm) {
      seen.length = 0
      seen.harm = harm
    }
    let worked = false
    rovers.forEach((r, i) => {
      // One rover a frame, so that a crash of six costs no long frame.
      if (seen[i] === harm.version || (worked && !quick)) return
      seen[i] = harm.version
      worked = r.show(harm.marks(i), (seen['how' + i] ??= k => harm.stress(i, k)), harm.lost(i))
    })
    // Parts that fly and lie about.
    out.clear()
    const b = field.bodies
    for (let k = 0; k < field.count; k++) {
      const o = k * field.SIZE
      const owner = b[o + 16]
      if (owner >= 0 || b[o + 17] === 3) continue
      const id = -1 - owner
      const flier = FLIERS[id % 64]
      const rover = rovers[(id / 64) | 0]
      const mesh = rover?.release(flier.name, scene)
      if (!mesh) continue
      out.add(id)
      const foot = flier.name === 'pennant' ? [-0.25, 0.51, -0.076] : [0, 0, 0]
      Q.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6])
      mesh.matrix.compose(spot.set(b[o], b[o + 1], b[o + 2]), Q, one)
      mesh.matrix.multiply(
        shift.makeTranslation(foot[0] - flier.at[0], foot[1] - flier.at[1], foot[2] - flier.at[2]),
      )
      mesh.matrixWorldNeedsUpdate = true
    }
    rovers.forEach((r, i) => {
      for (const name of r.away)
        if (!out.has(i * 64 + FLIERS.findIndex(f => f.name === name))) r.recall(name)
    })
  }

  const effects = pack.effects
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    if (!view) return
    const race = host.race()
    const replay = !!race?.results
    const now = (replay && past) || live
    if (!now) return
    const { field } = now
    if (now.alone) {
      // An online race of the old kind: the things follow the drawn rovers.
      own += Math.min(0.1, dt)
      while (own >= EVERY / 120) {
        own -= EVERY / 120
        field.step(cars, field.clock + EVERY)
      }
    }
    const car = cars[me]
    view.flecks.update(time)
    const list = field.drain()
    if (dt > 0 && !fresh)
      for (const e of list) {
        show(e, field, car)
        if (!replay) for (const fn of heard) fn({ ...e, live: true })
      }
    wearRovers(field, now.race?.harm, fresh)
    view.camera.updateMatrixWorld()
    view.stock.update(
      field,
      view.camera,
      car,
      now.alone ? field.clock + own * 120 : (pack.drawn ?? field.clock),
      time,
      fresh,
    )
    fresh = false
  }
}
