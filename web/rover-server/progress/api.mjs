// Career operations travel over the already authenticated connection. No
// command accepts a target player id. The tag guards against a stale tab.
import { PART_BYTES, SEALED_BYTES } from '../../rover-pack/account-code.mjs'
import { HZ } from '../../rover-pack/wire.mjs'
import { starter } from '../telegram.mjs'
import { plain } from '../../rover-pack/progress/model.mjs'
import { grantEvent } from '../../rover-pack/driver.mjs'
import { markVisit } from '../../rover-pack/visits.mjs'
import { communityQuote } from '../../rover-pack/earnings.mjs'
import { purchase, settleRace, customize } from './career.mjs'
import { describe } from './replay.mjs'
import { addVehicle } from '../../rover-pack/collection.mjs'
import { hashName, MAX_STATE } from './store.mjs'

const PAYLOAD = 768 * 1024
const HELD = 40 * 1024 * 1024
const TYPES = new Set(['finish', 'rover', 'part', 'module', 'repair', 'flag'])
const nonce = code => typeof code === 'string' && /^[a-f0-9]{32}$/.test(code)
const error = why => ({ ok: false, why })

export function progressAPI({ store, races, clock, no, notify }) {
  const db = store.progress
  const incoming = new Map()
  const budgets = new Map()
  const checking = new Set()
  let held = 0
  const invalid = () => no('request', 'Invalid progress request.')
  const busy = () => no('slow', 'Progress is queued. Trying again soon.')
  const who = () => no('who', 'Connect this device with a new link.')
  const leave = c => {
    const file = incoming.get(c)
    if (!file) return
    held -= file.size
    incoming.delete(c)
  }
  const uploading = c => (incoming.get(c)?.until ?? 0) > clock()
  function sweep() {
    const time = clock()
    for (const [c, x] of incoming) if (time >= x.until) leave(c)
    for (const [id, x] of budgets) if (time >= x.end) budgets.delete(id)
  }
  function limit(id, kind, amount, total) {
    const name = kind + id
    const t = clock()
    let x = budgets.get(name)
    if (!x || t >= x.end) budgets.set(name, (x = { end: t + 60000, n: 0 }))
    x.n += amount
    if (x.n > total) busy()
  }
  function start(c, id, m) {
    leave(c)
    const { digest, size } = m
    const file = digest !== undefined
    if (!Number.isSafeInteger(size) || size < 30 || size > (file ? SEALED_BYTES : PAYLOAD))
      invalid()
    if (file) {
      if (!hashName(digest) || !db.head(id)) invalid()
      if (db.byteSize(id, digest)) return { ok: true, have: true }
    }
    if (held + size > HELD) busy()
    limit(id, 'upload', size, 64 * 1024 * 1024)
    const bytes = Buffer.alloc(size)
    held += size
    incoming.set(c, { id, size, digest, bytes, at: 0, until: clock() + 45000 })
    return { ok: true }
  }
  async function push(c, id, m) {
    const pending = incoming.get(c)
    if (!uploading(c) || pending.id !== id) invalid()
    const { at, bytes, size, digest } = pending
    const n = Math.min(PART_BYTES, size - at)
    if (
      m.index !== at / PART_BYTES ||
      typeof m.data !== 'string' ||
      m.data.length !== Math.ceil((n * 4) / 3) ||
      !/^[a-zA-Z0-9_-]+$/.test(m.data) ||
      bytes.write(m.data, at, n, 'base64url') !== n
    ) {
      leave(c)
      invalid()
    }
    pending.at += n
    pending.until = clock() + 45000
    if (pending.at !== size) return { ok: true }
    leave(c)
    if (digest) return db.stage(id, digest, bytes) ? { ok: true } : error('full')
    let body
    try {
      body = JSON.parse(bytes.toString())
    } catch {
      invalid()
    }
    if (!['begin', 'publish', 'action'].includes(body?.task)) invalid()
    return execute(c, id, body)
  }
  async function action(c, id, op, day) {
    if (!plain(op) || !nonce(op.nonce) || !TYPES.has(op.type)) invalid()
    const received = db.receipt(id, op.nonce)
    if (received) return received
    if (typeof op.id !== 'string' || op.id.length > 24) invalid()
    if (op.type !== 'finish') {
      limit(id, 'buy', 1, 150)
      try {
        return db.apply(id, op.nonce, null, state => {
          // Two offline devices can independently both name their next
          // instance courier-2. Allocate under the same lock as the debit.
          if (op.type !== 'rover') return purchase(state, op, day)
          const garage = state.garage
          const next = addVehicle({ ...garage, fleet: { ...garage.fleet } }, op.kind)
          if (!next) return error('full-garage')
          const result = purchase(state, { ...op, id: next }, day)
          return result.ok ? { ...result, vehicle: next } : result
        })
      } catch (e) {
        if (e.code?.startsWith('ERR_SQLITE')) throw e
        return error('invalid')
      }
    }
    if (typeof op.data !== 'string' || op.data.length > 500000 || !/^[a-zA-Z0-9_-]+$/.test(op.data))
      invalid()
    if (checking.has(id) || checking.size >= 4 || races.waiting > 12) busy()
    const row = db.current(id)
    if (!row) return error('missing')
    let run
    try {
      run = describe(row.state, op, day, store.ghost)
    } catch {
      return error('invalid')
    }
    if (!run) return error('setup')
    const size = Math.max(1, Math.ceil(run.count / 30))
    limit(id, 'race', size, 100)
    limit(c.address, 'check', size, 240)
    checking.add(id)
    try {
      const result = await races.check({
        career: { run, bytes: Buffer.from(op.data, 'base64url'), time: op.time },
      })
      if (!db.allowed(id, c.key)) who()
      if (!result || result.proof?.length !== 32 || !(result.ticks > 0)) return error('replay')
      return db.apply(
        id,
        op.nonce,
        result.proof,
        state => settleRace(state, result.run, day),
        (result.ticks * 1000) / HZ,
      )
    } finally {
      checking.delete(id)
    }
  }
  async function execute(c, id, m) {
    const day = Math.floor(clock() / 86400000)
    let result
    if (m.task === 'begin') {
      limit(id, 'begin', 1, 8)
      if (!plain(m.state) || Buffer.byteLength(JSON.stringify(m.state)) > MAX_STATE) invalid()
      try {
        result = db.begin(id, c.mini ? starter(m.state) : m.state)
      } catch (e) {
        if (e.code?.startsWith('ERR_SQLITE')) throw e
        invalid()
      }
    } else if (m.task === 'publish') {
      limit(id, 'edit', 1, 90)
      if (!Number.isSafeInteger(m.rev) || !plain(m.patch)) invalid()
      try {
        result = db.publish(id, m.rev, m.files, state => customize(state, m.patch))
      } catch (e) {
        if (e.code?.startsWith('ERR_SQLITE')) throw e
        return error('change')
      }
    } else if (m.task === 'action') result = await action(c, id, m.entry, day)
    else invalid()
    if (result.ok && !result.again) notify(id, result.rev)
    return result
  }
  async function request(c, m) {
    if (!c.open || !c.key || !c.same || c.version !== 2 || !c.player || c.player.tag !== m.tag)
      who()
    const id = c.player.id
    if (!db.allowed(id, c.key)) who()
    if (c.room?.status === 'racing') busy()
    if (m.task === 'head') {
      limit(id, 'head', 1, 150)
      let head = db.head(id)
      const visitAt = m.visit === true && head ? clock() : null
      if (visitAt !== null) {
        // Use a reserved, server-generated receipt. The career update and
        // the receipt commit together, even on concurrent device sign-ins.
        const day = Math.floor(visitAt / 86400000)
        const saved = db.apply(id, 'visit/' + day, null, state =>
          markVisit(state.book, state, day, grantEvent) ? { ok: true } : error('visited'),
        )
        if (saved.ok && !saved.again) {
          notify(id, saved.rev)
          head = db.head(id)
        }
      }
      return {
        ...(head ?? { rev: 0 }),
        linked: !!c.mini || db.linked(id),
        ...(visitAt !== null ? { visitAt } : {}),
      }
    }
    if (m.task === 'read') {
      limit(id, 'read', 1, 90)
      const row = db.current(id)
      if (!row) return { rev: 0 }
      return { ...row, vault: db.vault(id) }
    }
    if (m.task === 'start') return start(c, id, m)
    if (m.task === 'push') return push(c, id, m)
    if (m.task === 'pull') {
      if (
        !hashName(m.digest) ||
        !Number.isSafeInteger(m.index) ||
        m.index < 0 ||
        m.index >= Math.ceil(SEALED_BYTES / PART_BYTES)
      )
        invalid()
      if (c.wire.late > 256 * 1024) busy()
      const row = db.current(id)
      if (!row || !Object.values(row.files).includes(m.digest))
        no('stale', 'A newer save is available.')
      const at = m.index * PART_BYTES
      const size = db.byteSize(id, m.digest)
      if (!size || at >= size) invalid()
      limit(id, 'download', Math.min(PART_BYTES, size - at), 96 * 1024 * 1024)
      return {
        size,
        data: Buffer.from(db.part(id, m.digest, at, PART_BYTES)).toString('base64url'),
      }
    }
    return execute(c, id, m)
  }
  // Invoked only by store.record, inside the same transaction as accepting
  // a unique, verified finish. No network method dispatches to mapFinish.
  function mapFinish(facts) {
    const { player, key, proof, time, track, rank } = facts
    if (!db.allowed(player, key)) return null
    const amounts = communityQuote(facts)
    if (!amounts) return null
    const award = { ...amounts, mode: 'map', track, time, place: rank }
    if (!db.head(player)) return { local: true, award }
    let row = null
    const saved = db.apply(player, 'map/' + track + '/' + proof, null, state => {
      row = grantEvent(state.book, state.credits, award)
      if (!row) return { ok: false, why: 'race' }
      state.credits = row.balance
      return { ok: true, earned: row.credits }
    })
    return saved.ok && row ? { row, rev: saved.rev } : null
  }
  return {
    request,
    mapFinish,
    leave,
    uploading,
    sweep,
    erase(id) {
      for (const [c, x] of incoming) if (id === x.id) leave(c)
    },
  }
}
