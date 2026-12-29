// Attribute buffers are shared across passes. The vertex array is specific to
// a mesh layout and linked program. Updating a position range never relinks.
const typeByArray = new Map([
  [Float32Array, 5126],
  [Uint32Array, 5125],
  [Int32Array, 5124],
  [Uint16Array, 5123],
  [Int16Array, 5122],
  [Uint8Array, 5121],
  [Uint8ClampedArray, 5121],
  [Int8Array, 5120],
])
export class Streams {
  constructor(gl, stats) {
    this.gl = gl
    this.stats = stats
    this.records = new Map()
    this.inputs = new Map()
    this.remove = key => {
      const list = this.records.get(key)
      if (!list) return
      this.records.delete(key)
      key.unlisten(this.remove)
      for (const vao of list.values()) this.free(vao)
    }
  }
  acquire(record, source, target) {
    let data = this.inputs.get(source)
    if (!data) {
      const type = typeByArray.get(source.array.constructor)
      if (!type) throw TypeError('Expected a 32-bit float or integer vertex attribute')
      this.inputs.set(
        source,
        (data = {
          source,
          type,
          target,
          buffer: this.gl.createBuffer(),
          version: -1,
          refs: 0,
          length: -1,
        }),
      )
      this.stats.buffers++
    }
    if (data.target !== target) throw Error('Use separate arrays for indices and vertices')
    record.refs.push(data)
    data.refs++
    this.gl.bindBuffer(target, data.buffer)
    return data
  }
  free(vao) {
    if (!this.abandon) this.gl.deleteVertexArray(vao.id)
    for (const data of vao.refs) {
      if (--data.refs === 0) {
        if (!this.abandon) this.gl.deleteBuffer(data.buffer)
        this.inputs.delete(data.source)
        this.stats.buffers--
      }
    }
  }
  build(key, node, program) {
    const gl = this.gl,
      geom = node.geometry
    const record = {
      id: gl.createVertexArray(),
      geometry: geom,
      version: geom.version,
      matrix: node.instanceMatrix,
      colour: node.instanceColor,
      refs: [],
      defaults: [],
      instances: [],
      element: null,
    }
    gl.bindVertexArray(record.id)
    try {
      for (const input of program.attributes) {
        const name = input.name
        const matrix = name === 'instanceMatrix',
          colour = name === 'instanceColor',
          instanced = matrix || colour
        const value = matrix
          ? node.instanceMatrix
          : colour
            ? node.instanceColor
            : geom.attributes[name]
        if (!value) {
          if (name === 'position') throw Error('A position attribute is required')
          record.defaults.push(input)
          continue
        }
        if (instanced || value.divisor) record.instances.push(value)
        const data = this.acquire(record, value.data ?? value, gl.ARRAY_BUFFER)
        const cols = matrix ? 4 : 1,
          n = value.itemSize / cols
        if (n > 4) throw Error('Use an instance matrix for 16-component transforms.')
        for (let j = 0; j < cols; j++) {
          const loc = input.location + j,
            bytes = value.array.BYTES_PER_ELEMENT,
            stride = bytes * value.stride,
            offset = bytes * (value.offset + j * n)
          gl.enableVertexAttribArray(loc)
          if (input.integer) gl.vertexAttribIPointer(loc, n, data.type, stride, offset)
          else gl.vertexAttribPointer(loc, n, data.type, value.normalized, stride, offset)
          if (instanced || value.divisor) gl.vertexAttribDivisor(loc, 1)
        }
      }
      if (geom.index) record.element = this.acquire(record, geom.index, gl.ELEMENT_ARRAY_BUFFER)
    } catch (error) {
      this.free(record)
      throw error
    }
    return record
  }
  bind(node, program, count = 1) {
    const key = node.instanceMatrix ? node : node.geometry,
      gl = this.gl
    let list = this.records.get(key)
    if (!list) {
      this.records.set(key, (list = new Map()))
      key.listen(this.remove)
    }
    let vao = list.get(program)
    if (
      !vao ||
      vao.version !== node.geometry.version ||
      vao.geometry !== node.geometry ||
      vao.matrix !== node.instanceMatrix ||
      vao.colour !== node.instanceColor
    ) {
      if (vao) {
        this.free(vao)
        list.delete(program)
      }
      vao = this.build(key, node, program)
      list.set(program, vao)
    } else gl.bindVertexArray(vao.id)
    for (let i = 0; i < vao.instances.length; i++) {
      if (count > vao.instances[i].count)
        throw RangeError('Instance count exceeds the instance stream')
    }
    for (let i = 0; i < vao.refs.length; i++) {
      const data = vao.refs[i],
        source = data.source
      if (data.version === source.version && source.array.byteLength === data.length) continue
      gl.bindBuffer(data.target, data.buffer)
      if (data.length !== source.array.byteLength) {
        gl.bufferData(data.target, source.array, source.usage)
        data.length = source.array.byteLength
      } else if (data.version + 1 === source.version && source.updateRanges.length) {
        const a = source.array,
          ranges = source.updateRanges
        for (let j = 0; j < ranges.length; j += 2) {
          const start = ranges[j]
          gl.bufferSubData(
            data.target,
            start * a.BYTES_PER_ELEMENT,
            a,
            start,
            ranges[j + 1] - start,
          )
        }
      } else gl.bufferSubData(data.target, 0, source.array)
      // A second renderer or a device that skipped a version takes the full
      // fallback. A range is a one-shot transfer hint, never a lifetime promise.
      if (source.updateRanges.length) source.clearUpdateRanges()
      data.version = source.version
    }
    for (let i = 0; i < vao.defaults.length; i++) {
      const { name, location, integer } = vao.defaults[i]
      if (integer) gl.vertexAttribI4i(location, 0, 0, 0, 1)
      else if (name === 'normal') gl.vertexAttrib3f(location, 0, 1, 0)
      else if (name === 'color') gl.vertexAttrib4f(location, 1, 1, 1, 1)
      else gl.vertexAttrib4f(location, 0, 0, 0, 1)
    }
    return vao.element
  }
  drop(program) {
    for (const [key, list] of this.records) {
      const vao = list.get(program)
      if (!vao) continue
      this.free(vao)
      list.delete(program)
      if (!list.size) {
        this.records.delete(key)
        key.unlisten(this.remove)
      }
    }
  }
  dispose() {
    for (const key of this.records.keys()) this.remove(key)
  }
}
