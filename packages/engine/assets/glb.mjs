import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { assetLimits as limits, fail } from './bounds.mjs'
import { decodePNG } from './png.mjs'

import { readRig, verifyInfluences, malformedRig } from './gltf-motion.mjs'
import { embedRig } from './pose.mjs'

// A data-only subset of GLB 2.0. No URL loader, custom shaders or
// resource callbacks can be supplied by a file.
const supported = ['KHR_materials_unlit', 'KHR_texture_transform']
const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const fields = [
  'POSITION',
  'NORMAL',
  'TANGENT',
  'COLOR_0',
  'TEXCOORD_0',
  'TEXCOORD_1',
  'JOINTS_0',
  'WEIGHTS_0',
  'JOINTS_1',
  'WEIGHTS_1',
]

function invalid() {
  fail(
    'Invalid GLB geometry or buffer range. Re-export a glTF 2.0 binary.',
    'В GLB есть неверная геометрия или границы буферов. Сохрани модель в бинарном glTF 2.0.',
  )
}
function unsupported() {
  fail(
    'Use triangle meshes with up to eight weights per vertex. Omit morph targets, sparse buffers and compression extensions.',
    'Используй треугольные сетки до восьми весов на вершину. Исключи морфинг, разреженные буферы и расширения сжатия.',
  )
}
function outside() {
  fail(
    'External references and scripts are not allowed. Embed geometry and PNG textures in the GLB.',
    'Нельзя использовать внешние ссылки и сценарии. Встрой геометрию и текстуры PNG в сам GLB.',
  )
}
function complex() {
  fail(
    'Reduce the GLB to 160,000 vertices, 100,000 triangles, 256 parts and 128 materials.',
    'Уменьши GLB до 160 000 вершин, 100 000 треугольников, 256 частей и 128 материалов.',
  )
}
function integer(v, min, max) {
  if (!Number.isSafeInteger(v) || v < min || v > max) invalid()
  return v
}
function number(v, min = -1e6, max = 1e6) {
  if (!Number.isFinite(v) || v < min || v > max) invalid()
  return v
}
function vector(v, n, min, max) {
  if (!Array.isArray(v) || v.length !== n) invalid()
  return v.map(x => number(x, min, max))
}
function sequence(value, limit, required = false) {
  if (value === undefined && !required) return []
  if (!Array.isArray(value) || (required && !value.length)) invalid()
  if (value.length > limit) complex()
  return value
}
function object(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) invalid()
  return v
}
function reference(list, index) {
  return list[integer(index, 0, list.length - 1)]
}

export function screenJSON(raw) {
  const stack = [[raw, 0]]
  let count = 0
  while (stack.length) {
    const [item, depth] = stack.pop()
    if (depth > 32 || ++count > 100000) complex()
    if (typeof item === 'number' && !Number.isFinite(item)) invalid()
    if (typeof item === 'string') {
      if (item.length > 4096) complex()
      if (/(?:https?|file|javascript|data|blob|ftp):|<\/?script\b|(?:^|\s)\/\//i.test(item))
        outside()
    } else if (item && typeof item === 'object') {
      if (Array.isArray(item) && item.length > 4096) complex()
      for (const [key, value] of Object.entries(item)) {
        if (
          /^(?:uri|url|src|href|scripts?|javascript|shaders?|__proto__|constructor|prototype)$/i.test(
            key,
          )
        )
          outside()
        if (key === 'extensions' && Object.keys(object(value)).some(k => !supported.includes(k)))
          unsupported()
        stack.push([value, depth + 1])
      }
    }
  }
}

function container(bytes) {
  if (bytes.length < 28 || bytes.length > limits.fileBytes) invalid()
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = i => v.getUint32(i, true)
  if (
    word(0) !== 0x46546c67 ||
    word(4) !== 2 ||
    word(8) !== bytes.length ||
    word(16) !== 0x4e4f534a
  )
    invalid()
  const size = word(12)
  if (size > 524288) complex()
  if (size % 4 || size + 28 > bytes.length) invalid()
  const start = size + 28,
    n = word(start - 8)
  if (n % 4 || word(start - 4) !== 0x004e4942 || start + n !== bytes.length) invalid()
  let json
  try {
    json = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + size)),
    )
  } catch {
    invalid()
  }
  screenJSON(json)
  const root = object(json)
  if (root.asset?.version !== '2.0' || (root.asset.minVersion && root.asset.minVersion !== '2.0'))
    unsupported()
  for (const key of ['extensionsRequired', 'extensionsUsed'])
    if (sequence(root[key], 32).some(name => !supported.includes(name))) unsupported()
  const buffer = sequence(root.buffers, 1, true)[0]
  integer(buffer?.byteLength, Math.max(1, n - 3), n)
  return { root, bytes: bytes.subarray(start, start + buffer.byteLength) }
}

function buffers(gltf, bytes) {
  const views = sequence(gltf.bufferViews, limits.views, true).map(item => {
    const v = object(item)
    const start = integer(v.byteOffset ?? 0, 0, bytes.length)
    const n = integer(v.byteLength, 1, bytes.length - start)
    if (v.buffer !== 0 || (v.target !== undefined && ![34962, 34963].includes(v.target))) invalid()
    const stride = v.byteStride === undefined ? 0 : integer(v.byteStride, 4, 252)
    if (stride % 4) invalid()
    return { start, n, stride, target: v.target }
  })
  const accessors = sequence(gltf.accessors, limits.accessors, true).map(item => {
    const v = object(item)
    if (v.sparse !== undefined || v.bufferView === undefined) unsupported()
    const view = reference(views, v.bufferView)
    if (!Number.isInteger(v.componentType)) invalid()
    const widthBytes = componentBytes[v.componentType]
    if (!widthBytes || typeof v.type !== 'string' || !Object.hasOwn(width, v.type)) unsupported()
    const components = width[v.type]
    const count = integer(v.count, 1, 3 * limits.triangles)
    const offset = integer(v.byteOffset ?? 0, 0, view.n)
    const stride = view.stride || components * widthBytes
    if (
      offset % widthBytes ||
      (view.start + offset) % widthBytes ||
      stride < components * widthBytes ||
      (count - 1) * stride + components * widthBytes > view.n - offset
    )
      invalid()
    if (v.normalized !== undefined && typeof v.normalized !== 'boolean') invalid()
    if (v.normalized && ![5120, 5121, 5122, 5123].includes(v.componentType)) invalid()
    if (components === 16 && v.componentType !== 5126) unsupported()
    if (v.min !== undefined) vector(v.min, components, -4294967296, 4294967296)
    if (v.max !== undefined) vector(v.max, components, -4294967296, 4294967296)
    return {
      components,
      count,
      min: v.min,
      max: v.max,
      offset: view.start + offset,
      stride,
      widthBytes,
      type: v.componentType,
      normalised: v.normalized === true,
      interleaved: view.stride > 0,
      target: view.target,
    }
  })
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  function value(spec, i, k) {
    const at = spec.offset + i * spec.stride + k * spec.widthBytes
    if (spec.type === 5126) return number(view.getFloat32(at, true))
    if (spec.type === 5120)
      return spec.normalised ? Math.max(-1, view.getInt8(at) / 127) : view.getInt8(at)
    if (spec.type === 5122)
      return spec.normalised
        ? Math.max(-1, view.getInt16(at, true) / 32767)
        : view.getInt16(at, true)
    const raw =
      spec.type === 5121
        ? bytes[at]
        : spec.type === 5123
          ? view.getUint16(at, true)
          : view.getUint32(at, true)
    return spec.normalised ? raw / (spec.type === 5121 ? 255 : 65535) : raw
  }
  return { views, accessors, value }
}

function paints(gltf, bytes, views, budget) {
  const images = sequence(gltf.images, 16).map(entry => {
    const image = object(entry)
    if (image.mimeType !== 'image/png' || image.bufferView === undefined)
      fail(
        'Use PNG images embedded in GLB buffer views.',
        'Встрой текстуры PNG в буфер самого GLB.',
      )
    const v = reference(views, image.bufferView)
    if (v.stride || v.target !== undefined) invalid()
    return decodePNG(bytes.subarray(v.start, v.start + v.n), budget)
  })
  const samplers = sequence(gltf.samplers, 32).map(entry => {
    const s = object(entry)
    const wrapS = s.wrapS ?? 10497,
      wrapT = s.wrapT ?? 10497
    const magFilter = s.magFilter ?? 9729,
      minFilter = s.minFilter ?? 9987
    if (
      ![33071, 33648, 10497].includes(wrapS) ||
      ![33071, 33648, 10497].includes(wrapT) ||
      ![9728, 9729].includes(magFilter) ||
      ![9728, 9729, 9984, 9985, 9986, 9987].includes(minFilter)
    )
      invalid()
    return { wrapS, wrapT, magFilter, minFilter }
  })
  const textures = sequence(gltf.textures, 32).map(entry => {
    const t = object(entry)
    const image = reference(images, t.source)
    const sampler =
      t.sampler === undefined
        ? { wrapS: 10497, wrapT: 10497, magFilter: 9729, minFilter: 9987 }
        : reference(samplers, t.sampler)
    return { image, sampler }
  })
  const uploads = new Set()
  let uploadPixels = 0
  const info = (v, srgb = false) => {
    if (v === undefined) return null
    const texture = reference(textures, object(v).index)
    const key = [images.indexOf(texture.image), srgb, ...Object.values(texture.sampler)].join()
    if (!uploads.has(key)) {
      uploads.add(key)
      uploadPixels += texture.image.width * texture.image.height
    }
    const transform = v.extensions?.KHR_texture_transform ?? {}
    const channel = integer(transform.texCoord ?? v.texCoord ?? 0, 0, 1)
    const offset = vector(transform.offset ?? [0, 0], 2)
    const scale = vector(transform.scale ?? [1, 1], 2)
    const rotation = number(transform.rotation ?? 0)
    return { texture, channel, offset, scale, rotation }
  }
  const materials = sequence(gltf.materials, limits.materials)
  function convert(item) {
    const mat = object(item),
      p = object(mat.pbrMetallicRoughness ?? {})
    const alpha = mat.alphaMode ?? 'OPAQUE'
    if (!['OPAQUE', 'MASK', 'BLEND'].includes(alpha)) invalid()
    if (mat.doubleSided !== undefined && typeof mat.doubleSided !== 'boolean') invalid()
    return {
      color: vector(p.baseColorFactor ?? [1, 1, 1, 1], 4, 0, 1),
      metal: number(p.metallicFactor ?? 1, 0, 1),
      rough: number(p.roughnessFactor ?? 1, 0, 1),
      glow: vector(mat.emissiveFactor ?? [0, 0, 0], 3, 0, 1),
      unlit: mat.extensions?.KHR_materials_unlit !== undefined,
      alpha,
      cutoff: number(mat.alphaCutoff ?? 0.5, 0, 1),
      double: !!mat.doubleSided,
      map: info(p.baseColorTexture, true),
      metalMap: info(p.metallicRoughnessTexture),
      normalMap: info(mat.normalTexture),
      normalScale: number(mat.normalTexture?.scale ?? 1, -100, 100),
      aoMap: info(mat.occlusionTexture),
      aoStrength: number(mat.occlusionTexture?.strength ?? 1, 0, 1),
      glowMap: info(mat.emissiveTexture, true),
    }
  }
  const palette = materials.map(convert)
  const plain = convert({ pbrMetallicRoughness: { metallicFactor: 0 } })
  const storedPixels = images.reduce((n, im) => n + im.width * im.height, 0)
  const pixels = Math.max(storedPixels, uploadPixels)
  if (pixels - storedPixels > budget.pixels)
    fail(
      'Reduce the texture size or the number of sampler variants.',
      'Уменьши разрешение текстур или число вариантов их обработки.',
    )
  budget.pixels -= pixels - storedPixels
  return {
    images,
    pixels,
    materials: palette,
    get: i => (i === undefined ? plain : reference(palette, i)),
  }
}

function transform(node) {
  const m = new Matrix4()
  if (node.matrix !== undefined) {
    if (node.translation !== undefined || node.rotation !== undefined || node.scale !== undefined)
      invalid()
    const values = vector(node.matrix, 16)
    if (values[3] !== 0 || values[7] !== 0 || values[11] !== 0 || values[15] !== 1) invalid()
    m.fromArray(values)
  } else {
    const p = new Vector3(...vector(node.translation ?? [0, 0, 0], 3))
    const q = new Quaternion(...vector(node.rotation ?? [0, 0, 0, 1], 4))
    const s = new Vector3(...vector(node.scale ?? [1, 1, 1], 3))
    if (Math.abs(q.lengthSq() - 1) > 0.001) invalid()
    m.compose(p, q.normalize(), s)
  }
  if (Math.abs(m.determinant()) < 1e-14) invalid()
  return m
}

// Validate the full forest before following the selected scene. Disconnected
// cycles, a second parent or a malformed joint in another branch must not
// become valid merely because the currently chosen camera cannot see it.
function forest(nodes, scenes, meshes, skins) {
  const parents = new Int16Array(nodes.length).fill(-1)
  for (const [index, item] of nodes.entries()) {
    const n = object(item)
    if (n.weights !== undefined) unsupported()
    if (n.mesh !== undefined) reference(meshes, n.mesh)
    if (n.skin !== undefined) {
      if (
        n.mesh === undefined ||
        !Number.isInteger(n.skin) ||
        n.skin < 0 ||
        !Array.isArray(skins) ||
        n.skin >= skins.length
      )
        malformedRig()
    }
    for (const child of sequence(n.children, limits.nodes)) {
      reference(nodes, child)
      if (parents[child] !== -1) invalid()
      parents[child] = index
    }
  }
  for (let i = 0; i < parents.length; i++) {
    let count = 0
    for (let id = i; id >= 0; id = parents[id]) {
      if (++count > 32) invalid()
    }
  }
  for (const scene of scenes) {
    const roots = sequence(object(scene).nodes, limits.nodes)
    if (new Set(roots).size !== roots.length) invalid()
    for (const root of roots) {
      reference(nodes, root)
      if (parents[root] !== -1) invalid()
    }
  }
}

function graph(gltf, meshes) {
  const nodes = sequence(gltf.nodes, limits.nodes, true)
  const scenes = sequence(gltf.scenes, 32, true)
  const chosen = object(reference(scenes, gltf.scene ?? 0))
  forest(nodes, scenes, meshes, gltf.skins)
  const seen = new Set(),
    parts = [],
    tree = []
  let vertices = 0,
    triangles = 0
  function visit(index, parent, depth, parentId, root) {
    if (depth > 32 || seen.has(index)) invalid()
    const node = object(reference(nodes, index))
    seen.add(index)
    const local = transform(node)
    const matrix = local.clone().premultiply(parent)
    tree.push({
      index,
      parent: parentId,
      root,
      local,
      fixed: node.matrix !== undefined,
      translation: node.translation ?? [0, 0, 0],
      rotation: node.rotation
        ? new Quaternion(...node.rotation).normalize().toArray()
        : [0, 0, 0, 1],
      scale: node.scale ?? [1, 1, 1],
    })
    for (const n of matrix.elements) number(n)
    if (node.mesh !== undefined) {
      for (const item of reference(meshes, node.mesh)) {
        vertices += item.vertices
        triangles += item.triangles
        if (
          vertices > limits.vertices ||
          triangles > limits.triangles ||
          parts.length >= limits.primitives
        )
          complex()
        parts.push({ ...item, matrix, node: index, skin: node.skin })
      }
    }
    for (const child of sequence(node.children, limits.nodes))
      visit(child, matrix, depth + 1, index, root)
  }
  for (const root of sequence(chosen.nodes, limits.nodes, true))
    visit(root, new Matrix4(), 1, null, root)
  if (!parts.length) invalid()
  return { parts, vertices, triangles, tree }
}

function descriptors(gltf, accessors, paints) {
  let count = 0
  return sequence(gltf.meshes, limits.nodes, true).map(mesh => {
    if (object(mesh).weights !== undefined) unsupported()
    return sequence(mesh.primitives, limits.primitives, true).map(entry => {
      if (++count > limits.primitives) complex()
      const primitive = object(entry)
      if ((primitive.mode ?? 4) !== 4 || primitive.targets !== undefined) unsupported()
      const attrs = object(primitive.attributes)
      const position = reference(accessors, attrs.POSITION)
      if (position.components !== 3 || position.type !== 5126) invalid()
      const vertices = position.count
      const attributes = {}
      for (const [key, index] of Object.entries(attrs)) {
        if (!fields.includes(key)) unsupported()
        const v = reference(accessors, index)
        if (v.count !== vertices || v.target === 34963) invalid()
        if (key.startsWith('JOINTS_') || key.startsWith('WEIGHTS_')) {
          const joints = key.startsWith('JOINTS_')
          const unsigned = v.type === 5121 || v.type === 5123
          if (
            v.components !== 4 ||
            (joints ? !unsigned || v.normalised : !(v.type === 5126 || (unsigned && v.normalised)))
          )
            malformedRig()
          attributes[key] = v
          continue
        }
        const fixed = key === 'TANGENT' ? 4 : key.startsWith('TEXCOORD') ? 2 : 3
        if (v.components !== fixed && !(key === 'COLOR_0' && v.components === 4)) invalid()
        if (
          v.type !== 5126 &&
          !(
            [5121, 5123].includes(v.type) &&
            v.normalised &&
            (key === 'COLOR_0' || key.startsWith('TEXCOORD'))
          )
        )
          unsupported()
        attributes[key] = v
      }
      if (
        Boolean(attributes.JOINTS_0) !== Boolean(attributes.WEIGHTS_0) ||
        Boolean(attributes.JOINTS_1) !== Boolean(attributes.WEIGHTS_1) ||
        (attributes.JOINTS_1 && !attributes.JOINTS_0)
      )
        malformedRig()
      const indices =
        primitive.indices === undefined ? null : reference(accessors, primitive.indices)
      if (
        indices &&
        (indices.components !== 1 ||
          indices.normalised ||
          ![5121, 5123, 5125].includes(indices.type) ||
          indices.interleaved ||
          indices.target === 34962)
      )
        invalid()
      const triangles = (indices?.count ?? vertices) / 3
      if (!Number.isInteger(triangles) || triangles < 1) invalid()
      const paint = paints.get(primitive.material)
      for (const map of [paint.map, paint.metalMap, paint.normalMap, paint.glowMap, paint.aoMap])
        if (map && !attributes['TEXCOORD_' + map.channel]) invalid()
      return { attributes, vertices, indices, triangles, paint }
    })
  })
}

function geometry(part, reader, bounds) {
  const { matrix, vertices, attributes, indices, paint } = part
  const normalTransform = new Matrix3().getNormalMatrix(matrix)
  const point = new Vector3()
  const mirrored = matrix.determinant() < 0
  const attrs = {}
  let bytes = 0
  for (const [name, v] of Object.entries(attributes)) {
    const c = v.components
    const data = new Float32Array(c * vertices)
    bytes += data.byteLength
    for (let i = 0; i < vertices; i++) {
      const offset = i * c
      for (let j = 0; j < c; j++) {
        const value = reader.value(v, i, j)
        if (name === 'COLOR_0' && (value < 0 || value > 1)) invalid()
        data[offset + j] = value
      }
      if (name === 'POSITION') {
        point.fromArray(data, offset).applyMatrix4(matrix)
        number(point.x)
        number(point.y)
        number(point.z)
        bounds.min.min(point)
        bounds.max.max(point)
        point.toArray(data, offset)
      } else if (name === 'NORMAL' || name === 'TANGENT') {
        point.fromArray(data, offset)
        if (name === 'NORMAL') point.applyNormalMatrix(normalTransform)
        else {
          point.transformDirection(matrix)
          if (mirrored) data[offset + 3] *= -1
        }
        point.toArray(data, offset)
      }
    }
    attrs[name] = data
  }
  const Index = vertices > 65535 ? Uint32Array : Uint16Array
  const order = new Index(part.triangles * 3)
  for (let i = 0; i < order.length; i++) {
    const source = indices ? reader.value(indices, i, 0) : i
    if (source >= vertices) invalid()
    const target = mirrored && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i
    order[target] = source
  }
  const colorSize = attributes.COLOR_0?.components ?? 0
  return { attrs, order, colorSize, paint, bytes: bytes + order.byteLength }
}

export function decodeGLB(source, budget = { pixels: limits.pixels }) {
  const { root, bytes } = container(source)
  const reader = buffers(root, bytes)
  const palette = paints(root, bytes, reader.views, budget)
  const meshes = descriptors(root, reader.accessors, palette)
  const plan = graph(root, meshes)
  if (plan.vertices > (budget.vertices ?? limits.sceneVertices)) complex()
  const rig = readRig(root, reader, plan)
  let allocation = rig?.bytes ?? 0
  for (const part of plan.parts) {
    const indexBytes = part.triangles * 3 * (part.vertices > 65535 ? 4 : 2)
    allocation += indexBytes * (rig ? 2 : 1)
    for (const [name, attr] of Object.entries(part.attributes)) {
      const copies = rig && ['POSITION', 'NORMAL', 'TANGENT'].includes(name) ? 2 : 1
      allocation += part.vertices * attr.components * 4 * copies
    }
  }
  if (allocation > (budget.geometry ?? 24 * 1024 * 1024)) complex()
  const bounds = {
    min: new Vector3(Infinity, Infinity, Infinity),
    max: new Vector3(-Infinity, -Infinity, -Infinity),
  }
  const parts = plan.parts.map((p, index) => {
    const raw = geometry(rig ? { ...p, matrix: new Matrix4() } : p, reader, bounds)
    if (rig) verifyInfluences(raw, rig, index)
    return raw
  })
  const pixels = palette.pixels
  const model = {
    parts,
    bounds,
    vertices: plan.vertices,
    triangles: plan.triangles,
    materials: palette.materials.length,
    images: palette.images.length,
    pixels,
    geometryBytes: parts.reduce((n, p) => n + p.bytes, 0),
  }
  if (rig) embedRig(model, rig)
  const extent = model.bounds.max.clone().sub(model.bounds.min)
  if (Math.max(extent.x, extent.y, extent.z) < 1e-6) invalid()
  return Object.assign(model, { width: extent.x, height: extent.y, depth: extent.z })
}
