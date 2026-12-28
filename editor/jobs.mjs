import { Worker } from 'node:worker_threads'

// Exactly one local calculation at a time. Never reuse an instance after a
// timeout or a cancellation, including when a source document is superseded.
export function jobs(script, timeout = 15000) {
  let active = null,
    closed = false
  function cancel() {
    if (!active) return Promise.resolve()
    return active.cancel()
  }
  function launch(request, token) {
    if (closed) return Promise.reject(Error('The extension has been deactivated.'))
    if (active) return Promise.reject(Error('A calculation is already active. Cancel it first.'))
    if (token?.isCancellationRequested) return Promise.resolve(null)
    return new Promise((resolve, reject) => {
      const worker = new Worker(script, {
        workerData: request,
        env: {},
        execArgv: [],
        stdout: true,
        stderr: true,
        resourceLimits: {
          maxOldGenerationSizeMb: 192,
          maxYoungGenerationSizeMb: 24,
          stackSizeMb: 6,
        },
      })
      worker.stdout.resume()
      worker.stderr.resume()
      let timer, subscription, finished
      function finish(result, error) {
        if (finished) return finished
        clearTimeout(timer)
        subscription?.dispose()
        finished = worker.terminate().then(
          () => {
            if (active === handle) active = null
            if (error) reject(error)
            else resolve(result)
          },
          reason => {
            if (active === handle) active = null
            reject(reason)
          },
        )
        return finished
      }
      const handle = { cancel: () => finish(null) }
      active = handle
      worker.once('message', result => finish(result))
      worker.once('error', error => finish(null, error))
      worker.once('exit', code => {
        if (!finished)
          finish(null, Error('The Veyra worker stopped before returning a result (' + code + ').'))
      })
      timer = setTimeout(
        () => finish(null, Error('The local calculation exceeded its time limit.')),
        timeout,
      )
      subscription = token?.onCancellationRequested(handle.cancel)
    })
  }
  return {
    launch,
    cancel,
    get busy() {
      return !!active
    },
    dispose() {
      closed = true
      return cancel()
    },
  }
}
