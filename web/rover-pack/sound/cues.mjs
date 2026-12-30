// Plays the short sounds of things.mjs (files/things.js) for the events of the game.

// event: list of [thing, seconds later, loudness]; a function gets the value of the event.
const EVENTS = {
  // Only where the motors cannot run: else the turbine itself is heard.
  burner: [['burner', 0, 1]],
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
  // A line on the road takes the time; then the board says better or worse.
  split: [['clock', 0, 0.9]],
  good: [
    ['clock', 0, 0.8],
    ['ding', 0.09, 0.55],
  ],
  bad: [
    ['clock', 0, 0.8],
    ['lamp', 0.09, 0.45],
  ],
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
/** All sounds of one context. A worker makes them; without one they are made in small pauses. */
function shelfOf(context) {
  let shelf = shelves.get(context)
  if (shelf) return shelf
  shelf = { ready: new Map(), last: new Map() }
  shelves.set(context, shelf)
  const put = ({ name, version, data, rate }) => {
    const buffer = context.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    const list = shelf.ready.get(name) ?? []
    list[version] = buffer
    shelf.ready.set(name, list)
  }
  const url = new URL(globalThis.RoverFiles?.['pack/things.js'] ?? 'pack/things.js', location.href)
  const slowly = async () => {
    try {
      const { ORDER, thing } = await import(url.href)
      for (const [name, version] of ORDER) {
        if (context.state === 'closed') return
        if (!shelf.ready.get(name)?.[version]) put({ name, version, ...thing(name, version) })
        await new Promise(go => setTimeout(go, 50))
      }
    } catch (error) {
      console.warn('Effects: only the recorded ones.', error)
    }
  }
  try {
    const worker = new Worker(url, { type: 'module' })
    worker.onmessage = e => (e.data ? put(e.data) : worker.terminate())
    worker.onerror = e => {
      e.preventDefault()
      worker.terminate()
      void slowly()
    }
  } catch {
    void slowly()
  }
  return shelf
}

/** Plays an event into a node. False when there is no such event. */
export function play(context, to, name, value, at = context.currentTime + 0.005, recorded = null) {
  const list = eventList(name, value)
  if (!list.length && !(recorded && RECORDED[name])) return false
  const shelf = shelfOf(context)
  if (recorded)
    for (const [sample, late, ...rest] of RECORDED[name] ?? [])
      recorded.shot(to, sample, at + late, ...rest)
  for (const [thingName, late, loud, fixed] of list) {
    const versions = shelf.ready.get(thingName)
    if (!versions) continue
    const v = (fixed ?? (shelf.last.get(thingName) ?? -1) + 1) % versions.length
    shelf.last.set(thingName, v)
    if (!versions[v]) continue
    const source = context.createBufferSource()
    source.buffer = versions[v]
    source.playbackRate.value = 0.98 + 0.04 * Math.random()
    const gain = context.createGain()
    gain.gain.value = loud
    source.connect(gain).connect(to)
    source.onended = () => gain.disconnect()
    source.start(at + late)
  }
  return true
}
/** Starts to make the sounds. */
export const warm = context => void shelfOf(context)
