// Shared, public rules for the two live queues. No rating, latency or
// ready state is taken from a driver's search options.
import { regionOf, rankedLaps, COURSE_COUNT } from './course/catalog.mjs'
export { rankedLaps }

export const AREAS = [
  { bit: 1, title: 'Classics' },
  { bit: 2, title: 'Winter' },
  { bit: 4, title: 'Grand Prix' },
  { bit: 8, title: 'High Pass' },
]
export const ALL = 15
const areas = [1, 1, 1, 2, 1, 2, 4, 8]
export const area = id => areas[regionOf(id)] ?? 0
export const eligible = (id, ranked, zones = ALL) =>
  Number.isInteger(id) &&
  id >= 0 &&
  id < COURSE_COUNT &&
  !!(area(id) & zones) &&
  (!ranked || !!rankedLaps(id))

export const PRIORITIES = [
  { id: 'close', title: 'Close Elo', start: 80, max: 160, step: 20 },
  { id: 'balanced', title: 'Balanced', start: 150, max: 450, step: 60 },
  { id: 'open', title: 'Wider', start: 250, max: 700, step: 75 },
]
export const PING_LIMIT = 120
export const WIDEN = 12000
export const READY_WINDOW = 25000
export const PRIORITY = id => PRIORITIES.find(p => p.id === id) ?? PRIORITIES[1]
export function options(raw, ranked = false) {
  const zones = Number.isInteger(raw?.zones) && raw.zones > 0 && raw.zones <= ALL ? raw.zones : ALL
  return {
    zones,
    priority: PRIORITY(raw?.priority).id,
    lowPing: raw?.lowPing === true,
    fill: !ranked && raw?.fill !== false,
  }
}
export function limits(pref, elapsed) {
  const tier = PRIORITY(pref.priority)
  const steps = Math.max(0, Math.floor(elapsed / WIDEN))
  return {
    elo: Math.min(tier.max, tier.start + tier.step * steps),
    ping: pref.lowPing ? PING_LIMIT : Math.min(260, 100 + steps * 30),
  }
}

export const SETUPS = [
  { id: 'garage', title: 'As built', hint: 'Original settings · all fitted parts' },
  { id: 'sprint', title: 'Speed', hint: '+3% top speed · −5% torque' },
  { id: 'corners', title: 'Grip', hint: '+4% paved grip · −3% top speed' },
  { id: 'rally', title: 'Rough road', hint: '+5% loose grip · −3% paved grip' },
]
export const setupBy = id => SETUPS.find(s => s.id === id)
