import { RGB, Mat3, Mat4, Vec2, Vec3, Vec4 } from './math.mjs'
import { Target, DepthTexture } from './paint.mjs'
import { Frame } from './frame.mjs'
import { Streams } from './bindings.mjs'
import { Surfaces } from './surfaces.mjs'
import { ShaderCache } from './shader-cache.mjs'

const lightClip = new Mat4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
const position = new Vec3(),
  aim = new Vec3(),
  unitUV = new Mat3()
const textureNames = [
  ['map', 'base'],
  ['alphaMap', 'alpha'],
  ['roughnessMap', 'rough'],
  ['metalnessMap', 'metal'],
  ['normalMap', 'bump'],
  ['emissiveMap', 'glow'],
  ['aoMap', 'ambient'],
].map(([key, name]) => [key, name + 'Image', name + 'UV'])
const nearFirst = (a, b) =>
  a.order - b.order || a.material.id - b.material.id || a.depth - b.depth || a.node.id - b.node.id
const farFirst = (a, b) => a.order - b.order || b.depth - a.depth || a.node.id - b.node.id
const identity3 = new Mat3()
function blankMemory() {
  return { buffers: 0, programs: 0, textures: 0, targets: 0, workspace: 0 }
}
function stats() {
  return {
    calls: 0,
    triangles: 0,
    lines: 0,
    points: 0,
    shadowCalls: 0,
    shadowTriangles: 0,
    submitted: 0,
  }
}
function feedLight(values, light, i) {
  const v = light.intensity,
    c = light.color
  values[i] = c.r * v
  values[i + 1] = c.g * v
  values[i + 2] = c.b * v
}
function addAmbient(dst, c, n) {
  dst.r += c.r * n
  dst.g += c.g * n
  dst.b += c.b * n
}
function autoUniforms() {
  return {
    skyFill: new RGB(0),
    groundFill: new RGB(0),
    sunlight: new Float32Array(12),
    sunDirection: new Float32Array(12),
    lampColour: new Float32Array(24),
    lampPoint: new Float32Array(32),
    lampFalloff: new Float32Array(8),
    sunCount: 0,
    lampCount: 0,
    cameraPosition: new Vec3(),
    shadeSettings: new Vec4(),
    mistShape: new Vec3(),
    mist: new RGB(0),
    emitted: new RGB(0),
    normalMatrix: new Mat3(),
    defaultAnchor: new Vec2(0.5, 0.5),
  }
}
export class Renderer {
  constructor(options = {}) {
    const canvas =
      options.canvas ??
      options.context?.canvas ??
      (typeof document !== 'undefined' ? document.createElement('canvas') : null)
    if (!canvas) throw Error('Provide a canvas or an OffscreenCanvas.')
    const {
      alpha = false,
      antialias = false,
      powerPreference = 'default',
      preserveDrawingBuffer = false,
      premultipliedAlpha = true,
    } = options
    const gl =
      options.context ??
      canvas.getContext('webgl2', {
        alpha,
        antialias,
        powerPreference,
        preserveDrawingBuffer,
        premultipliedAlpha,
        depth: true,
        stencil: !!options.stencil,
      })
    if (!gl) throw Error('This scene needs WebGL 2. Check hardware acceleration in your browser.')
    this.gl = gl
    this.domElement = canvas
    this.width = canvas.width
    this.height = canvas.height
    this.pixelRatio = 1
    this.clearColor = new RGB(0)
    this.clearAlpha = alpha ? 0 : 1
    this.autoClear = true
    this.autoClearColor = true
    this.autoClearDepth = true
    this.outputColorSpace = 'srgb'
    this.target = null
    this.shadowMap = { enabled: false, autoUpdate: true, needsUpdate: false }
    this.info = {
      memory: blankMemory(),
      render: stats(),
      autoReset: true,
      reset: () => Object.assign(this.info.render, stats()),
    }
    this.frame = new Frame()
    this.opaque = []
    this.blended = []
    this.pool = []
    this.suns = []
    this.uniforms = autoUniforms()
    this.onLost = e => {
      e.preventDefault()
      if (this.lost) return
      this.lost = true
      // The WebGL implementation has already retired these objects.
      // Detach CPU ownership now so old handles never reach a new context.
      this.free(true)
      options.onLost?.(this)
    }
    this.onRestore = () => {
      if (this.disposed) return
      this.lost = false
      this.init()
      this.shadowMap.needsUpdate = true
      if (this.target) this.setRenderTarget(this.target)
      options.onRestore?.(this)
    }
    canvas.addEventListener?.('webglcontextlost', this.onLost)
    canvas.addEventListener?.('webglcontextrestored', this.onRestore)
    this.init()
    this.lost = false
    this.queue = node => {
      const render = this.info.render
      if (this.scene.overrideMaterial && !this.depthPass)
        this.push(node, this.scene.overrideMaterial)
      else if (Array.isArray(node.material)) {
        for (const g of node.geometry.groups) this.push(node, node.material[g.materialIndex], g)
      } else this.push(node, node.material)
      render.submitted++
    }
  }
  init() {
    const { gl, info } = this
    this.surfaces = new Surfaces(gl, info.memory)
    this.streams = new Streams(gl, info.memory)
    this.shaders = new ShaderCache(gl, this.streams, info.memory)
    const aniso = this.surfaces.maxAnisotropy
    this.capabilities = {
      maxTextureSize: this.surfaces.maxSize,
      maxTextures: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
      maxSamples: gl.getParameter(gl.MAX_SAMPLES),
      maxAnisotropy: aniso,
      getMaxAnisotropy: () => aniso,
      halfFloat: this.surfaces.half,
      maxViewport: gl.getParameter(gl.MAX_VIEWPORT_DIMS),
    }
    this.resetState()
  }
  getContext() {
    return this.gl
  }
  getSize(out = new Vec2()) {
    return out.set(this.width, this.height)
  }
  getDrawingBufferSize(out = new Vec2()) {
    return out.set(this.gl.drawingBufferWidth, this.gl.drawingBufferHeight)
  }
  setPixelRatio(d) {
    if (!Number.isFinite(d) || d <= 0) throw RangeError('Expected positive pixel ratio')
    this.pixelRatio = d
    this.setSize(this.width, this.height)
    return this
  }
  getPixelRatio() {
    return this.pixelRatio
  }
  setSize(w, h, style = false) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 0 || h < 0)
      throw RangeError('Invalid canvas dimensions')
    const c = this.domElement,
      d = this.pixelRatio,
      x = Math.max(1, Math.round(w * d)),
      y = Math.max(1, Math.round(h * d))
    this.width = w
    this.height = h
    if (c.width !== x) c.width = x
    if (c.height !== y) c.height = y
    if (style && c.style) {
      c.style.width = w + 'px'
      c.style.height = h + 'px'
    }
    if (!this.target)
      this.gl.viewport(0, 0, this.gl.drawingBufferWidth, this.gl.drawingBufferHeight)
    return this
  }
  setClearColor(colour, alpha = 1) {
    this.clearColor.set(colour)
    this.clearAlpha = alpha
    return this
  }
  getClearColor(dst = new RGB()) {
    return dst.copy(this.clearColor)
  }
  setClearAlpha(alpha) {
    this.clearAlpha = alpha
    return this
  }
  getClearAlpha() {
    return this.clearAlpha
  }
  getRenderTarget() {
    return this.target
  }
  setRenderTarget(target = null) {
    if (this.lost) {
      this.target = target
      return this
    }
    if (this.target && this.target !== target) this.surfaces.resolve(this.target)
    this.surfaces.target(target)
    this.target = target
    this.gl.viewport(
      0,
      0,
      target ? target.width : this.gl.drawingBufferWidth,
      target ? target.height : this.gl.drawingBufferHeight,
    )
    return this
  }
  readRenderTargetPixels(target, x, y, w, h, buffer) {
    const gl = this.gl,
      prev = this.target
    this.setRenderTarget(target)
    if (target) {
      this.surfaces.resolve(target)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.surfaces.targets.get(target).fbo)
    }
    gl.readPixels(
      x,
      y,
      w,
      h,
      gl.RGBA,
      buffer instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE,
      buffer,
    )
    this.setRenderTarget(prev)
  }
  resetState() {
    const gl = this.gl
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.SCISSOR_TEST)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.clearDepth(1)
    gl.colorMask(true, true, true, true)
    gl.frontFace(gl.CCW)
    gl.cullFace(gl.BACK)
    gl.blendEquation(gl.FUNC_ADD)
    gl.useProgram(null)
    gl.bindVertexArray(null)
    this.current = null
    this.state = {
      depth: true,
      write: true,
      colour: true,
      blend: null,
      cull: null,
      front: gl.CCW,
      bias: false,
    }
  }
  get linear() {
    return this.target
      ? this.target.texture.colorSpace !== 'srgb'
      : this.outputColorSpace === 'linear'
  }
  clear(color = true, depth = true, stencil = false, background = null) {
    const gl = this.gl
    let bits = 0
    if (color) {
      const paint = background ?? this.clearColor
      if (this.linear || this.target)
        gl.clearColor(paint.r, paint.g, paint.b, background ? 1 : this.clearAlpha)
      else {
        const rgb = paint.getHex()
        gl.clearColor(
          (rgb >> 16) / 255,
          ((rgb >> 8) & 255) / 255,
          (rgb & 255) / 255,
          background ? 1 : this.clearAlpha,
        )
      }
      gl.colorMask(true, true, true, true)
      this.state.colour = true
      bits |= gl.COLOR_BUFFER_BIT
    }
    if (depth) {
      gl.depthMask(true)
      this.state.write = true
      bits |= gl.DEPTH_BUFFER_BIT
    }
    if (stencil) bits |= gl.STENCIL_BUFFER_BIT
    gl.clear(bits)
  }
  clearDepth() {
    this.clear(false, true)
  }
  lights(camera) {
    const u = this.uniforms
    u.skyFill.setScalar(0)
    u.groundFill.setScalar(0)
    this.suns.length = 0
    u.lampCount = 0
    let shadow = null
    for (const lamp of this.frame.lights) {
      if (!lamp.layers.test(camera.layers)) continue
      if (lamp.light === 'sun') {
        if (!shadow && this.shadowMap.enabled && lamp.castShadow) {
          shadow = lamp
          this.suns.unshift(lamp)
        } else this.suns.push(lamp)
      } else if (lamp.light === 'point') {
        if (u.lampCount === 8) continue
        const i = u.lampCount++
        feedLight(u.lampColour, lamp, i * 3)
        position.setFromMatrixPosition(lamp.matrixWorld).toArray(u.lampPoint, i * 4)
        u.lampPoint[i * 4 + 3] = lamp.distance
        u.lampFalloff[i] = lamp.decay
      } else {
        addAmbient(u.skyFill, lamp.color, lamp.intensity)
        addAmbient(u.groundFill, lamp.groundColor ?? lamp.color, lamp.intensity)
      }
    }
    u.sunCount = Math.min(4, this.suns.length)
    for (let i = 0; i < u.sunCount; i++) {
      const sun = this.suns[i]
      feedLight(u.sunlight, sun, 3 * i)
      sun.target.getWorldPosition(aim)
      position
        .setFromMatrixPosition(sun.matrixWorld)
        .sub(aim)
        .normalize()
        .toArray(u.sunDirection, i * 3)
    }
    return shadow
  }
  shadow(light) {
    const s = light.shadow,
      c = s.camera
    const w = Math.min(this.capabilities.maxTextureSize, s.mapSize.x),
      h = Math.min(this.capabilities.maxTextureSize, s.mapSize.y)
    const change = !s.map || s.map.width !== w || s.map.height !== h
    if (
      change ||
      this.shadowMap.needsUpdate ||
      s.needsUpdate ||
      (this.shadowMap.autoUpdate && s.autoUpdate)
    ) {
      if (!s.map) {
        const depthTexture = new DepthTexture(w, h)
        depthTexture.compare = true
        depthTexture.minFilter = depthTexture.magFilter = 'linear'
        s.map = new Target(w, h, { depthTexture })
      } else if (change) s.map.setSize(w, h)
      c.position.setFromMatrixPosition(light.matrixWorld)
      c.lookAt(light.target.getWorldPosition(aim))
      c.updateProjectionMatrix()
      c.updateWorldMatrix(true, false)
      s.matrix.multiplyMatrices(lightClip, c.projectionMatrix).multiply(c.matrixWorldInverse)
      const previous = this.target
      try {
        this.setRenderTarget(s.map)
        this.clear(false, true)
        this.pass(c, true)
      } finally {
        this.setRenderTarget(previous)
      }
      s.needsUpdate = false
      this.shadowMap.needsUpdate = false
    }
    this.uniforms.shadeMatrix = s.matrix
    this.uniforms.shadeSettings.set(s.radius / w, s.radius / h, s.normalBias, s.bias)
    this.uniforms.shadeMap = s.map.depthTexture
  }
  push(node, material, group = null) {
    if (!material?.visible) return
    const slot = (this.pool[this.used] ??= Object.create(null))
    this.used++
    slot.node = node
    slot.material = material
    slot.order = node.renderOrder
    slot.group = group
    slot.depth = -node.modelViewMatrix.elements[14]
    if (!this.depthPass && material.transparent) this.blended.push(slot)
    else this.opaque.push(slot)
  }
  pass(camera, depth) {
    this.depthPass = depth
    this.used = 0
    this.opaque.length = this.blended.length = 0
    this.frame.project(camera, depth, this.queue)
    const u = this.uniforms
    u.cameraPosition.setFromMatrixPosition(camera.matrixWorld)
    u.viewMatrix = camera.matrixWorldInverse
    u.projectionMatrix = camera.projectionMatrix
    u.heightScale = 0.5 * (this.target ? this.target.height : this.gl.drawingBufferHeight)
    this.opaque.sort(nearFirst)
    this.blended.sort(farFirst)
    this.bound = null
    this.lastProgram = null
    for (let i = 0; i < this.opaque.length; i++) this.issue(this.opaque[i], camera, depth)
    for (let i = 0; i < this.blended.length; i++) this.issue(this.blended[i], camera, depth)
    for (let i = 0; i < this.used; i++) {
      const x = this.pool[i]
      x.node = null
      x.material = null
      x.group = null
    }
    this.gl.bindVertexArray(null)
  }
  render(scene, camera) {
    return this.draw(scene, camera)
  }
  draw(scene, camera) {
    if (this.disposed) throw Error('Renderer has been disposed')
    if (this.lost || this.gl.isContextLost()) return
    if (!camera?.isCamera) throw TypeError('Expected a Veyra camera')
    if (this.info.autoReset) this.info.reset()
    this.scene = scene
    this.frame.collect(scene)
    this.info.memory.workspace = this.frame.bytes
    this.caster = this.lights(camera)
    if (this.caster) this.shadow(this.caster)
    if (this.target) this.setRenderTarget(this.target)
    if (this.autoClear || scene.background instanceof RGB)
      this.clear(
        this.autoClearColor,
        this.autoClearDepth,
        false,
        scene.background instanceof RGB ? scene.background : null,
      )
    this.pass(camera, false)
    this.scene = null
  }

  configure(node, mat, depth) {
    const gl = this.gl,
      s = this.state
    const test = depth || mat.depthTest,
      write = depth || mat.depthWrite,
      colour = !depth && mat.colorWrite
    if (s.depth !== test) {
      s.depth = test
      if (test) gl.enable(gl.DEPTH_TEST)
      else gl.disable(gl.DEPTH_TEST)
    }
    if (s.write !== write) {
      s.write = write
      gl.depthMask(write)
    }
    if (s.colour !== colour) {
      s.colour = colour
      gl.colorMask(colour, colour, colour, colour)
    }
    const blend = depth || (!mat.transparent && mat.blending === 'alpha') ? null : mat.blending
    if (s.blend !== blend) {
      s.blend = blend
      if (!blend || blend === 'none') gl.disable(gl.BLEND)
      else {
        gl.enable(gl.BLEND)
        if (blend === 'add') gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
        else if (blend === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ZERO)
        else
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      }
    }
    const side = depth
      ? (mat.shadowSide ?? (mat.side === 'front' ? 'back' : mat.side === 'back' ? 'front' : 'both'))
      : mat.side
    const cull = side === 'both' ? null : side === 'front' ? gl.BACK : gl.FRONT
    if (cull !== s.cull) {
      s.cull = cull
      if (cull) {
        gl.enable(gl.CULL_FACE)
        gl.cullFace(cull)
      } else gl.disable(gl.CULL_FACE)
    }
    const face = node.matrixWorld.signedVolume() < 0 ? gl.CW : gl.CCW
    if (s.front !== face) {
      s.front = face
      gl.frontFace(face)
    }
    const bias = !!mat.polygonOffset
    if (bias !== s.bias) {
      s.bias = bias
      if (bias) gl.enable(gl.POLYGON_OFFSET_FILL)
      else gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    if (bias) gl.polygonOffset(mat.polygonOffsetFactor ?? 0, mat.polygonOffsetUnits ?? 0)
  }
  paint(node, material) {
    const u = this.uniforms
    u.tint = material.color
    u.emitted.copy(material.emissive).multiplyScalar(material.emissiveIntensity)
    u.coverage = material.opacity
    u.cutoff = material.alphaTest
    u.roughness = material.roughness
    u.metalness = material.metalness
    u.ambientStrength = material.aoMapIntensity
    u.relief = material.normalScale
    u.uvTransform = identity3
    for (let i = 0; i < textureNames.length; i++) {
      const [slot, name, key] = textureNames[i]
      const tex = material[slot]
      if (!tex) continue
      if (tex.matrixAutoUpdate) tex.updateMatrix()
      u[name] = tex
      u[key] = tex.matrix ?? unitUV
      if (slot === 'map') u.uvTransform = u[key]
    }
    u.pointSize = material.size * this.pixelRatio
    u.angle = material.rotation
    const fog = material.fog && this.scene.fog
    if (fog) {
      u.mist.copy(fog.color)
      u.mistShape.set(fog.near, fog.far, fog.density ?? 0)
    } else u.mistShape.setScalar(0)
  }
  issue(job, camera, depth) {
    const { node, material, group } = job
    const g = node.geometry
    const length = g.index?.count ?? g.attributes.position?.count ?? 0
    const start = Math.max(0, g.drawRange.start, group?.start ?? 0)
    const end = Math.min(
      length,
      g.drawRange.start + g.drawRange.count,
      group ? group.start + group.count : Infinity,
    )
    const n = end - start
    if (n <= 0) return
    if (!depth) node.onBeforeRender?.(this, this.scene, camera, g, material, group)
    this.configure(node, material, depth)
    const { gl, uniforms: u } = this,
      instanced = !!node.instanceMatrix || g.instanceCount !== undefined,
      instanceCount = node.instanceMatrix ? node.count : (g.instanceCount ?? 1)
    if (instanced) {
      if (!Number.isInteger(instanceCount) || instanceCount < 0 || instanceCount > 0x7fffffff)
        throw RangeError('Expected a non-negative instance count')
      if (instanceCount === 0) return
    }
    const active = this.shaders.request(
      material,
      node,
      !!this.caster && node.receiveShadow && !depth,
      this.linear,
      depth,
    )
    const { program, uniforms } = active
    if (this.current !== program) {
      gl.useProgram(program.id)
      this.current = program
    }
    const repeat = this.bound === active
    if (!repeat) {
      this.bound = active
      this.paint(node, material)
    }
    u.modelMatrix = node.matrixWorld
    u.modelViewMatrix = node.modelViewMatrix
    if (program.hasNormal) u.normalMatrix.getNormalMatrix(u.modelViewMatrix)
    u.anchor = node.center ?? u.defaultAnchor
    let slot = 0
    for (let i = 0; i < program.uniforms.length; i++) {
      const entry = program.uniforms[i],
        name = entry.key
      const item = uniforms[name]
      if (
        repeat &&
        item === undefined &&
        name !== 'modelMatrix' &&
        name !== 'modelViewMatrix' &&
        name !== 'normalMatrix' &&
        name !== 'anchor'
      ) {
        if (entry.sampler) slot++
        continue
      }
      const value =
        item !== undefined && item !== null
          ? typeof item === 'object' && 'value' in item
            ? item.value
            : item
          : u[name]
      if (value == null)
        throw TypeError(
          'Missing ' +
            name +
            ' for ' +
            (material.name || material.kind) +
            ' on ' +
            (node.name || node.id),
        )
      entry.upload(value, this, slot)
      if (entry.sampler) slot++
    }
    const index = this.streams.bind(node, program, instanceCount)
    if (index) {
      const offset = start * index.source.array.BYTES_PER_ELEMENT
      if (instanced) gl.drawElementsInstanced(node.mode, n, index.type, offset, instanceCount)
      else gl.drawElements(node.mode, n, index.type, offset)
    } else if (instanced) gl.drawArraysInstanced(node.mode, start, n, instanceCount)
    else gl.drawArrays(node.mode, start, n)
    const stat = this.info.render
    const vertices = instanceCount * n
    if (depth) {
      stat.shadowCalls++
      if (node.mode === 4) stat.shadowTriangles += vertices / 3
    } else {
      stat.calls++
      if (node.mode === 4) stat.triangles += vertices / 3
      else if (node.mode === 0) stat.points += vertices
      else stat.lines += node.mode === 1 ? vertices / 2 : Math.max(0, n - 1) * instanceCount
      node.onAfterRender?.(this, this.scene, camera, g, material, group)
    }
  }
  free(abandon = this.lost) {
    this.current = this.bound = null
    this.shaders.abandon = this.streams.abandon = this.surfaces.abandon = abandon
    this.shaders.dispose()
    this.streams.dispose()
    this.surfaces.dispose()
  }
  dispose() {
    if (this.disposed) return
    this.domElement.removeEventListener?.('webglcontextlost', this.onLost)
    this.domElement.removeEventListener?.('webglcontextrestored', this.onRestore)
    this.free()
    this.disposed = true
    this.frame = null
    this.info.memory.workspace = 0
    this.suns.length = 0
    this.pool.length = 0
    this.opaque.length = 0
    this.blended.length = 0
    this.target = this.bound = this.scene = this.caster = this.uniforms = null
  }
  forceContextLoss() {
    this.lossExt = this.gl.getExtension('WEBGL_lose_context')
    this.lossExt?.loseContext()
  }
  forceContextRestore() {
    ;(this.lossExt ?? this.gl.getExtension('WEBGL_lose_context'))?.restoreContext()
  }
}
