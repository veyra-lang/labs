// The life of an engine that one can see: a crank that turns, a block that
// shakes, pipes that get hot, and what comes out of them. Petrol leaves light
// puffs, a diesel throws soot when it has to work, a V8 spits small flames when
// the throttle closes. An electric motor has none of it, only coils that glow.
import { KIND } from './air.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease = (dt, rate) => 1 - Math.exp(-dt * rate)

// gas: colour and strength of the smoke; puff: when the throttle opens; soot:
// under load; pops: how often it pops, by stage; shake: metres at idle; turn:
// turns of the crank to see, idle and full.
const KINDS = {
  petrol: {
    gas: [0.5, 0.5, 0.51],
    idle: 0.2,
    puff: 0.45,
    soot: 0,
    pops: [0, 0, 0.35, 0.9],
    shake: 0.0007,
    rate: 30,
  },
  diesel: {
    gas: [0.055, 0.05, 0.046],
    idle: 0.16,
    puff: 0.95,
    soot: 0.78,
    pops: [0, 0, 0, 0],
    shake: 0.0016,
    rate: 13,
  },
  v6: {
    gas: [0.5, 0.51, 0.54],
    idle: 0.19,
    puff: 0.38,
    soot: 0,
    pops: [0.07, 0.16, 0.29, 0.64],
    shake: 0.00068,
    rate: 25,
    roll: 0.0085,
  },
  v10: {
    gas: [0.56, 0.57, 0.59],
    idle: 0.175,
    puff: 0.4,
    soot: 0,
    pops: [0.11, 0.3, 0.62, 0.89],
    shake: 0.00087,
    rate: 34,
    roll: 0.0096,
  },
  v12: {
    gas: [0.43, 0.46, 0.47],
    idle: 0.15,
    puff: 0.37,
    soot: 0,
    pops: [0.02, 0.04, 0.11, 0.35],
    shake: 0.00042,
    rate: 23,
    roll: 0.005,
  },
  v8: {
    gas: [0.42, 0.43, 0.46],
    idle: 0.24,
    puff: 0.52,
    soot: 0,
    pops: [0.45, 0.6, 0.8, 1],
    shake: 0.0013,
    rate: 21,
  },
}
const FIRE = [1, 0.42, 0.1]
const BLUE = [0.35, 0.5, 1]

export function exhaust(T, kit, { say, tach }) {
  const s = {
    revs: 0,
    load: 0,
    crank: 0,
    shake: 0,
    roll: 0,
    coil: 0,
    pipe: 0,
    owed: 0,
    soot: 0,
    wait: 0,
    left: 0,
    next: 0,
    beat: 0,
  }
  let live = []
  const at = new T.V3()
  const to = new T.V3()
  const rand = v => (Math.random() - 0.5) * 2 * v

  function blow(air, car, p, speed, spread, o) {
    const on = p.lid ? kit.lid : kit.body
    at.set(p.x, p.y, p.z).applyMatrix4(on.matrixWorld)
    to.set(p.dx + rand(spread), p.dy + rand(spread), p.dz + rand(spread)).transformDirection(
      on.matrixWorld,
    )
    const carry = o.carry ?? 0.35
    air.add(
      [at.x + to.x * p.r, at.y + to.y * p.r, at.z + to.z * p.r],
      [
        to.x * speed + (car.vx || 0) * carry,
        to.y * speed + (car.vy || 0) * carry,
        to.z * speed + (car.vz || 0) * carry,
      ],
      o,
    )
  }
  /** One small flame at a pipe, with a bang. */
  function pop(air, car, power, kind) {
    const p = live[(Math.random() * live.length) | 0]
    say('pop', power)
    if (!air) return
    // A row of short pipes spits together with its neighbour.
    const some = live.length > 4 ? [p, live[(live.indexOf(p) + 1) % live.length]] : [p]
    for (const q of some) {
      for (let k = 0; k < 2; k++)
        blow(air, car, q, 1.2 + k * 1.3, 0.08, {
          kind: KIND.fire,
          life: 0.075 + 0.05 * Math.random(),
          from: q.r * 1.6,
          to: q.r * (4.2 + 2 * power),
          colour: k ? FIRE : BLUE,
          alpha: 0.9,
          carry: 0.95,
        })
      blow(air, car, q, 0.9, 0.12, {
        kind: KIND.smoke,
        life: 0.5,
        from: q.r * 2.4,
        to: q.r * 16,
        colour: kind.gas,
        alpha: 0.42,
        rise: 0.4,
        late: 0.04,
      })
    }
  }

  return {
    state: s,
    /** Pipes that are still there. */
    pipes() {
      live = kit.pipes.filter(p => !kit.gone(p.part))
    },
    step(dt, time, car, { air, near, index, rev, wake, much, left = 1 }) {
      const { engine, stage } = kit.build
      const kind = KINDS[engine]
      const t = rev === null ? tach(index, car) : null
      const revs = t ? t.revs : Math.max(rev ?? 0, 0.14)
      const load = t ? t.load : clamp((rev ?? 0) * 1.2)
      const opens = dt ? (load - s.load) / dt : 0
      const falls = dt ? (s.revs - revs) / dt : 0
      s.revs += (revs - s.revs) * ease(dt, 16)
      s.load += (load - s.load) * ease(dt, 14)
      s.coil +=
        ((kind ? 0 : load * (0.4 + 0.6 * revs)) - s.coil) * ease(dt, load > s.coil ? 2.2 : 0.7)
      s.pipe += ((kind ? load * revs : 0) - s.pipe) * ease(dt, load > s.pipe ? 0.9 : 0.35)
      if (!kind) {
        s.shake = s.roll = 0
        return
      }
      s.crank = (s.crank + dt * (kind.rate * (0.35 + 1.3 * s.revs))) % 6283.1853
      // Every fourth beat of a big engine at idle is a little stronger.
      s.beat = (s.beat + dt * (38 + 130 * s.revs)) % 6283.1853
      const lump = 1 + 0.6 * Math.sin(s.beat * 0.25) * (1 - s.revs)
      s.shake = kind.shake * (1.1 - 0.65 * s.revs + 0.5 * s.load) * lump * Math.sin(s.beat)
      // The body leans against the crank when the throttle opens.
      s.roll +=
        ((kind.roll ?? (engine === 'v8' ? 0.013 : 0.007)) * s.load * (1 - 0.6 * s.revs) - s.roll) *
        ease(dt, 9)

      s.wait -= dt
      const spits = kind.pops[stage] ?? 0
      if (
        spits &&
        (falls > 0.9 || t?.overrun > 0.35) &&
        s.load < 0.25 &&
        s.revs > 0.42 &&
        s.wait < 0
      ) {
        s.left = 1 + ((Math.random() * 3.4 * spits) | 0)
        s.next = 0.03
        s.wait = 0.9 + Math.random() * 0.9
        if (Math.random() > spits) s.left = 0
      }
      if (s.left > 0 && live.length) {
        s.next -= dt
        if (s.next <= 0) {
          s.left--
          s.next = 0.06 + Math.random() * 0.13
          pop(left > 0.3 ? air : null, car, 0.45 + 0.14 * stage + Math.random() * 0.2, kind)
        }
      }
      if (!air || !live.length || !dt) return

      const far = (near ? 1 : 0.3) * much
      const surface = car.wheels?.[0]?.surface
      const cold = surface === 5 || surface === 6 ? 1 : 0
      // The throttle opens: one thick puff, a black one from a diesel.
      if (opens > 2.5 && s.soot < 0.2) s.soot = 1
      s.soot *= Math.exp(-dt * (engine === 'diesel' ? 2.4 : 5))
      const work = kind.soot * clamp(s.load * 1.25 - 0.45) * (1.15 - 0.55 * s.revs)
      const thick = Math.max(
        kind.puff * s.soot,
        work,
        kind.idle * (0.6 + 1.6 * cold) * (1 - s.load * 0.5),
      )
      s.owed += dt * far * (9 + 22 * s.revs + 26 * s.soot) * Math.min(2, live.length)
      while (s.owed > 1) {
        s.owed--
        const p = live[(Math.random() * live.length) | 0]
        const dark = engine === 'diesel' && thick > kind.idle * 1.3
        const c = dark
          ? kind.gas
          : engine === 'diesel'
            ? [0.4, 0.39, 0.38]
            : cold
              ? [0.75, 0.78, 0.82]
              : kind.gas
        const push = 0.5 + 1.7 * s.revs + 1.1 * s.soot
        const haze = !dark && !cold && s.soot < 0.12 && Math.random() < 0.45
        blow(air, car, p, push, 0.07, {
          kind: haze ? KIND.haze : KIND.smoke,
          life: (haze ? 0.35 : 0.6 + 0.55 * Math.random()) * (dark ? 1.35 : 1),
          from: p.r * (haze ? 2 : 2.4),
          to: p.r * (haze ? 5 : 13 + 8 * Math.random() + (dark ? 11 : 0)),
          colour: haze ? [1, 1, 1] : c,
          alpha: haze ? 0.09 : thick * (0.7 + 0.5 * Math.random()),
          rise: dark ? 0.5 : 0.42,
          carry: 0.3 + 0.2 * wake,
          drag: 2.6,
          ground: car.y || 0,
        })
      }
    },
  }
}
