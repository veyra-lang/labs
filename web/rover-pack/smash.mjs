// Things that break, fall and fly.
//
// props.mjs   what stands beside the road
// yard.mjs    how it moves when it is hit
// stock.mjs   how it is drawn, with the models of wares.mjs
// flecks.mjs  splinters, leaves, snow
import { KINDS } from './props.mjs'
import { AWAKE, EVERY, GONE, yard } from './yard.mjs'
import { stock } from './stock.mjs'
import { flecks } from './flecks.mjs'
import { blots } from './blots.mjs'
import { tidy } from './wreck.mjs'
import { FLIERS, dents as deform, fitOf } from './damage.mjs'
import { harm, things } from './rules.mjs'
import { bangs } from './bangs.mjs'
import { sketch } from './sketch.mjs'

// Couple appearance to the same marks as sheet-metal deformation, without
// adding any effect state to the shared physics, snapshots or save format.
function dents(host, model, options) {
  const body = deform(host, model, options)
  const { show, heal } = body
  let missing = ''
  body.show = (marks, stress, lost) => {
    const reshaped = show(marks, stress, lost)
    const key = lost.join(',')
    if (reshaped || key !== missing) {
      model.missing = !!lost.length
      model.kit?.faults?.inspect(marks, lost)
      missing = key
    }
    return reshaped
  }
  body.heal = () => {
    model.kit?.faults?.inspect(null)
    model.missing = false
    missing = ''
    heal()
  }
  return body
}

/** Lost parts fly off. All of it goes to `notes`, for sounds and chips. */
function shed(events, cars, field, fits, notes) {
  for (const e of events) {
    const form = e.kind === 'part' ? FLIERS.findIndex(f => f.name === e.part) : -1
    if (form >= 0) {
      const at = fits[e.rover] ? fits[e.rover][form] : undefined
      if (at !== null) field.shed(cars[e.rover], e.rover, form, [e.nx, e.ny, e.nz], e.speed, at)
    }
    if (notes.length < 40) notes.push(e)
  }
}

/** Let a race carry its yard: the same steps, the same snapshots. */
export function withYard(race, field, fits = []) {
  const { step, save, load } = race
  race.yard = field
  race.notes = []
  race.step = inputs => {
    const result = step(inputs)
    const { harm } = race
    if (harm) shed(harm.events(), race.cars, field, fits, race.notes)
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

// A second sound of the same thing.
const MORE = {
  lantern: 'glass',
  sign: 'metal',
  signLeft: 'metal',
  planter: 'soil',
  fruit: 'card',
  snowman: 'wood',
  tree: 'leaf',
}
const HEARD = { knock: 1, break: 1, burst: 1 }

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
  signLeft: [['metal', 7, 1.2]],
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

// Modes against the clock: the rover starts whole, old dents are only to look at.
const ALONE = ['test', 'trial', 'daily', 'duel', 'build']

/** Called once, after the hooks in pack.mjs exist. */
export function smash(host, pack) {
  const heard = new Set()
  const tell = e => {
    for (const fn of heard) fn(e)
  }
  // ---- the damage of the player's rover, kept until Repair ----
  // The garage saves it (pack.damaged). Without a garage it lasts until the page closes.
  let bare = null
  const kept = () => tidy(host.profile().kit.damage ?? bare)
  function keep(data) {
    bare = data
    if (pack.damaged) {
      bare = null
      pack.damaged(data)
    }
  }
  let bench = null // the rover in the garage
  let worn = null // what it shows
  let mending = -1e9
  const api = {
    /** Hear hits, blows and lost parts of the live race. Returns a function that stops it. */
    on: fn => (heard.add(fn), () => heard.delete(fn)),
    props: things,
    /** Saved damage as plain data, null = whole. With a number: rover i of the running race. */
    damage: i => (i === undefined ? kept() : (live?.race?.harm?.data(i) ?? null)),
    /** The rover in the garage gets this damage and keeps it. */
    wear(value) {
      const data = tidy(value)
      keep(data)
      bench?.wear(data)
    },
    /** All is whole again: dents flatten in the picture of the garage. */
    repair() {
      keep(null)
      mending = performance.now()
      bench?.heal()
    },
  }
  /** What rover i of the race has lost. */
  api.lost = i => view?.harm?.lost(i) ?? []
  // Query a single detached part without building an array per distant
  // driver, every frame. The lid can be opened by the physics separately.
  api.pennantLost = i => {
    const harm = view?.harm
    const slot = harm?.names?.(i)?.indexOf('pennant') ?? -1
    return slot >= 0 && harm.stress(i, slot) >= 1
  }
  pack.smash = api
  /** The garage built a rover. */
  pack.bench = (model, loadout, quality) => {
    bench = dents(host, model, { quality, hero: true, mounts: bodyOf(loadout) })
    const data = loadout.damage ?? bare
    // Built anew in the middle of a repair: the dents still flatten before the eye.
    const healing = !data && worn && performance.now() - mending < 600
    bench.wear(healing ? worn : data)
    if (healing) bench.heal()
    else worn = data
  }
  const reward = pack.reward
  pack.reward = (race, car, base) => {
    const out = reward(race, car, base)
    // Runs against the clock start with a whole rover and leave nothing behind.
    const { harm } = race.local?.actual ?? {}
    if (harm && !ALONE.includes(race.mode)) keep(harm.data(race.me))
    return out
  }
  let live = null // the yard of the running race
  let past = null // the yard of its replay
  let view = null // { stock, flecks, track }
  let fresh = true
  let own = 0

  // The rules of a race need the things and the damage. The replay gets the same.
  let grid = null // the loadouts of a race
  const bodyOf = loadout => pack.types?.mounts?.(loadout) ?? null
  pack.harm = (track, plan) =>
    (plan.harm ??= harm(track, grid ?? [host.profile().kit], ALONE.includes(plan.mode), plan.rule))

  const wrap = pack.wrap
  pack.wrap = (race, track, p, alive, skill, players, ...rest) => {
    grid = players ?? null
    const field = yard(track, things(track, p?.rule), { parts: FLIERS, rovers: race.cars.length })
    const fits = grid?.map(l => fitOf(bodyOf(l)))
    const all = withYard(wrap(race, track, p, alive, skill, players, ...rest), field, fits)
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
    view.blots.dispose()
    for (const r of view.rovers) r?.dispose()
  }
  const mount = pack.mount
  pack.mount = stage => {
    mount(stage)
    clear()
    const { track, scene, camera, quality } = stage
    // The race is made before its stage. An online race of the old kind has none of its own.
    const own = host.race()?.local?.actual?.yard
    if (!own || live?.field !== own)
      live = {
        field: yard(track, things(track, host.race()?.plan?.rule), {
          parts: FLIERS,
          rovers: stage.players?.length,
        }),
        track,
        alone: true,
      }
    view = {
      track,
      camera,
      stock: stock(host, scene, live.field, quality),
      flecks: flecks(host, scene, quality),
      blots: blots(host, scene, live.field),
      scene,
      tones: stage.players.map(p => parseInt(host.paint[p.loadout.skin]?.slice(1) ?? 'ffffff', 16)),
      rovers: (stage.models ?? []).map((model, i) =>
        model.batched && !model.solid
          ? null
          : dents(host, model.solid ?? model, {
              quality,
              hero: i === stage.me,
              ready: true,
              mounts: bodyOf(stage.players[i]?.loadout),
            }),
      ),
      seen: new Float64Array(stage.players.length).fill(-1),
      next: 0,
      hows: [],
      harm: null,
    }
    // Rovers of an online race bring their damage along.
    if (live.alone) live.fits = stage.players.map(p => fitOf(bodyOf(p.loadout)))
    if (live.alone)
      view.rovers.forEach((r, i) =>
        r?.wear(i === stage.me ? kept() : stage.players[i]?.loadout.damage),
      )
    fresh = true
    api.view = view
    // Distant drivers keep their simulation damage without eagerly cloning
    // the hull. Restore it by race index on promotion, even after a seek.
    api.attach = (i, model) => {
      view.rovers[i]?.dispose()
      view.rovers[i] = model
        ? dents(host, model, { quality, ready: true, mounts: bodyOf(stage.players[i]?.loadout) })
        : null
      view.seen[i] = -1
      if (model && view.harm) {
        const damage = view.harm
        view.rovers[i].show(damage.marks(i), k => damage.stress(i, k), damage.lost(i))
        view.seen[i] = damage.version
      }
    }
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    unmount()
    clear()
    view = api.view = null
    api.attach = null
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

  // ---- the small picture in the race display ----
  const hud = pack.hud
  pack.hud = (race, base) => {
    const all = hud(race, base)
    const harm = race.local?.actual?.harm
    const root = host.ui.querySelector('.hud .dial')
    if (!harm || !root) return all
    const drawing = sketch(root)
    return (...a) => {
      all(...a)
      drawing.update(harm, race.me)
    }
  }

  // ---- sound ----
  let bang = null
  const sound = pack.sound
  pack.sound = context => {
    sound(context)
    bang?.stop()
    const { settings } = host
    const to = pack.sound.impacts?.(context) ?? pack.sound.master?.(context) ?? context.destination
    bang = bangs(context, to, () => (settings().muted ? 0 : settings().effects))
  }
  // Other areas hang their own calls on the hook.
  Object.assign(pack.sound, sound)
  const ear = new host.T.V3()
  const place = { mass: 1, far: 0, side: 0, late: 0 }
  function ring(what, speed, mass, x, y, z, late = 0) {
    if (!bang) return
    const e = view.camera.matrixWorld.elements
    ear.set(x - e[12], y - e[13], z - e[14])
    place.far = ear.length()
    if (place.far > 40) return
    place.side = (ear.x * e[0] + ear.y * e[1] + ear.z * e[2]) / Math.max(1.5, place.far)
    place.mass = mass
    place.late = late
    bang.play(what, speed, place)
    // Motors and road step back for a moment, so that a hard hit is heard.
    if (speed > 3 && place.far < 5) pack.sound.room?.(0.7, 0.15)
  }
  const CRISP = { wood: 'snap', card: 'card' }
  /** A hit of the yard. */
  function hear(e) {
    const mass = e.mass ?? KINDS[e.kind]?.mass ?? 1
    if (e.type === 'break') {
      ring(CRISP[e.of] ?? e.of, e.speed, mass, e.x, e.y, e.z)
      // A lantern is a stand with glass, a sign has two posts.
      const more = MORE[e.kind]
      if (more) ring(more, e.speed * 0.8, 1, e.x, e.y, e.z, 0.03)
    } else if (e.type === 'brush') ring(e.of, e.speed * 0.4, mass, e.x, e.y, e.z)
    else ring(e.of, e.speed, mass, e.x, e.y, e.z)
  }
  /** A blow or a lost part of a rover: its sound, and chips of paint and metal. */
  function blowOn(e, cars) {
    const car = cars[e.rover]
    if (!car) return
    if (e.kind === 'part') {
      const what = e.part === 'lidar' || e.part === 'lid' ? 'metal' : 'plastic'
      ring(what, e.speed, 1.2, car.x, car.y, car.z, 0.02)
      return
    }
    const ground = e.with === 'road'
    if (ground && e.speed < 2.6) return
    ring('hull', e.speed * 1.3, 2.2, car.x, car.y, car.z)
    if (ground || e.speed < 1.6) return
    view.rovers[e.rover]?.model.kit?.faults?.hit(e)
    const c = Math.cos(car.yaw)
    const s = Math.sin(car.yaw)
    const x = car.x + c * e.x - s * e.z
    const z = car.z + s * e.x + c * e.z
    const kick = Math.min(1.3, e.speed / 5)
    const push = {
      vx: car.vx * 0.5 + (c * e.nx - s * e.nz) * kick,
      vz: car.vz * 0.5 + (s * e.nx + c * e.nz) * kick,
      vy: 0.5 + kick * 0.6,
      wild: kick,
      wide: 0.06,
      high: 0.05,
      ground: car.y,
    }
    view.flecks.burst('metal', 5 * kick, x, car.y + e.y, z, push)
    push.tone = view.tones[e.rover]
    view.flecks.burst('paint', 7 * kick, x, car.y + e.y, z, push)
  }

  const Q = new host.T.Quat()
  const one = new host.T.V3(1, 1, 1)
  const spot = new host.T.V3()
  const shift = new host.T.Matrix()
  const out = new Set()
  /** Dents, bent and lost parts of all rovers. `tick` is what the picture shows. */
  function wearRovers(field, harm, tick, quick) {
    const { rovers, seen, hows, scene } = view
    if (!harm) return
    if (view.harm !== harm) {
      view.harm = harm
      seen.fill(-1)
      for (let i = 0; i < rovers.length; i++) hows[i] = k => harm.stress(i, k)
    }
    // Do the driver's car first. A second collision at the front must not
    // starve someone at the back of a large field of their damage updates.
    const me = host.race()?.me ?? 0
    function refresh(i) {
      if (!rovers[i] || seen[i] === harm.version) return false
      seen[i] = harm.version
      const lost = harm.lost(i)
      return rovers[i].show(harm.marks(i), hows[i], lost)
    }
    if (rovers[me]) refresh(me)
    for (let k = 0; k < rovers.length; k++) {
      const i = view.next
      view.next = (i + 1) % rovers.length
      if (refresh(i) && !quick) break
    }
    // Parts that fly and lie about.
    out.clear()
    const b = field.bodies
    for (let k = 0; k < field.count; k++) {
      const o = k * field.SIZE
      const owner = b[o + 16]
      const state = b[o + 17]
      if (owner >= 0 || state === GONE) continue
      const id = -1 - owner
      const flier = FLIERS[id % 64]
      const rover = rovers[(id / 64) | 0]
      const mesh = rover?.release(flier.name, scene)
      if (!mesh) continue
      out.add(id)
      const late = state === AWAKE ? Math.max(-0.05, Math.min(0, (tick - field.clock) / 120)) : 0
      Q.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6])
      spot.set(b[o] + b[o + 7] * late, b[o + 1] + b[o + 8] * late, b[o + 2] + b[o + 9] * late)
      mesh.matrix.compose(spot, Q, one)
      // A mast has its foot at the origin, a part of the garage its middle. The others
      // are cut from the hull and keep its frame.
      if (flier.name === 'pennant') mesh.matrix.multiply(shift.makeTranslation(0, -0.26, 0))
      else if (!flier.take) {
        const at = rover.fit[id % 64]
        mesh.matrix.multiply(shift.makeTranslation(-at[0], -at[1], -at[2]))
      }
      mesh.matrixWorldNeedsUpdate = true
    }
    // After a jump back in the replay they sit on the rover again.
    for (let i = 0; i < rovers.length; i++) {
      if (!rovers[i]?.away.size) continue
      for (let form = 0; form < FLIERS.length; form++)
        if (rovers[i].away.has(FLIERS[form].name) && !out.has(i * 64 + form))
          rovers[i].recall(FLIERS[form].name)
    }
  }

  // A pennant that came off is dark, and so is its light on the road (area `flag`).
  const dark = new Set()
  pack.torn = car => dark.has(car)

  const effects = pack.effects
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    if (!view) return
    const race = host.race()
    const replay = !!race?.results
    const now = (replay && past) || live
    if (!now) return
    const { field } = now
    let harm = now.race?.harm
    let notes = now.race?.notes
    if (now.alone) {
      // An online race: the things follow the drawn rovers. Today's server knows
      // nothing of them. With the new one the race says what was hit.
      const net = race?.local?.hits?.()
      if (net) {
        harm = race.local.actual.harm
        notes = []
        shed(net.events, cars, field, now.fits, notes)
      }
      own += Math.min(0.1, dt)
      while (own >= EVERY / 120) {
        own -= EVERY / 120
        field.step(cars, field.clock + EVERY, net?.struck.splice(0))
      }
    }
    const car = cars[me]
    view.flecks.update(time)
    const list = field.drain()
    if (dt > 0 && !fresh)
      for (const e of list) {
        show(e, field, car)
        hear(e)
        if (!replay && HEARD[e.type])
          tell({
            kind: 'prop',
            prop: e.kind,
            what: e.type,
            rover: e.rover,
            speed: e.speed,
            x: e.x,
            y: e.y,
            z: e.z,
          })
      }
    if (notes?.length) {
      if (dt > 0 && !fresh)
        for (const e of notes) {
          blowOn(e, cars)
          if (!replay) tell(e)
        }
      notes.length = 0
    }
    const tick = now.alone ? field.clock + own * 120 : (pack.drawn ?? field.clock)
    wearRovers(field, harm, tick, fresh)
    dark.clear()
    for (let i = 0; i < view.rovers.length; i++)
      if (cars[i] && (view.rovers[i]?.lost('pennant') ?? api.pennantLost(i))) dark.add(cars[i])
    view.camera.updateMatrixWorld()
    view.stock.update(field, view.camera, car, tick, time, fresh)
    view.blots.update(field, fresh)
    fresh = false
  }
}
