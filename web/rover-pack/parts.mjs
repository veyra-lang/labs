// The parts one can see on the rover: turbines, engines, kit, fire.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { clip, ease, kit3d } from './parts/kit.mjs'
import { COURIER } from './parts/mounts.mjs'
import { air } from './air.mjs'
import { blaze } from './blaze.mjs'
import { TRAILS } from './driver.mjs'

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

const LINES = ['stage', 'turbine', 'tank', 'intake', 'gears', 'springs', 'wing', 'kit', 'frame']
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
  let kits = []
  const byRoot = new WeakMap()
  const skies = new Map() // scene -> its particles
  const ears = new Set()
  const say = event => {
    for (const ear of ears) ear(event)
  }

  /** The four numbers that the material of a rover reads. */
  pack.rig = () => ({
    rig: { value: new T.V4(0, 0, 0, 0) },
    glow: { value: new T.V4(0, 0, 0, 0) },
    flare: { value: new T.V4(1, 0.5, 0.15, 0) },
    nest: { value: new T.V4(0.34, 0.5, 0.1, 0.4) },
  })
  pack.belted = loadout => buildOf(loadout).tire === 'tracks'
  pack.tire = () => null
  pack.leg = () => null
  pack.hold = (m, _legs, travel, z) => {
    m.elements[5] = Math.max(0.32, 1 - travel / 0.133)
    m.setPosition(0, 0.238, z)
  }
  const places = loadout => pack.types?.mounts?.(loadout) ?? COURIER
  // The colour of the flame: what the player tries on, or what they wear.
  const trailOf = () =>
    (pack.trail?.() ?? TRAILS.find(x => x.id === pack.profile?.looks?.trail))?.colors ?? null

  const top = o => {
    while (o.parent) o = o.parent
    return o
  }
  function skyOf(root, quality) {
    const scene = top(root)
    if (scene === root) return null
    let made = skies.get(scene)
    if (!made) {
      made = air(T, Data, scene, { room: quality ? 260 : 130 })
      made.time = null
      skies.set(scene, made)
    }
    return made
  }

  /** The game built a rover: put the kit on it. */
  pack.fit = ({ root, lid, wheels, loadout, hero, quality, material }) => {
    // The body leans and shakes on its own; wheels and shadow stay on the road.
    const body = new T.Group()
    body.name = 'Body'
    const stay = new Set([wheels.wheels, wheels.struts])
    for (const child of [...root.children])
      if (!stay.has(child) && !/Contact|Packed|Frozen|linked|rollers/.test(child.name))
        body.add(child)
    root.add(body)
    const mounts = places(loadout)
    const levels = hero ? [Math.max(1, quality + 1)] : [1, 0]
    const kit = kit3d(T, {
      build: buildOf(loadout),
      body,
      lid,
      material,
      mounts,
      levels,
      accent: ACCENT[loadout.skin % 8] ?? ACCENT[0],
      shadows: hero || quality > 0,
    })
    const state = { spin: 0, heat: 0, burn: 0, turns: 0, fans: 0, crank: 0, squat: 0, rate: 0 }
    Object.assign(kit, { root, body, lid, hero, material, mounts, state })
    const fire = blaze(T, Data, kit, {
      steps: quality > 1 ? 18 : quality ? 14 : 9,
      say: (kind, power) => say({ kind, power, rover: kits.indexOf(kit) }),
    })
    body.add(fire.mesh)
    kit.fire = fire
    const holes = () => {
      fire.nozzles()
      const u = material.userData.rig
      if (!u) return
      const n = kit.nozzles
      u.nest.value.set(
        n.reduce((a, q) => a + q.y, 0) / (n.length || 1),
        n.length ? Math.max(...n.map(q => q.z)) + 0.1 : 0.5,
        Math.max(...n.map(q => q.x), 0.02),
        0.4,
      )
    }
    const { wear, hide, dispose } = kit
    kit.wear = (build, how) => {
      wear(buildOf({ build }), how)
      holes()
    }
    kit.hide = (name, on = true) => {
      hide(name, on)
      holes()
    }
    kit.trail = undefined
    let last = null
    let rev = 0
    let test = false
    kit.rev = v => (rev = v)
    kit.burn = on => (test = on)
    Object.defineProperty(kit, 'live', {
      get: () => kit.flying || rev > 0 || test || state.spin > 0.02 || fire.state.off < 2,
    })
    kit.update = (car, time) => {
      const s = state
      const dt = last === null || time < last ? 0 : Math.min(0.1, time - last)
      last = time
      kit.fly(dt)
      const on = (test || car.boost > 0) && kit.nozzles.length ? 1 : 0
      // Blades: idle while driving, spool up with the turbo, coast down slowly.
      const idle = kit.nozzles.length ? 0.1 + 0.16 * clip(Math.abs(car.speed || 0) / 8) : 0
      const want = Math.max(on, rev, idle)
      s.spin += (want - s.spin) * ease(dt, want > s.spin ? 9 : 1.1)
      s.turns = (s.turns + dt * s.spin * 95) % 6283.1853
      s.fans = (s.fans + dt * (14 + 30 * Math.max(rev, clip(Math.abs(car.drive || 0))))) % 6283.1853
      s.heat += (on - s.heat) * ease(dt, on ? 3.2 : 0.55)
      s.burn = on
      // The kick of the turbo: down on the rear wheels, then slowly level again.
      const steps = Math.ceil(dt / 0.008)
      for (let k = 0; k < steps; k++) {
        const h = dt / steps
        s.rate += ((on - s.squat) * (on ? 420 : 90) - s.rate * (on ? 26 : 19)) * h
        s.squat += s.rate * h
      }
      const lean = 0.034 * s.squat
      body.rotation.x = lean
      body.position.y = -0.12 * lean

      const index = kits.indexOf(kit)
      const sky = skyOf(root, quality)
      const wind = pack.weather?.now?.wind
      if (sky && sky.time !== time) {
        const gone = sky.time === null ? 0 : time - sky.time
        if (Math.abs(gone) > 1.5) sky.clear()
        sky.step(gone < 0 ? 0 : Math.min(0.1, gone), wind)
        sky.time = time
      }
      const camera = host.stage()?.camera
      const far = camera ? camera.position.distanceTo(root.position) : 0
      if (!hero) kit.level(far > 9 ? 1 : 0)
      const trail = hero ? trailOf() : null
      if (trail !== kit.trail) fire.colour((kit.trail = trail))
      if (on || fire.state.on || fire.state.off < 2) body.updateWorldMatrix(true, false)
      const flare = fire.step(dt, time, car, on, {
        air: dt && root.visible ? sky : null,
        near: far < 14,
        wind,
        eye: camera?.position,
        level: kit.build.turbine,
        index,
      })
      const u = material.userData.rig
      if (!u) return
      u.rig.value.set(s.turns, s.fans, s.crank, 0)
      u.glow.value.set(s.heat, 0, 0, time % 600)
      const c = fire.colours
      u.flare.value.set(...c.body.map((v, k) => v + c.root[k] * 0.2), flare)
    }
    kit.dispose = () => {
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
    get kits() {
      return kits
    },
    of: root => byRoot.get(root),
    on(ear) {
      ears.add(ear)
      return () => ears.delete(ear)
    },
    turbine(i) {
      const s = kits[i]?.state
      return { spin: s?.spin ?? 0, heat: s?.heat ?? 0, burn: s?.burn ?? 0 }
    },
    say,
  }
}
