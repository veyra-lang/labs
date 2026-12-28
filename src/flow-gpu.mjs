// An ordered flow uses one storage buffer. A stage can depend on the result
// of the previous stage without a round trip through the host.
function observeLoss(device) {
  const state = { error: null }
  device.lost?.then(info => {
    state.error = Error('Lost WebGPU device. ' + (info.message || info.reason))
  })
  return state
}

export async function gpuFlow(vm, stages, options) {
  if (vm.exports.$fuel || vm.inspector) throw Error('Run metered or traced programs on one CPU.')
  let device = options.device
  const owned = !device
  const buffers = []
  let memoryBytes = 0,
    inputBytes = 0,
    outputBytes = 0
  let disposed = false
  function buffer(size, usage) {
    if (size > device.limits.maxBufferSize)
      throw RangeError('Buffer exceeds the WebGPU device limit.')
    const result = device.createBuffer({ size, usage })
    buffers.push(result)
    memoryBytes += size
    return result
  }
  function dispose() {
    if (disposed) return
    disposed = true
    for (const b of buffers.splice(0)) b.destroy()
    if (owned && device) device.destroy()
  }
  try {
    if (!device) {
      const adapter = await globalThis.navigator?.gpu?.requestAdapter()
      if (!adapter) throw Error('No WebGPU adapter available.')
      device = await adapter.requestDevice()
    }
    const loss = observeLoss(device)
    const U = GPUBufferUsage
    const reads = new Set(),
      writes = new Set()
    let bytes = 0
    for (const { kernel: k } of stages) {
      for (const key of k.reads) if (!writes.has(key)) reads.add(key)
      for (const key of k.writes) writes.add(key)
    }
    for (const key of [...reads, ...writes]) {
      const view = vm.arrays[key]
      if (!(view instanceof Float32Array)) throw TypeError('Expected a real column for ' + key)
      bytes = Math.max(bytes, view.byteOffset + view.byteLength)
    }
    if (!writes.size || bytes > device.limits.maxStorageBufferBindingSize)
      throw RangeError('Storage exceeds the WebGPU device limit.')
    const memory = buffer(bytes, U.STORAGE | U.COPY_SRC | U.COPY_DST)
    const readback = []
    for (const key of reads) inputBytes += vm.arrays[key].byteLength
    for (const key of writes) {
      readback.push({ key, at: outputBytes })
      outputBytes += vm.arrays[key].byteLength
    }
    const result = buffer(outputBytes, U.COPY_DST | U.MAP_READ)
    const jobs = []
    const compiled = new Map()
    for (const { kernel: k, definition } of stages) {
      let pipeline = compiled.get(k.name)
      if (!pipeline) {
        const module = device.createShaderModule({ code: k.wgsl, label: 'Veyra ' + k.name })
        pipeline = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: 'main' },
        })
        compiled.set(k.name, pipeline)
      }
      const params = new Float32Array(Math.ceil(k.params.length / 4) * 4)
      // Uniform values belong to the call site. A second use of the same
      // shader in a flow may take completely different parameters.
      const uniform = params.length ? buffer(params.byteLength, U.UNIFORM | U.COPY_DST) : null
      const entries = [{ binding: 0, resource: { buffer: memory } }]
      if (uniform) entries.push({ binding: 1, resource: { buffer: uniform } })
      inputBytes += params.byteLength
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries })
      const positions = k.params.map(p =>
        p.global === undefined
          ? definition.params.findIndex(parameter => parameter.name === p.arg)
          : p.global,
      )
      jobs.push({ pipeline, params, uniform, group, positions, groups: k.groups })
    }
    if (loss.error) throw loss.error
    async function run(times, parameters) {
      if (disposed) throw Error('This WebGPU flow has been disposed.')
      if (loss.error) throw loss.error
      device.pushErrorScope('validation')
      let validation
      try {
        for (const [i, job] of jobs.entries()) {
          if (!job.uniform) continue
          for (let j = 0; j < job.positions.length; ++j) {
            const p = job.positions[j]
            job.params[j] = typeof p === 'string' ? vm.exports[p].value : parameters[i][p]
          }
          device.queue.writeBuffer(job.uniform, 0, job.params)
        }
        for (const key of reads) {
          const view = vm.arrays[key]
          device.queue.writeBuffer(memory, view.byteOffset, view)
        }
        const encoder = device.createCommandEncoder()
        const pass = encoder.beginComputePass()
        for (let i = 0; i < times; ++i) {
          for (const job of jobs) {
            pass.setPipeline(job.pipeline)
            pass.setBindGroup(0, job.group)
            pass.dispatchWorkgroups(...job.groups)
          }
        }
        pass.end()
        for (const { key, at } of readback) {
          const view = vm.arrays[key]
          encoder.copyBufferToBuffer(memory, view.byteOffset, result, at, view.byteLength)
        }
        device.queue.submit([encoder.finish()])
      } finally {
        validation = device.popErrorScope()
      }
      const invalid = await validation
      if (invalid) throw Error(invalid.message)
      await result.mapAsync(GPUMapMode.READ)
      try {
        if (loss.error) throw loss.error
        if (disposed) throw Error('WebGPU flow cancelled.')
        const source = result.getMappedRange()
        for (const { key, at } of readback) {
          const out = vm.arrays[key]
          out.set(new Float32Array(source, at, out.length))
        }
      } finally {
        result.unmap()
      }
    }
    return { backend: 'webgpu', workers: 0, memoryBytes, inputBytes, outputBytes, dispose, run }
  } catch (error) {
    dispose()
    throw error
  }
}
