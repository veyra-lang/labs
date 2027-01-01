// Calendar time is UTC. Never feed a wall-clock correction into steering,
// interpolation, physics ticks or the race countdown.
import { left } from './calendar.mjs'

export function dailyClock(local = Date.now) {
  let offset = 0,
    last = -Infinity,
    best = Infinity
  return {
    now: () => local() + offset,
    sync(utc, trip) {
      if (
        !Number.isSafeInteger(utc) ||
        utc < 0 ||
        !Number.isFinite(trip) ||
        trip < 0 ||
        trip > 1800
      )
        return false
      const read = local()
      if (read - last > 45000 || read < last) best = Infinity
      if (trip > best + 30 && Math.abs(utc - read - offset) < 1500) return false
      last = read
      best = Math.min(best, trip)
      const next = Math.round(utc + trip / 2 - read)
      if (Math.abs(next - offset) < 45) return false
      offset = next
      return true
    },
  }
}
export function dayRemaining(now) {
  const total = Math.ceil(left(now) / 1000)
  const pad = n => String(n).padStart(2, '0')
  return (
    pad(Math.floor(total / 3600)) + ':' + pad(Math.floor(total / 60) % 60) + ':' + pad(total % 60)
  )
}
