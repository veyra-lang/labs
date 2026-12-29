import { CALL, RESULT, FAILURE, CANCEL, status, RelayError } from './wire.mjs'
import { endpoint, bound } from './endpoint.mjs'

export function createClient(transport, options = {}) {
  const pending = new Map()
  let sequence = 0
  const link = endpoint(transport, options, receive, () => {
    for (const job of pending.values()) finish(job, 'closed')
  })
  const { vm, stats, encode, send } = link
  function finish(job, code, result) {
    if (!pending.delete(job.seq)) return
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort', job.abort)
    if (code) {
      stats.failed++
      if (code === 'cancelled' || code === 'timeout') {
        try {
          send(encode(CANCEL, job.service, job.seq, 0))
        } catch {}
      }
      job.reject(new RelayError(code))
    } else {
      stats.completed++
      job.resolve(result)
    }
  }
  function receive(frame) {
    const job = pending.get(frame.seq)
    if (!job) {
      stats.late++
      return
    }
    if (
      frame.service !== job.service ||
      (frame.op !== RESULT && frame.op !== FAILURE) ||
      (frame.op === RESULT && frame.count !== job.count)
    ) {
      stats.invalid++
      return
    }
    if (vm.due(performance.now() - job.start, job.timeout)) return finish(job, 'timeout')
    if (frame.op === FAILURE) return finish(job, status[frame.budget])
    finish(job, null, {
      data: frame.data,
      width: frame.width,
      count: frame.count,
      seq: frame.seq,
      service: frame.service,
    })
  }
  function wake(job) {
    if (!pending.has(job.seq)) return
    const elapsed = performance.now() - job.start
    if (vm.due(elapsed, job.timeout)) return finish(job, 'timeout')
    let target = vm.nextWake(job.timeout, job.retryAfter, job.retried, job.retries)
    if (vm.due(elapsed, target)) {
      try {
        send(job.raw, 0, job.start)
        stats.retried++
      } catch (error) {
        if (error.code !== 'busy') return finish(job, 'closed')
      }
      job.retried++
      target = vm.nextWake(job.timeout, job.retryAfter, job.retried, job.retries)
    }
    job.timer = setTimeout(wake, Math.max(1, Math.ceil(target - elapsed)), job)
  }
  function call(
    service,
    data,
    { count = 1, timeout = 5000, retries = 0, retryAfter = 100, signal } = {},
  ) {
    return new Promise((resolve, reject) => {
      if (link.closed) return reject(new RelayError('closed'))
      if (signal?.aborted) return reject(new RelayError('cancelled'))
      if (
        signal &&
        !(
          typeof signal.addEventListener === 'function' &&
          typeof signal.removeEventListener === 'function'
        )
      )
        throw TypeError('Expected an AbortSignal')
      if (sequence === 2147483647)
        return reject(new RelayError('limit', 'Open a fresh session before sequence reuse'))
      bound(timeout, 1, 120000, 'timeout')
      bound(retries, 0, 3, 'retries')
      bound(retryAfter, 1, 120000, 'retryAfter')
      if (!(data instanceof Uint8Array) || !Number.isInteger(count) || count <= 0)
        throw new RelayError('invalid')
      const start = performance.now(),
        seq = ++sequence
      const raw = encode(CALL, service, seq, timeout, count, data.length / count, data)
      const job = {
        seq,
        raw,
        count,
        service,
        start,
        timeout,
        retries,
        retryAfter,
        signal,
        retried: 0,
        resolve,
        reject,
        timer: null,
        abort: () => finish(job, 'cancelled'),
      }
      // Check the previous window size. A refused write has no hidden queue.
      const active = pending.size
      pending.set(seq, job)
      signal?.addEventListener('abort', job.abort, { once: true })
      stats.calls++
      try {
        send(raw, active, start)
      } catch (error) {
        finish(job, error.code)
        return
      }
      stats.peak = Math.max(stats.peak, pending.size)
      wake(job)
    })
  }
  return {
    call,
    close: link.close,
    get pending() {
      return pending.size
    },
    get stats() {
      return { ...stats }
    },
  }
}
