// Makes the sounds of a song in a worker, so that no frame waits for a drum.
// The sounds of the quiet version come first: with them the menu can play.
import { needs } from './band.mjs'
import { studio } from './studio.mjs'

const RATE = 48000 // of every sound; the browser plays it at any rate
const SLICE = 14 // sounds that are made in one go

function bench(studio, rate) {
  const s = studio(rate)
  self.onmessage = ({ data: { id, list, room } }) => {
    const sounds = list.map(o => s.make(o))
    const echo = room ? s.room(room) : null
    self.postMessage(
      { id, sounds, echo },
      [...sounds, ...(echo ?? [])].map(x => x.buffer),
    )
  }
}

/** songs: { quay, … }. Returns { load, prepare }. */
export function workshop(songs) {
  let worker = null
  let source = null
  let broken = false
  let last = 0
  let busy = false
  const waiting = new Map()
  const jobs = new Map() // by name, the newest at the end

  /** Without a worker: one sound at a time, with the page breathing in between. */
  let own = null
  async function here(list, room) {
    own ??= studio(RATE)
    const sounds = []
    for (const o of list) {
      sounds.push(own.make(o))
      await new Promise(r => setTimeout(r, 4))
    }
    return { sounds, echo: room ? own.room(room) : null }
  }
  // WebKit may fetch the worker script after the constructor returns.
  // Keep its Blob alive until we see a reply or abandon the worker.
  function release() {
    if (!source) return
    URL.revokeObjectURL(source)
    source = null
  }
  function offline() {
    release()
    broken = true
    worker?.terminate()
    worker = null
    for (const w of waiting.values()) w.fail(Error('The worker stopped.'))
    waiting.clear()
  }
  function there(list, room) {
    if (!worker) {
      const code = `const studio=${studio};(${bench})(studio,${RATE})`
      source = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      worker = new Worker(source)
      worker.onmessage = ({ data }) => {
        release()
        waiting.get(data.id)?.done(data)
        waiting.delete(data.id)
      }
      worker.onerror = worker.onmessageerror = offline
    }
    return new Promise((done, fail) => {
      const id = ++last
      waiting.set(id, { done, fail })
      worker.postMessage({ id, list, room })
    })
  }
  async function make(list, room) {
    if (!broken)
      try {
        return await there(list, room)
      } catch {
        offline()
      }
    return here(list, room)
  }

  /** One slice after the other. The song that was asked for last goes first. */
  async function work() {
    if (busy) return
    busy = true
    for (;;) {
      const job = [...jobs.values()].reverse().find(j => j.todo.length && (j.whole || !j.got.room))
      if (!job) break
      const list = job.todo.shift()
      const { sounds, echo } = await make(list, job.got.room ? null : job.song.room)
      const made = list.map((n, i) => ({ ...n, data: sounds[i] }))
      job.got.sounds.push(...made)
      if (echo) {
        job.got.room = echo
        job.open(job.got)
      } else for (const fn of job.ears) fn(made)
    }
    busy = false
  }
  function order(name, whole) {
    let job = jobs.get(name)
    if (!job) {
      const song = songs[name]
      const list = needs(song)
      const first = list.filter(n => !n.stage)
      const todo = [first]
      for (let i = first.length; i < list.length; i += SLICE) todo.push(list.slice(i, i + SLICE))
      const ears = new Set()
      const more = fn => {
        ears.add(fn)
        return () => ears.delete(fn)
      }
      job = { song, todo, ears, got: { song, room: null, more }, whole: false }
      job.got.sounds = Object.assign([], { rate: RATE })
      job.ready = new Promise(open => (job.open = open))
    }
    job.whole ||= whole
    jobs.delete(name)
    jobs.set(name, job)
    // Two songs stay at hand: the one that plays and the one before it.
    if (jobs.size > 2) jobs.delete(jobs.keys().next().value)
    work()
    return job.ready
  }
  return {
    /** Promises { song, sounds, room, more } as soon as the menu can play; the rest follows. */
    load: name => order(name, true),
    /** The quiet version only, before anybody listens. */
    prepare: name => void order(name, false),
  }
}
