// Read back the live WebGL stream in the accuracy run only. The cadence
// benchmark never installs these hooks or forces graphics synchronization.
export function observeShards() {
  const prototype = WebGL2RenderingContext.prototype
  const data = prototype.bufferData
  const update = prototype.bufferSubData
  const draw = prototype.drawElementsInstanced
  const transfers = new WeakMap()
  const pending = []
  prototype.bufferData = function (...args) {
    const result = data.apply(this, args)
    if (args[0] === this.ARRAY_BUFFER) {
      const buffer = this.getParameter(this.ARRAY_BUFFER_BINDING)
      if (buffer) transfers.set(buffer, [])
    }
    return result
  }
  prototype.bufferSubData = function (target, offset, view, start = 0, length = 0) {
    const result = update.apply(this, arguments)
    if (target === this.ARRAY_BUFFER) {
      const buffer = this.getParameter(this.ARRAY_BUFFER_BINDING)
      const list = transfers.get(buffer)
      if (list) list.push([offset, (length || view.length - start) * view.BYTES_PER_ELEMENT])
    }
    return result
  }
  prototype.drawElementsInstanced = function (mode, count, type, offset, instances) {
    const result = draw.apply(this, arguments)
    if (mode !== this.TRIANGLES || count !== 36) return result
    const program = this.getParameter(this.CURRENT_PROGRAM)
    const origin = this.getAttribLocation(program, 'origin')
    const launch = this.getAttribLocation(program, 'launch')
    if (origin < 0 || launch < 0) return result
    const buffer = this.getVertexAttrib(origin, this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)
    const field = (slot, at) =>
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) === buffer &&
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_ENABLED) &&
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_DIVISOR) === 1 &&
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_SIZE) === 4 &&
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_TYPE) === this.UNSIGNED_BYTE &&
      !this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_NORMALIZED) &&
      this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_STRIDE) === 8 &&
      this.getVertexAttribOffset(slot, this.VERTEX_ATTRIB_ARRAY_POINTER) === at
    if (!field(origin, 0) || !field(launch, 4)) throw Error('Incorrect voxel attribute layout')
    const before = this.getParameter(this.COPY_READ_BUFFER_BINDING)
    this.bindBuffer(this.COPY_READ_BUFFER, buffer)
    const bytes = this.getBufferParameter(this.COPY_READ_BUFFER, this.BUFFER_SIZE)
    const contents = new Uint8Array(instances * 8)
    this.getBufferSubData(this.COPY_READ_BUFFER, 0, contents)
    this.bindBuffer(this.COPY_READ_BUFFER, before)
    const paths = window.sample.app.a._seq_paths_data
    const expected = new Uint8Array(paths.buffer, paths.byteOffset, contents.byteLength)
    for (let i = 0; i < contents.length; i++) {
      if (contents[i] !== expected[i]) throw Error('Incorrect voxel stream byte ' + i)
    }
    pending.push({ instances, bytes, transfers: transfers.get(buffer).splice(0) })
    return result
  }
  window.readShards = () => pending.splice(0)
}

// Exact logical GL buffer stores. Textures, driver pages, browser heap and
// render targets have separate ownership and are outside this measurement.
export function memorySnapshot() {
  const {
    app: { e, a },
    scene: { blast, view },
  } = sample
  const { renderer } = view
  const gl = renderer.getContext()
  const previous = gl.getParameter(gl.COPY_READ_BUFFER_BINDING)
  let bufferBytes = 0
  let bufferCount = 0
  const seen = new Set()
  for (const { buffer } of renderer.streams.inputs.values()) {
    if (seen.has(buffer)) continue
    seen.add(buffer)
    gl.bindBuffer(gl.COPY_READ_BUFFER, buffer)
    bufferBytes += gl.getBufferParameter(gl.COPY_READ_BUFFER, gl.BUFFER_SIZE)
    bufferCount++
  }
  gl.bindBuffer(gl.COPY_READ_BUFFER, previous)
  const metrics = renderer.info.memory
  const blocks = e.Land_solid.value
  return {
    blocks,
    launched: e.birthCount.value,
    moving: e.moving.value,
    retired: e.fallen.value,
    gameBytes: e.memory.buffer.byteLength,
    trajectoryCapacity: a._seq_paths_data.byteLength,
    pendingCapacity: a._seq_pending_data.byteLength,
    trajectoryUsed: e.birthCount.value * 8,
    backupBytes: blast.backupBytes,
    softwareBytes: blast.device?.softwareBytes ?? 0,
    transformBytes: metrics.workspace,
    policyBytes: view.display.policy.memory?.buffer.byteLength ?? 0,
    bufferBytes,
    bufferCount,
    counters: { ...metrics },
    error: gl.getError(),
  }
}

// Verify original material, unique cell and nonzero motion for every entry.
// A host shadow array covers all 2,048,000 cells, including buried voxels.
export function verifyEveryCell() {
  const { e, a } = sample.app
  const original = window.initialWorld.slice()
  const n = e.birthCount.value
  const paths = a._seq_paths_data
  const totals = new Array(27).fill(0)
  let previous = -1
  for (let i = 0; i < n; i++) {
    const origin = paths[i * 2]
    const launch = paths[i * 2 + 1]
    const x = origin & 255
    const y = (origin >>> 8) & 255
    const z = (origin >>> 16) & 255
    const index = x + 160 * (z + 160 * y)
    const material = origin >>> 24
    const tick = launch >>> 24
    const plate = a.plate[index % 25600]
    if (x >= 160 || z >= 160 || y >= 80 || !material || original[index] !== material)
      throw Error('Incorrect or repeated source cell ' + index)
    if ((launch & 0xffffff) === 0x808080 || tick < previous || tick < a['pocket.trigger'][plate])
      throw Error('Incorrect launch at cell ' + index)
    original[index] = 0
    totals[plate]++
    previous = tick
  }
  if (original.some(Boolean) || totals.some(n => !n)) throw Error('An island or cell was missed')
  return totals
}
