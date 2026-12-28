// A dedicated, path-scoped store for public editor assets. Each save is a
// single transaction. Losing power or running out of space leaves the
// previously committed version available. No project database is opened.
import { files, format } from './files.mjs'
const table = 'shell'
const pointer = 'release'

function open(keys, create) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(keys.database, 1)
    let absent = false
    request.onupgradeneeded = () => {
      if (create) request.result.createObjectStore(table)
      else {
        // A navigation after removal must not create another empty cache.
        absent = true
        request.transaction.abort()
      }
    }
    request.onerror = () => (absent ? resolve(null) : reject(request.error))
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(table)) {
        db.close()
        reject(Error('scope'))
      } else resolve(db)
    }
  })
}
async function transaction(keys, mode, work) {
  const db = await open(keys, mode === 'readwrite')
  if (!db) return null
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(table, mode)
      tx.onabort = () => reject(tx.error ?? Error('denied'))
      let result
      tx.oncomplete = () => resolve(result())
      // IDB will auto-commit on return to the event loop. Enqueue all
      // operations synchronously and abort even on synchronous clone errors.
      try {
        result = work(tx.objectStore(table), tx)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}

export function currentRelease(keys) {
  return transaction(keys, 'readonly', store => {
    const item = store.get(pointer),
      list = store.getAllKeys()
    return () => {
      const record = item.result
      if (
        record?.format !== format ||
        list.result.length !== files.length + 1 ||
        !files.every(name => list.result.includes(name))
      )
        return null
      return record
    }
  })
}

export function readAsset(keys, name) {
  if (!files.includes(name)) return null
  return transaction(keys, 'readonly', store => {
    const item = store.get(name)
    return () => item.result
  })
}

export function publish(keys, release, assets, signal) {
  if (assets.size !== files.length || !files.every(key => assets.has(key))) throw Error('integrity')
  return transaction(keys, 'readwrite', (store, tx) => {
    signal.throwIfAborted()
    const { format, revision, version, bytes } = release
    const record = { format, revision, version, bytes }
    store.clear()
    for (const entry of release.files) {
      store.put(assets.get(entry.name), entry.name)
      const check = store.get(entry.name)
      check.onsuccess = () => {
        if (signal.aborted || check.result?.data?.byteLength !== entry.bytes) tx.abort()
      }
    }
    store.put(record, pointer)
    const check = store.get(pointer)
    check.onsuccess = () => {
      if (signal.aborted || check.result?.revision !== revision) tx.abort()
    }
    return () => record
  })
}

export async function discard(keys) {
  const db = await open(keys, false)
  if (!db) return
  db.close()
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(keys.database)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(Error('blocked'))
  })
}
