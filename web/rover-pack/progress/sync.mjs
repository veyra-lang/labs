// One account, one append-only economic journal per device. Appearance and
// private files merge independently, against the last confirmed revision.
// Never replace an in-progress race, editor, or another tab's pinned save.
import { ACTIVE, LEGACY, BOOK, FLEET, SYNC, slotName, freshSlot } from '../slots.mjs'
import { snapshot } from '../account-save.mjs'
import { clientAccount } from '../mini/identity.mjs'
import {
  appearance,
  changes,
  copy,
  career,
  equal,
  installCareer,
  readCareer,
  reconcile,
} from './model.mjs'
import { validManifest } from './index-files.mjs'
import { raceProof } from './proof.mjs'
import { visitSession } from '../visit-session.mjs'
import {
  files,
  write,
  backup,
  previous,
  stageFiles,
  recoverFiles,
  stash,
  recoverDrive,
  forget,
} from './files.mjs'

const MARK = slotName(SYNC)
const clean = (tag, rev = 0) => ({ v: 1, tag, rev, base: {}, files: {}, queue: [] })
const stopped = () => Object.assign(Error('Sync paused.'), { why: 'paused' })
const stale = () => Object.assign(Error('Progress changed.'), { why: 'stale' })
const blocked = () => Object.assign(Error('Can’t save on this device.'), { why: 'storage' })
const inactive = () => Object.assign(Error('Connect to sync progress.'), { why: 'offline' })
const JOURNAL = 'rover-rally-sync-'
const number = n => Number.isSafeInteger(n) && n >= 0
const labels = {
  loading: 'Syncing…',
  sent: 'Synced',
  queued: 'Sync pending',
  local: 'On this device',
  storage: 'Check storage',
  who: 'Link device again',
  full: 'Cloud storage full',
  paused: 'Sync pending',
  conflict: 'Local copy saved',
  offline: 'Saved offline',
}

export function progress(host, pack) {
  const { net, garage } = pack
  const store = garage.store
  const visits = (pack.visits = visitSession(host, pack, MARK))
  if (!store || !net?.progress || !globalThis.crypto?.subtle) return
  const me = host.profile()
  let meta = null
  const text = () => (meta ? JSON.stringify(meta) : undefined)
  try {
    const raw = store.getItem(MARK)
    if (raw) {
      meta = JSON.parse(raw)
      if (
        meta.v !== 1 ||
        !number(meta.rev) ||
        !Array.isArray(meta.queue) ||
        !meta.tag ||
        !validManifest(meta.files) ||
        !meta.base
      )
        throw blocked()
    }
  } catch {
    host.notice('Could not read the sync queue. Your local garage is safe.')
    return
  }
  let state = meta ? 'queued' : 'local',
    dirty = null,
    updated = 0,
    seen = 0
  let scheduled,
    working,
    after = false,
    quiet = false,
    delay = 1000
  let caughtUp = false,
    restoreChecked = false,
    waitingForScreen = false,
    confirmedAt = -1
  // Reserve room for menu traffic and ping in the control-message budget.
  // Normal edits fit in the burst. Large galleries cannot starve race traffic.
  let requestAt = 0
  async function pace() {
    const now = performance.now()
    const at = Math.max(now - 8 * 115, requestAt)
    requestAt = at + 115
    if (at > now) await new Promise(resolve => setTimeout(resolve, at - now))
  }
  const listeners = new Set()
  const active = () => !!(net.state.features.progress && net.me?.tag && net.state.link === 'on')
  const local = () => readCareer(career(me, pack.profile, garage.all))
  const ready = () => (!garage.first || clientAccount?.pending) && !garage.switching && !store.stale
  const canChange = () =>
    clientAccount?.pending ||
    (['home', 'player', 'online', 'circuits', 'circuit', 'tables', 'award', 'standings'].includes(
      host.screen(),
    ) &&
      !host.ui.querySelector('dialog[open]:not(.account-sheet)') &&
      !net.room)
  const busy = () =>
    ['race', 'loading', 'pause', 'replay', 'photo'].includes(host.screen()) ||
    net.room?.status === 'racing'
  function report(next) {
    if (state === next) return
    state = next
    for (const f of listeners) f()
  }
  function schedule(ms = 320) {
    clearTimeout(scheduled)
    if (clientAccount?.pending) return // the explicit opening flush owns this transaction
    if (!active() || !ready()) {
      if (meta && !active()) report('offline')
      return
    }
    if (busy() || (waitingForScreen && !canChange())) {
      waitingForScreen = true
      return
    }
    scheduled = setTimeout(() => {
      void flush().catch(() => {})
    }, ms)
  }
  function changed() {
    if (!meta || quiet) return
    updated++
    report('queued')
    schedule()
  }
  store.observe(keys => {
    if (keys.some(k => k !== MARK)) changed()
  }, text)
  const persist = () => {
    if (!store.mark(text() ?? null)) throw blocked()
  }
  const packed = new Set()
  async function compact(op) {
    if (!op?.data || packed.has(op) || !meta || (op.data.length < 8192 && meta.queue.length < 5))
      return
    packed.add(op)
    try {
      await stash(op)
      if (!meta?.queue.includes(op)) {
        await forget([op])
        return
      }
      const data = op.data
      delete op.data
      try {
        persist()
      } catch {
        op.data = data
      }
    } catch {
      /* The complete inputs are still in the synchronous save. */
    } finally {
      packed.delete(op)
    }
  }
  function record(change) {
    if (!meta || quiet || garage.first) return
    const op = { ...copy(change), nonce: freshSlot() }
    meta.queue.push(op)
    changed()
    // The first write is synchronous with the credits. Only replace the
    // input bytes by a reference after IndexedDB has committed them.
    if (op.data) queueMicrotask(() => compact(op))
    return () => {
      const k = meta?.queue.indexOf(op) ?? -1
      if (k >= 0) meta.queue.splice(k, 1)
    }
  }
  function finish(race) {
    if (!meta) return
    try {
      const op = raceProof(race, garage.current)
      if (op) record(op)
    } catch {
      report('storage')
      host.notice('Couldn’t queue this race. Keep this device’s save.')
    }
  }
  function file(...keys) {
    if (!meta) return
    for (const key of keys) dirty?.add(key)
    changed()
  }
  function current(tag) {
    if (!active() || net.me.tag !== tag || (meta && meta.tag !== tag)) throw inactive()
    if (!store.current()) throw blocked()
  }

  async function reconcileOnce(force, signal) {
    if (!active()) throw inactive()
    if (!ready() || busy() || (!force && waitingForScreen && !canChange())) throw stopped()
    waitingForScreen = false
    const tag = net.me.tag
    current(tag)
    const call = async (task, payload = {}) => {
      await pace()
      signal?.throwIfAborted()
      current(tag)
      if (busy()) throw stopped()
      const out = await net.progress({ ...payload, task, tag })
      if (
        out?.ok === false &&
        task !== 'action' &&
        task !== 'publish' &&
        task !== 'begin' &&
        task !== 'push'
      )
        throw Object.assign(Error('Progress is queued.'), { why: out.why })
      return out
    }
    const head = await call('head', { visit: !document.hidden })
    visits.confirm(head)
    // A new WebView can have an empty local garage even when the player
    // owns many vehicles elsewhere. Never import an empty starter in its place.
    const restoring = clientAccount?.pending && garage.first
    if (clientAccount && (!head.linked || !number(head.rev) || head.rev < clientAccount.rev))
      throw stale()
    if (restoring && !head.rev) {
      if (meta?.rev || meta?.queue?.length) throw stale()
      return
    }
    if (!meta && !head.rev && !head.linked && !head.requireSync) {
      visits.local(true)
      if (!force) {
        caughtUp = true
        return report('local')
      }
    }
    if (
      !force &&
      meta?.rev &&
      head.rev === meta.rev &&
      confirmedAt === updated &&
      !meta.queue.length &&
      seen <= meta.rev
    ) {
      caughtUp = true
      return report('sent')
    }
    current(tag)
    report('loading')
    if (!restoreChecked) {
      await recoverFiles(meta?.marker)
      restoreChecked = true
    }
    let importLocal = false
    if (!head.rev) {
      if (meta?.rev > 0) throw Object.assign(Error('The linked save is missing.'), { why: 'who' })
      // Commit the baseline once. A lost answer is safe: the next read
      // finds the server revision, and does not repeat the import.
      const first = local()
      const init = { ...clean(tag), base: appearance(first.garage) }
      const old = meta
      meta = init
      try {
        persist()
      } catch (e) {
        meta = old
        throw e
      }
      const got = await write(call, { task: 'begin', state: first }, signal)
      if (!got.ok && got.why !== 'exists')
        throw Object.assign(Error('Couldn’t link this save.'), got)
      importLocal = got.why === 'exists'
      // New linked and mini-app careers had no row at the first lookup.
      if (!document.hidden && (head.linked || head.requireSync || importLocal))
        visits.confirm(await call('head', { visit: true }))
    }
    if (!meta) {
      importLocal = true
      meta = clean(tag)
      meta.unbased = true
      persist()
    }
    if (meta.unbased) importLocal = true
    const count = meta.queue.length
    const queue = meta.queue.slice(0, count)
    const denied = [],
      added = new Set(),
      aliases = new Map(),
      refused = new Set(),
      fitted = new Set()
    let lastPurchase
    for (const entry of queue) {
      const op = { ...entry }
      if (op.type !== 'rover') {
        if (refused.has(entry.id)) continue
        op.id = aliases.get(entry.id) ?? entry.id
      }
      if (op.type === 'finish' && !op.data) {
        op.data = await recoverDrive(op)
        if (!op.data) throw blocked()
      }
      const got = await write(call, { task: 'action', entry: op }, signal)
      if (!got.ok) {
        if (['early', 'stale', 'slow', 'busy', 'full', 'missing'].includes(got.why))
          throw Object.assign(Error('Progress is queued.'), got)
        if (got.why !== 'duplicate') denied.push({ type: op.type, id: op.id, reason: got.why })
        if (op.type === 'rover') refused.add(entry.id)
      } else if (op.type === 'rover') {
        aliases.set(entry.id, got.vehicle)
        added.add(got.vehicle)
        lastPurchase = got.vehicle
      } else if (got.spent && (op.type === 'part' || op.type === 'module')) {
        const line = op.type === 'module' ? 'module' : op.key.split(':')[0]
        fitted.add(op.id + '/build/' + (line === 'tires' ? 'tire' : line))
      }
    }
    const remote = await call('read')
    current(tag)
    if (!remote?.rev || remote.rev < meta.rev) throw stale()
    if (meta.queue.length !== count) throw stale()
    const when = updated
    const here = restoring ? null : local()
    const theirs = appearance(remote.state.garage)
    const from = here ? appearance(here.garage) : {}
    const ours = {}
    for (const [key, v] of Object.entries(from)) {
      if (key === 'current') {
        ours.current = refused.has(v) ? theirs.current : (aliases.get(v) ?? v)
        continue
      }
      const id = key.split('/')[0]
      if (!refused.has(id)) ours[(aliases.get(id) ?? id) + key.slice(id.length)] = v
    }
    const base = { ...meta.base }
    // A purchase equips its part immediately. A subsequent offline change
    // back to stock must survive even if it matches the pre-purchase setup.
    if (lastPurchase && theirs.current === lastPurchase) base.current = lastPurchase
    for (const key of fitted) base[key] = theirs[key]
    // A purchased chassis may already have been configured offline.
    for (const [key, v] of Object.entries(theirs))
      if (added.has(key.split('/')[0]) && !(key in base)) base[key] = v
    const look = importLocal ? { next: theirs, conflicts: [] } : reconcile(base, ours, theirs)
    const patch = changes(theirs, look.next)
    for (const key of Object.keys(patch)) {
      // Wear and damage of a validated drive are resolved by the server.
      if (!(key in theirs) || key.endsWith('/damage')) delete patch[key]
    }
    const changedFiles = await files({ call, tag, meta, remote, store, me, dirty, signal })
    const { restore, warnings } = changedFiles
    if (when !== updated || !ready()) throw stale()
    const style = Object.keys(patch).length
    const include = !equal(changedFiles.files, remote.files)
    const publish = async updates =>
      write(
        call,
        {
          task: 'publish',
          rev: remote.rev,
          patch: updates,
          ...(include ? { files: changedFiles.files } : {}),
        },
        signal,
      )
    let final = remote
    if (style || include) {
      let done = await publish(patch)
      if (!done.ok && done.why === 'change' && style) {
        // A failed purchase can invalidate its dependent appearance patch.
        // Never lose the local version, nor stall unrelated file uploads.
        warnings.push('setup')
        done = include ? await publish({}) : { ok: true }
      }
      if (!done.ok) throw Object.assign(Error('Progress is queued.'), done)
      final = await call('read')
      if (!equal(final.files, changedFiles.files)) throw stale()
    }
    current(tag)
    if (when !== updated || !ready() || final.rev < seen || busy()) throw stale()
    const confirmed = readCareer(final.state)
    const different = !equal(here, confirmed)
    const risk =
      !restoring &&
      (denied.length ||
        warnings.length ||
        look.conflicts.some(k => !k.endsWith('/damage') && !k.endsWith('/wear')) ||
        (importLocal && different) ||
        (here.credits > confirmed.credits && count === 0 && meta.rev === final.rev))
    if ((different || restore.size) && !canChange()) throw stopped()
    if (risk) await backup(await snapshot(tag))
    if (when !== updated || !ready()) throw stale()
    const next = {
      ...clean(tag, final.rev),
      base: appearance(confirmed.garage),
      files: final.files,
      marker: restore.size ? freshSlot() : meta.marker,
      saved: final.updated,
      backup: !!(risk || meta.backup),
    }
    const waiting = restoring
      ? { garage: copy(garage.all), driver: copy(me), profile: copy(pack.profile) }
      : null
    const installed = await stageFiles(restore, next.marker)
    const last = meta,
      previousChoices = me.choices
    try {
      current(tag)
      if (when !== updated || !ready() || busy()) throw stale()
      if ((different || restore.size) && !canChange()) throw stopped()
      quiet = true
      meta = next
      if (restore.has('choices')) me.choices = restore.get('choices') ?? []
      if (different) installCareer(confirmed, me, pack.profile, garage.all)
      if (!garage.keep(installed.extras)) throw blocked()
    } catch (e) {
      if (quiet) {
        meta = last
        me.choices = previousChoices
        if (waiting) {
          Object.assign(garage.all, waiting.garage)
          Object.assign(me, waiting.driver)
          Object.assign(pack.profile, waiting.profile)
        } else if (different) installCareer(here, me, pack.profile, garage.all)
      }
      await installed.undo?.()
      throw e
    } finally {
      quiet = false
    }
    dirty = new Set()
    caughtUp = true
    confirmedAt = when
    if (seen <= final.rev) seen = 0
    else after = true
    const pending = queue.filter(q => q.type === 'finish' && !q.data)
    if (pending.length) void forget(pending).catch(() => {})
    if (installed.undo) {
      restoreChecked = false
      await recoverFiles(next.marker)
      restoreChecked = true
    }
    if (restore.has('circuits')) pack.editor?.shelf?.invalidate()
    if (restore.has('sounds')) pack.reloadSounds?.()
    if (different || restore.size) {
      if (restore.size) pack.paint3d?.store.invalidate()
      const art = me.selected
      const worn = art ? await pack.paint3d?.load(art).catch(() => null) : null
      if (art === me.selected && when === updated && !busy()) {
        host.paint3d?.wear(worn)
        if (!host.ui.querySelector('dialog[open]')) {
          if (host.screen() === 'home' && !clientAccount?.pending) pack.home()
          if (host.screen() === 'player' && document.activeElement?.id !== 'call-sign')
            pack.screens.player()
        }
      }
    }
    if (risk)
      host.notice(
        clientAccount
          ? 'Progress changed.'
          : denied.length
            ? 'Some changes could not be confirmed. Local copy in Accounts.'
            : 'Both saves kept. Local copy in Accounts.',
        6500,
      )
    delay = 1000
    if (when === updated && !seen) report(risk ? 'conflict' : 'sent')
    else after = true
  }

  function flush(force = false, signal) {
    if (working) {
      if (force) return working.catch(() => {}).then(() => flush(true, signal))
      after = true
      return working
    }
    clearTimeout(scheduled)
    const run = () => reconcileOnce(force, signal)
    const work = globalThis.navigator?.locks?.request
      ? navigator.locks.request(JOURNAL + ACTIVE, run)
      : run()
    working = work
      .catch(e => {
        const why = e?.why
        const retry = !['who', 'storage', 'request'].includes(why)
        report(why === 'paused' || why === 'stale' ? 'queued' : labels[why] ? why : 'offline')
        if (why === 'paused') waitingForScreen = true
        if (retry && active() && meta) {
          const timeout = why === 'stale' ? 160 : delay
          if (why !== 'paused' && why !== 'stale') delay = Math.min(60000, delay * 2)
          schedule(timeout)
        }
        throw e
      })
      .finally(() => {
        working = null
        if (after) {
          after = false
          schedule(200)
        }
      })
    return working
  }

  pack.sync = {
    record,
    file,
    finish,
    previous,
    get linked() {
      return !!meta
    },
    get backup() {
      return !!meta?.backup
    },
    get status() {
      return labels[state]
    },
    get revision() {
      return meta?.rev ?? 0
    },
    get pending() {
      return meta?.queue.length ?? 0
    },
    on(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    flush,
    visit() {
      if (!working) schedule(120)
    },
    resume() {
      if (waitingForScreen || (!meta && !caughtUp)) schedule(180)
    },
    async pair(signal) {
      if (!net.state.features.progress) return null
      await flush(true, signal)
      if (!meta?.rev || meta.queue.length) throw stopped()
      return { v: 1, rev: meta.rev, tag: meta.tag, files: meta.files }
    },
    erased() {
      if (meta?.queue.length)
        void forget(meta.queue.filter(op => op.type === 'finish')).catch(() => {})
      meta = null
      confirmedAt = -1
      waitingForScreen = caughtUp = false
      dirty = null
      seen = 0
      clearTimeout(scheduled)
      store.mark(null)
      report('local')
    },
  }
  net.on(e => {
    if (e.type === 'progress') {
      if (number(e.rev) && e.rev > (meta?.rev ?? 0)) {
        seen = Math.max(seen, e.rev)
        if (!working) schedule(100)
      }
    } else if (e.type === 'me' || e.type === 'link') {
      if (!active()) {
        caughtUp = false
        if (meta) report('offline')
      } else if (!caughtUp || (!meta && e.type === 'me')) schedule(80)
    } else if (e.type === 'room' && meta && !net.room && state !== 'sent') schedule(300)
  })
  const onReturn = () => {
    if (!document.hidden && meta) schedule(120)
  }
  addEventListener('online', onReturn)
  addEventListener('pageshow', onReturn)
  document.addEventListener('visibilitychange', onReturn)
  if (active()) schedule(50)
}

// A full-code transfer already contains the exact snapshot. No untrusted
// sender gets to install a queue or a secret for an existing browser.
export function transferJournal(save) {
  const mark = save.sync
  if (mark?.v !== 1 || mark.tag !== save.tag || !number(mark.rev) || !mark.rev) return
  if (!validManifest(mark.files ?? {})) throw Error('Invalid sync index.')
  const { saves } = save
  const base = readCareer(career(saves[LEGACY], saves[BOOK], saves[FLEET]))
  return JSON.stringify({
    ...clean(save.tag, mark.rev),
    base: appearance(base.garage),
    files: mark.files ?? {},
  })
}
