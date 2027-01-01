// Visual damage only. The authoritative race already records the point,
// direction, kind and energy of each impact. Read those same marks for a
// live, remote, repaired or replayed rover. Never touch driving or scoring.
import { KIND } from './air.mjs'
import { places } from './parts/mounts.mjs'
import { plan } from './parts/plan.mjs'

const clip = x => Math.min(1, Math.max(0, x))
export const SMOKE_AT = 0.18
export const ARC_AT = 0.48
export const VENT_AT = 0.22
const SOOT = [0.018, 0.016, 0.014]
const OIL = [0.1, 0.118, 0.14]
const STEAM = [0.73, 0.78, 0.8]
const ARC = [0.17, 0.67, 1.5]
const METAL = [1, 0.39, 0.047]
const EMBER = [1.5, 0.25, 0.035]

// A cosmetic scrape cannot start a fire. Repeated serious dents accumulate,
// with less and less left to damage. A nose hit rarely reaches the turbines.
export function strain({ state, at, size, many }, lost = []) {
  let engine = 0,
    left = 0,
    right = 0,
    side = 1,
    hardest = 0
  for (let i = 0; i < many; i++) {
    const p = at + i * size
    if (state[p + 7]) continue
    const strength = clip((state[p + 6] - 22) / 58)
    if (!strength) continue
    const x = state[p],
      y = state[p + 1],
      z = state[p + 2]
    const rear = Math.max(clip((z - 0.03) / 0.34), clip(-state[p + 5]))
    const roof = Math.max(clip((y - 0.28) / 0.33), clip(-state[p + 4]))
    const motor = strength * Math.max(0.8 * rear, 0.5 + 0.5 * roof)
    if (motor > hardest) {
      side = x < 0 ? -1 : 1
      hardest = motor
    }
    engine += (1 - engine) * motor
    const back = rear * strength
    left += (1 - left) * back * clip(1 - x * 5)
    right += (1 - right) * back * clip(1 + x * 5)
  }
  if (lost.includes('bumper')) {
    left = Math.max(0.3, left)
    right = Math.max(0.3, right)
  }
  if (lost.some(name => name.startsWith('engine-'))) engine = Math.max(engine, 0.67)
  return engine > 0.065 || left > 0.12 || right > 0.12 ? { engine, left, right, side } : null
}

// A tear in the casing spits under pressure. Its position and cadence come
// from the damaged side and simulation time, independent of frame rate.
export function vent(time, seat, damage, load, heated) {
  const level = Math.max(damage.left, damage.right)
  if (level < VENT_AT || (!heated && load < 0.21)) return 0
  const period = 2.38 - level
  const phase = time / period + seat * 0.317
  const elapsed = (phase - Math.floor(phase)) * period
  const t = elapsed / (0.086 + 0.14 * level)
  if (t >= 1) return 0
  return clip((level - 0.16) * 1.4) * (0.77 + 0.23 * load) * Math.min(1, t * 5, (1 - t) * 2.2)
}

// A reproducible number in [0, 1). No access to the simulation's random stream.
function variation(i) {
  let x = Math.imul(i ^ 0x291aebcf, 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

export function faults(T, kit) {
  let motor = null
  let damage = null
  let contact = null
  let last = -1,
    lastVent = -1,
    slide = -1
  const point = new T.V3()
  const ray = new T.V3()
  const burst = { nozzle: null, power: 0 }
  function locate() {
    const p = places(kit.at())
    const layout = plan(kit.build, p)
    const seat = p.onLid(layout.engine)
    // The engine is bolted to the frame through a cut-out in the lid.
    motor = {
      x: 0.084 * p.roof,
      y: seat.y + Math.max(0.021, layout.top + 0.015),
      z: seat.z + 0.042 * p.roof,
    }
  }
  function sparks(air, car, origin, dx, dy, dz, count, power, colour, seed) {
    point.set(origin.x, origin.y, origin.z).applyMatrix4(kit.body.matrixWorld)
    for (let k = 0; k < count; k++) {
      const n = seed + k * 17
      const r = variation(n),
        jitter = variation(n + 1)
      ray
        .set(dx + (r - 0.5) * 1.7, dy + jitter * 0.94, dz + (variation(n + 2) - 0.5) * 1.7)
        .transformDirection(kit.body.matrixWorld)
      const v = (1.05 + variation(n + 3) * 3.5) * power
      air.add(
        [point.x, point.y, point.z],
        [
          ray.x * v + (car.vx || 0) * 0.54,
          ray.y * v + (car.vy || 0) * 0.6,
          ray.z * v + (car.vz || 0) * 0.54,
        ],
        {
          kind: KIND.spark,
          life: 0.16 + 0.24 * r,
          from: 0.004 + 0.0045 * jitter,
          colour,
          alpha: 0.8,
          ground: car.y || 0,
          drag: 1.9,
          seed: r,
        },
      )
    }
  }
  function outlet() {
    let best = 0,
      pick = null
    for (const n of kit.nozzles) {
      if (kit.gone(n.part)) continue
      const strength =
        n.x < -0.01 ? damage.left : n.x > 0.01 ? damage.right : Math.max(damage.left, damage.right)
      if (strength > best) {
        best = strength
        pick = n
      }
    }
    return best >= VENT_AT ? pick : null
  }
  return {
    get damage() {
      return damage
    },
    /** One irregular pressure burst, shared with its short sound. */
    get jet() {
      return kit.root?.visible === false ? 0 : burst.power
    },
    get active() {
      return !!(damage || contact)
    },
    inspect(marks, lost) {
      burst.power = 0
      damage = marks ? strain(marks, lost) : null
      const burn = kit.build.engine !== 'electric'
      kit.material.userData.rig?.distress?.value.set(
        damage?.engine ?? 0,
        damage?.left ?? 0,
        damage?.right ?? 0,
        burn ? (damage?.side ?? 0) : 0,
      )
      if (!damage) {
        motor = contact = null
        last = lastVent = slide = -1
      } else if (!motor) locate()
    },
    // Changing builds while the rover is worn can move its engine.
    refit() {
      if (damage) locate()
    },
    hit(e) {
      if (e.speed >= 2.6) contact = e
    },
    step(time, car, engine, now, hot) {
      burst.power = 0
      const { air, near, index, much, left, reduced } = now
      const e = contact
      contact = null
      if (!air || !near || left < 0.4 || much < 0.12) return null
      const seed = index * 65537 + Math.round(time * 120)
      if (e && !reduced) {
        const power = clip(e.speed / 7)
        sparks(
          air,
          car,
          e,
          -e.nx,
          0.25 - e.ny,
          -e.nz,
          Math.ceil((3 + power * 10) * much),
          0.63 + 0.68 * power,
          METAL,
          seed,
        )
      }
      if (!damage) return null
      const strength = damage.engine
      const load = clip(0.74 * engine.load + 0.32 * engine.revs)
      const pilot = kit.hero
      const density = (pilot ? 1 : 0.55) * much * (reduced ? 0.38 : 1)
      const electric = kit.build.engine === 'electric'
      const sample = Math.floor((time + index * 0.193) * (electric ? 4 : pilot ? 21 : 8))
      if (sample !== last) {
        last = sample
        const n = sample + index * 1307
        const r = variation(n),
          a = variation(n + 1)
        const sign = damage.side
        if (electric) {
          // An electric powertrain arcs briefly at a hard-hit connector.
          // No combustion smoke, even with a fully upgraded battery.
          if (!reduced && strength > ARC_AT && r < density * 0.32 * (strength + 0.22 * load))
            sparks(
              air,
              car,
              { x: motor.x * sign, y: motor.y, z: motor.z },
              sign,
              0.28,
              0.45,
              2,
              0.45,
              ARC,
              n,
            )
        } else if (strength > SMOKE_AT && r < density * (0.28 + 0.68 * strength + 0.48 * load)) {
          const diesel = kit.build.engine === 'diesel'
          const steam = a < 0.54 - 0.32 * strength
          const size = 0.18 + 0.31 * strength
          point.set(motor.x * sign, motor.y, motor.z).applyMatrix4(kit.body.matrixWorld)
          ray
            .set(sign * (0.12 + 0.28 * r), 0.55 + 0.42 * a, 0.36 + 0.29 * load)
            .transformDirection(kit.body.matrixWorld)
          air.add(
            [point.x, point.y, point.z],
            [
              ray.x + (car.vx || 0) * 0.66,
              ray.y + (car.vy || 0) * 0.68,
              ray.z + (car.vz || 0) * 0.66,
            ],
            {
              kind: KIND.smoke,
              life: 0.55 + 0.37 * strength + 0.2 * r,
              from: 0.069 + 0.039 * r,
              to: size * (1 + 0.35 * a),
              colour: steam ? STEAM : diesel ? SOOT : OIL,
              alpha: (0.22 + 0.46 * strength + 0.14 * load) * left,
              drag: 2.45,
              rise: steam ? 0.62 : 0.32,
              ground: car.y || 0,
              seed: a,
            },
          )
        }
      }
      if (reduced) return null
      // A collapsed sill grazes hard ground while the loaded wheel slides.
      const tire = car.wheels?.[damage.side > 0 ? 1 : 0]
      if (
        tire &&
        strength > 0.55 &&
        tire.load > 0.55 &&
        Math.abs(tire.slip) > 0.68 &&
        !(tire.surface >= 3 && tire.surface <= 6) &&
        Math.abs(car.speed) > 3 &&
        sample !== slide
      ) {
        slide = sample
        const p = kit.at()
        sparks(
          air,
          car,
          { x: damage.side * p.hull.w, y: 0.036, z: p.axles.at(-1) },
          damage.side * 0.45,
          0.3,
          1,
          Math.ceil(much * 3),
          0.59,
          METAL,
          seed + 13,
        )
      }
      if (!kit.nozzles.length) return null
      const power = vent(time, index, damage, load, hot)
      if (!power) return null
      const nozzle = outlet()
      if (!nozzle) return null
      const beat = Math.floor(time * (pilot ? 9 : 5))
      if (beat !== lastVent && power > 0.24) {
        lastVent = beat
        const side = Math.sign(nozzle.x) || damage.side
        sparks(air, car, nozzle, side * 0.38, 0.22, 1, Math.ceil(4 * much), 0.74, EMBER, seed + 11)
        // Short yellow tongues licking back over the split lip.
        point
          .set(nozzle.x + side * nozzle.r * 0.65, nozzle.y + nozzle.r * 0.47, nozzle.z)
          .applyMatrix4(kit.body.matrixWorld)
        ray.set(side * 0.64, 0.68, 1).transformDirection(kit.body.matrixWorld)
        air.add(
          [point.x, point.y, point.z],
          [
            ray.x * 1.75 + 0.85 * (car.vx || 0),
            ray.y * 1.75 + 0.8 * (car.vy || 0),
            ray.z * 1.75 + 0.85 * (car.vz || 0),
          ],
          {
            kind: KIND.fire,
            life: 0.126,
            from: nozzle.r * 1.4,
            to: nozzle.r * 3.5,
            colour: EMBER,
            alpha: 0.65 * power,
            seed: variation(seed + 37),
          },
        )
      }
      burst.nozzle = nozzle
      burst.power = power
      return burst
    },
  }
}
