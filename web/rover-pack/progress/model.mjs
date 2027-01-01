// Only the career travels between devices. Controls, graphics, accessibility,
// pending requests, credentials and device-specific UI stay in their own slot.
import { collection } from '../collection.mjs'
import { revive, GLOWS, TRAILS, HORNS } from '../driver.mjs'
import { moduleOf, unlockModules } from '../modules.mjs'
import { livery } from '../kinds.mjs'
import { COURSE_COUNT } from '../course/catalog.mjs'
import { nearest } from '../shop.mjs'
import { tidy as wreck } from '../wreck.mjs'

export const MAX_CREDITS = 1e9

// The damage reader accepts older optional fields. A non-string or an
// inherited property is never a part name or a valid repair line.
export function cleanDamage(raw) {
  if (!plain(raw)) return null
  const lost = Array.isArray(raw.lost)
    ? raw.lost.filter(id => typeof id === 'string' && !Object.hasOwn(Object.prototype, id))
    : []
  return wreck({ hits: raw.hits, lost, bent: raw.bent, loose: raw.loose })
}

const keys = [
  'xp',
  'history',
  'visits',
  'days',
  'laps',
  'roads',
  'past',
  'times',
  'by',
  'won',
  'runs',
  'tops',
  'feats',
  'nuts',
  'stickers',
  'tours',
  'jobs',
  'modules',
  'victories',
  'flags',
  'today',
  'tries',
  'triedBy',
  'dailyBest',
  'dailyMedal',
  'stats',
  'rivals',
]
const fields = ['awards', 'records', 'pace']
const styling = ['name', 'skin', 'flag', 'looks', 'wear', 'damage', 'art', 'build']
const lookups = { trail: TRAILS, glow: GLOWS, horn: HORNS }

export function check(ok, message = 'Invalid driver save.') {
  if (!ok) throw new Error(message)
}
export const plain = v =>
  !!v &&
  typeof v === 'object' &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)
export function assertData(v, depth = 0) {
  check(depth < 20)
  if (v == null || typeof v === 'boolean') return
  if (typeof v === 'number') return check(Number.isFinite(v) && Math.abs(v) < 1e16)
  if (typeof v === 'string') return check(v.length <= 160)
  check(Array.isArray(v) || plain(v))
  for (const [k, w] of Object.entries(v)) {
    check(k.length < 96 && !Object.hasOwn(Object.prototype, k) && k !== 'prototype')
    assertData(w, depth + 1)
  }
}
export function equal(a, b) {
  if (a === b) return true
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false
  const names = Object.keys(a)
  return (
    names.length === Object.keys(b).length &&
    names.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]))
  )
}
const pick = (object, names) => Object.fromEntries(names.map(k => [k, object[k]]))
export const assetName = key => typeof key === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(key)

export function career(me, profile, garage) {
  return {
    v: 1,
    credits: me.credits,
    book: pick(profile, keys),
    garage,
    ...pick(me, fields),
    owns: me.owns ?? [],
  }
}

// Sanitize the first import with the game's existing loadout and profile
// readers. Subsequent requests cannot set any of these totals directly.
export function readCareer(value) {
  check(value?.v === 1 && value.garage?.v === 3 && plain(value.book) && plain(value.garage.fleet))
  check(Number.isSafeInteger(value.credits) && value.credits >= 0 && value.credits <= MAX_CREDITS)
  assertData(value)
  const book = revive(JSON.stringify(value.book))
  unlockModules(book, COURSE_COUNT)
  const garage = collection(value.garage)
  const entries = Object.values(garage.fleet)
  check(entries.length && Object.keys(value.garage.fleet).length === entries.length)
  check(garage.current === value.garage.current)
  for (const g of entries) {
    g.skin ??= livery(g.kind)
    const marks = cleanDamage(g.damage)
    if (marks) g.damage = marks
    else delete g.damage
    if (!assetName(g.art)) delete g.art
    for (const [key, options] of Object.entries(lookups))
      if (!options.some(x => x.id === g.looks[key] && (!x.visit || book.visits.best >= x.visit)))
        g.looks[key] = options[0].id
    const m = moduleOf(g.build.module)
    if (!m || !(m.price ? g.modules : book.modules)[m.id]) delete g.build.module
  }
  const me = {
    credits: value.credits,
    owns: (Array.isArray(value.owns) ? value.owns : [])
      .filter(x => typeof x === 'string' && /^[a-z]+:\d$/.test(x))
      .slice(0, 64),
  }
  for (const f of fields)
    me[f] = Object.fromEntries(
      Object.entries(value[f] ?? {}).filter(
        ([k, v]) => /^\d{1,3}$/.test(k) && typeof v === 'number' && v > 0 && v < 3600,
      ),
    )
  return career(me, book, garage)
}

// Flat keys give independent settings separate histories. Two drivers may
// change a tyre and a wing on different devices. An engine and its stage
// are a single choice. The ownership list is never part of a change.
export function appearance(garage) {
  const out = { current: garage.current }
  for (const [id, g] of Object.entries(garage.fleet)) {
    for (const k of styling) {
      if (k !== 'build') out[id + '/' + k] = g[k] ?? null
      else {
        const { engine, stage, module, ...parts } = g.build
        out[id + '/build/engine'] = [engine, stage]
        out[id + '/build/module'] = module ?? null
        for (const [name, value] of Object.entries(parts)) out[id + '/build/' + name] = value
      }
    }
  }
  return out
}

export function changes(before, after) {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => !equal(v, before[k])))
}

// Three-way comparison never consults the device clock. Preserve the remote
// edit on a collision. The client archives the local version before applying.
export function reconcile(base, local, remote) {
  const next = { ...remote },
    conflicts = []
  for (const k of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (equal(base[k], local[k]) || equal(local[k], remote[k])) continue
    if (!equal(base[k], remote[k])) {
      conflicts.push(k)
      continue
    }
    if (Object.hasOwn(local, k)) next[k] = local[k]
    else delete next[k]
  }
  return { next, conflicts }
}
export const copy = x => JSON.parse(JSON.stringify(x))

export function installCareer(data, me, profile, garage) {
  const fresh = readCareer(data)
  Object.assign(garage, fresh.garage)
  Object.assign(profile, fresh.book)
  Object.assign(me, pick(fresh, [...fields, 'credits', 'owns']))
  const selected = garage.fleet[garage.current]
  profile.looks = { ...selected.looks }
  // Change the complete loadout in one pass, before a race or room can read
  // it. Old decals, flags and mechanical wear must not leak between copies.
  Object.assign((me.kit ??= {}), nearest(selected.build), {
    kind: selected.kind,
    build: { ...selected.build },
    skin: selected.skin,
    damage: selected.damage,
    flag: selected.flag,
  })
  me.wear = selected.wear ?? null
  me.selected = selected.art ?? ''
}
