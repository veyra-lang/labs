// Every open page pins its driver before reading a save, including the
// original game. Older offline installations must never write a new fleet.
// Switching in a different tab can never redirect a pending save or lap.
import { miniSlot } from './mini/identity.mjs'
export const BASE = 'first'
export const INDEX = 'rover-rally-drivers-1'
export const PILOT = 'rover-rally-tag'
export const DEVICE = 'rover-rally-key'
export const LEGACY = 'rover-rally.garage.2'
export const BOOK = 'rover-rally-pack-2'
export const FLEET = 'rover-rally-garage-3'
const original = {
  [LEGACY]: 'rover-rally.garage.1',
  [BOOK]: 'rover-rally-pack-1',
  [FLEET]: 'rover-rally-garage-1',
}
export const CIRCUITS = 'rover-rally-circuits-1'
export const COLLECTION = 'rover-rally-v1'
export const SYNC = 'rover-rally-sync-1'
export const SOUNDS = 'rover-rally:sound-lab:1'
const valid = id => id === BASE || (typeof id === 'string' && /^[a-f\d]{32}$/.test(id))
export const freshSlot = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(
    '',
  )
export function indexOfSlots(storage) {
  // The Mini App has no browser slot list. This slot is neither "first" nor
  // a valid transferable 32-hex browser ID, even on a shared WebView origin.
  if (miniSlot) return { active: miniSlot, ids: [miniSlot] }
  const raw = storage.getItem(INDEX)
  if (!raw) return { active: BASE, ids: [BASE] }
  const value = JSON.parse(raw)
  if (
    !Array.isArray(value?.ids) ||
    !(value.ids.includes(BASE) || value.v === 2) ||
    !value.ids.includes(value.active) ||
    !value.ids.every(valid) ||
    new Set(value.ids).size !== value.ids.length ||
    (value.previous &&
      Object.entries(value.previous).some(
        ([a, b]) => !value.ids.includes(a) || !valid(b) || value.ids.includes(b),
      ))
  )
    throw Error('Driver list unavailable.')
  return value
}
function selected() {
  if (miniSlot) return miniSlot
  try {
    return indexOfSlots(localStorage).active
  } catch {
    return BASE
  }
}
export const ACTIVE = selected()
export const slotName = (name, id = ACTIVE) => (id === BASE ? name : name + '--' + id)

// Versions through 2.5 drop duplicate chassis and the current instance
// on their first save. Read their original keys once for the first slot.
export function readProgress(storage, key, id = ACTIVE) {
  const value = storage.getItem(slotName(key, id))
  if (
    value !== null ||
    id !== BASE ||
    !Object.hasOwn(original, key) ||
    storage.getItem(FLEET) !== null
  )
    return value
  return storage.getItem(original[key])
}

export function activate(storage, id, adding = false) {
  if (miniSlot) throw Error('Driver changed.')
  const row = indexOfSlots(storage)
  if (!valid(id) || (!adding && !row.ids.includes(id))) throw Error('This save is missing.')
  if (adding && !row.ids.includes(id)) row.ids.push(id)
  storage.setItem(INDEX, JSON.stringify({ ...row, active: id, reserve: undefined }))
}
// Reserve index space before a single-use transfer is committed on the
// server. The provisional index still points exclusively at completed saves.
export function stageSlot(storage, slot, replace) {
  if (miniSlot) throw Error('Driver changed.')
  const raw = storage.getItem(INDEX)
  const row = indexOfSlots(storage)
  const { ids, previous = {} } = row
  if (!valid(slot) || ids.includes(slot) || Object.values(previous).includes(slot))
    throw Error('Driver list changed.')
  if (replace && !ids.includes(replace)) throw Error('The previous copy is no longer available.')
  const older = replace && previous[replace]
  const old = { ...previous }
  if (replace) {
    delete old[replace]
    old[slot] = replace
  }
  const updated = JSON.stringify({
    v: 2,
    active: slot,
    ids: replace ? ids.map(id => (id === replace ? slot : id)) : [...ids, slot],
    previous: old,
  })
  const reservation = JSON.stringify({ ...row, reserve: slot.repeat(5) })
  storage.setItem(INDEX, reservation)
  return {
    older,
    publish() {
      if (storage.getItem(INDEX) !== reservation)
        throw Error('Driver list changed. Try a new link.')
      storage.setItem(INDEX, updated)
    },
    undo() {
      if (storage.getItem(INDEX) !== reservation) return
      if (raw === null) storage.removeItem(INDEX)
      else storage.setItem(INDEX, raw)
    },
  }
}
export function swapSaved(storage, id) {
  const row = indexOfSlots(storage)
  const prior = row.previous?.[id]
  if (!prior || !row.ids.includes(id)) throw Error('The previous copy is no longer available.')
  const tag = storage.getItem(slotName(PILOT, id))
  if (!tag || storage.getItem(slotName(PILOT, prior)) !== tag) throw Error('Driver changed.')
  delete row.previous[id]
  row.previous[prior] = id
  row.ids = row.ids.map(x => (x === id ? prior : x))
  row.active = prior
  delete row.reserve
  storage.setItem(INDEX, JSON.stringify(row))
}
export function remembered(storage, tag) {
  if (!tag) return null
  return indexOfSlots(storage).ids.find(id => storage.getItem(slotName(PILOT, id)) === tag) ?? null
}
export function savedDrivers(storage) {
  const get = (name, id) => JSON.parse(storage.getItem(slotName(name, id)) ?? '{}')
  return indexOfSlots(storage).ids.flatMap(id => {
    try {
      const who = get(LEGACY, id)
      const book = get(BOOK, id)
      const tag = storage.getItem(slotName(PILOT, id))
      // A fresh browser that just opened an invite has no second driver yet.
      if (
        id === BASE &&
        id !== ACTIVE &&
        !tag &&
        (!who.name || who.name === 'Racer') &&
        !(book.xp || book.stats?.races) &&
        !who.choices?.length &&
        !Object.keys(get(FLEET, id).fleet || {}).length &&
        !(who.credits !== undefined && who.credits !== 60 && get(FLEET, id).v !== 3) &&
        !get(CIRCUITS, id).list?.length &&
        ![
          who.owns,
          who.awards,
          who.pace,
          who.records,
          book.flags,
          book.stickers,
          book.dailyBest,
        ].some(o => Object.keys(o ?? {}).length)
      )
        return []
      return [
        {
          id,
          tag,
          name: who.name || 'Racer',
          xp: book.xp ?? 0,
          races: book.stats?.races ?? 0,
          credits: who.credits ?? 0,
          avatar: book.avatar,
          skin: who.kit?.skin,
        },
      ]
    } catch {
      return []
    }
  })
}
