// Medals for the listening dive and the choice of water. The song watch counts
// waters. The daily dive is three waters and a skilled ear plays it first.
import { listen, listeners } from './listener.mjs'

export const watchMarks = [2, 4, 7]
export const dailyLegs = 3
export function dailyDive(vm, seed) {
  let best = 0
  for (let i = 1; i <= 3; i++) {
    vm.e.diveStart(seed)
    const run = listen(vm, listeners.skilled, {
      seed: i * 77,
      until: () => vm.get('legs') >= dailyLegs,
    })
    best = Math.max(best, run.score)
  }
  return [0.24, 0.5, 0.8].map(k => Math.round((best * k) / 50) * 50)
}
// Eight species. A clean recording fills a page and it stays filled.
const key = 'veyra.songbook.1'
export function songbook(store = () => globalThis.localStorage) {
  let page = Array(8).fill(0)
  try {
    const kept = JSON.parse(store().getItem(key))
    if (Array.isArray(kept) && kept.length === 8)
      page = kept.map(n => (Number.isInteger(n) && n > 0 && n < 1e6 ? n : 0))
  } catch {}
  return {
    page,
    add(kind) {
      page[kind]++
      try {
        store().setItem(key, JSON.stringify(page))
      } catch {}
      return page[kind] === 1
    },
  }
}
