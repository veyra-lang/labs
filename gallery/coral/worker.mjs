// The worker receives a structured clone of one precompiled module. Its VM
// and transfer buffer are reused. The coordinator queues at most one tile
// per worker and hands the empty transfer buffer back with the next job.
function program() {
  let vm, pixels
  self.onmessage = ({ data }) => {
    if (data.module) {
      vm = new WebAssembly.Instance(data.module, { math: Math }).exports
      pixels = new Uint8Array(vm.memory.buffer, data.offset, data.capacity * 4)
      self.postMessage({ ready: true })
      return
    }
    const { w, h, first, rows, args, buffer } = data
    vm.block(w, h, first, rows, ...args)
    const used = w * rows * 4
    new Uint8Array(buffer, 0, used).set(pixels.subarray(0, used))
    self.postMessage({ first, used, buffer }, [buffer])
  }
}

function thread(url, vm, capacity, offset) {
  const worker = new Worker(url, { name: 'Veyra raster' })
  let transfer = new ArrayBuffer(capacity * 4),
    pending
  worker.onmessage = ({ data }) => {
    if (data.buffer) transfer = data.buffer
    const handle = pending
    pending = null
    handle?.resolve(data)
  }
  worker.onerror = event => {
    event.preventDefault()
    const handle = pending
    pending = null
    handle?.reject(Error('Renderer worker failed'))
  }
  function send(message, transfers = []) {
    return new Promise((resolve, reject) => {
      if (pending) throw Error('One tile at a time per worker')
      pending = { resolve, reject }
      try {
        worker.postMessage(message, transfers)
      } catch (error) {
        pending = null
        reject(error)
      }
    })
  }
  const boot = send({ module: vm.module, capacity, offset })
  return {
    boot,
    run: data => send({ ...data, buffer: transfer }, [transfer]),
    stop() {
      worker.terminate()
      pending?.reject(Error('Renderer stopped'))
      pending = null
    },
  }
}

export async function makePool(vm, maximum = 6) {
  const { length: capacity, byteOffset: offset } = vm.arrays.pixels
  const pixels = new Uint8Array(vm.exports.memory.buffer, offset, capacity * 4)
  const count = Math.max(1, Math.min(maximum, (navigator.hardwareConcurrency || 4) - 1))
  const workers = []
  let disposed = false
  function stop() {
    for (const thread of workers) thread.stop()
    workers.length = 0
  }
  if (globalThis.Worker) {
    const url = URL.createObjectURL(
      new Blob(['(' + program.toString() + ')()'], { type: 'text/javascript' }),
    )
    let delay
    try {
      for (let i = 0; i < count; i++) workers.push(thread(url, vm, capacity, offset))
      await Promise.race([
        Promise.all(workers.map(worker => worker.boot)),
        new Promise((_, reject) => {
          delay = setTimeout(() => reject(Error('Renderer startup timeout')), 5000)
        }),
      ])
    } catch {
      stop()
    } finally {
      clearTimeout(delay)
      URL.revokeObjectURL(url)
    }
  }

  async function render(w, h, args, request = {}) {
    if (w > capacity || w <= 0 || h <= 0 || h > 8192 || w * h > 4194304)
      throw RangeError('Bad raster extent')
    const image = new ImageData(w, h)
    let next = 0,
      done = 0,
      progress = 0
    const maxRows = Math.floor(capacity / w)
    const batch = Math.min(maxRows, Math.max(1, Math.ceil(h / (3 * Math.max(1, workers.length)))))
    function finished(rows) {
      done += rows
      if (done >= progress) {
        progress = done + h * 0.04
        request.progress?.(done / h)
      }
    }
    async function run(worker) {
      while (!disposed && !request.cancelled && next < h) {
        const first = next,
          rows = Math.min(batch, h - next)
        next += rows
        const part = await worker.run({ w, h, first, rows, args })
        if (disposed || request.cancelled) return
        image.data.set(new Uint8Array(part.buffer, 0, part.used), first * w * 4)
        finished(rows)
      }
    }
    if (workers.length) {
      try {
        await Promise.all(workers.map(run))
      } catch (error) {
        if (disposed) return null
        stop()
        next = done = progress = 0
      }
    }
    if (!workers.length) {
      let last = performance.now()
      while (!disposed && !request.cancelled && next < h) {
        const rows = Math.min(batch, h - next, Math.max(1, Math.floor(1536 / w)))
        vm.exports.block(w, h, next, rows, ...args)
        image.data.set(pixels.subarray(0, w * rows * 4), next * w * 4)
        next += rows
        finished(rows)
        if (performance.now() - last >= 7) {
          if (globalThis.scheduler?.yield) await globalThis.scheduler.yield()
          else await new Promise(resolve => setTimeout(resolve, 0))
          last = performance.now()
        }
      }
    }
    return disposed || request.cancelled ? null : image
  }
  return {
    render,
    get count() {
      return workers.length
    },
    close() {
      disposed = true
      stop()
    },
  }
}
