import { RGB, Vec2, Mat3 } from './math.mjs'
import { Resource } from './geometry.mjs'
export class Paint extends Resource {
  constructor(kind, options = {}) {
    super()
    this.kind = kind
    this.name = ''
    this.visible = true
    this.side = 'front'
    this.opaque = true
    this.opacity = 1
    this.alphaTest = 0
    this.depthTest = true
    this.depthWrite = true
    this.colorWrite = true
    this.blending = 'alpha'
    this.transparent = false
    this.fog = true
    this.map = null
    this.vertexColors = false
    this.flatShading = false
    this.roughness = 1
    this.metalness = 0
    this.emissiveIntensity = 1
    this.aoMapIntensity = 1
    this.normalScale = new Vec2(1, 1)
    this.rotation = 0
    this.size = 1
    this.sizeAttenuation = true
    this.uniforms = {}
    this.userData = {}
    Object.assign(this, options)
    this.color = new RGB(options.color ?? 0xffffff)
    this.emissive = new RGB(options.emissive ?? 0)
  }
  clone() {
    const value = new this.constructor()
    for (const name of Object.keys(this)) {
      if (['listeners', 'id', 'uniforms', 'userData', 'version'].includes(name)) continue
      value[name] =
        this[name] instanceof RGB || this[name] instanceof Vec2 ? this[name].clone() : this[name]
    }
    for (const [key, v] of Object.entries(this.uniforms)) {
      const val = v.value
      value.uniforms[key] = { value: val instanceof Texture ? val : (val?.clone?.() ?? val) }
    }
    value.userData = { ...this.userData }
    return value
  }
}

export class Flat extends Paint {
  constructor(o) {
    super('flat', o)
  }
}
export class Diffuse extends Paint {
  constructor(o) {
    super('diffuse', o)
  }
}
export class Standard extends Paint {
  constructor(o) {
    super('standard', o)
  }
}
export class Program extends Paint {
  constructor(o) {
    super('program', o)
  }
}
export class SpritePaint extends Paint {
  constructor(o) {
    super('sprite', { transparent: true, ...o })
  }
}
export class LinePaint extends Paint {
  constructor(o) {
    super('line', o)
  }
}
export class PointPaint extends Paint {
  constructor(o) {
    super('point', o)
  }
}

function checkSize(w, h, d = 1) {
  if (
    !Number.isSafeInteger(w * h * d) ||
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    !Number.isInteger(d) ||
    w < 1 ||
    h < 1 ||
    d < 1
  )
    throw RangeError('Expected positive texture dimensions')
}
export class Texture extends Resource {
  constructor(data = null, width = 1, height = 1, format = 'rgba', type = 'byte') {
    super()
    this.image = null
    this.data = data
    this.setSize(width, height)
    this.format = format
    this.type = type
    this.colorSpace = 'linear'
    this.flipY = false
    this.premultiplyAlpha = false
    this.generateMipmaps = false
    this.minFilter = this.magFilter = 'linear'
    this.wrapS = this.wrapT = 'clamp'
    this.repeat = new Vec2(1, 1)
    this.offset = new Vec2()
    this.center = new Vec2()
    this.rotation = 0
    this.matrix = new Mat3()
    this.channel = 0
    this.matrixAutoUpdate = true
    this.anisotropy = 1
    this.layers = 0
    this.owner = null
  }
  updateMatrix() {
    this.matrix.setUvTransform(
      this.offset.x,
      this.offset.y,
      this.repeat.x,
      this.repeat.y,
      this.rotation,
      this.center.x,
      this.center.y,
    )
    return this
  }
  setSize(w, h) {
    checkSize(w, h)
    this.width = w
    this.height = h
    this.needsUpdate = true
    return this
  }
  clone() {
    const result = new Texture(this.data, this.width, this.height, this.format, this.type)
    for (const key of [
      'image',
      'flipY',
      'premultiplyAlpha',
      'layers',
      'channel',
      'matrixAutoUpdate',
      'colorSpace',
      'generateMipmaps',
      'minFilter',
      'magFilter',
      'wrapS',
      'wrapT',
      'rotation',
      'anisotropy',
    ])
      result[key] = this[key]
    for (const key of ['offset', 'repeat', 'center', 'matrix']) result[key].copy(this[key])
    return result
  }
}
export class Bitmap extends Texture {
  constructor(source) {
    super(null, source.videoWidth || source.width, source.videoHeight || source.height)
    this.image = source
    this.generateMipmaps = true
    this.minFilter = 'linear-mip-linear'
    this.flipY = true
  }
}
export class TextureArray extends Texture {
  constructor(data, w, h, layers, format = 'rgba', type = 'byte') {
    super(data, w, h, format, type)
    checkSize(w, h, layers)
    this.layers = layers
  }
}
export class DepthTexture extends Texture {
  constructor(w, h, type = 'uint') {
    super(null, w, h, 'depth', type)
    this.minFilter = this.magFilter = 'nearest'
    this.compare = false
  }
}
export class Target extends Resource {
  constructor(w, h, options = {}) {
    super()
    checkSize(w, h)
    this.width = w
    this.height = h
    this.depthBuffer = options.depthBuffer !== false
    this.samples = options.samples ?? 0
    this.texture = new Texture(null, w, h, options.format ?? 'rgba', options.type ?? 'byte')
    this.depthTexture = options.depthTexture ?? null
    this.texture.owner = this
    this.texture.generateMipmaps = !!options.generateMipmaps
    if (this.depthTexture) this.depthTexture.owner = this
    for (const key of ['minFilter', 'magFilter', 'colorSpace', 'wrapS', 'wrapT'])
      if (options[key] !== undefined) this.texture[key] = options[key]
  }
  setSize(w, h) {
    if (w === this.width && h === this.height) return this
    checkSize(w, h)
    this.width = w
    this.height = h
    this.texture.setSize(w, h)
    this.depthTexture?.setSize(w, h)
    this.needsUpdate = true
    return this
  }
  dispose() {
    super.dispose()
    this.texture.dispose()
    this.depthTexture?.dispose()
  }
}
