// A running race on the server: the simulation, the inputs and what goes out.
//
// Two ways to talk about the same race:
//   frames()   protocol 1, the published page: 30 frames a second, and the
//              input of a player counts from the moment it arrives.
//   streams()  protocol 2: a player says from which tick an input holds. The
//              server passes it on at once and lets the slowest line be up to
//              WAIT late before it drives on without it. So a short stall
//              never corrects the rover of the player who has it.
import {
  BOT,
  FRAME,
  HZ,
  LIMIT,
  REST,
  checkOf,
  frame1,
  history1,
  putSpan,
  reader,
  snapshot1,
  stream,
  takeSpan,
  unpack,
  writer,
} from '../rover-pack/wire.mjs'

export const WAIT = 0.5 * HZ // a late input still counts for its own tick
export const QUIET = 1500 // ms without a word before a bot drives
const EARLY = 1.5 * HZ // no honest page is further ahead than this
const TAIL = 1.2 * HZ // the race runs on after the last player has finished
const PATIENCE = 45 * HZ // for the others after the first player has finished

/** When a race is over and who came where. Shared by both ways. */
function judge(sim, humans, names, helped) {
  let end = 0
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
        const at = humans.filter(i => cars[i].finished > 0)
        if (at.length && at.length === humans.length) end = tick + TAIL
        else if (at.length) {
          const first = Math.min(...at.map(i => cars[i].finished)) * HZ
          if (tick >= first + PATIENCE) end = tick
        }
      }
      return end > 0 && tick >= end
    },
    results: () =>
      sim.cars
        .map((c, index) => ({
          index,
          name: names[index],
          place: c.place,
          finished: c.finished,
          bestLap: c.bestLap,
          progress: c.progress,
          dnf: !c.finished,
          // Survival: the lap on which this rover was out.
          out: c.out ? (sim.survival?.lapOf(index) ?? 1) : 0,
          // A bot drove for this person for a while: no time for the tables.
          helped: helped(index),
        }))
        .sort((a, b) => a.place - b.place),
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
  )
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
      out.push(snapshot1(round, frame, sim.save()))
      return out
    },
    step(now) {
      while (!over && now >= start + ((frame + 1) * FRAME * 1000) / HZ) {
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
        for (let k = 0; k < FRAME; k++) {
          sim.step(inputs)
          over = court.step() || over
        }
        frame++
        send(frame1(round, frame, frame % 30 ? 0 : checkOf(sim.save()), words))
        if ((frame + 1) * FRAME > LIMIT) over = true
      }
    },
  }
}

/** Protocol 2. `rate` is how often a packet goes out, in ms. */
export function streams({ sim, seats, round, send, rate = 33, wait = WAIT }) {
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
    return { line, bot: !!s.bot, claim: 0, sent: 0, word: REST, seen: 0, helped: false }
  })
  const court = judge(
    sim,
    humans,
    seats.map(s => s.name),
    i => !seats[i].bot && lines[i].helped,
  )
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
    while (!over && sim.tick < to) {
      const t = sim.tick
      for (let i = 0; i < n; i++) inputs[i] = unpack(lines[i].line.at(t), list[i])
      sim.step(inputs)
      sim.harm?.events() // Nobody listens here.
      sim.harm?.struck()
      over = court.step()
      if (sim.tick % 240 === 0) check = [sim.tick, checkOf(sim.save())]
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
      mask += 2 ** i
      putSpan(to, s.line, s.sent, s.line.end)
      s.sent = s.line.end
    }
    if (check) {
      mask += wide ? 2 ** n : 64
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
      return sim.tick
    },
    results: court.results,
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
      data.int(sim.tick)
      if (sim.tick) data.bytes(sim.save())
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
      for (const i of humans) {
        const s = lines[i]
        if (now - s.seen > QUIET && s.line.last !== BOT) {
          s.line.set(s.line.end, BOT)
          if (!sim.cars[i].finished) s.helped = true
        }
        if (s.line.end < at - wait) s.line.end = at - wait
      }
      drive(at)
      if (now < next && !over) return
      next = Math.max(next + rate, now + rate / 2)
      share()
    },
  }
}
