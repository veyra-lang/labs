// On a static site the document may not have cross-origin isolation.
// Transfer a packed slice to each persistent worker. No live column is
// detached and no output is committed until every worker replies.
import workerSource from './gen/worker.mjs'

async function openWorker(url, classic = false) {
  if (typeof Worker === 'function')
    return new Worker(url, { type: classic ? 'classic' : 'module', name: 'veyra' })
  if (typeof process === 'undefined' || !process.versions?.node)
    throw Error('This host has no worker threads.')
  const name = 'node:worker_threads'
  const { Worker: NodeWorker } = await import(name)
  const target =
    url ?? new URL('data:text/javascript;charset=utf-8,' + encodeURIComponent(workerSource))
  return new NodeWorker(target, { execArgv: [] })
}

function client(worker, timeout) {
  let pending, stopped, timer
  function settle(success, message) {
    const current = pending
    pending = null
    clearTimeout(timer)
    if (!success) stopped = message
    if (current) (success ? current.resolve : current.reject)(message)
  }
  const receive = data =>
    data?.error ? settle(false, Error('Worker failed. ' + data.error)) : settle(true, data)
  const fail = err => settle(false, Error(err?.message || 'Worker disconnected.'))
  if (worker.addEventListener) {
    worker.addEventListener('message', event => receive(event.data))
    worker.addEventListener('error', fail)
    worker.addEventListener('messageerror', fail)
  } else {
    worker.on('message', receive)
    worker.on('error', fail)
    worker.on('messageerror', fail)
    worker.on('exit', fail)
  }
  return {
    call(message, transfers = []) {
      if (stopped) return Promise.reject(stopped)
      if (pending) throw Error('Worker is busy.')
      return new Promise((resolve, reject) => {
        pending = { resolve, reject }
        timer = setTimeout(() => settle(false, Error('Worker exceeded the time limit.')), timeout)
        try {
          worker.postMessage(message, transfers)
        } catch (error) {
          settle(false, error)
        }
      })
    },
    close() {
      settle(false, Error('Worker pool closed.'))
      worker.terminate()
    },
  }
}

function partitions(vm, stages, options) {
  const fields = new Map(),
    globals = new Set()
  let rows
  for (const { kernel: k } of stages) {
    const range = k.range
    if (!range || !(vm.exports[range.name] instanceof Function))
      throw Error('Recompile this program with Veyra 0.2 or newer and include metadata.')
    rows ??= range.rows
    if (rows !== range.rows) throw Error('Worker stages must have equal row counts.')
    if (!Number.isSafeInteger(rows) || rows < 1) throw Error('Invalid row count.')
    for (const p of k.params) if (p.global !== undefined) globals.add(p.global)
    for (const { name, width, read, write } of range.slices) {
      const array = vm.arrays[name]
      if (
        !(array instanceof Float32Array) ||
        !Number.isSafeInteger(width) ||
        width < 0 ||
        (write && !width) ||
        width * rows > array.length
      )
        throw Error('Invalid row layout for ' + name)
      const prev = fields.get(name)
      if (prev && prev.width !== width)
        throw Error(
          'Stages use incompatible layouts for ' + name + '. Split the flow at this dependency.',
        )
      fields.set(name, {
        name,
        width,
        read: !!(read || prev?.read),
        write: !!(write || prev?.write),
      })
    }
  }
  const count = Math.min(rows, options.workers)
  const parts = []
  let memoryBytes = vm.manifest.memory * count
  let inputBytes = 0,
    outputBytes = 0
  for (let i = 0; i < count; i++) {
    const start = Math.floor((rows * i) / count)
    const end = Math.floor((rows * (i + 1)) / count)
    const layout = []
    let floats = 0
    for (const field of fields.values()) {
      const { name, width, read, write } = field
      const a = vm.arrays[name]
      const first = start * width
      const elements = width ? (end - start) * width : a.length
      layout.push({
        name,
        read,
        write,
        offset: a.byteOffset + first * 4,
        first,
        count: elements,
        at: floats,
      })
      floats += elements
      if (read) inputBytes += elements * 4
      if (write) outputBytes += elements * 4
    }
    memoryBytes += floats * 4
    parts.push({ start, end, layout, bytes: floats * 4 })
  }
  if (memoryBytes > options.maxWorkerBytes)
    throw RangeError('Worker memory would exceed maxWorkerBytes. Reduce workers or the field size.')
  return { parts, globals: [...globals], memoryBytes, inputBytes, outputBytes }
}

export async function workerTeam(vm, stages, options) {
  if (vm.exports.$fuel || vm.inspector) throw Error('Run metered or traced programs on one CPU.')
  const { parts, globals, memoryBytes, inputBytes, outputBytes } = partitions(vm, stages, options)
  const steps = stages.map(s => s.kernel.range.name)
  const clients = []
  let disposed = false
  function dispose() {
    disposed = true
    for (const connection of clients.splice(0)) connection.close()
    for (const p of parts) p.data = null
  }
  // file: documents have opaque origins. Some browsers reject module-worker
  // fetches there, even for an embedded blob. The browser arm registers its
  // message listener synchronously, with no external imports.
  const classic = globalThis.location?.protocol === 'file:' && !options.workerURL
  const body = classic ? '(async () => {\n' + workerSource + '\n})()' : workerSource
  const inline =
    typeof Worker === 'function' && !options.workerURL
      ? URL.createObjectURL(new Blob([body], { type: 'text/javascript' }))
      : null
  try {
    // All workers are accounted for before the first post, even when a
    // constructor rejects part way through an allocation.
    for (const part of parts) {
      const connection = client(
        await openWorker(inline ?? options.workerURL, classic),
        options.timeout,
      )
      clients.push(connection)
      part.data = new ArrayBuffer(part.bytes)
    }
    const replies = await Promise.all(
      parts.map(({ start, end, layout }, i) =>
        clients[i].call({ module: vm.module, start, end, layout, steps, globals }),
      ),
    )
    if (replies.some(reply => !reply?.ready)) throw Error('Worker did not initialize.')
  } catch (error) {
    dispose()
    throw error
  } finally {
    if (inline) URL.revokeObjectURL(inline)
  }
  return {
    backend: 'workers',
    workers: parts.length,
    memoryBytes,
    inputBytes,
    outputBytes,
    dispose,
    async run(iterations, parameters) {
      if (disposed) throw Error('Worker pool closed.')
      const values = globals.map(name => vm.exports[name].value)
      try {
        for (const p of parts) {
          const block = new Float32Array(p.data)
          for (const field of p.layout)
            if (field.read)
              block.set(
                vm.arrays[field.name].subarray(field.first, field.first + field.count),
                field.at,
              )
        }
        const responses = await Promise.all(
          parts.map(({ data }, i) =>
            clients[i].call({ iterations, parameters, values, data }, [data]),
          ),
        )
        if (disposed) throw Error('Worker pool closed.')
        for (const [i, reply] of responses.entries()) {
          if (!(reply.data instanceof ArrayBuffer) || reply.data.byteLength !== parts[i].bytes)
            throw Error('Worker returned the wrong data length.')
          parts[i].data = reply.data
        }
        // This is the only commit. Values from a failed sibling cannot
        // overwrite a valid state. Only write the processed row range.
        for (const p of parts) {
          const block = new Float32Array(p.data)
          for (const field of p.layout)
            if (field.write)
              vm.arrays[field.name].set(
                block.subarray(field.at, field.at + field.count),
                field.first,
              )
        }
      } catch (error) {
        dispose()
        throw error
      }
    },
  }
}
