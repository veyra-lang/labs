// Room invitations are ephemeral and scoped to accounts. A card never
// broadcasts a private code. Only the selected recipient may redeem it.
import { randomBytes } from 'node:crypto'

const TTL = 120000
const fail = why => ({ ok: false, why })

export function invitations({ clock, people, rooms, store, say }) {
  const tickets = new Map()
  const inbox = new Map()
  const last = new Map()
  let next = 0
  const emit = (c, event) => c.open && c.same && c.version === 2 && say(c, { op: 'event', event })
  const notify = (id, event) => {
    for (const c of people.get(id) ?? []) emit(c, event)
  }
  const state = room => {
    if (
      !room ||
      !room.private ||
      room.version !== 2 ||
      rooms.get(room.code) !== room ||
      room.status !== 'lobby' ||
      room.deadline !== Infinity
    )
      return 'closed'
    if (room.seats.filter(s => !s.left).length >= room.settings.seats) return 'full'
    return null
  }
  const check = t => {
    if (clock() >= t.until) return 'expired'
    if (t.room.seats.some(s => s.player === t.to && !s.left)) return 'joined'
    if (!t.room.seats.some(s => s.player === t.from && !s.left && s.line)) return 'closed'
    if (t.room.banned.has(t.to)) return 'closed'
    if (t.track !== t.room.settings.track || t.laps !== t.room.settings.laps) return 'changed'
    return state(t.room)
  }
  const card = t => ({
    type: 'invitation',
    ticket: t.ticket,
    to: t.recipient,
    from: { tag: t.tag, name: t.name },
    track: t.track,
    laps: t.laps,
    ttl: Math.max(0, t.until - clock()),
  })
  const end = (t, reason) => {
    if (!tickets.delete(t.ticket)) return
    const box = inbox.get(t.to)
    box.delete(t)
    if (!box.size) inbox.delete(t.to)
    notify(t.to, { type: 'invitation-end', ticket: t.ticket, reason })
    notify(t.from, {
      type: 'invitation-status',
      ticket: t.ticket,
      tag: t.recipient,
      code: t.room.code,
      reason,
    })
  }
  function deliver(c) {
    if (!c.player || !c.same) return
    for (const t of inbox.get(c.player.id) ?? []) {
      const reason = check(t)
      if (reason) end(t, reason)
      else emit(c, card(t))
    }
  }
  function request(c, m) {
    if (!c.open || !c.key || !c.same || c.version !== 2 || !c.player) return fail('profile')
    const from = c.player.id
    const action = m.action
    if (action === 'accept' || action === 'decline') {
      const t = tickets.get(m.ticket)
      if (!t || t.to !== from || c.player.tag !== t.recipient) return fail('expired')
      const reason = check(t)
      if (reason) {
        end(t, reason)
        return fail(reason)
      }
      if (action === 'decline') {
        end(t, 'declined')
        return { ok: true }
      }
      if (!store.follows(t.from, from) || !store.follows(from, t.from)) {
        end(t, 'closed')
        return fail('friend')
      }
      if (c.room || [...(people.get(from) ?? [])].some(l => l.room)) return fail('busy')
      // The normal join path still checks bans, identity and capacity.
      end(t, 'accepted')
      return { ok: true, code: t.room.code }
    }
    if (
      action !== 'send' ||
      !c.seat ||
      c.seat.left ||
      c.seat.player !== from ||
      c.room?.code !== m.code
    )
      return fail('room')
    const room = c.room
    const reason = state(room)
    if (reason) return fail(reason)
    if (typeof m.tag !== 'string' || !/^[A-Z2-9]{5}$/.test(m.tag)) return fail('friend')
    const player = store.byTag(m.tag)
    if (
      !player ||
      player.id === from ||
      !store.follows(from, player.id) ||
      !store.follows(player.id, from)
    )
      return fail('friend')
    const to = player.id
    if (room.banned.has(to)) return fail('closed')
    if (room.seats.some(s => s.player === to && !s.left)) return fail('joined')
    const box = inbox.get(to) ?? new Set()
    for (const t of box) {
      const old = check(t)
      if (old) end(t, old)
      else if (room === t.room) return { ok: true, waiting: true, ttl: t.until - clock() }
    }
    const pair = from + '/' + to
    const at = clock()
    if (at < (last.get(pair) ?? 0) || box.size >= 4 || tickets.size >= 2048 || last.size >= 8192)
      return fail('slow')
    const ticket = randomBytes(12).toString('base64url')
    const t = {
      ticket,
      from,
      to,
      tag: c.player.tag,
      name: c.player.name,
      recipient: m.tag,
      room,
      until: at + TTL,
      track: room.settings.track,
      laps: room.settings.laps,
    }
    tickets.set(ticket, t)
    box.add(t)
    inbox.set(to, box)
    last.set(pair, at + 45000)
    const event = card(t)
    notify(to, event)
    return { ok: true, ticket, ttl: TTL, online: !!people.get(to)?.size }
  }
  function sweep() {
    const time = clock()
    if (time < next) return
    next = time + 1000
    for (const t of tickets.values()) {
      const reason = check(t)
      if (reason) end(t, reason)
    }
    for (const [key, until] of last) if (time >= until) last.delete(key)
  }
  return {
    request,
    deliver,
    sweep,
    unfriend(a, b) {
      for (const t of tickets.values())
        if ((t.from === a && t.to === b) || (t.from === b && t.to === a)) end(t, 'closed')
    },
    erase(id) {
      for (const t of tickets.values()) if (t.from === id || t.to === id) end(t, 'closed')
    },
    get size() {
      return tickets.size
    },
  }
}
