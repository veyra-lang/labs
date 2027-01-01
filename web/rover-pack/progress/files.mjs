// The save slot and its asset manifest travel together. Credentials, transfer
// links, reactions and preferences are never part of the file selection.
import { PART_BYTES, SEALED_BYTES, seal, unseal, sendParts } from '../account-code.mjs'
import { allowed, checked, collect, file, open } from '../account-save.mjs'
import { ACTIVE, CIRCUITS, SOUNDS, slotName } from '../slots.mjs'
import { toText, fromText } from '../wire.mjs'
import { check, equal, assetName, reconcile } from './model.mjs'

const keys = { circuits: CIRCUITS, sounds: SOUNDS }
const undo = 'device/undo'
const reserve = 'device/backup'
const idOf = op => 'device/pending/' + op.nonce
const string = body => new TextEncoder().encode(JSON.stringify(body))
const digest = async (tag, k, value) =>
  toText(new Uint8Array(await crypto.subtle.digest('SHA-256', string([tag, k, value]))))
const checkFile = (name, v, outward = false) => {
  if (name === 'choices') {
    check(Array.isArray(v) && v.length <= 512 && v.every(assetName))
    return v
  }
  if (Object.hasOwn(keys, name)) return checked(keys[name], v)
  return file(name, v, outward)
}
const scope = (tag, k, hash) => 'private/' + tag + '/' + k + '/' + hash
export async function manifest(tag, local) {
  const index = {}
  for (const [name, v] of local) index[name] = await digest(tag, name, v)
  return index
}

export async function fromDevice(store, me, filter) {
  const local = new Map(await collect(indexedDB, ACTIVE, filter))
  local.set('choices', checkFile('choices', me.choices ?? []))
  for (const [name, slot] of Object.entries(keys)) {
    const raw = store.getItem(slotName(slot))
    if (raw != null) local.set(name, checkFile(name, JSON.parse(raw)))
  }
  return local
}

// Small edits and purchases are a single request. Large drives have the
// same ordering, bounds and completion check as device transfers.
export async function write(call, body, signal) {
  const data = string(body)
  if (data.length <= 8 * 1024) return call(body.task, body)
  await call('start', { size: data.length })
  let result
  await sendParts(
    async (task, part) => {
      result = await call(task, part)
    },
    data,
    null,
    signal,
  )
  return result
}

async function download(call, tag, key, digestOf, vault) {
  let bytes
  for (let index = 0; !bytes || index * PART_BYTES < bytes.length; index++) {
    const { size, data } = await call('pull', { digest: digestOf, index })
    check(Number.isSafeInteger(size) && size >= 30 && size <= SEALED_BYTES)
    bytes ??= new Uint8Array(size)
    const part = fromText(data)
    check(size === bytes.length && part.length === Math.min(size - index * PART_BYTES, PART_BYTES))
    bytes.set(part, index * PART_BYTES)
  }
  const body = await unseal(bytes, vault, scope(tag, key, digestOf))
  check((await digest(tag, key, body)) === digestOf)
  checkFile(key, body)
  return body
}

async function upload(call, tag, key, hash, body, vault, signal) {
  const data = await seal(body, vault, scope(tag, key, hash))
  const { have } = await call('start', { digest: hash, size: data.length })
  if (!have)
    await sendParts(
      async (task, part) => {
        const result = await call(task, part)
        if (!result?.ok) throw Object.assign(Error('File could not be saved.'), result)
      },
      data,
      null,
      signal,
    )
}

// A race file can be published after another device beat it. Never replace a
// faster ghost with a slower one, or today’s ghost with yesterday’s.
function chooseGhost(key, a, b) {
  if (key === 'ghost-daily') {
    if (a.day !== b.day) return a.day > b.day ? a : b
    return a.line.length < b.line.length ? a : b
  }
  return a.length < b.length ? a : b
}

export async function files({ call, tag, meta, remote, store, me, dirty, signal }) {
  const before = meta.files
  const saved = remote.files
  const filter = dirty === null ? null : new Set(dirty)
  const local = await fromDevice(store, me, filter)
  const here = filter ? { ...before } : {}
  if (filter) for (const k of [...filter, 'sounds', 'circuits']) delete here[k]
  Object.assign(here, await manifest(tag, local))
  const { next, conflicts } = reconcile(before, here, saved)
  const restore = new Map(),
    warnings = []
  const read = k => download(call, tag, k, saved[k], remote.vault)
  for (const k of conflicts) {
    const a = local.get(k)
    if (a === undefined || !saved[k]) {
      warnings.push(k)
      continue
    }
    const b = await read(k)
    let value
    if (k.startsWith('ghost-')) value = chooseGhost(k, a, b)
    else if (k === 'choices' || k === 'pics') {
      const key = k === 'pics' ? 'pic-' : 'art-'
      value = [...new Set([...b, ...a])].filter(id => next[key + id])
    } else if (k === 'circuits') {
      const have = new Set(b.list.map(c => c.key))
      // Include independently created circuits on each device. Keep the
      // complete local library in the backup if the same circuit diverged.
      value = { ...b, list: [...b.list, ...a.list.filter(c => !have.has(c.key))].slice(0, 80) }
      if (a.list.some(x => !value.list.some(y => x.key === y.key && equal(x, y)))) warnings.push(k)
    } else {
      warnings.push(k)
      value = b
    }
    local.set(k, value)
    next[k] = await digest(tag, k, value)
    if (!equal(a, value)) restore.set(k, value)
  }
  // Install only after every referenced file was read and authenticated.
  for (const k of new Set([...Object.keys(next), ...Object.keys(here)])) {
    if (next[k] !== here[k] && !restore.has(k)) restore.set(k, next[k] ? await read(k) : null)
    if (next[k] && next[k] !== saved[k])
      await upload(call, tag, k, next[k], local.get(k), remote.vault, signal)
  }
  return { files: next, restore, warnings }
}

async function tray(write, visit) {
  const db = await open(indexedDB, ACTIVE)
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('collection', write ? 'readwrite' : 'readonly')
      const store = tx.objectStore('collection')
      let response
      tx.oncomplete = () => resolve(response?.result)
      tx.onabort = () => reject(tx.error ?? Error('Save interrupted.'))
      try {
        response = visit(store)
      } catch (e) {
        tx.abort()
        reject(e)
      }
    })
  } finally {
    db.close()
  }
}

export const stash = op => tray(true, store => store.put(op.data, idOf(op)))
export const recoverDrive = op => tray(false, store => store.get(idOf(op)))
export async function forget(drives) {
  if (drives.length)
    await tray(true, store => {
      for (const op of drives) store.delete(idOf(op))
    })
}
export const backup = save => tray(true, store => store.put(save, reserve))
export const previous = () => tray(false, store => store.get(reserve))

// Web Storage and IndexedDB cannot share a native transaction. An undo
// record is written in the same transaction as all replacement files.
// The synchronous career commit publishes its exact marker, or the next
// load can unwind just the replaced files before retrying.
export async function recoverFiles(marker) {
  await tray(true, store => {
    const req = store.get(undo)
    req.onsuccess = () => {
      if (!req.result) return
      const { token, old } = req.result
      if (marker !== token)
        for (const [key, body] of old) body === undefined ? store.delete(key) : store.put(body, key)
      store.delete(undo)
    }
  })
}

export async function stageFiles(restore, token) {
  const media = [],
    extras = []
  for (const [k, v] of restore) {
    if (k === 'choices') continue
    if (Object.hasOwn(keys, k))
      extras.push([slotName(keys[k]), v === null ? null : JSON.stringify(checkFile(k, v))])
    else {
      check(allowed.test(k))
      media.push([k, v === null ? null : checkFile(k, v)])
    }
  }
  if (media.length)
    await tray(true, store => {
      const old = []
      for (const [k, v] of media) {
        const req = store.get(k)
        req.onsuccess = () => {
          old.push([k, req.result])
          if (old.length === media.length) store.put({ token, old }, undo)
        }
        if (v === null) store.delete(k)
        else store.put(v, k)
      }
    })
  return { extras, undo: media.length ? () => recoverFiles(null) : null }
}
