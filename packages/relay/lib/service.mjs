import { kernel, layout } from '../gen/signals.mjs'
import { CALL, RESULT, FAILURE, CANCEL, status, RelayError, identical, size } from './wire.mjs'
import { endpoint, bound } from './endpoint.mjs'

export function createSignalService() {
  const instances = []
  return ({ service, count, width, data }) => {
    if (!Number.isInteger(service) || service < 1 || service > 3)
      throw new RelayError('unavailable')
    const vm = (instances[service] ??= kernel())
    const samples = new Uint8Array(vm.memory.buffer, layout.trace, 32768)
    if (
      !(data instanceof Uint8Array) ||
      !Number.isInteger(count) ||
      !Number.isInteger(width) ||
      count < 1 ||
      count > 1024 ||
      width < 1 ||
      data.length !== count * width ||
      data.length > samples.length
    )
      throw new RelayError('invalid')
    samples.set(data)
    const length = vm.process(service, count, width)
    if (length !== count * 4) throw new RelayError('handler')
    return new Uint8Array(vm.memory.buffer, layout.answers, length).slice()
  }
}

export function serve(transport, handler = createSignalService(), options = {}) {
  if (typeof handler !== 'function') throw TypeError('Expected an RPC handler')
  const replayLimit = bound(options.replayLimit ?? 128, 0, 1024, 'replayLimit')
  const replayBytes = bound(options.replayBytes ?? 2097152, 0, 16777216, 'replayBytes')
  const active = new Map(),
    history = new Map()
  let high = 0,
    used = 0
  const link = endpoint(transport, options, receive, () => {
    for (const job of active.values()) {
      clearTimeout(job.timer)
      job.done = true
      job.controller.abort()
    }
    active.clear()
    history.clear()
    used = 0
  })
  const { vm, stats, encode, send } = link
  function reply(bytes) {
    // If even a small error frame won't fit, a client deadline or retry wins.
    try {
      send(bytes)
    } catch {
      stats.repliesDropped++
    }
  }
  function error(frame, code) {
    const id = status.indexOf(code)
    return encode(FAILURE, frame.service, frame.seq, id > 0 ? id : 5)
  }
  function remember(frame, response) {
    const bytes = size(frame.raw) + size(response)
    if (replayLimit && bytes <= replayBytes) {
      while (history.size >= replayLimit || used + bytes > replayBytes) {
        const id = history.keys().next().value
        used -= history.get(id).bytes
        history.delete(id)
      }
      history.set(frame.seq, { raw: frame.raw, response, bytes })
      used += bytes
    }
    reply(response)
  }
  function finish(job, code, result) {
    if (job.done) return
    job.done = true
    clearTimeout(job.timer)
    const { frame } = job
    let response
    if (!code && vm.due(performance.now() - job.start, frame.budget)) code = 'timeout'
    if (!code) {
      try {
        response = encode(
          RESULT,
          frame.service,
          frame.seq,
          0,
          frame.count,
          result.length / frame.count,
          result,
        )
      } catch {
        code = 'handler'
      }
    }
    if (code) {
      stats.failed++
      if (code === 'timeout' || code === 'cancelled') job.controller.abort()
      response = error(frame, code)
    } else {
      stats.completed++
      // A result larger than the fixed ceiling can never drain. The
      // handler already ran, so a "busy" rejection would be misleading.
      if (size(response) > link.maxBuffered) {
        stats.repliesLimited++
        const compact = error(frame, 'unavailable')
        if (size(compact) <= link.maxBuffered) {
          stats.pressure++
          response = compact
        }
      }
    }
    remember(frame, response)
  }
  function deadline(job) {
    if (job.done) return
    const elapsed = performance.now() - job.start
    if (vm.due(elapsed, job.frame.budget)) finish(job, 'timeout')
    else job.timer = setTimeout(deadline, Math.max(1, Math.ceil(job.frame.budget - elapsed)), job)
  }
  function settle(job, code, value) {
    finish(job, code, value)
    // An uncooperative asynchronous handler still occupies its slot after
    // cancellation, so it cannot make the application queue grow unbounded.
    active.delete(job.frame.seq)
  }
  function receive(frame) {
    const { seq, op, service, count, width, budget, data, raw } = frame
    const existing = active.get(seq)
    if (op === CANCEL) {
      if (existing && existing.frame.service === service) finish(existing, 'cancelled')
      return
    }
    if (op !== CALL) {
      stats.invalid++
      return
    }
    if (seq <= high) {
      stats.duplicates++
      const record = history.get(seq)
      if (record && identical(raw, record.raw)) reply(record.response)
      else if (!existing || existing.done || !identical(raw, existing.frame.raw))
        reply(error(frame, 'duplicate'))
      return
    }
    high = seq
    stats.calls++
    const start = frame.started ?? performance.now()
    if (frame.started !== undefined && vm.due(performance.now() - start, budget)) {
      stats.expiredBeforeDispatch++
      stats.failed++
      remember(frame, error(frame, 'timeout'))
      return
    }
    if (active.size >= link.maxInFlight) {
      stats.failed++
      stats.pressure++
      remember(frame, error(frame, 'busy'))
      return
    }
    const job = {
      frame,
      controller: new AbortController(),
      start,
      done: false,
      timer: null,
    }
    active.set(seq, job)
    stats.peak = Math.max(stats.peak, active.size)
    const fail = reason => settle(job, reason instanceof RelayError ? reason.code : 'handler')
    try {
      const answer = handler({
        service,
        seq,
        count,
        width,
        timeout: budget,
        deadline: start + budget,
        data: new Uint8Array(data),
        signal: job.controller.signal,
      })
      if (answer && typeof answer.then === 'function') {
        deadline(job)
        Promise.resolve(answer).then(value => settle(job, null, value), fail)
      } else settle(job, null, answer)
    } catch (err) {
      fail(err)
    }
  }
  return {
    close: link.close,
    get active() {
      return active.size
    },
    get cachedBytes() {
      return used
    },
    get stats() {
      return { ...stats }
    },
  }
}
