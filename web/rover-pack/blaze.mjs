// What burns on one rover: the turbines from the first pop to the last soot,
// and the exhaust of an engine. It only reads the state of the car.
import { jets, palette } from './fire.mjs'
import { KIND } from './air.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease = (dt, rate) => 1 - Math.exp(-dt * rate)

// Flame lengths in metres, and how strong it is, per turbine level.
const REACH = [0, 0.6, 0.68, 0.92, 0.8, 1]
const FORCE = [0, 0.8, 0.85, 1, 1, 1.15]

// What the blast tears off the road: colour, how much, how high.
const GROUND = [
  { c: [0.32, 0.3, 0.27], a: 0.16, rise: 0.25 }, // asphalt
  { c: [0.42, 0.33, 0.27], a: 0.2, rise: 0.25 }, // brick
  { c: [0.42, 0.36, 0.28], a: 0.14, rise: 0.25 }, // timber
  { c: [0.72, 0.52, 0.32], a: 0.5, rise: 0.4 }, // sand
  { c: [0.24, 0.15, 0.085], a: 0.42, rise: 0.15 }, // mud
  { c: [0.88, 0.92, 0.97], a: 0.6, rise: 0.4 }, // snow
  { c: [0.85, 0.91, 0.97], a: 0.3, rise: 0.4 }, // ice
  { c: [0.7, 0.76, 0.8], a: 0.32, rise: 0.12 }, // wet
  { c: [0.4, 0.38, 0.35], a: 0.18, rise: 0.25 }, // stone
]

// The length jumps by a tenth up and down, some twenty times a second.
const flicker = t =>
  0.055 * Math.sin(t * 119) + 0.035 * Math.sin(t * 73.7 + 1) + 0.02 * Math.sin(t * 171.3)

export function blaze(T, Data, kit, { steps, say }) {
  const jet = jets(T, Data, { steps })
  const s = {
    on: false,
    age: 9, // since the ignition
    off: 9, // since it went out
    bang: 9, // since the last backfire
    due: -1, // when the next backfire comes
    lean: [0, 0],
    yaw: null,
    pitch: 0,
    owed: 0,
    dust: 0,
    soot: 0,
    glow: 0,
  }
  let live = []
  // The light on the road: its middle, the way it points, and whether it is out.
  const BODY = { lid: false }
  const spot = [0, 0, 0]
  const along = [0, 0, 1]
  let dark = false
  let colours = palette(null)
  const at = new T.V3()
  const to = new T.V3()

  function nozzles() {
    live = kit.nozzles.filter(n => !kit.gone(n.part))
    jet.place(live)
  }
  const place = n => {
    at.set(n.x, n.y, n.z).applyMatrix4((n.lid ? kit.lid : kit.body).matrixWorld)
    return [at.x, at.y, at.z]
  }
  const heading = (n, x, y, z) => {
    to.set(x, y, z).transformDirection((n.lid ? kit.lid : kit.body).matrixWorld)
    return to
  }
  const rand = v => (Math.random() - 0.5) * 2 * v

  function shoot(air, car, n, speed, spread, o, back = 0) {
    const p = place(n)
    const d = heading(n, rand(spread), rand(spread) * 0.8 + 0.04, 1)
    const carry = o.carry ?? 0.55
    air.add(
      [p[0] + d.x * back, p[1] + d.y * back, p[2] + d.z * back],
      [
        d.x * speed + (car.vx || 0) * carry,
        d.y * speed + (car.vy || 0) * carry,
        d.z * speed + (car.vz || 0) * carry,
      ],
      o,
    )
  }

  return {
    mesh: jet.mesh,
    state: s,
    nozzles,
    colour(trail) {
      colours = palette(trail)
      jet.colour(colours)
    },
    /**
     * on: the turbo burns. air: the particles of the scene, or null.
     * near: 0 far away, 1 near. Returns the light of the flame, 0..1.
     */
    step(dt, time, car, on, { air, near, wind, eye, level, index, much, left = 1, burst }) {
      on = on && live.length > 0
      // A seek can land directly in either half of a burn with zero dt.
      // Settle to that tick immediately. No residual ignition from the
      // previous shot, and no random backfire while the cursor is paused.
      const frame = car.replayNitro !== undefined
      if (frame) {
        s.on = !!on
        s.age = on ? 0.12 : 9
        s.off = s.bang = 9
        s.due = -1
        s.soot = 0
      }
      const puff = left > 0.3 ? air : null
      const speed = Math.abs(car.speed || 0)
      if (on && !s.on) {
        s.on = true
        s.age = 0
        s.due = -1
        s.soot = 0
        say('ignite', FORCE[level])
        if (puff)
          for (const n of live) {
            // The pop itself is the first moment of the jet, wide and torn. Around
            // it a thin veil of fuel that burns late, further back.
            shoot(
              air,
              car,
              n,
              3.4,
              0.12,
              {
                kind: KIND.fire,
                life: 0.12 + Math.random() * 0.08,
                from: n.r * 4,
                to: n.r * 8,
                colour: colours.body,
                alpha: live.length > 2 ? 0.2 : 0.3,
                carry: 0.8,
              },
              n.r * (4 + 3 * Math.random()),
            )
            shoot(air, car, n, 1.6, 0.25, {
              kind: KIND.smoke,
              life: 0.7,
              from: n.r * 2,
              to: n.r * 8,
              colour: [0.3, 0.29, 0.28],
              alpha: 0.28,
              rise: 0.4,
              late: 0.03,
            })
            for (let k = 0; k < (near ? 4 : 1); k++) spark(air, car, n, 0.35)
          }
      } else if (!on && s.on) {
        s.on = false
        s.off = 0
        s.soot = 0.9
        say('burnout', FORCE[level])
        // Fuel that is left burns in the pipe a moment later.
        s.due = s.age > 0.35 && Math.random() < 0.8 ? 0.13 + Math.random() * 0.2 : -1
      }
      s.age += dt
      s.off += dt
      s.bang += dt
      if (s.due >= 0 && s.off > s.due) {
        s.due = -1
        s.bang = 0
        say('backfire', FORCE[level])
        if (puff)
          for (const n of live) {
            shoot(
              air,
              car,
              n,
              2.2,
              0.15,
              {
                kind: KIND.fire,
                life: 0.12,
                from: n.r * 1.6,
                to: n.r * 4.6,
                colour: colours.body,
                alpha: 0.9,
                carry: 0.95,
              },
              n.r * 0.6,
            )
            if (near) for (let k = 0; k < 3; k++) spark(air, car, n, 0.2)
          }
      }

      // The gas keeps its way while the rover turns, so the flame bends.
      const turn =
        s.yaw === null || !dt
          ? 0
          : Math.atan2(Math.sin(car.yaw - s.yaw), Math.cos(car.yaw - s.yaw)) / dt
      const nod = !dt ? 0 : ((car.pitch || 0) - s.pitch) / dt
      s.yaw = car.yaw || 0
      s.pitch = car.pitch || 0
      let side = clamp(turn, -4, 4) * 1.5
      if (wind) {
        const across = wind[0] * Math.cos(s.yaw) + wind[1] * Math.sin(s.yaw)
        side += across * 0.22
      }
      const rise = 0.5 * Math.exp(-speed * 0.3) - clamp(nod, -3, 3) * 0.9
      s.lean[0] += (side - s.lean[0]) * ease(dt, 13)
      s.lean[1] += (rise - s.lean[1]) * ease(dt, 13)

      const full = (REACH[level] * (0.86 + 0.02 * Math.min(11, speed))) / (live[0]?.r ?? 1)
      let long = full
      let wide = 1
      let torn = 0
      let start = 0
      let light = 0
      if (on) {
        // Full length within a tenth of a second, a little too long at first.
        const t = s.age
        long =
          full * (1 - Math.exp(-t / 0.026)) * (1 + 0.6 * Math.exp(-t / 0.1)) * (1 + flicker(time))
        wide = 1 + 0.75 * Math.exp(-t / 0.055)
        torn = 0.75 * Math.exp(-t / 0.07) + 0.04 * (1 + Math.sin(time * 17.3))
        light = (1.05 + 0.6 * Math.exp(-t / 0.1)) * (1 + 0.8 * flicker(time + 0.3))
      } else if (s.off < 0.2) {
        // It leaves the nozzle and burns out on its way.
        const t = s.off / 0.2
        start = full * 0.85 * t
        torn = t
        wide = 1 + 0.35 * t
        light = (1 - t) ** 1.4
      } else if (s.bang < 0.1) {
        const t = s.bang / 0.1
        long = full * (0.24 + 0.2 * t)
        torn = 0.6
        wide = 1.35 - 0.3 * t
        start = t * 3
        light = 1.1 * (1 - t)
      }
      const port = burst ? live.indexOf(burst.nozzle) + 1 : 0
      const power = port ? burst.power : 0
      const alone = !!port && light < 0.03
      if (alone) {
        long = (0.1 + 0.24 * power) / burst.nozzle.r
        light = power * 1.14
        wide = 0.88 + 0.35 * power
        torn = 0.28
        start = 0
      }
      light *= FORCE[level] * left
      jet.set(
        long,
        torn,
        start,
        light,
        s.lean[0],
        s.lean[1],
        time,
        wide,
        port,
        power,
        alone,
        port ? Math.sign(burst.nozzle.x) : 0,
      )
      if (eye && light > 0 && live.length) {
        // Is the camera inside the flame?
        at.copy(eye)
        kit.body.worldToLocal(at)
        const n = live[0]
        jet.inside(
          at.z > n.z - 0.05 &&
            at.z < n.z + long * n.r &&
            Math.abs(at.x) < 0.4 &&
            Math.abs(at.y - n.y) < 0.3,
        )
      }
      s.glow += (Math.min(1.3, light) - s.glow) * (frame ? 1 : ease(dt, 40))

      if (!air) return s.glow
      if (on && live.length) {
        s.owed += dt * much * (near ? 9 + 5 * live.length : 4)
        while (s.owed > 1) {
          s.owed--
          const n = live[(Math.random() * live.length) | 0]
          if (Math.random() < 0.58) spark(air, car, n)
          else
            shoot(
              air,
              car,
              n,
              4,
              0.05,
              {
                kind: KIND.haze,
                life: 0.4,
                from: n.r * 4,
                to: n.r * 9,
                colour: [1, 1, 1],
                alpha: 0.1,
                rise: 0.8,
                carry: 0.5,
              },
              long * n.r * 0.75,
            )
        }
        blast(dt * much, air, car, near)
      } else if (s.soot > 0 && live.length) {
        s.soot -= dt
        s.owed += dt * much * (near ? 26 : 8) * clamp(s.soot + 0.2)
        while (s.owed > 1) {
          s.owed--
          const n = live[(Math.random() * live.length) | 0]
          shoot(air, car, n, 0.9 + s.soot, 0.08, {
            kind: KIND.smoke,
            life: 0.75 + Math.random() * 0.5,
            from: n.r * 1.1,
            to: n.r * 6,
            colour: [0.075, 0.07, 0.068],
            alpha: 0.42 * clamp(s.soot + 0.1),
            rise: 0.35,
            carry: 0.5,
          })
        }
      }
      if (index >= 0) glowOnRoad(air, car, index, long, light, alone ? burst.nozzle : null)
      return s.glow
    },
    get colours() {
      return colours
    },
    dispose() {
      jet.dispose()
    },
  }

  /** back: they start anywhere on the first metres of the jet, never as a star. */
  function spark(air, car, n, back = 0.06) {
    shoot(
      air,
      car,
      n,
      3.5 + Math.random() * 4.5,
      0.13,
      {
        kind: KIND.spark,
        life: 0.25 + Math.random() * 0.4,
        from: 0.0038,
        colour: [1, 0.55, 0.16],
        alpha: 1,
        drag: 1.4,
        ground: car.y || 0,
        carry: 0.6,
      },
      Math.random() * back,
    )
  }

  // The jet hits the road some way behind the rover and throws up what lies there.
  function blast(dt, air, car, near) {
    const wheel = car.wheels?.[(car.wheels?.length ?? 1) - 1]
    if (car.wheels && !((wheel?.load ?? 1) > 0.02)) return
    const g = GROUND[wheel?.surface ?? car.surface ?? 0] ?? GROUND[0]
    s.dust += dt * (near ? 34 : 9) * (s.age < 0.25 ? 2.2 : 1)
    while (s.dust > 1) {
      s.dust--
      const n = live[(Math.random() * live.length) | 0]
      const p = place({ ...n, y: 0.05, lid: false })
      const d = heading({ lid: false }, rand(0.55), 0.12 + Math.random() * 0.3, 1)
      const far = 0.35 + Math.random() * 0.5
      const v = 1.6 + Math.random() * 2.6
      air.add(
        [p[0] + d.x * far, (car.y || 0) + 0.04, p[2] + d.z * far],
        [d.x * v + (car.vx || 0) * 0.35, d.y * v, d.z * v + (car.vz || 0) * 0.35],
        {
          kind: KIND.smoke,
          life: 0.5 + Math.random() * 0.6,
          from: 0.07,
          to: 0.34 + Math.random() * 0.25,
          colour: g.c,
          alpha: g.a * (0.6 + Math.random() * 0.4),
          rise: g.rise,
          ground: car.y || 0,
          drag: 2.8,
        },
      )
    }
  }

  function glowOnRoad(air, car, index, long, light, rupture) {
    if (light < 0.01 || !live.length) {
      // Once is enough: then this place stays dark.
      if (!dark) air.road(index, spot, along, 1, 1, colours.road, 0)
      dark = true
      return
    }
    dark = false
    const n = rupture ?? live[0]
    // A side vent only throws light below the struck nozzle.
    heading(BODY, rupture ? Math.sign(n.x) * 0.11 : 0, 0, 1).toArray(along)
    at.set(rupture ? n.x : 0, 0, n.z).applyMatrix4(kit.body.matrixWorld)
    const span = Math.max(0.25, long * n.r) * 1.35 + 0.8
    const mid = span / 2 - 0.02
    spot[0] = at.x + along[0] * mid
    spot[1] = (car.y || 0) + 0.018 + along[1] * (mid + n.z)
    spot[2] = at.z + along[2] * mid
    air.road(
      index,
      spot,
      along,
      rupture ? 0.84 : 1.7,
      span,
      rupture ? [1, 0.21, 0.015] : colours.road,
      (rupture ? 0.21 : 0.34) * light,
    )
  }
}
