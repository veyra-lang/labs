// The parts one can see on the rover: turbines, engines, kit, fire.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { clip, ease, kit3d } from './parts/kit.mjs'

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
  let kits = []
  const byRoot = new WeakMap()
  const ears = new Set()
  const say = event => {
    for (const ear of ears) ear(event)
  }

  /** The four numbers that the material of a rover reads. */
  pack.rig = () => ({
    rig: { value: new T.V4() },
    glow: { value: new T.V4() },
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
    const levels = hero ? [Math.max(1, quality + 1)] : [1, 0]
    const kit = kit3d(T, {
      build: buildOf(loadout),
      body,
      lid,
      material,
      levels,
      shadows: hero || quality > 0,
    })
    Object.assign(kit, {
      root,
      body,
      hero,
      material,
      state: { spin: 0, heat: 0, burn: 0, turns: 0, fans: 0, crank: 0, squat: 0, rate: 0 },
      flare: 0,
      flareColor: null,
    })
    const wear = kit.wear
    kit.wear = (build, how) => wear(buildOf({ build }), how)
    let last = null
    let rev = 0
    let test = false
    kit.rev = v => (rev = v)
    kit.burn = on => (test = on)
    Object.defineProperty(kit, 'live', {
      get: () => kit.flying || rev > 0 || test || kit.state.spin > 0.02,
    })
    kit.update = (car, time) => {
      const s = kit.state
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
      const kick = on ? 1 : 0
      if (dt) {
        const steps = Math.ceil(dt / 0.008)
        for (let k = 0; k < steps; k++) {
          const h = dt / steps
          s.rate += ((kick - s.squat) * (on ? 420 : 90) - s.rate * (on ? 26 : 19)) * h
          s.squat += s.rate * h
        }
      }
      const lean = 0.034 * s.squat
      body.rotation.x = lean
      body.position.y = -0.12 * lean
      const u = material.userData.rig
      if (!u) return
      u.rig.value.set(s.turns, s.fans, s.crank, 0)
      u.glow.value.set(s.heat, 0, 0, time)
      const c = kit.flareColor
      if (c) u.flare.value.set(c[0], c[1], c[2], kit.flare)
      else u.flare.value.w = 0
    }
    const dispose = kit.dispose
    kit.dispose = () => {
      dispose()
      kits = kits.filter(k => k !== kit)
    }
    byRoot.set(root, kit)
    kits.push(kit)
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
