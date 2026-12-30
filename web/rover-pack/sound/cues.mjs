// Plays the short sounds of things.mjs for the events of the game.
import { NAMES, thing, versions } from './things.mjs'

// event: list of [thing, seconds later, loudness]; a function gets the value of the event.
const EVENTS = {
  launch: [['grip', 0, 0.8]],
  cell: n =>
    n
      ? [
          ['bag', 0, 0.7],
          ['jar', 0.05, 0.6, Math.min(3, n - 1)],
        ]
      : [['bag', 0, 0.8]],
  nut: [['kefir', 0, 1]],
  bank: (n = 1) => {
    const list = []
    for (let k = 0; k <= Math.min(5, n); k++) list.push(['flap', k * 0.052, 0.55 + 0.09 * k, k % 4])
    list.push(['ding', list.length * 0.052 + 0.02, 0.5 + 0.08 * Math.min(5, n)])
    return list
  },
  lost: [['crate', 0, 0.6]],
  out: [['off', 0, 1]],
  warn: [['clock', 0, 0.8]],
  knock: [['knock', 0, 0.8]],
  level: [['bell', 0, 1]],
  sticker: [['sticker', 0, 0.9]],
  thunder: [['thunder', 0.35, 1]],
  duck: [['duck', 0, 0.8]],
  ship: [['ship', 0, 0.85]],
  tune: [['tune', 0, 0.75]],
  laser: [['laser', 0, 0.8]],
  horn: [['stock', 0, 0.75]],
  tick: [['lamp', 0, 0.8]],
  go: [['start', 0, 0.8]],
  fit: [['bolt', 0.08, 0.5]],
  unlock: [
    ['bolt', 0.2, 0.4],
    ['ding', 0.24, 0.5],
  ],
  finish: [['flag', 0, 0.9]],
}
// The recorded sounds of the game that stay under some of them: [sample, later, loudness, speed, seconds].
const RECORDED = {
  click: [['switch', 0, 0.17, 1.53, 0.086]],
  back: [['switch', 0, 0.15, 0.91, 0.16]],
  fit: [
    ['clip', 0, 0.236, 1.12],
    ['latch', 0.086, 0.32, 1.04],
  ],
  unlock: [
    ['pack', 0, 0.214, 1.25, 0.31],
    ['latch', 0.22, 0.345, 1.21],
  ],
  tick: [['switch', 0, 0.124, 1.16, 0.118]],
  finish: [
    ['relay', 0, 0.2, 1.23],
    ['latch', 0.356, 0.216, 0.97],
  ],
  horn: [['relay', 0, 0.083, 1.28, 0.092]],
}
export const eventNames = Object.keys(EVENTS)
/** What an event plays, for tests. */
export const eventList = (name, value) => {
  const e = EVENTS[name]
  return typeof e === 'function' ? e(value) : (e ?? [])
}

const shelves = new WeakMap()
/** All buffers of one context. They are made one after another while nothing happens. */
function shelfOf(context) {
  let shelf = shelves.get(context)
  if (shelf) return shelf
  const done = new Map()
  const made = (name, v) => {
    const key = name + v
    let buffer = done.get(key)
    if (!buffer) {
      const { data, rate } = thing(name, v)
      buffer = context.createBuffer(1, data.length, rate)
      buffer.copyToChannel(data, 0)
      done.set(key, buffer)
    }
    return buffer
  }
  shelf = { made, last: new Map() }
  shelves.set(context, shelf)
  const queue = NAMES.flatMap(name => Array.from({ length: versions(name) }, (_, v) => [name, v]))
  const next = () => {
    const item = queue.shift()
    if (!item || context.state === 'closed') return
    made(...item)
    setTimeout(next, 60)
  }
  setTimeout(next, 400)
  return shelf
}

/** Plays an event into a node. False when there is no such event. */
export function play(context, to, name, value, at = context.currentTime + 0.005, recorded = null) {
  if (!EVENTS[name] && !(recorded && RECORDED[name])) return false
  const shelf = shelfOf(context)
  if (recorded)
    for (const [sample, late, ...rest] of RECORDED[name] ?? [])
      recorded.shot(to, sample, at + late, ...rest)
  for (const [thingName, late, loud, fixed] of eventList(name, value)) {
    const count = versions(thingName)
    const v = fixed ?? ((shelf.last.get(thingName) ?? -1) + 1) % count
    shelf.last.set(thingName, v)
    const source = context.createBufferSource()
    source.buffer = shelf.made(thingName, v % count)
    source.playbackRate.value = 0.98 + 0.04 * Math.random()
    const gain = context.createGain()
    gain.gain.value = loud
    source.connect(gain).connect(to)
    source.onended = () => gain.disconnect()
    source.start(at + late)
  }
  return true
}
export const warm = shelfOf
