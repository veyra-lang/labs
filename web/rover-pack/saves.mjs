// Web Storage has no transactions across the old driver's keys. Keep exact
// copies of this tab's last good values. A newer tab owns its changes, even
// when both have the same rover count. A failed write undoes this batch.
import {
  BOOK,
  LEGACY,
  FLEET,
  CIRCUITS,
  SOUNDS,
  SYNC,
  slotName,
  ACTIVE,
  indexOfSlots,
} from './slots.mjs'

// A reload can put JSON properties back in schema order. Treat that as the
// same save. This slower path only runs after another document wrote a key.
function equal(a, b) {
  if (a === b) return true
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]))
  )
}
function reordered(a, b) {
  if (!a || !b || a.length !== b.length) return false
  try {
    return equal(JSON.parse(a), JSON.parse(b))
  } catch {
    return false
  }
}

export function saveGroup(storage, id) {
  let listener, journal
  const keys = [FLEET, BOOK, LEGACY, CIRCUITS, SOUNDS, SYNC].map(key => slotName(key, id))
  const known = new Map(keys.map(key => [key, storage.getItem(key)]))
  let stale = false
  const current = () => {
    if (stale) return false
    if (!indexOfSlots(storage).ids.includes(id ?? ACTIVE)) {
      stale = true
      return false
    }
    for (const [key, text] of known) {
      const disk = storage.getItem(key)
      if (disk === text) continue
      if (reordered(disk, text)) {
        known.set(key, disk)
        continue
      }
      stale = true
      return false
    }
    return true
  }
  function commit(entries) {
    if (!current()) return false
    const changed = entries.filter(([key, text]) => {
      if (!known.has(key)) throw Error('Not part of this driver.')
      return known.get(key) !== text
    })
    // Shrink entries before allocating larger ones. Reverse that order when
    // returning to the previous values if the device runs out of space.
    const growth = ([k, text]) => (text?.length ?? 0) - (known.get(k)?.length ?? 0)
    changed.sort((a, b) => growth(a) - growth(b))
    const installed = []
    try {
      for (const [key, text] of changed) {
        if (storage.getItem(key) !== known.get(key)) {
          stale = true
          throw Error('Driver changed.')
        }
        if (text === null) storage.removeItem(key)
        else storage.setItem(key, text)
        installed.push([key, text])
      }
    } catch (error) {
      for (const [key, text] of installed.reverse()) {
        if (storage.getItem(key) !== text) {
          stale = true
          continue
        }
        const old = known.get(key)
        if (old === null) storage.removeItem(key)
        else storage.setItem(key, old)
      }
      throw error
    }
    for (const entry of changed) known.set(...entry)
    if (changed.length) listener?.(changed.map(([k]) => k))
    return true
  }
  return {
    current,
    observe(fn, pending) {
      listener = fn
      journal = pending
    },
    mark(text) {
      return commit([[keys[5], text]])
    },
    get stale() {
      return stale
    },
    getItem: key => known.get(key) ?? null,
    setItem(key, text) {
      if (!commit([[key, text]])) throw Error('Driver changed in another tab.')
    },
    save(fleet, profile, driver, extras = []) {
      const text = journal?.()
      return commit([
        [keys[0], JSON.stringify(fleet)],
        [keys[1], JSON.stringify(profile)],
        [keys[2], JSON.stringify(driver)],
        ...(text === undefined ? [] : [[keys[5], text]]),
        ...extras,
      ])
    },
  }
}
