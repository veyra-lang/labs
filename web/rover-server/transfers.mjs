// One sender, one destination device, no account merges. Public metadata
// comes from SQLite. The encrypted save is short-lived and never interpreted
// here, so no local field can change matchmaking, a rank, or a verified record.
import { PART_BYTES, SEALED_BYTES, TRANSFER_TTL } from '../rover-pack/account-code.mjs'

const PROCESS_BYTES = 96 * 1024 * 1024
const MAX_LINKS = 128
const digest = s => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s)
const bad = 'This code expired or was already used. Make a new code on the other device.'
const slow = 'Too many requests. Try again in a minute.'

export function transfers({ store, clock, no, need }) {
  const slots = new Map()
  const proofs = new Map()
  const addresses = new Map()
  let held = 0
  let clearAt = 0
  let checkAt = 0
  function drop(entry) {
    if (!entry) return
    slots.delete(entry.owner)
    proofs.delete(entry.proof)
    held -= entry.size
    entry.parts.length = 0
  }
  function sweep() {
    const time = clock()
    if (time >= clearAt) {
      addresses.clear()
      clearAt = time + 60_000
    }
    if (time < checkAt) return
    checkAt = time + 2000
    for (const t of slots.values()) if (t.until <= time) drop(t)
  }
  function use(c, cost) {
    const n = (addresses.get(c.address) ?? 0) + cost
    if (n > 96) no('slow', slow)
    addresses.set(c.address, n)
  }
  function leave(c) {
    // A complete, unclaimed transfer works after the original tab closes.
    for (const t of slots.values()) if ((!t.ready && t.from === c.id) || t.to === c.id) drop(t)
  }
  function owner(c) {
    const p = c.player
    if (!p || !c.key || p.id !== store.byKey(c.key)?.id) no('who', 'Connect your profile first.')
    return p.id
  }
  const uploading = c => {
    const t = slots.get(c.player?.id)
    return !!t && t.from === c.id && !t.ready && t.until > clock()
  }
  function request(c, m) {
    sweep()
    const { task, proof } = m
    if (!c.same || c.version !== 2 || !c.key || !c.open || c.room)
      no('busy', 'Return to the garage and reconnect.')
    if (!digest(proof)) no('code', bad)
    if (task === 'begin') {
      use(c, 14)
      const { size } = m
      if (!Number.isSafeInteger(size) || size < 30 || size > SEALED_BYTES)
        no('size', 'Save too large.')
      const id = need(c).id
      if (id !== owner(c) || !store.progress.allowed(id, c.key))
        no('who', 'Use a link from the device with the original save.')
      const old = slots.get(id)
      if (proofs.has(proof)) no('code', bad)
      if ((!old && slots.size >= MAX_LINKS) || held + size - (old?.size ?? 0) > PROCESS_BYTES)
        no('full', 'Transfers are busy. Try again soon.')
      drop(old)
      const t = { proof, size, owner: id, from: c.id, parts: [], until: clock() + TRANSFER_TTL }
      held += size
      slots.set(id, t)
      proofs.set(proof, t)
      return { ok: true }
    }
    const t = proofs.get(proof)
    if (task === 'state' || task === 'cancel') {
      use(c, 1)
      if (!t || t.owner !== owner(c) || t.until <= clock()) return { active: false }
      if (task === 'cancel') drop(t)
      return {
        active: task !== 'cancel',
        receiving: !!t.to,
        remaining: Math.max(0, t.until - clock()),
      }
    }
    if (task === 'peek' || task === 'claim') use(c, 5)
    if (!t || t.until <= clock()) no('code', bad)
    if (task === 'push') {
      if (!uploading(c) || t.owner !== c.player?.id || t.from !== c.id || t.ready) no('code', bad)
      const index = t.parts.length
      const bytes = Math.min(PART_BYTES, t.size - index * PART_BYTES)
      if (
        m.index !== index ||
        typeof m.data !== 'string' ||
        m.data.length !== Math.ceil((bytes * 4) / 3) ||
        !/^[A-Za-z0-9_-]+$/.test(m.data)
      )
        no('part', 'Incomplete save. Start again.')
      t.parts.push(Buffer.from(m.data, 'base64url'))
      if (t.parts.length * PART_BYTES >= t.size) {
        t.ready = true
        t.until = clock() + TRANSFER_TTL
      }
      return { ok: true }
    }
    if (!t.ready) no('code', bad)
    if (task === 'peek' || task === 'claim') {
      if (t.to) no('code', bad)
      const p = store.byId(t.owner)
      if (!p) {
        drop(t)
        no('code', bad)
      }
      if (task === 'peek')
        return {
          tag: p.tag,
          name: p.name,
          skin: p.skin,
          avatar: store.avatar(p.id),
          size: t.size,
          remaining: t.until - clock(),
        }
      if (c.player?.id === p.id && m.refresh !== true)
        no('same', 'This account is already on this device.')
      if (!digest(m.device)) no('device', 'Make a new device key.')
      const hash = Buffer.from(m.device, 'base64url')
      const previous = store.byKey(hash)
      if (m.refresh === true) {
        // Re-importing a newer local save may only reuse a device already
        // bound to the same player. No extra device credential is issued.
        if (previous?.id !== p.id) no('device', 'This device is no longer linked.')
        t.refresh = true
      } else if (previous) no('device', 'Make a new device key.')
      // Only this connection can finish. Claiming consumes the code even
      // if validation, a storage quota or the connection then interrupts it.
      t.to = c.id
      t.device = hash
      t.next = 0
      t.until = clock() + TRANSFER_TTL
      return { size: t.size, tag: p.tag }
    }
    if (t.to !== c.id) no('code', bad)
    if (task === 'discard') {
      drop(t)
      return { ok: true }
    }
    if (task === 'pull') {
      if (m.index !== t.next || t.next >= t.parts.length)
        no('part', 'Incomplete save. Start again.')
      if (c.wire.late > 256 * 1024) no('slow', slow)
      return { data: t.parts[t.next++].toString('base64url') }
    }
    if (task === 'commit') {
      if (t.next !== t.parts.length) no('part', 'Finish downloading the save first.')
      const ok = t.refresh
        ? store.byKey(t.device)?.id === t.owner
        : store.addDevice(t.owner, t.device)
      if (ok && t.refresh) store.progress.grant(t.device)
      drop(t)
      if (!ok) no('device', 'Could not add this device. Your current account is safe.')
      return { ok: true }
    }
    no('code', bad)
  }
  return { request, uploading, leave, sweep, erase: id => drop(slots.get(id)) }
}
