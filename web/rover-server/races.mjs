// A running race on the server: the simulation, the inputs and what goes out.
//
// Two ways to talk about the same race:
//   frames()   protocol 1, the published page: 30 frames a second, and the
//              input of a player counts from the moment it arrives.
//   streams()  protocol 2: a player says from which tick an input holds. The
//              server passes it on at once and lets the slowest line be up to
//              WAIT late before it drives on without it. So a short stall
//              never corrects the rover of the player who has it.
import { followRoom } from './progress/online.mjs'
import {
  BOT,
  FRAME,
  HZ,
  LIMIT,
  REST,
  checkOf,
  frame1,
  history1,
  pack,
  putSpan,
  reader,
  snapshot1,
  stream,
  takeSpan,
  unpack,
  writer,
} from '../rover-pack/wire.mjs'

export const QUIET = 1500 // ms before a silent driver is held or a bot takes over
// Full brake gives zero forward drive. A little gas keeps the automatic
// reverse gear disengaged after stopping (see sim/drive.vey).
export const PARK = pack({ throttle: 0.06, brake: 1 })
// A release can be behind a turn in the same stalled queue. Keep those ticks
// open until takeover, within the two seconds the page can predict (play.mjs).
// Inputs that do arrive are still shared immediately, even with one slow seat.
export const WAIT = (QUIET * HZ) / 1000
const EARLY = 1.5 * HZ // no honest page is further ahead than this
const TAIL = 1.2 * HZ // the race runs on after the last player has finished
const PATIENCE = 45 * HZ // for the others after the first player has finished
const HOME = 90 * HZ // bots get this long to reach the line, reckoned ahead at once
const HOME_LAST = 300 * HZ // the same for a race that puts one out on every lap
const SLICE = 8 // ms of such reckoning in one call: other races wait for it

/** When a race is over and who came where. Shared by both ways. */
function judge(sim, humans, names, helped, late = () => false, crossed = null) {
  let end = 0
  const announced = crossed ? new Uint8Array(names.length) : null
  return {
    /** Call after every tick. True when the race is over. */
    step() {
      const { tick, cars } = sim
      if (tick >= LIMIT) return true
      if (sim.survival) {
        // The rule itself ends the race. Bots alone need no audience.
        if (!end && humans.every(i => cars[i].out)) end = tick + TAIL
        return sim.over || (end > 0 && tick >= end)
      }
      if (!end) {
        let done = 0
        let first = Infinity
        for (const i of humans) {
          const at = cars[i].finished
          if (at > 0) {
            if (crossed && !announced[i]) {
              announced[i] = 1
              crossed(i, at)
            }
            done++
            first = Math.min(first, at)
          }
        }
        if (done && done === humans.length) end = tick + TAIL
        else if (done && tick >= first * HZ + PATIENCE) end = tick
      }
      return end > 0 && tick >= end
    },
    results: () =>
      sim.cars
        .map((c, index) => ({
          index,
          name: names[index],
          place: c.place,
          finished: late(index) ? 0 : c.finished,
          bestLap: c.bestLap,
          progress: c.progress,
          dnf: late(index) || !c.finished,
          // Survival: the lap on which this rover was out.
          out: c.out ? (sim.survival?.lapOf(index) ?? 1) : 0,
          // A bot drove for this person for a while: no time for the tables.
          helped: helped(index),
          ...(sim.creditsOf ? { coins: sim.creditsOf(index) } : {}),
        }))
        .sort((a, b) => a.place - b.place),
  }
}

/**
 * The people have finished, some bots are still on the road. Nobody should wait
 * for them, and nobody should see a table without their times: the rest of the
 * race is reckoned here, faster than it would be driven. People who did not make
 * it in time stand still and stay without a time. Call `step` until it is true.
 */
function wayHome(sim, bots) {
  const from = sim.tick
  const state = sim.save()
  const late = new Set(sim.cars.flatMap((c, i) => (bots[i] || c.finished || c.out ? [] : [i])))
  const words = bots.map((_, i) => (late.has(i) ? REST : BOT))
  const list = words.map(() => ({}))
  const most = from + (sim.survival ? HOME_LAST : HOME)
  const done = () =>
    sim.tick >= most ||
    sim.tick >= LIMIT ||
    (sim.survival ? sim.over : sim.cars.every((c, i) => c.finished || late.has(i)))
  return {
    from,
    state,
    late,
    step(limit = SLICE) {
      const until = performance.now() + limit
      while (!done()) {
        sim.step(words.map((w, i) => unpack(w, list[i])))
        sim.harm?.events()
        sim.harm?.struck()
        if (sim.tick % 16 === 0 && performance.now() > until) return false
      }
      return true
    },
  }
}

/** Protocol 1. */
export function frames({ sim, seats, round, send }) {
  const n = seats.length
  const words = Uint32Array.from(seats, s => (s.bot ? BOT : REST))
  const seen = seats.map(() => 0)
  const list = seats.map(() => ({}))
  const inputs = Array(n).fill(null)
  let log = new Uint32Array(n * 1800)
  let frame = 0
  let start = Infinity
  const humans = seats.flatMap((s, i) => (s.bot ? [] : [i]))
  const helped = new Set()
  const court = judge(
    sim,
    humans,
    seats.map(s => s.name),
    i => helped.has(i),
    i => !!home?.late.has(i),
  )
  let home = null
  let over = false
  return {
    sim,
    protocol: 1,
    get over() {
      return over
    },
    get tick() {
      return frame * FRAME
    },
    results: court.results,
    go(at) {
      start = at
      seen.fill(at)
    },
    take(seat, bytes, now) {
      if (bytes.length !== 9 || seats[seat].bot) return false
      const src = reader(bytes)
      if (src.byte() !== 4 || src.word() !== round) return true
      const word = src.word()
      if (word !== BOT) words[seat] = word
      seen[seat] = now
      return true
    },
    /** What a page needs that has just loaded or that comes back. */
    welcome(from) {
      const out = []
      if (from < frame) out.push(history1(round, from, log.subarray(from * n, frame * n)))
      out.push(snapshot1(round, frame, home?.state ?? sim.save()))
      return out
    },
    step(now) {
      if (home) return void (over ||= home.step())
      while (!home && now >= start + ((frame + 1) * FRAME * 1000) / HZ) {
        for (const i of humans)
          if (now - seen[i] > QUIET && !sim.cars[i].finished) {
            words[i] = BOT
            helped.add(i)
          }
        if ((frame + 1) * n > log.length) {
          const next = new Uint32Array(log.length * 2)
          next.set(log)
          log = next
        }
        log.set(words, frame * n)
        for (let i = 0; i < n; i++) inputs[i] = unpack(words[i], list[i])
        let end = false
        for (let k = 0; k < FRAME; k++) {
          sim.step(inputs)
          end = court.step() || end
        }
        frame++
        send(frame1(round, frame, frame % 30 ? 0 : checkOf(sim.save()), words))
        if (end || (frame + 1) * FRAME > LIMIT)
          home = wayHome(
            sim,
            seats.map(s => !!s.bot),
          )
      }
    },
  }
}

/** Protocol 2. `rate` is how often a packet goes out, in ms. */
export function streams({
  sim,
  seats,
  round,
  send,
  rate = 33,
  wait = WAIT,
  laps = 1,
  ranked = false,
  crossed = null,
}) {
  const tracker = followRoom(sim, seats, laps)
  const n = seats.length
  const humans = seats.flatMap((s, i) => (s.bot ? [] : [i]))
  const list = seats.map(() => ({}))
  const inputs = Array(n).fill(null)
  const lines = seats.map(s => {
    const line = stream(REST)
    if (s.bot) {
      line.set(0, BOT)
      line.end = Infinity
    }
    return {
      line,
      bot: !!s.bot,
      claim: 0,
      sent: 0,
      word: REST,
      seen: 0,
      helped: false,
      competed: false,
    }
  })
  const court = judge(
    sim,
    humans,
    seats.map(s => s.name),
    i => !seats[i].bot && lines[i].helped,
    i => !!home?.late.has(i),
    crossed,
  )
  let home = null
  let start = Infinity
  let next = 0
  let over = false
  let check = null
  const out = writer(256)
  const body = writer(256)
  const nowTick = now => Math.floor(((now - start) * HZ) / 1000)

  function drive(limit) {
    let to = limit
    for (const i of humans) to = Math.min(to, lines[i].line.end)
    while (!home && sim.tick < to) {
      const t = sim.tick
      for (let i = 0; i < n; i++) inputs[i] = unpack(lines[i].line.at(t), list[i])
      sim.step(inputs)
      tracker?.step(inputs)
      // A parked tab or a takeover at the start isn't an Elo opponent.
      // Count real progress before any automatic driving, on the server.
      if (t % 60 === 0)
        for (const i of humans)
          if (!lines[i].competed && !lines[i].helped && sim.cars[i].progress >= 25)
            lines[i].competed = true
      sim.harm?.events() // Nobody listens here.
      sim.harm?.struck()
      if (sim.tick % 240 === 0) check = [sim.tick, checkOf(sim.save())]
      if (court.step())
        home = wayHome(
          sim,
          seats.map(s => !!s.bot),
        )
    }
  }

  // Everything the others do not know yet, in one packet.
  function share() {
    let mask = 0
    // Six rovers fit into one byte. A larger field says who is in the packet at its head.
    const wide = n > 6
    if (wide) body.clear()
    else
      out
        .clear()
        .byte(7)
        .byte(round & 255)
        .byte(0)
    const to = wide ? body : out
    for (const i of humans) {
      const s = lines[i]
      if (s.sent === s.line.end) continue
      mask |= 1 << i
      putSpan(to, s.line, s.sent, s.line.end)
      s.sent = s.line.end
    }
    if (check) {
      mask |= wide ? 1 << n : 64
      to.int(check[0]).word(check[1])
      check = null
    }
    if (!mask) return
    if (wide)
      return send(
        out
          .clear()
          .byte(9)
          .byte(round & 255)
          .int(mask)
          .bytes(body.done())
          .done(),
      )
    const data = out.done()
    data[2] = mask
    send(data)
  }

  return {
    sim,
    protocol: 2,
    lines,
    get over() {
      return over
    },
    get tick() {
      return home?.from ?? sim.tick
    },
    results() {
      const rows = court.results().map(r => ({ ...r, competed: lines[r.index].competed }))
      return tracker?.apply(rows) ?? rows
    },
    go(at) {
      start = at
      for (const s of lines) s.seen = at
    },
    /** False when the message cannot come from an honest page. */
    take(seat, bytes, now) {
      const s = lines[seat]
      if (s.bot) return false
      const src = reader(bytes)
      if (src.byte() !== 6 || src.byte() !== (round & 255)) return true
      const [span, changes] = takeSpan(src, s.claim, s.word, LIMIT)
      if (src.left) return false
      const to = s.claim + span
      if (to > nowTick(now) + EARLY || to > LIMIT) return false
      const { line } = s
      // Whatever came too late counts from now on.
      let late = line.last === s.word ? null : s.word
      for (const [tick, word] of changes) {
        if (word === BOT) return false
        s.word = word
        if (tick < line.end) late = word
        else {
          if (late !== null) line.set(line.end, late)
          late = null
          line.set(tick, word)
        }
      }
      if (late !== null && to > line.end) line.set(line.end, late)
      s.claim = to
      s.seen = now
      if (to > line.end) line.end = to
      return true
    },
    /** All inputs so far and, when the race already runs, its state. */
    welcome() {
      // The next packet goes on from here for everybody.
      share()
      const data = writer(8192)
        .byte(8)
        .byte(round & 255)
      data.int(n)
      for (const s of lines) {
        const end = s.bot ? 0 : s.line.end
        data.byte(s.bot ? 1 : 0)
        if (!s.bot) putSpan(data, s.line, 0, end)
      }
      data.int(home?.from ?? sim.tick)
      if (sim.tick) data.bytes(home?.state ?? sim.save())
      return [data.done()]
    },
    /** A page that comes back counts its inputs from what the server has. */
    resume(seat) {
      const s = lines[seat]
      s.claim = s.line.end
      s.word = s.line.last === BOT ? REST : s.line.last
    },
    step(now) {
      const at = nowTick(now)
      if (!(at >= 0) || over) return
      if (home) return void (over = home.step())
      for (const i of humans) {
        const s = lines[i]
        const silent = now - s.seen > QUIET
        const fallback = ranked ? PARK : BOT
        if (silent && s.line.last !== fallback) {
          s.line.set(s.line.end, fallback)
          if (!ranked && !sim.cars[i].finished) s.helped = true
        }
        const end = silent ? at : at - wait
        if (s.line.end < end) {
          // A trickle of old packets can keep a seat alive beyond the deadline.
          // Let go of the controls instead of committing an unconfirmed turn.
          if (s.line.last !== fallback) s.line.set(s.line.end, REST)
          s.line.end = end
        }
      }
      drive(at)
      if (now < next && !home) return
      next = Math.max(next + rate, now + rate / 2)
      share()
    },
  }
}
