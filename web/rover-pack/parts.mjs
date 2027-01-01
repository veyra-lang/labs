// The parts one can see on the rover: turbines, engines, kit, fire.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { clip, ease, geometry, kit3d, running } from './parts/kit.mjs'
import { COURIER } from './parts/mounts.mjs'
import { guardRise } from './parts/belt-shield.mjs'
import { air } from './air.mjs'
import { blaze } from './blaze.mjs'
import { faults } from './faults.mjs'
import { exhaust } from './exhaust.mjs'
import { TRAILS } from './driver.mjs'
import { veil } from './veil.mjs'

// The second colour of each livery, for the edges of wings and plates.
const ACCENT = [
  '#d9f000',
  '#f2ede0',
  '#f4f6fa',
  '#16181b',
  '#f5ae48',
  '#ff9a3d',
  '#0c4a3c',
  '#ff9921',
]

// Good places for the camera of the garage: yaw 0 is behind the rover.
const LOOK = {
  all: { yaw: 0.55, pitch: 0.3, distance: 1.9, y: 0.36 },
  turbine: { yaw: 0.45, pitch: 0.16, distance: 1.25, y: 0.36 },
  tank: { yaw: 0.6, pitch: 0.5, distance: 1.25, y: 0.5 },
  intake: { yaw: 2.35, pitch: 0.45, distance: 1.45, y: 0.46 },
  engine: { yaw: 0.75, pitch: 0.55, distance: 1.25, y: 0.55 },
  tire: { yaw: 1.2, pitch: 0.12, distance: 1.2, y: 0.2 },
  gears: { yaw: 1.3, pitch: 0.1, distance: 1.1, y: 0.18 },
  springs: { yaw: 0.35, pitch: 0.02, distance: 1.25, y: 0.2 },
  wheels: { yaw: 0.62, pitch: 0.06, distance: 1.7, y: 0.26 },
  wing: { yaw: 0.6, pitch: 0.3, distance: 1.5, y: 0.52 },
  kit: { yaw: 2.4, pitch: 0.22, distance: 1.7, y: 0.28 },
  frame: { yaw: 0.8, pitch: 0.5, distance: 1.5, y: 0.45 },
  nose: { yaw: 2.6, pitch: 0.1, distance: 1.35, y: 0.26 },
  shell: { yaw: 2.1, pitch: 0.28, distance: 1.8, y: 0.36 },
  lights: { yaw: 2.75, pitch: 0.16, distance: 1.5, y: 0.42 },
  lidar: { yaw: 2.3, pitch: 0.2, distance: 1.35, y: 0.62 },
}
const LINES = [
  'stage',
  'turbine',
  'tank',
  'intake',
  'gears',
  'springs',
  'wing',
  'kit',
  'frame',
  'wheels',
  'nose',
  'shell',
  'lights',
  'lidar',
]
const TIRES = ['road', 'mud', 'studs', 'tracks']

/** What a rover wears. A loadout of the old game has no build: then it is bare. */
export function buildOf(loadout = {}) {
  const b = loadout.build ?? {}
  const out = { tire: b.tire ?? TIRES[loadout.tires] ?? 'road', engine: b.engine ?? 'electric' }
  for (const key of LINES) out[key] = b[key] | 0
  return out
}

export function parts(host, pack) {
  const { T } = host
  const { Data } = host.parts3d
  veil(host, pack)
  let kits = []
  let frame = 0
  const byRoot = new WeakMap()
  const skies = new Map() // scene -> its particles
  const ears = new Set()
  const say = event => {
    for (const ear of ears) ear(event)
  }

  /** The four numbers that the material of a rover reads. */
  pack.rig = () => ({
    rig: { value: new T.V4(0, 0, 0, 0) },
    distress: { value: new T.V4(0, 0, 0, 0) },
    glow: { value: new T.V4(0, 0, 0, 0) },
    flare: { value: new T.V4(1, 0.5, 0.15, 0) },
    nest: { value: new T.V4(0.34, 0.5, 0.1, 0) },
    crust: { value: new T.V4(0, 0, 9, 0) },
    snout: { value: new T.V4(0, -9, 0, 0) },
  })
  pack.belted = loadout => buildOf(loadout).tire === 'tracks'
  const places = loadout => pack.types?.mounts?.(loadout) ?? COURIER
  const accentOf = loadout => ACCENT[loadout.skin % 8] ?? ACCENT[0]
  let fineness = 1 // how detailed the wheels of the last rover are
  pack.tire = (detail, loadout) => {
    fineness = detail
    // A kind has a rim of its own until it gets better wheels.
    const rim = buildOf(loadout).wheels ? null : (pack.types?.rim?.(detail, loadout) ?? null)
    return geometry(
      T,
      running('wheel', detail, buildOf(loadout), places(loadout), accentOf(loadout), rim),
    )
  }
  pack.leg = (detail, loadout) => {
    const build = buildOf(loadout)
    const m = places(loadout)
    const usual = m.ownLegs || !build.springs ? pack.types?.leg?.(detail, loadout) : null
    if (usual) return usual
    const g = geometry(T, running('leg', detail, build, m))
    g.userData.hold = m.leg.y
    return g
  }
  // The game presses a leg together when its wheel rises.
  pack.hold = (m, legs, travel, z) => {
    const y = legs.geometry.userData.hold ?? 0.238
    m.elements[5] = Math.max(0.32, 1 - travel / 0.133)
    m.setPosition(0, y, z)
  }
  // The colour of the flame: what the player tries on, or what they wear.
  const trailOf = () =>
    (pack.trail?.() ?? TRAILS.find(x => x.id === pack.profile?.looks?.trail))?.colors ?? null

  // Revs and load of a rover: from the race, or guessed from its speed.
  const own = { revs: 0, load: 0, overrun: 0 }
  const TOPS = [0.3, 0.52, 0.76, 1.04]
  function tach(index, car) {
    const t = pack.sound?.tach?.(index)
    if (t?.on) return t
    const now = host.race()
    const m = (now?.race ?? now)?.motor?.(index)
    own.overrun = 0
    if (m) {
      own.revs = m.revs
      own.load = m.throttle ?? 0
      return own
    }
    const v = Math.abs(car.speed || 0) / 9
    const gear = Math.max(
      0,
      TOPS.findIndex(top => v <= top),
    )
    own.load = clip(Math.abs(car.drive ?? car.throttle ?? 0))
    own.revs = Math.max(0.14 + 0.2 * own.load * (v < 0.03 ? 1 : 0), clip(v / TOPS[gear]))
    return own
  }

  const top = o => {
    while (o.parent) o = o.parent
    return o
  }
  function skyOf(root, quality) {
    const scene = top(root)
    return scene === root ? null : skyIn(scene, quality)
  }
  function skyIn(scene, quality) {
    let made = skies.get(scene)
    if (!made) {
      made = air(T, Data, scene, { room: pack.perf?.full ? 340 : quality ? 260 : 130 })
      made.time = null
      // The road itself shows the light of the flames.
      if (pack.light?.flame) made.road = pack.light.flame
      skies.set(scene, made)
      pack.perf?.warm?.(made.mesh)
    }
    return made
  }

  /** The game built a rover: put the kit on it. */
  pack.fit = ({ root, lid, wheels, loadout, hero, quality, material, belts }) => {
    const detail = fineness
    // The body leans and shakes on its own; wheels and shadow stay on the road.
    const body = new T.Group()
    body.name = 'Body'
    const stay = new Set([wheels.wheels, wheels.struts])
    for (const child of [...root.children])
      if (!stay.has(child) && !/Contact|Packed|Frozen|linked|rollers/.test(child.name))
        body.add(child)
    root.add(body)
    const mounts = places(loadout)
    const levels = hero ? [quality + 1] : quality ? [1, 0] : [0]
    const kit = kit3d(T, {
      build: buildOf(loadout),
      body,
      lid,
      material,
      mounts,
      levels,
      accent: accentOf(loadout),
      shadows: hero || quality > 0,
      Depth: quality > 0 ? host.yard3d?.Depth : null,
    })
    const state = { spin: 0, heat: 0, burn: 0, turns: 0, fans: 0, squat: 0, rate: 0 }
    Object.assign(kit, { root, body, lid, hero, material, mounts, state })
    kit.seat = 0
    const tell = (kind, power) => say({ kind, power, rover: kit.seat })
    const pipes = exhaust(T, kit, { say: tell, tach })
    const fire = blaze(T, Data, kit, {
      steps: hero && pack.perf?.full ? 24 : quality > 1 ? 18 : quality ? 14 : 9,
      say: tell,
    })
    body.add(fire.mesh)
    kit.fire = fire
    const damage = (kit.faults = faults(T, kit))
    let shields = null
    const holes = () => {
      root.userData.play = kit.play
      fire.nozzles()
      pipes.pipes()
      const at = kit.at()
      shields = kit.build.kit >= 2 && (at.track || kit.build.tire === 'tracks') ? at : null
      // The shadow or first posed frame can run before the colour shader
      // creates its uniforms. Both passes must receive the same object.
      if (shields) material.userData.rig ??= pack.rig()
      const u = material.userData.rig
      if (!u) return
      // The skin of the body: its material, where its bare edges begin, and its nose.
      u.crust.value.set(kit.build.shell, at.arch.y + 0.012, at.lid.w * 0.78, at.hull.z0)
      u.snout.value.set(kit.build.nose, at.id === 'courier' ? -0.15 : at.hull.z0 + 0.07, 0, 0)
      const n = kit.nozzles
      u.nest.value.set(
        n.reduce((a, q) => a + q.y, 0) / (n.length || 1),
        n.length ? Math.max(...n.map(q => q.z)) + 0.1 : 0.5,
        Math.max(...n.map(q => q.x), 0.02),
        0,
      )
    }
    const { wear, hide, dispose } = kit
    // Other tires, hubs or springs: the wheels get new shapes, the belts come and go.
    let rolling = buildOf(loadout)
    let up = mounts.up ?? 0 // how high the body has to stand
    let high = up
    let track = null
    const guide = root.userData.track?.afterBody?.()
    const change = (mesh, g) => {
      if (!g) return
      mesh.geometry.dispose()
      mesh.geometry = g
    }
    function shoe(next) {
      const old = rolling
      rolling = next
      const as = { ...loadout, build: next }
      up = root.userData.stand?.(as)?.up ?? 0
      if (next.tire !== old.tire || next.gears !== old.gears)
        change(wheels.wheels, pack.tire(detail, as))
      const size = next.wheels !== old.wheels
      if (size && next.tire === old.tire && next.gears === old.gears)
        change(wheels.wheels, pack.tire(detail, as))
      if (size || next.springs !== old.springs || next.gears !== old.gears)
        change(wheels.struts, pack.leg(detail, as) ?? host.parts3d.leg?.(detail, as))
      if (next.tire === old.tire) return
      root.userData.pads?.(as)
      const on = next.tire === 'tracks'
      let found = false
      for (const child of root.children)
        if (/linked|rollers/.test(child.name)) {
          child.visible = on
          found = true
        }
      if (on && !found) track = belts?.() ?? null
    }
    kit.wear = (build, how) => {
      const next = buildOf({ build })
      wear(next, how, places({ ...loadout, build: next }))
      shoe(next)
      holes()
      damage.refit()
    }
    // Lower kinds of rovers want a lower camera; near the road nothing changes.
    kit.look = line => {
      const at = LOOK[line] ?? LOOK.all
      return { ...at, y: at.y > 0.3 ? (at.y * mounts.lid.y) / 0.609 : at.y }
    }
    kit.hide = (name, on = true) => {
      hide(name, on)
      holes()
    }
    kit.trail = undefined
    let last = null
    let home = null
    // What fire and exhaust have to know about this frame. One object for ever.
    const now = {
      air: null,
      near: true,
      index: 0,
      rev: null,
      wake: 0,
      much: 1, // how many particles this machine can carry, 0.5..1
      left: 1, // how much of the rover one sees, 0..1
      wind: null,
      eye: null,
      level: 0,
      burst: null,
    }
    let rev = null
    let test = false
    // Rivals dissolve when they stand between the camera and your rover.
    const cover = hero ? null : pack.veil.over(root, material, mounts)
    kit.prepare = cover?.prepare
    kit.distantPaint = cover?.distant
    kit.rev = v => (rev = v || null)
    kit.burn = on => (test = on)
    Object.defineProperty(kit, 'live', {
      get: () =>
        kit.flying ||
        rev !== null ||
        test ||
        state.spin > 0.02 ||
        fire.state.off < 2 ||
        pipes.state.revs > 0.16,
    })
    kit.update = (car, time) => {
      const s = state
      const dt = last === null || time < last ? 0 : Math.min(0.1, time - last)
      last = time
      kit.fly(dt)
      track?.update(car)
      const on = (test || car.boost > 0) && kit.nozzles.length ? 1 : 0
      // Blades: idle while driving, spool up with the turbo, coast down slowly.
      const idle = kit.nozzles.length ? 0.1 + 0.16 * clip(Math.abs(car.speed || 0) / 8) : 0
      const want = Math.max(on, rev ?? 0, idle)
      s.spin += (want - s.spin) * ease(dt, want > s.spin ? 9 : 1.1)
      s.turns = (s.turns + dt * s.spin * 95) % 6283.1853
      s.fans =
        (s.fans + dt * (14 + 30 * Math.max(rev ?? 0, clip(Math.abs(car.drive || 0))))) % 6283.1853
      s.heat += (on - s.heat) * ease(dt, on ? 3.2 : 0.55)
      s.burn = on
      // The kick of the turbo: down on the rear wheels, then slowly level again.
      const steps = Math.ceil(dt / 0.008)
      for (let k = 0; k < steps; k++) {
        const h = dt / steps
        s.rate += ((on - s.squat) * (on ? 420 : 90) - s.rate * (on ? 26 : 19)) * h
        s.squat += s.rate * h
      }
      const sky = skyOf(root, quality)
      if (sky && sky !== home) {
        // Which rover of its scene this is: the same number as in the race.
        home = sky
        const scene = top(root)
        // On a mass start detailed models can move in and out of the
        // scene. Their race index stays fixed for the sound and lamp rigs.
        kit.seat = kit.driver ?? kits.filter(k => top(k.root) === scene).indexOf(kit)
      }
      kit.seen = ++frame
      const wind = pack.weather?.now?.wind
      if (sky && sky.time !== time) {
        const gone = sky.time === null ? 0 : time - sky.time
        if (Math.abs(gone) > 1.5) sky.clear()
        sky.step(gone < 0 ? 0 : Math.min(0.1, gone), wind)
        sky.time = time
      }
      const camera = host.stage()?.camera
      const far = camera ? camera.position.distanceTo(root.position) : 0
      if (!hero) kit.level(far > (kit.away ? 8.5 : 9.5) ? 1 : 0)
      const trail = hero ? trailOf() : null
      if (trail !== kit.trail) fire.colour((kit.trail = trail))
      now.air = dt && root.visible && !pack.perf?.hidden && far < 23 ? sky : null
      if (now.air) now.air.focus = hero
      now.near = far < 12
      now.index = kit.seat
      const left = cover && sky ? cover.step(kit.seat, dt) : 1
      now.left = left
      now.much = (pack.perf?.level ?? 1) * left * (hero || far < 5 ? 1 : far < 10 ? 0.7 : 0.3)
      now.rev = rev
      now.wake = clip(Math.abs(car.speed || 0) / 9)
      now.wind = wind
      now.eye = camera?.position
      now.level = kit.build.turbine
      pipes.step(dt, time, car, now)
      const lean = 0.034 * s.squat
      body.rotation.x = lean
      body.rotation.z = pipes.state.roll
      // In the garage the body rises to its new height.
      high = hero ? high + (up - high) * ease(dt, 7) : up
      if (!dt || Math.abs(up - high) < 0.0004) high = up
      body.position.y = high - 0.12 * lean
      guide?.(car, high, lean, pipes.state.roll)
      // The game puts a lid that flew off into the frame of the wheels.
      if (car.lid === 2 && car.cargo) lid.position.y -= high
      const hurt = damage.active
      if (on || fire.state.on || fire.state.off < 2 || kit.pipes.length || hurt) {
        body.updateWorldMatrix(true, false)
        lid.updateWorldMatrix(false, false)
      }
      now.reduced = hurt && host.settings?.().reduced
      now.burst = hurt ? damage.step(time, car, pipes.state, now, on || fire.state.off < 1) : null
      const flare =
        kit.nozzles.length || fire.state.on || fire.state.off < 2
          ? fire.step(dt, time, car, on, now)
          : 0
      const u = material.userData.rig
      if (!u) return
      const e = pipes.state
      if (shields) {
        const n = u.snout.value
        n.z = guardRise(shields, car.wheels, 0, high, lean, e.roll)
        n.w = guardRise(shields, car.wheels, 1, high, lean, e.roll)
      }
      u.rig.value.set(s.turns, s.fans, e.crank, e.shake)
      u.glow.value.set(s.heat, e.coil, e.pipe, time % 600)
      const c = fire.colours.light
      u.flare.value.set(c[0], c[1], c[2], flare)
    }
    kit.dispose = () => {
      cover?.dispose()
      dispose()
      fire.dispose()
      kits = kits.filter(k => k !== kit)
      for (const [scene, sky] of skies)
        if (!kits.some(k => scene === top(k.root))) {
          sky.dispose()
          skies.delete(scene)
        }
    }
    byRoot.set(root, kit)
    kits.push(kit)
    holes()
    return kit
  }

  pack.parts = {
    /** Before the first picture of a circuit: smoke and sparks belong to it, so their shader is built there. */
    ready(scene, quality) {
      for (const kit of kits) if (top(kit.root) === scene) kit.prepare?.()
      skyIn(scene, quality)
    },
    get kits() {
      return kits
    },
    of: root => byRoot.get(root),
    on(ear) {
      ears.add(ear)
      return () => ears.delete(ear)
    },
    turbine(i) {
      let kit = null
      for (const k of kits) if (k.seat === i && k.seen > (kit?.seen ?? 0)) kit = k
      if (!kit && pack.perf?.crowd) return null
      const s = kit?.state
      return { spin: s?.spin ?? 0, heat: s?.heat ?? 0, burn: s?.burn ?? 0 }
    },
    say,
  }
}
