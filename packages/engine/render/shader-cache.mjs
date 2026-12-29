import { generate } from './programs.mjs'
function build(gl, source, kind) {
  const shader = gl.createShader(kind)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return shader
}
function errorText(gl, shader, source) {
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return ''
  const why = gl.getShaderInfoLog(shader) || 'Shader rejected'
  const line = Number(why.match(/\d+:(\d+)/)?.[1]) || 1
  const lines = source.split('\n')
  const result = [why]
  for (let i = Math.max(0, line - 4); i < Math.min(lines.length, line + 3); i++)
    result.push(i + 1 + '    ' + lines[i])
  return result.join('\n')
}
function binder(gl, program, entry) {
  const { name, type, size } = entry
  const loc = gl.getUniformLocation(program, name)
  if (loc === null) return null
  const key = name.replace(/\[0\]$/, '')
  const sampler =
    type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_ARRAY || type === gl.SAMPLER_2D_SHADOW
  let upload
  if (sampler) {
    upload = (value, device, slot) => {
      if (!value) throw TypeError('Missing texture ' + key)
      if (value.owner && value.owner === device.target)
        throw Error('Reading the active render target in ' + key)
      device.surfaces.bind(value, slot)
      gl.uniform1i(loc, slot)
    }
  } else
    switch (type) {
      case gl.FLOAT:
        upload = size > 1 ? v => gl.uniform1fv(loc, v) : v => gl.uniform1f(loc, v)
        break
      case gl.UNSIGNED_INT:
        upload = size > 1 ? v => gl.uniform1uiv(loc, v) : v => gl.uniform1ui(loc, v)
        break
      case gl.BOOL:
      case gl.INT:
        upload = size > 1 ? v => gl.uniform1iv(loc, v) : v => gl.uniform1i(loc, v)
        break
      case gl.INT_VEC2:
        upload = v => gl.uniform2iv(loc, v)
        break
      case gl.INT_VEC3:
        upload = v => gl.uniform3iv(loc, v)
        break
      case gl.INT_VEC4:
        upload = v => gl.uniform4iv(loc, v)
        break
      case gl.FLOAT_VEC2:
        upload = v => (v.x !== undefined ? gl.uniform2f(loc, v.x, v.y) : gl.uniform2fv(loc, v))
        break
      case gl.FLOAT_VEC3: {
        let packed
        upload = v => {
          if (v.r !== undefined) gl.uniform3f(loc, v.r, v.g, v.b)
          else if (v.x !== undefined) gl.uniform3f(loc, v.x, v.y, v.z)
          else if (Array.isArray(v) && typeof v[0] === 'object') {
            if (v.length < size) throw RangeError('Missing vec3 values for ' + key)
            packed ??= new Float32Array(3 * size)
            for (let i = 0; i < size; i++) {
              const row = v[i]
              packed[i * 3] = row.r ?? row.x
              packed[i * 3 + 1] = row.g ?? row.y
              packed[i * 3 + 2] = row.b ?? row.z
            }
            gl.uniform3fv(loc, packed)
          } else gl.uniform3fv(loc, v)
        }
        break
      }
      case gl.FLOAT_VEC4:
        upload = v =>
          v.x !== undefined ? gl.uniform4f(loc, v.x, v.y, v.z, v.w) : gl.uniform4fv(loc, v)
        break
      case gl.FLOAT_MAT3:
        upload = v => gl.uniformMatrix3fv(loc, false, v.elements ?? v)
        break
      case gl.FLOAT_MAT4:
        upload = v => gl.uniformMatrix4fv(loc, false, v.elements ?? v)
        break
      default:
        throw TypeError('Unsupported uniform ' + key + ' (' + type + ')')
    }
  return { key, upload, sampler }
}
function link(gl, { vertex, fragment }) {
  const vert = build(gl, vertex, gl.VERTEX_SHADER),
    frag = build(gl, fragment, gl.FRAGMENT_SHADER)
  const id = gl.createProgram()
  try {
    gl.attachShader(id, vert)
    gl.attachShader(id, frag)
    gl.linkProgram(id)
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
      throw Error(
        [errorText(gl, vert, vertex), errorText(gl, frag, fragment), gl.getProgramInfoLog(id)]
          .filter(Boolean)
          .join('\n'),
      )
    }
    const attributes = [],
      uniforms = []
    const total = gl.getProgramParameter(id, gl.ACTIVE_ATTRIBUTES)
    for (let i = 0; i < total; i++) {
      const { name, type } = gl.getActiveAttrib(id, i)
      const location = gl.getAttribLocation(id, name)
      const integer =
        type === gl.INT ||
        type === gl.UNSIGNED_INT ||
        (type >= gl.INT_VEC2 && type <= gl.INT_VEC4) ||
        (type >= gl.UNSIGNED_INT_VEC2 && type <= gl.UNSIGNED_INT_VEC4)
      if (location >= 0) attributes.push({ name, location, integer })
    }
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < count; i++) {
      const entry = binder(gl, id, gl.getActiveUniform(id, i))
      if (entry) uniforms.push(entry)
    }
    return {
      id,
      attributes,
      uniforms,
      hasNormal: uniforms.some(u => u.key === 'normalMatrix'),
      owners: 0,
    }
  } catch (error) {
    gl.deleteProgram(id)
    throw error
  } finally {
    gl.deleteShader(vert)
    gl.deleteShader(frag)
  }
}

export class ShaderCache {
  constructor(gl, streams, stats) {
    this.gl = gl
    this.streams = streams
    this.stats = stats
    this.library = new Map()
    this.variants = new Map()
    this.release = material => {
      const list = this.variants.get(material)
      if (!list) return
      this.variants.delete(material)
      material.unlisten(this.release)
      for (const { program, key } of list.values()) {
        if (--program.owners) continue
        this.library.delete(key)
        this.streams.drop(program)
        this.stats.programs--
        if (!this.abandon) gl.deleteProgram(program.id)
      }
    }
  }
  request(material, node, shadow, linear, depth) {
    const code =
      (node.instanceMatrix ? 1 : 0) |
      (node.instanceColor ? 2 : 0) |
      (shadow ? 4 : 0) |
      (linear ? 8 : 0) |
      (depth ? 16 : 0)
    let list = this.variants.get(material)
    if (list && (list.version !== material.version || list.patch !== material.patch)) {
      this.release(material)
      list = null
    }
    if (!list) {
      list = new Map()
      list.version = material.version
      list.patch = material.patch
      material.listen(this.release)
      this.variants.set(material, list)
    }
    let result = list.get(code)
    if (result) return result
    const source = generate(
      material,
      node.instanceMatrix,
      node.instanceColor,
      shadow,
      linear,
      depth,
    )
    const key = source.vertex + '\u0000' + source.fragment
    let program = this.library.get(key)
    if (!program) {
      try {
        program = link(this.gl, source)
      } catch (e) {
        throw Error((material.name || material.kind) + ' shader\n' + e.message, { cause: e })
      }
      this.library.set(key, program)
      this.stats.programs++
    }
    result = { key, program, uniforms: source.uniforms }
    program.owners++
    list.set(code, result)
    return result
  }
  dispose() {
    for (const mat of this.variants.keys()) this.release(mat)
  }
}
