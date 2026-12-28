// The device owns all handles. Source data and render target descriptions
// survive context restoration and can be shared by independent devices.
function formatOf(gl, texture) {
  if (texture.format === 'depth')
    return texture.type === 'float'
      ? [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT]
      : [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT]
  const lane = texture.format === 'red' ? 0 : texture.format === 'rg' ? 1 : 2
  const fmt = [gl.RED, gl.RG, gl.RGBA][lane]
  switch (texture.type) {
    case 'byte':
      return [
        [gl.R8, gl.RG8, texture.colorSpace === 'srgb' ? gl.SRGB8_ALPHA8 : gl.RGBA8][lane],
        fmt,
        gl.UNSIGNED_BYTE,
      ]
    case 'half':
      return [
        [gl.R16F, gl.RG16F, gl.RGBA16F][lane],
        fmt,
        texture.data instanceof Float32Array ? gl.FLOAT : gl.HALF_FLOAT,
      ]
    case 'float':
      return [[gl.R32F, gl.RG32F, gl.RGBA32F][lane], fmt, gl.FLOAT]
    default:
      throw TypeError('Unknown texture type ' + texture.type)
  }
}
function filter(gl, key, mipmap) {
  switch (key) {
    case 'linear-mip-linear':
      return mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
    case 'linear-mip-nearest':
      return mipmap ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR
    case 'nearest-mip-linear':
      return mipmap ? gl.NEAREST_MIPMAP_LINEAR : gl.NEAREST
    case 'nearest-mip-nearest':
      return mipmap ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST
    case 'nearest':
      return gl.NEAREST
    case 'linear':
      return gl.LINEAR
    default:
      throw TypeError('Unknown texture filter ' + key)
  }
}
function wrap(gl, key) {
  switch (key) {
    case 'clamp':
      return gl.CLAMP_TO_EDGE
    case 'repeat':
      return gl.REPEAT
    case 'mirror':
      return gl.MIRRORED_REPEAT
    default:
      throw TypeError('Unknown texture wrapping ' + key)
  }
}

export class Surfaces {
  constructor(gl, stats) {
    this.gl = gl
    this.stats = stats
    this.images = new Map()
    this.targets = new Map()
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
    this.maxAnisotropy = this.anisotropy
      ? gl.getParameter(this.anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)
      : 1
    this.half = !!(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    )
    this.floatFilter = !!gl.getExtension('OES_texture_float_linear')
    this.layerLimit = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    this.releaseImage = tex => {
      const ref = this.images.get(tex)
      if (ref) {
        this.images.delete(tex)
        tex.unlisten(this.releaseImage)
        if (!this.abandon) gl.deleteTexture(ref.id)
        this.stats.textures--
      }
    }
    this.releaseTarget = target => {
      const ref = this.targets.get(target)
      if (!ref) return
      this.targets.delete(target)
      target.unlisten(this.releaseTarget)
      if (!this.abandon) {
        gl.deleteFramebuffer(ref.fbo)
        if (ref.msaa) gl.deleteFramebuffer(ref.msaa)
        for (const rb of ref.storage) gl.deleteRenderbuffer(rb)
      }
      this.stats.targets--
    }
  }
  bind(tex, slot) {
    const gl = this.gl
    const target = tex.layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D
    if (tex.width > this.maxSize || tex.height > this.maxSize || tex.layers > this.layerLimit)
      throw RangeError('Texture exceeds device dimensions')
    let item = this.images.get(tex)
    if (!item) {
      item = { id: gl.createTexture(), version: -1 }
      this.images.set(tex, item)
      this.stats.textures++
      tex.listen(this.releaseImage)
    }
    gl.activeTexture(gl.TEXTURE0 + slot)
    gl.bindTexture(target, item.id)
    if (item.version === tex.version) return item
    const [format, kind, type] = formatOf(gl, tex)
    const { image, data, width, height, layers } = tex
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!tex.flipY)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!tex.premultiplyAlpha)
    if (layers) gl.texImage3D(target, 0, format, width, height, layers, 0, kind, type, data)
    else if (image) gl.texImage2D(target, 0, format, kind, type, image)
    else gl.texImage2D(target, 0, format, width, height, 0, kind, type, data)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap(gl, tex.wrapS))
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap(gl, tex.wrapT))
    const nearest = tex.type === 'float' && !this.floatFilter
    gl.texParameteri(
      target,
      gl.TEXTURE_MAG_FILTER,
      nearest ? gl.NEAREST : filter(gl, tex.magFilter, false),
    )
    gl.texParameteri(
      target,
      gl.TEXTURE_MIN_FILTER,
      nearest ? gl.NEAREST : filter(gl, tex.minFilter, tex.generateMipmaps),
    )
    if (this.anisotropy && tex.format !== 'depth' && !nearest) {
      gl.texParameterf(
        target,
        this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(this.maxAnisotropy, Math.max(1, tex.anisotropy)),
      )
    }
    if (kind === gl.DEPTH_COMPONENT) {
      gl.texParameteri(
        target,
        gl.TEXTURE_COMPARE_MODE,
        tex.compare ? gl.COMPARE_REF_TO_TEXTURE : gl.NONE,
      )
      if (tex.compare) gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    }
    if (tex.generateMipmaps) gl.generateMipmap(target)
    item.version = tex.version
    item.format = format
    return item
  }
  target(dst) {
    const gl = this.gl
    if (!dst) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      return null
    }
    let item = this.targets.get(dst)
    if (item && item.version === dst.version && item.samples === dst.samples) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, item.msaa ?? item.fbo)
      return item
    }
    if (item) this.releaseTarget(dst)
    if (!this.half && dst.texture.type !== 'byte')
      throw Error('This device cannot draw to a floating-point surface.')
    const { width: w, height: h } = dst
    const depth = dst.depthTexture
    item = {
      version: dst.version,
      samples: dst.samples,
      fbo: gl.createFramebuffer(),
      storage: [],
      w,
      h,
      withDepth: !!depth,
    }
    this.targets.set(dst, item)
    dst.listen(this.releaseTarget)
    this.stats.targets++
    const attach = (slot, tex) => {
      const binding = this.bind(tex, 0)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, binding.id, 0)
      return binding.format
    }
    const store = (slot, format, samples = 0) => {
      const rb = gl.createRenderbuffer()
      item.storage.push(rb)
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb)
      if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h)
      else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, item.fbo)
    const colour = attach(gl.COLOR_ATTACHMENT0, dst.texture)
    let depthFormat = gl.DEPTH_COMPONENT24
    if (depth) {
      if (depth.width !== w || depth.height !== h) depth.setSize(w, h)
      depthFormat = attach(gl.DEPTH_ATTACHMENT, depth)
    }
    const multisampling = dst.samples > 1
    let samples = 0
    if (multisampling) {
      const support = fmt => gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES)
      const depths = dst.depthBuffer ? support(depthFormat) : null
      for (const n of support(colour)) {
        if (n <= dst.samples && n > samples && (!depths || depths.includes(n))) samples = n
      }
    }
    if (!samples && dst.depthBuffer && !depth) store(gl.DEPTH_ATTACHMENT, depthFormat)
    const ready = () => {
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        this.releaseTarget(dst)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        throw Error('Unsupported render target ' + w + ' × ' + h + ' (' + dst.texture.type + ')')
      }
    }
    ready()
    if (samples) {
      item.msaa = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, item.msaa)
      store(gl.COLOR_ATTACHMENT0, colour, samples)
      if (dst.depthBuffer) store(gl.DEPTH_ATTACHMENT, depthFormat, samples)
      ready()
    }
    item.actualSamples = samples
    return item
  }
  resolve(target) {
    const item = this.targets.get(target)
    if (!item) return
    const { msaa, fbo, w, h, withDepth } = item,
      gl = this.gl
    if (msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo)
      gl.blitFramebuffer(
        0,
        0,
        w,
        h,
        0,
        0,
        w,
        h,
        gl.COLOR_BUFFER_BIT | (withDepth ? gl.DEPTH_BUFFER_BIT : 0),
        gl.NEAREST,
      )
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaa)
    }
    if (target.texture.generateMipmaps) {
      this.bind(target.texture, 0)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
  }
  dispose() {
    for (const target of this.targets.keys()) this.releaseTarget(target)
    for (const tex of this.images.keys()) this.releaseImage(tex)
  }
}
