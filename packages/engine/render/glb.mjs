// A checked scene record supplies data, never URLs or modules. Independent
// instances share geometry, material and sampler storage. A moving object
// can only share mutable vertices with the exact same animation schedule.
import { decodeAsset, createPose } from '../assets/index.mjs'
import { clipFrame } from '../assets/clips.mjs'
import { placement, ResourceSet } from '../assets/placement.mjs'
import { RGB, Vec2 } from './math.mjs'
import { Geometry, Attribute, plane, DynamicDrawUsage } from './geometry.mjs'
import { Mesh, Group } from './scene.mjs'
import { Flat, Standard, Texture } from './paint.mjs'

const attributes = [
  ['POSITION', 'position', 3],
  ['NORMAL', 'normal', 3],
  ['TANGENT', 'tangent', 4],
  ['TEXCOORD_0', 'uv', 2],
  ['TEXCOORD_1', 'uv1', 2],
  ['COLOR_0', 'color', 0],
]
const wrap = n => (n === 10497 ? 'repeat' : n === 33648 ? 'mirror' : 'clamp')
const filters = [
  'nearest-mip-nearest',
  'linear-mip-nearest',
  'nearest-mip-linear',
  'linear-mip-linear',
]
const filter = n => (n === 9728 ? 'nearest' : n === 9729 ? 'linear' : filters[n - 9984])
function scheduleKey(c) {
  return c
    ? [
        c.index,
        c.mode ?? 'loop',
        c.speed ?? 1,
        c.offset ?? 0,
        c.moving ?? '',
        c.airborne ?? '',
        Number(!!c.face),
      ].join('/')
    : ''
}
function meshBuffers(part, animated) {
  const shape = new Geometry()
  for (const [key, name, width] of attributes) {
    const vector = part.attrs[key]
    if (!vector) continue
    const column = new Attribute(vector, width || part.colorSize)
    if (animated && ['position', 'normal', 'tangent'].includes(name))
      column.setUsage(DynamicDrawUsage)
    shape.setAttribute(name, column)
  }
  shape.setIndex(part.order)
  if (!part.attrs.NORMAL) shape.computeVertexNormals()
  if (animated) shape.index.setUsage(DynamicDrawUsage)
  return shape
}
function refresh(mesh, part) {
  const { attributes: a, index } = mesh
  a.position.needsUpdate = true
  index.needsUpdate = true
  if (part.attrs.NORMAL) a.normal.needsUpdate = true
  else mesh.computeVertexNormals()
  if (a.tangent) a.tangent.needsUpdate = true
  mesh.boundingBox = mesh.boundingSphere = null
}
function visualBank(model) {
  const images = new WeakMap(),
    materials = new Map(),
    storage = new Set()
  function own(resource) {
    storage.add(resource)
    return resource
  }
  function sampler(info, srgb) {
    if (!info) return null
    const {
      texture: { image, sampler: settings },
      channel,
      rotation,
      offset,
      scale,
    } = info
    const key = [
      Number(srgb),
      channel,
      ...offset,
      ...scale,
      rotation,
      settings.wrapS,
      settings.wrapT,
      settings.minFilter,
      settings.magFilter,
    ].join('/')
    let variants = images.get(image)
    if (!variants) images.set(image, (variants = new Map()))
    if (variants.has(key)) return variants.get(key)
    const map = own(new Texture(image.pixels, image.width, image.height))
    map.channel = channel
    map.colorSpace = srgb ? 'srgb' : 'linear'
    map.wrapS = wrap(settings.wrapS)
    map.wrapT = wrap(settings.wrapT)
    map.minFilter = filter(settings.minFilter)
    map.magFilter = filter(settings.magFilter)
    map.generateMipmaps = settings.minFilter >= 9984
    map.matrixAutoUpdate = false
    const sine = Math.sin(rotation),
      cosine = Math.cos(rotation)
    // glTF texture coordinates are scaled, rotated and then translated.
    map.matrix.set(
      cosine * scale[0],
      -sine * scale[1],
      offset[0],
      sine * scale[0],
      cosine * scale[1],
      offset[1],
      0,
      0,
      1,
    )
    variants.set(key, map)
    return map
  }
  function material(part) {
    const paint = part.paint
    let table = materials.get(paint)
    if (!table) materials.set(paint, (table = []))
    if (table[part.colorSize]) return table[part.colorSize]
    const blended = paint.alpha === 'BLEND'
    const options = {
      color: new RGB(paint.color[0], paint.color[1], paint.color[2]),
      map: sampler(paint.map, true),
      vertexColors: part.colorSize > 0,
      side: paint.double ? 'both' : 'front',
      opacity: paint.alpha === 'OPAQUE' ? 1 : paint.color[3],
      transparent: blended,
      depthWrite: !blended,
      alphaTest: paint.alpha === 'MASK' ? paint.cutoff : 0,
    }
    const pack = sampler(paint.metalMap, false)
    const material = paint.unlit
      ? new Flat(options)
      : new Standard({
          ...options,
          roughness: paint.rough,
          metalness: paint.metal,
          emissive: new RGB(...paint.glow),
          emissiveMap: sampler(paint.glowMap, true),
          metalnessMap: pack,
          roughnessMap: pack,
          normalMap: sampler(paint.normalMap, false),
          normalScale: new Vec2(paint.normalScale, paint.normalScale),
          aoMap: sampler(paint.aoMap, false),
          aoMapIntensity: paint.aoStrength,
        })
    material.userData.alphaMode = paint.alpha
    return (table[part.colorSize] = own(material))
  }
  function sprite() {
    const map = own(new Texture(model.pixels, model.width, model.height))
    map.colorSpace = 'srgb'
    map.flipY = true
    const paint = own(
      new Flat({ map, side: 'both', transparent: true, alphaTest: 1 / 255, depthWrite: false }),
    )
    return { shape: own(plane(model.width, model.height)), paint }
  }
  return {
    material,
    sprite,
    dispose() {
      for (const entry of storage) entry.dispose()
      storage.clear()
      materials.clear()
    },
  }
}
function prepare(record) {
  const model = decodeAsset(record),
    visuals = visualBank(model),
    schedules = new Map()
  const sprite = model.kind === 'png' ? visuals.sprite() : null
  function buffers(settings, key) {
    const pose = settings ? createPose(model) : null
    const parts = pose?.parts ?? model.parts
    const views = sprite
      ? [sprite]
      : parts.map(part => ({ shape: meshBuffers(part, !!pose), paint: visuals.material(part) }))
    function sample(tick, state) {
      const frame = clipFrame(model.clips, settings, tick, state)
      if (pose.seek(frame.index, frame.seconds)) {
        for (let i = 0; i < views.length; i++) refresh(views[i].shape, parts[i])
      }
      return frame.yaw
    }
    const value = { views, sample: pose ? sample : null }
    if (pose) sample(0, { grounded: true })
    schedules.set(key, value)
    return value
  }
  function instance(item) {
    const key = scheduleKey(item.clip)
    const group = new Group(),
      body = new Group()
    const { views, sample } = schedules.get(key) ?? buffers(item.clip, key)
    body.matrixAutoUpdate = false
    body.matrix.copy(placement(model, item))
    for (const { shape, paint } of views) {
      const draw = new Mesh(shape, paint)
      draw.receiveShadow = true
      draw.castShadow = !paint.transparent || paint.alphaTest > 0
      body.add(draw)
    }
    group.add(body)
    if (sample) group.sampleClip = sample
    return group
  }
  function retain(keys) {
    for (const [key, entry] of schedules) {
      if (keys.has(key)) continue
      if (!sprite) for (const { shape } of entry.views) shape.dispose()
      schedules.delete(key)
    }
  }
  return {
    instance,
    retain,
    dispose() {
      retain(new Set())
      visuals.dispose()
    },
  }
}

export class MeshAssets extends ResourceSet {
  constructor() {
    super(prepare)
  }
  setup(level, nodes) {
    super.setup(level, nodes)
    const live = new Map()
    for (const n of nodes) {
      if (!n.asset) continue
      if (!live.has(n.asset)) live.set(n.asset, new Set())
      live.get(n.asset).add(scheduleKey(n.clip))
    }
    for (const [id, asset] of this.entries) asset.retain(live.get(id) ?? new Set())
  }
}
function fold(u, mode) {
  if (mode === 'repeat') return u - Math.floor(u)
  if (mode === 'mirror') return 1 - Math.abs(1 - (u - 2 * Math.floor(u * 0.5)))
  return Math.max(0, Math.min(1, u))
}
/** Apply exactly the transform used by the colour sampler. UV wrapping
 * stays in the sampler for drawing and mesh export. */
export function textureUV(map, x, y, result = new Vec2()) {
  if (map.matrixAutoUpdate) map.updateMatrix()
  const m = map.matrix.elements
  const u = m[0] * x + m[3] * y + m[6],
    v = m[1] * x + m[4] * y + m[7]
  return result.set(u, map.flipY ? 1 - v : v)
}
function vertexAlpha(hit, attrs) {
  const { face, object } = hit
  if (!face || !hit.point || attrs?.color?.itemSize !== 4) return 1
  const p = object.worldToLocal(hit.point.clone())
  const at = i => p.clone().fromBufferAttribute(attrs.position, i)
  const a = at(face.a),
    u = at(face.b).sub(a),
    v = at(face.c).sub(a)
  const q = p.sub(a),
    d = u.dot(u) * v.dot(v) - u.dot(v) ** 2
  if (d <= 1e-14) return 1
  const b = (q.dot(u) * v.dot(v) - q.dot(v) * u.dot(v)) / d
  const c = (q.dot(v) * u.dot(u) - q.dot(u) * u.dot(v)) / d
  return (
    attrs.color.getW(face.a) * (1 - b - c) +
    attrs.color.getW(face.b) * b +
    attrs.color.getW(face.c) * c
  )
}
export function visiblePixel(hit) {
  const material = hit.object.material
  const paint = Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material
  if (!paint || (!paint.transparent && !paint.alphaTest)) return true
  let alpha = paint.opacity ?? 1
  if (paint.vertexColors) alpha *= vertexAlpha(hit, hit.object.geometry?.attributes)
  const map = paint.map
  const uv = map?.channel === 1 ? hit.uv1 : hit.uv
  if (map?.data && uv) {
    const p = textureUV(map, uv.x, uv.y)
    const x = Math.min(map.width - 1, Math.floor(map.width * fold(p.x, map.wrapS)))
    const y = Math.min(map.height - 1, Math.floor(map.height * fold(p.y, map.wrapT)))
    alpha *= map.data[(x + y * map.width) * 4 + 3] / 255
  }
  return alpha > 0 && alpha >= (paint.alphaTest ?? 0)
}
