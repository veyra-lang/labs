// A chassis type identifies the 3D model and physics. The local id identifies
// one owned vehicle. Ids, nicknames and credits are never part of a race packet.
import { KINDS, DEFAULT, livery } from './kinds.mjs'
import { MODULES } from './modules.mjs'
import { empty, complete, has, rovers } from './shop.mjs'

export const ROVER_PRICE = 1000
export const STARTING_CREDITS = ROVER_PRICE + 60
// Keep the original per-profile garage limit. It bounds the save and previews.
export const GARAGE_SIZE = 40
const kinds = new Map(KINDS.map(k => [k.id, k.name]))
export const cleanName = name =>
  typeof name === 'string'
    ? [
        ...name
          .normalize()
          .replace(/[^\p{L}\p{M}\p{N} ._’'()#-]/gu, '')
          .trim()
          .replace(/\s+/g, ' '),
      ]
        .slice(0, 20)
        .join('')
    : ''
const defaultLook = { trail: 'none', glow: 'none', horn: 'stock' }
function looks(raw) {
  const out = { ...defaultLook }
  for (const key of Object.keys(out))
    if (typeof raw?.[key] === 'string' && /^[a-z]{2,20}$/.test(raw[key])) out[key] = raw[key]
  return out
}
export function nameOf(g, id) {
  if (g.name) return g.name
  const suffix = id.slice(g.kind.length + 1)
  return kinds.get(g.kind) + (suffix ? ' ' + suffix.padStart(2, '0') : '')
}
export const vehicles = all =>
  Object.entries(all.fleet).map(([id, g]) => ({ id, kind: g.kind, name: nameOf(g, id) }))
export const discount = (all, key) =>
  Object.entries(all.fleet).some(([id, g]) => id !== all.current && has(g, key))
export const completed = all =>
  new Set(
    Object.values(all.fleet)
      .filter(complete)
      .map(g => g.kind),
  ).size

function stock(kind, gift = false) {
  return {
    ...empty(),
    skin: livery(kind),
    kind,
    name: '',
    looks: { ...defaultLook },
    gift,
    used: 0,
    modules: {},
  }
}

// V2 identified a garage by model. Keep its existing machines and grant every
// missing factory model once. An empty V3 collection is a pending first purchase.
export function collection(raw, { legacy = false, firstCar, originalLooks } = {}) {
  const currentFormat = raw?.v === 3
  const all = { v: 3, current: DEFAULT, kind: DEFAULT, fleet: {}, revision: 0 }
  if (!currentFormat && !raw && !legacy) return all
  const data = currentFormat ? raw : rovers(raw, DEFAULT, firstCar)
  if (Number.isSafeInteger(data.revision) && data.revision > 0) all.revision = data.revision
  for (const [id, entry] of Object.entries(data.fleet ?? {}).slice(0, GARAGE_SIZE)) {
    const kind = id.split('-')[0]
    if (!kinds.has(kind) || !new RegExp('^' + kind + '(?:-(?:[2-9]|[1-9][0-9]))?$').test(id))
      continue
    const g = rovers({ kind, fleet: { [kind]: entry } }, kind).fleet[kind]
    g.kind = kind
    g.name = cleanName(entry?.name)
    g.looks = looks(entry?.looks ?? originalLooks)
    g.gift = entry?.gift === true
    g.used = Number.isSafeInteger(entry?.used) && entry.used > 0 ? entry.used : 0
    g.modules = {}
    for (const m of MODULES) if (m.price && entry?.modules?.[m.id] === true) g.modules[m.id] = true
    all.fleet[id] = g
  }
  if (!currentFormat) for (const { id } of KINDS) all.fleet[id] ??= stock(id, true)
  const old = currentFormat ? data.current : data.kind
  all.current = Object.hasOwn(all.fleet, old) ? old : (Object.keys(all.fleet)[0] ?? DEFAULT)
  all.kind = all.fleet[all.current]?.kind ?? DEFAULT
  return all
}

export function addVehicle(all, kind) {
  if (!kinds.has(kind) || Object.keys(all.fleet).length >= GARAGE_SIZE) return null
  let id = kind
  for (let index = 2; Object.hasOwn(all.fleet, id); index++) id = kind + '-' + index
  const g = stock(kind)
  // A custom name on an older rover may already be the new default label.
  const used = new Set(vehicles(all).map(v => v.name.toLowerCase()))
  for (let n = 2; used.has(nameOf(g, id).toLowerCase()); n++)
    g.name = kinds.get(kind) + ' ' + String(n).padStart(2, '0')
  g.used = Date.now()
  all.fleet[id] = g
  all.current = id
  all.kind = kind
  all.revision++
  return id
}

export function renameVehicle(all, id, text) {
  const name = cleanName(text)
  if (!Object.hasOwn(all.fleet, id) || (!name && text?.trim())) return false
  const g = all.fleet[id]
  const label = name || nameOf({ ...g, name: '' }, id)
  if (vehicles(all).some(v => v.id !== id && v.name.toLowerCase() === label.toLowerCase()))
    return false
  g.name = name
  return true
}
