// Strict allowlists matter on Pages: other games and tools share this
// origin. Never enumerate localStorage or copy credentials, chat, invites,
// queued uploads or anything outside Rover Rally's own collection.
import { fromText, toText } from './wire.mjs'
import {
  ACTIVE,
  BOOK,
  CIRCUITS,
  COLLECTION,
  DEVICE,
  FLEET,
  LEGACY,
  PILOT,
  SOUNDS,
  SYNC,
  stageSlot,
  freshSlot,
  remembered,
  slotName,
} from './slots.mjs'
import { allowed } from './progress/index-files.mjs'
import { SNAPSHOT_BYTES } from './account-code.mjs'

import { soundLibrary } from './sound/presets.mjs'
const names = [LEGACY, BOOK, FLEET, CIRCUITS, SOUNDS]
const optional = new Set([CIRCUITS, SOUNDS])
export { allowed } from './progress/index-files.mjs'
const image = /^data:image\/(?:png|webp);base64,[\w+/=]+$/
const id = /^[\w-]{1,80}$/
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
function check(value) {
  if (!value) throw Error('Unrecognized save. No changes made.')
}
function checkTree(node, depth = 0) {
  check(depth < 26)
  if (Array.isArray(node)) {
    check(node.length <= 120000)
    for (const value of node) checkTree(value, depth + 1)
  } else if (object(node)) {
    for (const [key, value] of Object.entries(node)) {
      check(
        !/^(?:__proto__|constructor|prototype|password|secret|accessToken|token|credential|admin)$/i.test(
          key,
        ),
      )
      checkTree(value, depth + 1)
    }
  } else if (typeof node === 'number') check(Number.isFinite(node))
}
export function file(key, data, outward) {
  check(typeof key === 'string' && allowed.test(key))
  if (key === 'pics') {
    check(Array.isArray(data) && data.every(k => typeof k === 'string' && id.test(k)))
  } else if (key.startsWith('ghost-')) {
    const line = key === 'ghost-daily' ? data?.line : data
    check(Array.isArray(line) && line.length <= 120000)
    for (const at of line)
      check(Array.isArray(at) && at.length >= 6 && at.length <= 16 && at.every(Number.isFinite))
    if (key === 'ghost-daily') check(Number.isSafeInteger(data.day))
  } else if (key.startsWith('run-c')) {
    if (outward) {
      const input = data?.inputs
      check(input instanceof Uint32Array)
      data = {
        ...data,
        inputs: toText(new Uint8Array(input.buffer, input.byteOffset, input.byteLength)),
      }
    } else {
      check(typeof data?.inputs === 'string' && data.inputs.length <= 1_400_000)
      const input = fromText(data.inputs)
      check(input.length % 4 === 0)
      checkTree(data)
      return { ...data, inputs: new Uint32Array(input.buffer) }
    }
  } else {
    check(object(data))
    if (key.startsWith('pic-')) check(typeof data.src === 'string' && image.test(data.src))
    if (key.startsWith('art-') && data.src)
      check(typeof data.src === 'string' && image.test(data.src))
    checkTree(data)
  }
  return data
}

export function open(db, slot) {
  return new Promise((resolve, reject) => {
    const req = db.open(slotName(COLLECTION, slot), 1)
    req.onupgradeneeded = () => req.result.createObjectStore('collection')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(Error('Close other Rover Rally windows and try again.'))
  })
}
export async function collect(db, slot, filter) {
  const names = filter
    ? [...filter].filter(key => typeof key === 'string' && allowed.test(key))
    : null
  if (names?.length === 0) return []
  const database = await open(db, slot)
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction('collection', 'readonly')
      const store = tx.objectStore('collection')
      const files = []
      let bytes = 0
      function accept(key, value) {
        if (value == null) return true
        try {
          const body = file(key, value, true)
          bytes += JSON.stringify(body).length
          if (bytes > SNAPSHOT_BYTES)
            throw Error('Save too large to transfer. Your progress is safe here.')
          files.push([key, body])
          return true
        } catch (e) {
          tx.abort()
          reject(e)
          return false
        }
      }
      if (names) {
        // Purchases never read the gallery. For a changed livery, only
        // clone that livery across the IndexedDB boundary.
        for (const key of names) {
          const req = store.get(key)
          req.onsuccess = () => accept(key, req.result)
        }
      } else {
        const req = store.openCursor()
        req.onsuccess = () => {
          const cursor = req.result
          if (!cursor) return
          if (
            typeof cursor.key === 'string' &&
            allowed.test(cursor.key) &&
            !accept(cursor.key, cursor.value)
          )
            return
          cursor.continue()
        }
      }
      tx.oncomplete = () => resolve(files)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    database.close()
  }
}

export function checked(name, raw) {
  check(names.includes(name) && object(raw))
  checkTree(raw)
  if (name === LEGACY) {
    check(Number.isSafeInteger(raw.credits) && raw.credits >= 0 && raw.credits <= 1e9)
    check(typeof raw.name === 'string' && object(raw.kit) && object(raw.settings))
    check(Array.isArray(raw.choices) && raw.choices.every(k => typeof k === 'string' && id.test(k)))
  }
  if (name === BOOK) check(Number.isFinite(raw.xp) && object(raw.stats))
  if (name === FLEET) check(object(raw.fleet) && typeof raw.kind === 'string')
  if (name === SOUNDS) return soundLibrary(raw)
  if (name === CIRCUITS)
    check(
      Array.isArray(raw.list) &&
        raw.list.every(r => object(r) && typeof r.code === 'string' && id.test(r.key)),
    )
  return raw
}

export async function snapshot(
  tag,
  { storage = localStorage, db = indexedDB, slot = ACTIVE } = {},
) {
  const saves = {}
  for (const name of names) {
    const raw = storage.getItem(slotName(name, slot))
    if (raw === null && optional.has(name)) continue
    saves[name] = checked(name, JSON.parse(raw))
  }
  return { version: 1, tag, saves, files: await collect(db, slot) }
}

export function unpack(save, who, settings) {
  check(
    save?.version === 1 && save.tag === who.tag && object(save.saves) && Array.isArray(save.files),
  )
  check(Object.keys(save.saves).every(n => names.includes(n)))
  const entries = []
  for (const key of names) {
    if (optional.has(key) && !Object.hasOwn(save.saves, key)) continue
    const value = checked(key, save.saves[key])
    if (key === LEGACY) {
      // Keep the target device's input type and GPU choice. Other settings
      // travel with the player, including volume and control preferences.
      value.name = who.name
      value.settings.touch = settings.touch
      value.settings.quality = settings.quality
    }
    entries.push([key, JSON.stringify(value)])
  }
  const files = new Map()
  for (const pair of save.files) {
    check(Array.isArray(pair) && pair.length === 2 && !files.has(pair[0]))
    files.set(pair[0], file(pair[0], pair[1], false))
  }
  return { entries, files }
}

async function writeFiles(db, slot, files) {
  const database = await open(db, slot)
  try {
    await new Promise((resolve, reject) => {
      const tx = database.transaction('collection', 'readwrite')
      const records = tx.objectStore('collection')
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
      for (const [key, value] of files) records.add(value, key)
    })
  } finally {
    database.close()
  }
}

/** Local writes always use a new slot. One final localStorage write makes
 * that slot active only after all data and the new server key are durable. */
export async function install(
  save,
  who,
  device,
  settings,
  commit,
  { storage = localStorage, db = indexedDB, replace = null, journal, detached = false } = {},
) {
  const { entries, files } = unpack(save, who, settings)
  if (journal) entries.push([SYNC, journal])
  const add = async () => {
    const prior = !detached && remembered(storage, who.tag)
    if (prior && prior !== replace) return { prior }
    if (replace && prior !== replace) throw Error('Driver list changed. Make a new code.')
    const slot = freshSlot()
    const staged = []
    let index
    try {
      await writeFiles(db, slot, files)
      if (!detached) entries.push([DEVICE, device.key], [PILOT, who.tag])
      for (const [key, value] of entries) {
        const name = slotName(key, slot)
        storage.setItem(name, value)
        staged.push(name)
      }
      index = stageSlot(storage, slot, replace)
      await commit()
      index.publish()
    } catch (error) {
      index?.undo()
      for (const name of staged) storage.removeItem(name)
      db.deleteDatabase(slotName(COLLECTION, slot))
      throw error
    }
    // A deliberate update keeps the previous local copy available for
    // Undo. Only expire the older backup after publishing its replacement.
    if (index.older && storage.getItem(slotName(PILOT, index.older)) === who.tag) {
      try {
        for (const key of [...names, DEVICE, PILOT, SYNC])
          storage.removeItem(slotName(key, index.older))
        db.deleteDatabase(slotName(COLLECTION, index.older))
      } catch {
        /* The active save is already complete. */
      }
    }
    return { slot }
  }
  return globalThis.navigator?.locks?.request
    ? navigator.locks.request('rover-rally-add-driver', add)
    : add()
}
