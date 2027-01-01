// Visual-only positions for independent runs on today's circuit. No peer
// enters the simulation. The verifier accepts only inputs, never these poses.
import { daily, DAILY_RIVALS, today } from '../rover-pack/calendar.mjs'
import { KINDS } from '../rover-pack/kinds.mjs'
import { LIMIT, HZ } from '../rover-pack/wire.mjs'

const CAPACITY = DAILY_RIVALS + 1 // up to 100 other drivers in view
const MAX_AGE = 2500
const SEND_MS = 240 // one broadcast per 250 ms lobby step
const SAMPLE_MS = 135
const LIMIT_QUEUE = 32 * 1024 // drop visual frames before delaying game messages

/** One canonical path point on the server's own road. The client cannot
 * place a model anywhere else in the world or attach its own text to it. */
export function readDayPoint(packet, track, last, now) {
  if (!Array.isArray(packet) || packet.length !== 7 || !packet.every(Number.isSafeInteger)) return
  const [tick, along, side, lift, yaw, pitch, roll] = packet
  if (
    tick < 0 ||
    tick > LIMIT ||
    along < 0 ||
    along > Math.ceil(track.length * 100) ||
    Math.abs(side) > 1200 ||
    lift < -125 ||
    lift > 750 ||
    Math.abs(yaw) > 315 ||
    Math.abs(pitch) > 315 ||
    Math.abs(roll) > 315
  )
    return
  const s = along * 0.01
  const d = side * 0.01
  if (last) {
    const elapsed = Math.max(0, now - last.at)
    if (elapsed < SAMPLE_MS) return
    // Control packets may coalesce. Allow generous short bursts and a
    // restart at the grid, but never a jump halfway around the circuit.
    const gap = Math.abs(last.s - s)
    const distance = Math.min(gap, track.length - gap)
    const fromStart = Math.min(s, track.length - s)
    const restart = tick < last.tick && tick < HZ && fromStart < 6
    if (
      !restart &&
      (tick < last.tick ||
        tick - last.tick > (elapsed * 0.001 + 1) * HZ ||
        distance > 3 + elapsed * 0.036)
    )
      return
  }
  const road = track.sample(s, d)
  if (Math.abs(d) > road.width + 2.5) return
  const pos = [
    Math.round(road.x * 100),
    Math.round(road.y * 100) + lift,
    Math.round(road.z * 100),
    yaw,
    pitch,
    roll,
  ]
  return { at: now, tick, s, pos }
}

export function dailyRelay({ world, date, need, put, busy }) {
  const active = new Map() // one seat per player, including across tabs
  const groups = new Set()
  let revision = 0
  let circuit = null
  let next = 0
  function road(day) {
    if (circuit?.day !== day) {
      const desc = daily(day, world.list.length)
      circuit = { day, track: desc.track, road: world.track({ track: desc.track, day }) }
    }
    return circuit
  }
  function leave(c) {
    const p = c.daily
    if (!p) return
    c.daily = null
    active.delete(p.id)
    p.group.members.delete(p)
    p.group.dirty = true
    if (!p.group.members.size) groups.delete(p.group)
  }
  function receive(c, m, time) {
    if (!c.same || c.version !== 2 || !c.key || c.room) return
    if (m.leave === true) return leave(c)
    const day = today(date())
    if (
      m.day !== day ||
      !Number.isInteger(m.skin) ||
      m.skin < 0 ||
      m.skin > 7 ||
      !Number.isInteger(m.kind) ||
      !KINDS[m.kind]
    )
      return
    const course = road(day)
    if (m.track !== course.track) return
    let p = c.daily
    if (p && (p.day !== day || p.id !== c.player?.id)) {
      leave(c)
      p = null
    }
    const point = readDayPoint(m.pose, course.road, p?.point, time)
    if (!point) return
    if (!p) {
      const player = need(c)
      if (!player || active.has(player.id) || busy(player.id)) return
      let group
      for (const g of groups)
        if (g.day === day && g.members.size < CAPACITY) {
          group = g
          break
        }
      if (!group) {
        group = { day, members: new Set(), dirty: true }
        groups.add(group)
      }
      p = c.daily = {
        c,
        id: player.id,
        tag: player.tag,
        group,
        day,
        skin: m.skin,
        kind: m.kind,
        version: 0,
      }
      active.set(p.id, p)
      group.members.add(p)
      group.dirty = true
    }
    // Keep the wire identity stable throughout a run, including its livery.
    p.point = point
  }
  function step(time) {
    if (!active.size || time < next) return
    next = time + SEND_MS
    const day = today(date())
    for (const p of active.values()) {
      if (
        p.day !== day ||
        !p.c.open ||
        p.c.room ||
        p.id !== p.c.player?.id ||
        time - p.point.at > MAX_AGE
      )
        leave(p.c)
    }
    for (const group of groups) {
      const members = [...group.members]
      if (group.dirty) {
        group.rev = ++revision
        group.dirty = false
        group.roster = members.map(p => [p.tag, p.c.player.name, p.skin, p.kind])
      }
      // A lone participant needs only one update. Two packets shared by
      // every socket keep CPU cost linear even when the field fills up.
      const frame = members.map(p => p.point.pos)
      const event = { type: 'day-live', day, rev: group.rev, frame }
      let plain, full
      for (const p of members) {
        if (p.c.wire.late > LIMIT_QUEUE) continue
        if (p.version !== group.rev) {
          full ??= JSON.stringify({ op: 'event', event: { ...event, roster: group.roster } })
          put(p.c, full)
          p.version = group.rev
        } else if (members.length > 1) {
          plain ??= JSON.stringify({ op: 'event', event })
          put(p.c, plain)
        }
      }
    }
  }
  return { receive, step, leave, count: day => (circuit?.day === day ? active.size : 0) }
}
