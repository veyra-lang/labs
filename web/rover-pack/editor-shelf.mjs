// The circuits of the player: made here, opened from a link, or taken from the server.
//
// A circuit is kept as the text of its link, so there is one format and one strict reader.
// Times belong to the number of the road (idOf): change the road and the time is gone, undo
// the change and it is back.
import { mapNumber } from './community/meta.mjs'
import { decode, encode } from './editor-link.mjs'
import { SKIES, idOf, planOf, roadOf } from './editor-sketch.mjs'

import { CIRCUITS as KEY, slotName } from './slots.mjs'
export { KEY }
export const MOST_KEPT = 80
const TIMES = 12 // roads per circuit whose best lap is kept

export function shelf(store = globalThis.localStorage) {
  let list = null
  let failed = false
  const read = () => {
    if (list) return list
    list = []
    let raw = null
    try {
      raw = JSON.parse(store.getItem(slotName(KEY)) ?? 'null')
    } catch {
      failed = true
    }
    for (const r of Array.isArray(raw?.list) ? raw.list : [])
      try {
        if (list.length >= MOST_KEPT) break
        const { sketch, best } = decode(r.code)
        list.push({
          key: String(r.key),
          code: r.code,
          sketch,
          claimed: r.mine ? 0 : best,
          mine: !!r.mine,
          when: Number(r.when) || 0,
          times: (Array.isArray(r.times) ? r.times : []).filter(
            t => Array.isArray(t) && t[0] >= 1000 && t[1] > 0,
          ),
          server: Number.isInteger(r.server) ? r.server : 0,
          road: Number.isInteger(r.road) ? r.road : 0,
          source: mapNumber(r.source),
          origin: typeof r.origin === 'string' ? r.origin.slice(0, 48) : '',
          publishedCode:
            r.mine && r.server
              ? typeof r.publishedCode === 'string'
                ? r.publishedCode
                : r.code
              : '',
        })
      } catch {
        // One broken entry must not take the others with it.
      }
    return list
  }
  const write = () => {
    try {
      store.setItem(
        slotName(KEY),
        JSON.stringify({
          v: 1,
          list: read().map(
            ({ key, code, mine, when, times, server, road, source, origin, publishedCode }) => ({
              key,
              code,
              mine,
              when,
              times,
              server,
              road,
              source,
              origin,
              publishedCode,
            }),
          ),
        }),
      )
      failed = false
    } catch {
      failed = true
    }
    return !failed
  }
  /** The number of the road. A circuit of the server keeps the number of its own plan. */
  const numberOf = record =>
    (record.id ??=
      (!record.mine && record.road) || idOf(planOf(record.sketch, roadOf(record.sketch))))
  const best = (record, id = numberOf(record)) => record.times.find(t => t[0] === id)?.[1] ?? 0
  // Show a previous time under different road conditions without using
  // that time (or its verification inputs) for a new leaderboard.
  function otherWeather(record, plan) {
    if (!record?.times?.length || best(record, plan.id)) return null
    let first = null
    for (const sky of SKIES) {
      const weather = sky.id === 'clear' ? undefined : sky.id
      if ((plan.weather || undefined) === weather) continue
      const t = best(record, idOf({ ...plan, weather }))
      if (t && (!first || t < first.time)) first = { time: t, weather: sky.name }
    }
    return first
  }
  /** The time that the medals come from. */
  const author = (record, id = numberOf(record)) =>
    record.mine ? best(record, id) : record.claimed
  const codeOf = (record, name) =>
    encode(record.mine && name ? { ...record.sketch, by: name } : record.sketch, author(record))

  return {
    invalidate() {
      list = null
    },
    get list() {
      return read()
    },
    get full() {
      return read().length >= MOST_KEPT
    },
    find: key => read().find(r => r.key === key) ?? null,
    /** The same circuit from a link is one entry. */
    same: id => read().find(r => numberOf(r) === id) ?? null,
    numberOf,
    best,
    author,
    otherWeather,
    codeOf,
    /** A new entry. It is written only when something was done with it. */
    make(sketch, more = {}) {
      return {
        key: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        sketch,
        code: encode(sketch, more.claimed ?? 0),
        claimed: 0,
        mine: true,
        when: Date.now(),
        times: [],
        server: 0,
        road: 0, // the number of the road on the server
        ...more,
      }
    },
    /** Keep a changed circuit. Returns false when the browser does not store anything. */
    keep(record, sketch = record.sketch) {
      if (record.sketch !== sketch) {
        record.sketch = sketch
        record.id = undefined
        record.code = encode(sketch, 0)
      }
      record.when = Date.now()
      const all = read()
      const at = all.indexOf(record)
      if (at < 0 && all.length >= MOST_KEPT) return false
      if (at >= 0) all.splice(at, 1)
      all.unshift(record)
      return write()
    },
    /** The number on the server, as long as the road is the one that was published. */
    online: record =>
      record.server &&
      (!record.mine ||
        (record.road === numberOf(record) &&
          (!record.publishedCode || record.publishedCode === record.code)))
        ? record.server
        : 0,
    /** It stands on the server under this number; 0 takes it back. */
    published(record, server) {
      record.server = server
      record.publishedCode = server && record.mine ? record.code : ''
      record.road = server ? numberOf(record) : 0
      return this.keep(record)
    },
    /** A finished lap from the start line. */
    finish(record, id, time, run) {
      record.times = [[id, time], ...record.times.filter(t => t[0] !== id)].slice(0, TIMES)
      record.run = run
      return this.keep(record)
    },
    drop(record) {
      const all = read()
      const at = all.indexOf(record)
      if (at >= 0) all.splice(at, 1)
      return write()
    },
  }
}
