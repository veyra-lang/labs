// Which tick of an online race belongs on the screen now.
//
// A clock that follows every late packet makes rovers speed up and slow down.
// Both clocks here look for the quickest answers of the last seconds, which
// tell the time best. Ordinary drift changes the speed by at most 3 %.
// Timestamped inputs also allow a short recovery at 12 % when Wi-Fi
// returns. A parked tab still needs to resume at the current server time.
import { HZ } from './wire.mjs'

const RATE = HZ / 1000
const SLEW = 0.03
const FAR = 36 // ticks: an error this large is corrected at once

const follow = (smooth = false) => {
  let at = null
  return (ideal, step) => {
    const run = step * HZ
    const error = at === null ? Infinity : ideal - at - run
    if (Math.abs(error) > (smooth ? HZ * 1.5 : FAR)) at = ideal
    else {
      const slew = smooth && Math.abs(error) > FAR ? 0.12 : SLEW
      at += run + Math.max(-run * slew, Math.min(run * slew, error * 0.08))
    }
    return at
  }
}

/**
 * Protocol 2: the server tells its time in every pong. The offset comes from
 * the answer with the shortest way.
 */
export function clock2({ share = 75 } = {}) {
  let list = []
  let offset = null
  function sample(time, trip, theirs) {
    list = list.filter(s => time - s.time < 30000)
    list.push({ time, trip, offset: theirs + trip / 2 - time })
    if (list.length > 40) list.shift()
    offset = list.reduce((a, b) => (b.trip < a.trip ? b : a)).offset
  }
  return {
    sample,
    get offset() {
      return offset ?? 0
    },
    race() {
      let start = Infinity
      const tick = follow(true)
      // Everyone sees the same moment. Only a player who is very far away runs
      // a little ahead, so that the others see that rover early enough.
      const lead = rtt => Math.max(0, Math.min(rtt / 2 - share, 200))
      return {
        first() {},
        go(at) {
          start = at
        },
        wait: (time, rtt) => start - time - (offset ?? 0) - lead(rtt),
        tick(time, step, rtt) {
          const ideal = (time + (offset ?? 0) + lead(rtt) - start) * RATE
          return ideal < 0 ? ideal : tick(ideal, step)
        },
      }
    },
  }
}

/**
 * Protocol 1: the server uses an input from the moment it arrives. The page
 * has to run ahead by the whole way there and back. How far exactly shows in
 * the answers: the frame in which a sent input comes back.
 */
export function clock1({ spectator = false } = {}) {
  const tick = follow()
  let start = Infinity
  let seen = []
  let base = null // the time at which tick 0 of the race would have arrived
  let lead = 0
  let queue = []
  let last = null
  let trips = []
  return {
    get lead() {
      return lead
    },
    first(time, at) {
      if (at) base = time - at / RATE
    },
    go(at) {
      start = at
    },
    trip(value) {
      trips.push(value)
      if (trips.length > 12) trips.shift()
    },
    arrived(time, at) {
      seen = seen.filter(s => time - s.time < 3000)
      seen.push({ time, zero: time - at / RATE })
      base = seen.reduce((a, b) => Math.min(a, b.zero), Infinity)
    },
    sent(at, word) {
      queue.push({ at, word })
      if (queue.length > 120) queue.shift()
    },
    applied(at, word) {
      if (word === last) return
      last = word
      const k = queue.findIndex(q => q.word === word)
      if (k < 0) return
      const late = at - queue[k].at
      queue = queue.slice(k + 1)
      if (Math.abs(late) < 40) lead = Math.max(-12, Math.min(30, lead + late * 0.06))
    },
    wait: (time, rtt) => start - time - Math.min(150, rtt / 2),
    tick(time, step, rtt) {
      if (time < start - Math.min(150, rtt / 2)) return -1
      const way = trips.length ? Math.min(...trips) : rtt
      const ideal =
        base === null
          ? (time - start + Math.min(150, rtt / 2)) * RATE
          : (time - base + (spectator ? way / 2 : way)) * RATE + (spectator ? 0 : lead)
      return Math.max(0, tick(Math.max(0, ideal), step))
    },
  }
}
