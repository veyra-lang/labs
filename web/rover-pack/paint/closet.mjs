// The player's own pictures and saved designs, kept in the browser. The game
// already has a small store there (IndexedDB), and its list of up to eight
// saved wraps: `choices` and `selected` in the profile.
import { LIMITS, fromDecal, picsOf, tidy } from './art.mjs'
import { COLLECTION, slotName } from '../slots.mjs'

export const MOST = { pics: 40, designs: 8 }
const SIDE = LIMITS.side

// Even if WebKit falls back to lossless PNG, forty new pictures together
// should leave room for designs, laps and the garage in a device transfer.
const MAX_URL = 720 * 1024
export function toData(canvas, quality = 0.9) {
  const encoded = canvas.toDataURL('image/webp', quality)
  return /^data:image\/(webp|png);base64,/.test(encoded) ? encoded : canvas.toDataURL('image/png')
}

function picture(source) {
  let side = SIDE
  for (;;) {
    const canvas = shrink(source, side)
    try {
      const src = toData(canvas, side === SIDE ? 0.9 : 0.8)
      if (src.length <= MAX_URL) return src
      // Scale area to the observed encoded size. Only resize a new import
      // when needed, always resampling the original to preserve fine edges.
      const long = Math.max(canvas.width, canvas.height)
      if (long <= 1) throw Error('This picture does not fit in your tray.')
      side = Math.max(1, Math.floor(long * 0.97 * Math.sqrt(MAX_URL / src.length)))
    } finally {
      canvas.width = canvas.height = 0
    }
  }
}

/** A canvas with the picture, its longer side at most `side` pixels. */
export function shrink(image, side = SIDE) {
  const [w, h] = [image.naturalWidth || image.width, image.naturalHeight || image.height]
  const k = Math.min(1, side / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, c.width, c.height)
  return c
}

const keysOf = raw => (Array.isArray(raw) ? raw.filter(k => typeof k === 'string') : [])
const references = (design, key) =>
  Array.isArray(design?.items) && design.items.some(item => item?.id === '#' + key)

// The host opens this same collection for individual records. A picture and
// its position need one read/write transaction, including across browser tabs.
function openTray() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(slotName(COLLECTION), 1)
    request.onupgradeneeded = () => request.result.createObjectStore('collection')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

export function closet(host, pack) {
  const at = host.paint3d
  const known = new Map() // key -> { key, src, name, sticker, image }
  const index = async () => keysOf(await at.store('pics'))
  const writable = () => pack?.garage?.canWrite?.() !== false

  async function editTray(key, record, shown) {
    const name = 'pic-' + key
    function next(keys) {
      if (!writable()) throw Error('This tray changed in another tab. Reload to continue.')
      if (!record) return keys.filter(k => k !== key)
      if (!shown || keys.includes(key)) return keys
      if (keys.length < MOST.pics) return [key, ...keys]
      if (shown === 'optional') return keys // A saved design can use an unlisted picture.
      throw Error(`Your tray is full: ${MOST.pics} pictures. Delete one first.`)
    }
    const db = await openTray().catch(() => null)
    if (!db) {
      // The host has a page-local fallback for browsers with storage blocked.
      const keys = next(await index())
      await at.store('pics', keys)
      if (!record) {
        for (const id of host.profile().choices)
          if (references(await at.store('art-' + id), key)) return false
      }
      await at.store(name, record)
      return false
    }
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('collection', 'readwrite')
        const store = tx.objectStore('collection')
        let failure
        tx.onabort = () =>
          reject(failure ?? Error('Could not save your tray. Check browser storage.'))
        tx.oncomplete = () => {
          pack?.sync?.file(name, 'pics')
          resolve(true)
        }
        const read = store.get('pics')
        read.onsuccess = () => {
          try {
            const keys = keysOf(read.result)
            const updated = next(keys)
            if (updated !== keys) store.put(updated, 'pics')
            if (record) {
              store.add(record, name)
            } else {
              // An existing wrap can keep a hidden picture. Check the records
              // in this transaction, even if another tab created the design.
              const designs = store.openCursor(IDBKeyRange.bound('art-', 'art-\uffff'))
              designs.onsuccess = () => {
                const cursor = designs.result
                if (!cursor) store.delete(name)
                else if (!references(cursor.value, key)) cursor.continue()
              }
            }
          } catch (e) {
            failure = e
            tx.abort()
          }
        }
      })
    } finally {
      db.close()
    }
  }
  async function pic(key) {
    if (known.has(key)) return known.get(key)
    const record = await at.store('pic-' + key)
    if (!record || !/^data:image\/(webp|png);base64,/.test(record.src)) return null
    const image = await at.load(record.src).catch(() => null)
    if (!image) return null
    const full = { ...record, key, image }
    known.set(key, full)
    return full
  }
  async function images(design) {
    const out = {}
    for (const key of picsOf(design)) {
      const p = await pic(key)
      if (p) out[key] = p.image
    }
    return out
  }
  const fresh = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

  /** Puts a picture into the tray. `source` is an image or a canvas. */
  async function add(source, { name = '', sticker = false, key = fresh(), shown = true } = {}) {
    const src = picture(source)
    const image = await at.load(src)
    const record = { src, name: String(name).slice(0, 40), sticker, made: Date.now() }
    const kept = await editTray(key, record, shown)
    known.set(key, { ...record, key, image })
    return { ...known.get(key), kept }
  }
  async function drop(key) {
    try {
      await editTray(key, null)
      known.delete(key)
    } catch (error) {
      host.notice(error.message, 4500)
    }
  }
  async function all() {
    const out = []
    for (const key of await index()) {
      const p = await pic(key)
      if (p) out.push(p)
    }
    return out
  }

  const cache = at.cache // the game keeps loaded wraps here, by id
  /** A saved wrap, ready to wear: { id, design, pics, image }, or null. */
  async function load(id) {
    if (!id) return null
    if (cache.has(id)) return cache.get(id)
    const record = await at.store('art-' + id)
    if (!record) return null
    let art = null
    if (Array.isArray(record.items) || record.bare) {
      const design = tidy(record)
      if (!design) return null
      art = { id, design, pics: await images(design), image: await face(record.src) }
    } else if (/^data:image\/(png|webp);base64,/.test(record.src)) {
      // A decal of the first version of the game: one picture on one or two sides.
      const image = await at.load(record.src).catch(() => null)
      if (!image) return null
      const key = ('d' + id)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 16)
      const design = tidy({
        items: fromDecal(record, '#' + key, image.naturalWidth, image.naturalHeight),
        bare: record.side === 'lid',
      })
      if (!design) return null
      art = { id, design, pics: { [key]: image }, image, old: true }
    }
    if (art) cache.set(id, art)
    return art
  }
  const face = async src =>
    (/^data:image\//.test(src ?? '') && (await at.load(src).catch(() => null))) || new Image()

  /** Saves a design. Without an id it takes a new place. Returns what one can wear. */
  async function keep(id, design, pics, preview) {
    const we = host.profile()
    if (!writable()) throw Error('This design changed in another tab. Reload to continue.')
    const clean = tidy(design)
    if (!clean) return null
    if (!id) {
      if (we.choices.length >= MOST.designs)
        throw Error(`All ${MOST.designs} places are full. Change or delete a saved design.`)
      id = Date.now().toString(36)
    }
    const keys = await index()
    for (const key of picsOf(clean)) {
      if (keys.includes(key) || (await at.store('pic-' + key))) continue
      if (pics[key]) await add(pics[key], { key, shown: 'optional' })
    }
    const record = { v: 1, items: clean.items, src: preview }
    if (clean.bare) record.bare = true
    const kept = await at.store('art-' + id, record)
    if (!we.choices.includes(id)) we.choices.unshift(id)
    const art = { id, design: clean, pics: { ...pics }, image: await face(preview) }
    cache.set(id, art)
    return { ...art, kept: kept !== false }
  }
  async function forget(id) {
    if (!writable()) return
    const we = host.profile()
    we.choices = we.choices.filter(x => x !== id)
    if (we.selected === id) we.selected = ''
    for (const other of Object.values(pack?.garage?.fleet ?? {}))
      if (other.art === id) delete other.art
    pack?.garage?.keep?.()
    cache.delete(id)
    await at.store('art-' + id, null)
    at.save()
  }
  return {
    pic,
    images,
    add,
    drop,
    all,
    load,
    keep,
    forget,
    invalidate() {
      cache.clear()
      known.clear()
    },
  }
}
