import * as T from 'three'
import { decodeAsset, createPose } from './index.mjs'
import { clipFrame } from './clips.mjs'
import { placement, ResourceSet } from './placement.mjs'

const wraps = {
  33071: T.ClampToEdgeWrapping,
  33648: T.MirroredRepeatWrapping,
  10497: T.RepeatWrapping,
}
const filters = {
  9728: T.NearestFilter,
  9729: T.LinearFilter,
  9984: T.NearestMipmapNearestFilter,
  9985: T.LinearMipmapNearestFilter,
  9986: T.NearestMipmapLinearFilter,
  9987: T.LinearMipmapLinearFilter,
}

function build(file) {
  const model = decodeAsset(file)
  const template = new T.Group()
  const disposable = new Set()
  const maps = new Map(),
    painted = new Map(),
    sources = new Map()
  function keep(resource) {
    disposable.add(resource)
    return resource
  }
  function texture(info, color) {
    if (!info) return null
    if (maps.has(info)) return maps.get(info)
    const { image, sampler } = info.texture
    const first = sources.get(image)
    const tex = keep(
      first ? first.clone() : new T.DataTexture(image.pixels, image.width, image.height),
    )
    if (!first) sources.set(image, tex)
    tex.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace
    tex.flipY = false
    tex.wrapS = wraps[sampler.wrapS]
    tex.wrapT = wraps[sampler.wrapT]
    tex.magFilter = filters[sampler.magFilter]
    tex.minFilter = filters[sampler.minFilter]
    tex.generateMipmaps = sampler.minFilter >= 9984
    tex.channel = info.channel
    const [u, v] = info.offset,
      [x, y] = info.scale,
      c = Math.cos(info.rotation),
      s = Math.sin(info.rotation)
    tex.matrixAutoUpdate = false
    tex.matrix.set(c * x, -s * y, u, s * x, c * y, v, 0, 0, 1)
    tex.needsUpdate = true
    maps.set(info, tex)
    return tex
  }
  function material(part) {
    const p = part.paint
    let variants = painted.get(p)
    if (!variants) {
      variants = new Map()
      painted.set(p, variants)
    }
    if (variants.has(part.colorSize)) return variants.get(part.colorSize)
    const opts = {
      color: new T.Color(...p.color.slice(0, 3)),
      vertexColors: !!part.colorSize,
      opacity: p.alpha === 'OPAQUE' ? 1 : p.color[3],
      transparent: p.alpha === 'BLEND',
      alphaTest: p.alpha === 'MASK' ? p.cutoff : 0,
      depthWrite: p.alpha !== 'BLEND',
      side: p.double ? T.DoubleSide : T.FrontSide,
      map: texture(p.map, true),
    }
    const result = p.unlit
      ? new T.MeshBasicMaterial(opts)
      : new T.MeshStandardMaterial({
          ...opts,
          roughness: p.rough,
          metalness: p.metal,
          emissive: new T.Color(...p.glow),
          emissiveMap: texture(p.glowMap, true),
          metalnessMap: texture(p.metalMap, false),
          roughnessMap: texture(p.metalMap, false),
          normalMap: texture(p.normalMap, false),
          normalScale: new T.Vector2(p.normalScale, p.normalScale),
          aoMap: texture(p.aoMap, false),
          aoMapIntensity: p.aoStrength,
        })
    variants.set(part.colorSize, result)
    return keep(result)
  }
  function geometryFor(part, live = false) {
    const a = part.attrs
    const geometry = keep(new T.BufferGeometry())
    const set = (name, values, size) => {
      const buffer = new T.BufferAttribute(values, size)
      if (live) buffer.setUsage(T.DynamicDrawUsage)
      geometry.setAttribute(name, buffer)
    }
    set('position', a.POSITION, 3)
    geometry.setIndex(new T.BufferAttribute(part.order, 1))
    if (a.NORMAL) set('normal', a.NORMAL, 3)
    else geometry.computeVertexNormals()
    for (const [key, name, size] of [
      ['TANGENT', 'tangent', 4],
      ['TEXCOORD_0', 'uv', 2],
      ['TEXCOORD_1', 'uv1', 2],
      ['COLOR_0', 'color', part.colorSize],
    ])
      if (a[key]) set(name, a[key], size)
    const mesh = new T.Mesh(geometry, material(part))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  if (file.kind === 'png') {
    const geometry = keep(new T.PlaneGeometry(model.width, model.height))
    geometry.setAttribute(
      'uv',
      new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2),
    )
    const map = texture(
      {
        texture: {
          image: model,
          sampler: { wrapS: 33071, wrapT: 33071, magFilter: 9729, minFilter: 9987 },
        },
        channel: 0,
        offset: [0, 0],
        scale: [1, 1],
        rotation: 0,
      },
      true,
    )
    const mat = keep(
      new T.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        alphaTest: 1 / 255,
        side: T.DoubleSide,
      }),
    )
    const plane = new T.Mesh(geometry, mat)
    plane.castShadow = true
    template.add(plane)
  } else {
    for (const part of model.parts) template.add(geometryFor(part))
  }
  // Copies on the same clock share one set of dynamic vertex buffers,
  // even when their placement, scale and orientation differ.
  const schedules = new Map()
  function animated(clip) {
    const key = JSON.stringify(clip)
    if (schedules.has(key)) return schedules.get(key)
    const pose = createPose(model)
    const root = new T.Group()
    for (const part of pose.parts) root.add(geometryFor(part, true))
    function sample(tick, state) {
      const frame = clipFrame(model.clips, clip, tick, state)
      if (pose.seek(frame.index, frame.seconds)) {
        for (const [i, child] of root.children.entries()) {
          const g = child.geometry
          g.attributes.position.needsUpdate = true
          g.index.needsUpdate = true
          if (pose.parts[i].attrs.NORMAL) g.attributes.normal.needsUpdate = true
          else g.computeVertexNormals()
          if (g.attributes.tangent) g.attributes.tangent.needsUpdate = true
          // The rest pose cannot be used for culling animated limbs.
          g.boundingBox ??= new T.Box3()
          g.boundingBox.copy(pose.bounds)
          g.boundingSphere ??= new T.Sphere()
          g.boundingBox.getBoundingSphere(g.boundingSphere)
        }
      }
      return frame.yaw
    }
    sample(0, { grounded: true })
    const motion = { root, sample }
    schedules.set(key, motion)
    return motion
  }
  function trim(keys) {
    for (const [key, entry] of schedules) {
      if (keys.has(key)) continue
      for (const child of entry.root.children) {
        child.geometry.dispose()
        disposable.delete(child.geometry)
      }
      entry.root.clear()
      schedules.delete(key)
    }
  }
  function instance(n) {
    const group = new T.Group()
    const animation = n.clip ? animated(n.clip) : null
    if (animation) group.sampleClip = animation.sample
    const content = (animation?.root ?? template).clone(true)
    content.matrixAutoUpdate = false
    content.matrix.copy(placement(model, n, true))
    group.add(content)
    return group
  }
  function dispose() {
    schedules.clear()
    template.clear()
    for (const resource of disposable) resource.dispose()
    disposable.clear()
    painted.clear()
    maps.clear()
    sources.clear()
  }
  return { instance, trim, dispose }
}

export class MeshAssets extends ResourceSet {
  constructor() {
    super(build)
  }
  setup(level, nodes) {
    super.setup(level, nodes)
    const profiles = new Map()
    for (const n of nodes)
      if (n.clip) {
        if (!profiles.has(n.asset)) profiles.set(n.asset, new Set())
        profiles.get(n.asset).add(JSON.stringify(n.clip))
      }
    for (const [id, resource] of this.entries) resource.trim(profiles.get(id) ?? new Set())
  }
}

export function visiblePixel(hit) {
  const material = hit.object.material
  if (!material || (!material.transparent && !material.alphaTest)) return true
  const map = material.map
  let alpha = material.opacity
  if (map) {
    const coords = map.channel === 1 ? hit.uv1 : hit.uv
    if (coords) {
      const uv = map.transformUv(coords.clone())
      const { data, width, height } = map.image
      const x = Math.min(width - 1, Math.max(0, Math.floor(uv.x * width)))
      const y = Math.min(height - 1, Math.max(0, Math.floor(uv.y * height)))
      alpha *= data[(x + y * width) * 4 + 3] / 255
    }
  }
  return alpha > 0 && alpha >= material.alphaTest
}
