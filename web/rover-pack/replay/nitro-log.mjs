// Snapshot after the physics tick. A boost pad, a launch and a running
// turbine all affect car.boost, but only burning() identifies real nitro.
// One bit per tick, allocated only for drivers who actually light a jet.
import { HZ, LIMIT } from '../wire.mjs'

const byteCount = ticks => Math.ceil(ticks / 8)
const flagAt = (bytes, tick) =>
  !!(tick > 0 && bytes && bytes[(tick - 1) >>> 3] & (1 << ((tick - 1) & 7)))

export function nitroLog(count, limit = LIMIT) {
  const seats = Array(count)
  let through = -1
  function sample(sim) {
    const tick = sim.tick
    if (tick <= through || tick > limit || typeof sim.burning !== 'function') return
    through = tick
    if (tick === 0) return
    const offset = (tick - 1) >>> 3,
      mask = 1 << ((tick - 1) & 7)
    for (let i = 0; i < count; i++) {
      if (!sim.burning(i) || sim.cars[i].out) continue
      const bytes = (seats[i] ??= new Uint8Array(byteCount(limit)))
      bytes[offset] |= mask
    }
  }
  return {
    sample,
    // null means unknown. Never infer ignition from speed or accelerator.
    active(i, at) {
      const tick = Math.floor(at)
      if (i < 0 || i >= count || tick < 0 || tick > through) return null
      return flagAt(seats[i], tick)
    },
    // Server use only, for the driver who owns a verified public finish.
    trace() {
      return through < 0
        ? undefined
        : (seats[0]?.slice(0, byteCount(through)) ?? new Uint8Array(byteCount(through)))
    },
  }
}

// A missing or malformed trace must not make an older pose-only ghost unwatchable.
export function nitroTrace(text, time) {
  const ticks = Math.ceil(time * HZ)
  if (
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    ticks > LIMIT ||
    typeof text !== 'string' ||
    text.length > Math.ceil((byteCount(LIMIT) * 4) / 3) ||
    !/^[A-Za-z0-9_-]+$/.test(text)
  )
    return null
  try {
    const decoded = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    if (decoded.length !== byteCount(ticks)) return null
    const bytes = Uint8Array.from(decoded, s => s.charCodeAt(0))
    return (i, at) => (i === 0 && at >= 0 && at <= ticks ? flagAt(bytes, Math.floor(at)) : null)
  } catch {
    return null
  }
}
