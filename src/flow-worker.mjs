// A worker runs compiler-provided row slices. The parent never sends source,
// URLs, JS expressions or callbacks. Transfer the same buffer back on success.
let post, listen
if (typeof self === 'undefined') {
  const name = 'node:worker_threads'
  const { parentPort } = await import(name)
  post = (v, transfers) => parentPort.postMessage(v, transfers)
  listen = f => parentPort.on('message', f)
} else {
  post = (v, transfers) => self.postMessage(v, transfers)
  listen = f => {
    self.onmessage = event => f(event.data)
  }
}
let job
listen(message => {
  try {
    if (message.module) {
      const { module, start, end, layout, steps, globals } = message
      const { exports } = new WebAssembly.Instance(module, { math: Math })
      const fields = layout.map(({ offset, count, ...flags }) => ({
        ...flags,
        view: new Float32Array(exports.memory.buffer, offset, count),
      }))
      job = {
        start,
        end,
        fields,
        signals: globals.map(name => exports[name]),
        calls: steps.map(name => exports[name]),
      }
      post({ ready: true })
      return
    }
    const { values, parameters, iterations, data } = message
    const { fields, signals, calls, start, end } = job
    const block = new Float32Array(data)
    for (let i = 0; i < signals.length; i++) signals[i].value = values[i]
    for (const field of fields)
      if (field.read) field.view.set(block.subarray(field.at, field.at + field.view.length))
    for (let t = 0; t < iterations; t++)
      for (let i = 0; i < calls.length; i++) calls[i](start, end, ...parameters[i])
    for (const field of fields) if (field.write) block.set(field.view, field.at)
    post({ data }, [data])
  } catch (error) {
    post({ error: String(error.message || error).slice(0, 512) })
  }
})
