// Count career moves on the authoritative simulation. A fixed size ring
// covers the final pass, even in a long room with a slow last finisher.
import { moves } from '../../rover-pack/moves.mjs'
import { CLOSE, moment } from '../../rover-pack/drama.mjs'
import { HZ } from '../../rover-pack/wire.mjs'
export function followRoom(sim, seats, laps) {
  const drivers = seats.flatMap((s, i) => (s.career ? [{ i, place: i + 1, motion: moves(i) }] : []))
  if (!drivers.length) return null
  const size = CLOSE.back * HZ + 2
  const ring = new Float64Array(size * seats.length)
  // A live car exposes WASM columns through getters. Read each position
  // once for the entire field. Keep JS number precision for near misses.
  const positions = drivers.length > 3 ? seats.map(() => ({ x: 0, z: 0, speed: 0 })) : null
  function capture() {
    const at = (sim.tick % size) * seats.length
    for (let j = 0; j < seats.length; j++) {
      const c = sim.cars[j]
      ring[at + j] = c.progress
      if (positions) {
        const p = positions[j]
        p.x = c.x
        p.z = c.z
        p.speed = c.speed
      }
    }
  }
  capture()
  return {
    step(inputs) {
      capture()
      for (const d of drivers) {
        const { i, motion } = d
        const c = sim.cars[i]
        if (d.end !== undefined) continue
        if (sim.tick === 1 && inputs[i]?.turbo && sim.turbine(i)) motion.count.launch++
        if (sim.tick > HZ * 1.5 && c.place < d.place && !c.finished && !c.out) motion.count.pass++
        d.place = c.place
        if (c.lap === laps - 1) d.last ??= c.place
        motion.step(sim, positions ?? sim.cars)
        if (c.finished || c.out) {
          d.end = sim.tick
          const t = c.finished * HZ
          d.path = new Map()
          if (t)
            for (
              let k = Math.max(0, Math.ceil(t) - CLOSE.back * HZ);
              ;
              k = Math.min(k + 6, Math.floor(t))
            ) {
              const from = (k % size) * seats.length
              d.path.set(k, ring.slice(from, from + seats.length))
              if (k >= Math.floor(t)) break
            }
        }
      }
    },
    apply(results) {
      for (const d of drivers) {
        const r = results.find(row => row.index === d.i)
        if (!r || r.helped || (!r.finished && !r.out)) continue
        r.career = {
          count: { ...d.motion.count, cell: r.coins ?? 0 },
          comeback: laps > 1 && seats.length > 3 && d.last === seats.length,
          close: d.path
            ? moment({ results, replay: { progressAt: t => d.path.get(t) }, me: d.i })
            : null,
          damage: sim.harm?.data(d.i) ?? null,
        }
      }
      return results
    },
  }
}
