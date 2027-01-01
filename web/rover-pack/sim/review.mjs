// Local big grids. Record the player's finish once and let the remaining
// drivers complete their own race in short tasks while the results are open.
// Neither input prediction nor the server uses the display's job scheduler.

const RECENT = 600 // Five seconds around the line cover the photo and the last pass.
const DENSE = 40
const EVERY = 360
const PROGRESS = 362 // Three seconds, including both ends and the crossing tick.
const WORK = 19 // ms for motion in a 33 ms frame on a slow display

// Most of a field snapshot is empty damage slots and sleeping fragments.
// Keep nonzero words exactly, including -0 and the raw bits of pickup masks.
function compact(bytes) {
  if (bytes.byteLength % 4 || bytes.byteOffset % 4) return bytes
  const raw = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
  const mask = new Uint32Array(Math.ceil(raw.length / 32))
  let n = 0
  for (let k = 0; k < raw.length; k++) {
    if (!raw[k]) continue
    mask[k >>> 5] |= 1 << (k & 31)
    n++
  }
  if (mask.length + n >= raw.length) return bytes
  const data = new Uint32Array(n)
  for (let k = 0, i = 0; k < raw.length; k++) if (raw[k]) data[i++] = raw[k]
  return { mask, data, length: raw.length }
}

function restore(frame) {
  if (frame instanceof Uint8Array) return frame
  const { length, mask, data } = frame
  const raw = new Uint32Array(length)
  for (let k = 0, i = 0; k < length; k++) if (mask[k >>> 5] & (1 << (k & 31))) raw[k] = data[i++]
  return new Uint8Array(raw.buffer)
}

// Yield to input and paint between chunks, without a timer for every tick.
function channel(run) {
  if (typeof MessageChannel === 'undefined') return { post: () => setTimeout(run, 0), close() {} }
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = run
  return {
    post: () => port2.postMessage(0),
    close() {
      port1.close()
      port2.close()
    },
  }
}

// A 120 Hz simulation cannot catch up if a tick takes most of 8.33 ms.
// On a slow device leave time to paint and sample new steering instead of
// repeatedly running the whole backlog. This changes elapsed wall time only:
// each step still consumes and records one input and advances exactly one tick.
// Only the local, interactive frame loop uses this budget.
export function frameBudget(timer) {
  let start = 0
  let tick = 0
  let cost = 0
  let pressure = 0
  let limited = false
  return {
    latest: false,
    begin(due, at) {
      tick = at
      start = timer()
      // The last limited frame skipped the pose before the final step.
      // Resume blending only when a step supplies a fresh previous pose.
      this.latest = limited || (this.latest && due < 1)
      if (!limited) return due
      const steps = Math.max(1, Math.min(5, Math.floor(WORK / cost)))
      return Math.min(due, steps + (due - Math.floor(due)))
    },
    end(at) {
      const steps = at - tick
      if (!steps) return
      const elapsed = timer() - start
      const sample = Math.min(24, elapsed / steps)
      cost = cost ? cost + (sample - cost) * 0.24 : sample
      // Ignore a lone long frame, for example the very first upload.
      if (cost >= 4.3 && elapsed > 10) pressure = Math.min(10, pressure + 2)
      else if (cost < 3.55) pressure = Math.max(0, pressure - 1)
      if (pressure >= 6) limited = true
      else if (pressure === 0) limited = false
    },
  }
}

export function fieldReview({
  actual,
  shown,
  before,
  players,
  words,
  stop,
  limit,
  length,
  start,
  make,
  unpack,
  classify,
  copy,
  blend,
  snapshot,
  active,
  extend,
  paused,
  timer = () => performance.now(),
  schedule = channel,
}) {
  const count = players.length
  const history = new Float32Array(PROGRESS * count)
  const frames = new Map([[0, compact(start)]])
  let newest = 0
  let crossed = false
  let result = null
  const { body } = actual.data
  const saveProgress = () => {
    newest = actual.tick
    history.set(body.progress.subarray(0, count), (newest % PROGRESS) * count)
  }
  saveProgress()
  function sample() {
    const tick = actual.tick
    if (!crossed) {
      saveProgress()
      crossed = body.finished[0] > 0
    }
    if (tick % DENSE) return
    frames.set(tick, compact(actual.save()))
    if (tick > RECENT && (tick - RECENT) % EVERY) frames.delete(tick - RECENT)
  }
  function progressAt(tick) {
    if (!Number.isInteger(tick) || tick < 0 || tick > newest || newest - tick >= PROGRESS)
      return null
    const at = (tick % PROGRESS) * count
    return history.subarray(at, at + count)
  }

  function finish(line, trace) {
    if (result) return result
    const end = actual.tick
    if (!frames.has(end)) frames.set(end, compact(actual.save()))
    const crossing = line < 0 ? end : line
    const rows = classify(actual.cars, players)
    let resolve
    const settled = new Promise(done => {
      resolve = done
    })
    const held = Array(count).fill(null)
    const brake = unpack(stop, {})
    held[0] = brake
    let film,
      view,
      last = -1
    const controls = Array(count).fill(null)
    const scratch = {}
    function next() {
      controls[0] = unpack(film.tick < end ? words[film.tick] : stop, scratch)
      film.step(controls)
    }
    const replay = {
      shown: end,
      tick: end,
      pending: 0,
      settled,
      progressAt,
      photoStart: Math.max(0, crossing - 160),
      photoEnd: Math.min(end, crossing + 31),
      seek(time, live = false) {
        const target = Math.max(0, Math.min(time, live ? 1e7 : replay.tick))
        if (live && target === end) return shown
        if (!film) {
          film = make()
          view = snapshot(shown)
        }
        const tick = Math.floor(target)
        const fraction = target - tick
        if (fraction && last === tick && film.tick === tick + 1)
          return blend(view, before, film, fraction, length)
        last = -1
        if (tick < film.tick || tick - film.tick >= DENSE) {
          let from = 0
          for (const at of frames.keys()) if (at <= tick && at > from) from = at
          if (tick < film.tick || from > film.tick) film.load(restore(frames.get(from)))
        }
        while (film.tick < tick) next()
        if (!fraction) {
          copy(view, film)
          return view
        }
        last = tick
        copy(before, film)
        next()
        return blend(view, before, film, fraction, length)
      },
    }
    result = { results: rows, race: shown, replay, me: 0, line: trace }
    function counting() {
      if (actual.tick >= limit) return false
      for (let i = 0; i < count; i++) if (!body.finished[i]) return true
      return false
    }
    function update(done) {
      let pending = 0
      // Keep the array identity. The reward for the player has already
      // been credited against it and open standings hold a reference.
      if (actual.tick !== end) rows.splice(0, count, ...classify(actual.cars, players))
      if (!done)
        for (const row of rows)
          if (!row.finished) {
            row.dnf = false
            row.pending = true
            pending++
          }
      const previous = replay.tick
      replay.tick = actual.tick
      replay.pending = pending
      if (previous !== actual.tick) extend?.(previous, actual.tick)
      replay.onResults?.()
    }
    const done = line < 0 || !counting()
    update(done)
    if (done) {
      resolve(true)
      return result
    }
    let lastUpdate = timer()
    const queue = schedule(() => {
      if (!active()) {
        queue.close()
        resolve(false)
        return
      }
      if (paused?.()) {
        setTimeout(queue.post, 250)
        return
      }
      const until = timer() + 5
      let steps = 0
      do {
        words[actual.tick] = stop
        actual.step(held)
        if (actual.tick % EVERY === 0) frames.set(actual.tick, compact(actual.save()))
      } while (++steps < 24 && counting() && timer() < until)
      const complete = !counting()
      const now = timer()
      // A closing dialog must not keep the race's channel open.
      try {
        if (complete || now - lastUpdate >= 450) {
          lastUpdate = now
          update(complete)
        }
      } finally {
        if (complete) {
          queue.close()
          resolve(true)
        } else queue.post()
      }
    })
    queue.post()
    return result
  }
  return { sample, finish, budget: frameBudget(timer) }
}
