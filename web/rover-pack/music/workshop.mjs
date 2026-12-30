// Makes the sounds of a song in a worker, so that no frame waits for a drum.
import { needs } from './band.mjs'
import { studio } from './studio.mjs'

function bench(studio) {
  let s = null
  self.onmessage = ({ data: { id, rate, list, room } }) => {
    s ??= studio(rate)
    const sounds = list.map(o => s.make(o))
    const echo = s.room(room)
    self.postMessage(
      { id, sounds, echo },
      [...sounds, ...echo].map(x => x.buffer),
    )
  }
}

/** songs: { quay, … }. Returns load(name), which promises { song, sounds, room }. */
export function workshop(rate, songs) {
  let worker = null
  let last = 0
  const waiting = new Map()
  const kept = new Map()
  const pack = (song, list, data, room) => {
    const sounds = list.map((n, i) => ({ ...n, data: data[i] }))
    sounds.rate = rate
    return { song, sounds, room }
  }
  /** Without a worker: one sound at a time, with the page breathing in between. */
  async function here(song, list) {
    const s = studio(rate)
    const data = []
    for (const o of list) {
      data.push(s.make(o))
      await new Promise(r => setTimeout(r, 4))
    }
    return pack(song, list, data, s.room(song.room))
  }
  function send(song, list) {
    if (!worker) {
      const code = `const studio=${studio};(${bench})(studio)`
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      worker = new Worker(url)
      URL.revokeObjectURL(url)
      worker.onmessage = ({ data: { id, sounds, echo } }) => {
        waiting.get(id)?.done({ sounds, echo })
        waiting.delete(id)
      }
      worker.onerror = () => {
        for (const w of waiting.values()) w.fail(Error('The worker stopped.'))
        waiting.clear()
        worker = null
      }
    }
    return new Promise((done, fail) => {
      const id = ++last
      waiting.set(id, { done, fail })
      worker.postMessage({ id, rate, list, room: song.room })
    })
  }
  return name => {
    if (!kept.has(name)) {
      const song = songs[name]
      const list = needs(song)
      const made = send(song, list)
        .then(({ sounds, echo }) => pack(song, list, sounds, echo))
        .catch(() => here(song, list))
      kept.set(name, made)
      // Two songs stay at hand: the one that plays and the one before it.
      if (kept.size > 2) kept.delete(kept.keys().next().value)
    }
    return kept.get(name)
  }
}
