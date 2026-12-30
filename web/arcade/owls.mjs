// Three test players for After dark. They press the same keys as a person:
// they turn with a limited wrist, miss by a little and notice things late.
// They set the medals and keep the difficulty honest. The page never runs them.
import { nightMarks, dailyWaves } from './shifts.mjs'

export const owls = {
  // miss: aim error in radians. wrist: turn per tick. notice: ticks before a
  // new target is acted on. duty: how often a dark sign is worth a walk.
  newcomer: { miss: 0.115, wrist: 0.055, notice: 34, duty: 0.35, dodge: 0.25, cans: 0.1, plan: 0 },
  regular: { miss: 0.055, wrist: 0.09, notice: 18, duty: 0.8, dodge: 0.65, cans: 0.55, plan: 0.5 },
  skilled: { miss: 0.024, wrist: 0.16, notice: 8, duty: 1, dodge: 0.95, cans: 1, plan: 1 },
}
const wrap = a => a - Math.floor((a + Math.PI) / (2 * Math.PI)) * 2 * Math.PI
// Syrups in order of worth to someone who has played for a while.
const worth = [0, 7, 5, 4, 6, 8, 1, 2, 3]

export function stayUp(vm, skill, { seed = 1, stop = 60 * 900, until = Infinity, when } = {}) {
  const { e, a, s } = vm
  const p = a.player,
    g = a.guest
  let x = seed * 48271 + 11
  const random = () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 2 ** 32
  }
  let yaw = p.yaw[0],
    pitch = 0,
    target = -1,
    since = 0,
    offX = 0,
    offY = 0,
    goal = 0,
    think = 0,
    seq = s.clock,
    steps = 0,
    lit = 0,
    dodge = false
  const waves = []
  for (; steps < stop && s.result === -2 && !when?.(steps); steps++) {
    if (s.nightPhase === 1) {
      waves.push({ night: s.night, takings: s.takings, ticks: s.clock })
      if (s.night >= until) break
      const rank = [...a.tray].map(n => worth.indexOf(n))
      const best = rank.indexOf(Math.min(...rank))
      e.takeSyrup(random() < skill.plan ? best : Math.floor(random() * 3))
      continue
    }
    if (--think <= 0) {
      think = 12
      let best = 1e9,
        found = -1
      for (let j = 1; j < 12; j++) {
        if (!p.alive[j]) continue
        const d = Math.hypot(p.x[j] - p.x[0], p.z[j] - p.z[0])
        if (d > 36 || !e.inView(j)) continue
        const turn = Math.abs(wrap(Math.atan2(p.x[j] - p.x[0], p.z[0] - p.z[j]) - yaw))
        let cost = d + turn * 5
        if (e.plated(j)) cost += 14 * skill.plan + 4
        if (g.kind[j] === 2) cost -= 6 * skill.plan
        if (g.kind[j] === 3) cost -= 8 * skill.plan
        if (cost < best) [best, found] = [cost, j]
      }
      if (found !== target) {
        target = found
        since = 0
        offX = (random() * 2 - 1) * skill.miss * 2
        offY = (random() * 2 - 1) * skill.miss
        dodge = random() < skill.dodge
      } else {
        offX = offX * 0.6 + (random() * 2 - 1) * skill.miss
        offY = offY * 0.6 + (random() * 2 - 1) * skill.miss * 0.5
      }
      // Go to the sign that needs it most, or stay near a lit one.
      if (steps % 60 < 12) {
        let need = 1e9
        for (let k = 0; k < 3; k++) {
          const d = Math.hypot(a.site.x[k + 2] - p.x[0], a.site.z[k + 2] - p.z[0])
          const gas = a.neon.lit[k] ? a.neon.gas[k] / 3600 : 0
          const cost = d + gas * 60 + (random() < skill.duty ? 0 : 40)
          if (cost < need) [need, goal] = [cost, k]
        }
      }
      e.scout(a.site.x[goal + 2], a.site.y[goal + 2], a.site.z[goal + 2])
    }
    since++
    let tx = a.bot.nx[0] - p.x[0],
      tz = a.bot.nz[0] - p.z[0]
    let far = Math.hypot(tx, tz)
    if (far < 0.35 && steps % 5 === 0) think = 0
    const here = Math.hypot(a.site.x[goal + 2] - p.x[0], a.site.z[goal + 2] - p.z[0]) < 2
    if (here) tx = tz = 0
    let keys = 0,
      gun = -1
    let want = here ? yaw + 0.03 : Math.atan2(tx, -tz),
      tilt = 0,
      close = 99
    if (target >= 0 && p.alive[target]) {
      const dx = p.x[target] - p.x[0],
        dz = p.z[target] - p.z[0],
        dy = p.y[target] + e.tall(target) * 0.55 - e.eye(0)
      close = Math.hypot(dx, dz)
      if (since > skill.notice) {
        want = Math.atan2(dx, -dz) + offX
        tilt = Math.atan2(dy, close) + offY
        const off = Math.abs(wrap(want - yaw))
        const plate = e.plated(target)
        const throwing = plate && close > 4 && close < 13 && p.tossing[0] === 0
        if (throwing && random() < skill.cans * 0.2) keys |= 32
        if (off < 0.2 && (!plate || skill.plan < 0.9 || close < 6)) keys |= 1
        if (plate && skill.plan > 0.4) gun = 3
        else gun = close < 8 && skill.plan > 0.4 ? 1 : 0
      }
      // Step away from a fizzler. Circle a chomper to see its back.
      if (dodge && close < (g.kind[target] === 0 ? 5 : 6.5)) {
        const back = g.kind[target] === 1 ? 0.1 : 0.9
        tx = (-dx / close) * back + (dz / close) * 0.7
        tz = (-dz / close) * back - (dx / close) * 0.7
        far = 1
        if (g.kind[target] === 0 && g.fuse[target] > 0 && close < 3.2) keys |= 4
      }
    }
    if (dodge && s.slamAge) {
      const d = Math.hypot(s.slamX - p.x[0], s.slamZ - p.z[0])
      if (d - e.slamRadius() < 1.6 && d > e.slamRadius()) keys |= 2
    }
    yaw = wrap(yaw + Math.max(-skill.wrist, Math.min(skill.wrist, wrap(want - yaw) * 0.5)))
    pitch += Math.max(-skill.wrist, Math.min(skill.wrist, (tilt - pitch) * 0.5))
    const n = Math.max(1, Math.hypot(tx, tz))
    tx /= n
    tz /= n
    if (steps % 16 === 0 && a.bot.ny[0] > p.y[0] + 0.45) keys |= 2
    if (p.ammo[0] < 5 && close > 14) keys |= 8
    if (!(keys & 1)) keys |= 512
    e.command(
      0,
      ++seq,
      tx * Math.sin(yaw) - tz * Math.cos(yaw),
      tx * Math.cos(yaw) + tz * Math.sin(yaw),
      yaw,
      pitch,
      keys,
      gun,
    )
    e.tick()
    lit += s.glowing
  }
  return {
    night: s.night,
    cleared: s.nightPhase === 1 ? s.night : s.night - 1,
    takings: s.takings,
    pops: p.pops[0],
    relay: s.topRelay,
    lit: lit / Math.max(1, steps),
    ticks: s.clock,
    waves,
  }
}
