// The player's own pictures and saved designs, kept in the browser. The game
// already has a small store there (IndexedDB), and its list of up to eight
// saved wraps: `choices` and `selected` in the profile.
import { LIMITS, fromDecal, picsOf, tidy } from './art.mjs'

export const MOST = { pics: 40, designs: 8 }
const SIDE = LIMITS.side

/** A picture as a data URL, small enough to keep. */
export function toData(canvas, quality = 0.9) {
  const webp = canvas.toDataURL('image/webp', quality)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png')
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

export function closet(host) {
  const at = host.paint3d
  const known = new Map() // key -> { key, src, name, sticker, image }
  let list = null

  const index = async () => {
    list ??= ((await at.store('pics')) ?? []).filter(k => typeof k === 'string')
    return list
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
  const fresh = () =>
    Date.now().toString(36) +
    Math.floor(Math.random() * 1296)
      .toString(36)
      .padStart(2, '0')

  /** Puts a picture into the tray. `source` is an image or a canvas. */
  async function add(source, { name = '', sticker = false, key = fresh(), shown = true } = {}) {
    const keys = await index()
    if (shown && !keys.includes(key) && keys.length >= MOST.pics)
      throw Error(`Your tray is full: ${MOST.pics} pictures. Delete one first.`)
    const canvas = shrink(source)
    let src = toData(canvas)
    if (src.length > 900_000) src = toData(shrink(canvas, 640), 0.8)
    const image = await at.load(src)
    const record = { src, name: String(name).slice(0, 40), sticker, made: Date.now() }
    const kept = await at.store('pic-' + key, record)
    if (shown && !keys.includes(key)) {
      keys.unshift(key)
      await at.store('pics', keys)
    }
    known.set(key, { ...record, key, image })
    return { ...known.get(key), kept: kept !== false }
  }
  async function drop(key) {
    const keys = await index()
    const i = keys.indexOf(key)
    if (i >= 0) keys.splice(i, 1)
    await at.store('pics', keys)
    // A design that uses the picture keeps it.
    for (const id of host.profile().choices)
      if (picsOf((await at.store('art-' + id)) ?? {}).includes(key)) return
    await at.store('pic-' + key, null)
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
      if (pics[key]) await add(pics[key], { key, shown: keys.length < MOST.pics })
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
    const we = host.profile()
    we.choices = we.choices.filter(x => x !== id)
    if (we.selected === id) we.selected = ''
    cache.delete(id)
    await at.store('art-' + id, null)
    at.save()
  }
  return { pic, images, add, drop, all, load, keep, forget }
}
