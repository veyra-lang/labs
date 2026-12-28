import {
  ClampToEdgeWrapping,
  DoubleSide,
  Group,
  Matrix3,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  RepeatWrapping,
  Vector2,
  Vector3,
} from 'three'
import { geometrySet, harbour, makeModel } from '../art.mjs'
import { MeshAssets } from '../assets/webgl.mjs'
import { colours } from '../appearance.mjs'
import { ordered, readScene } from '../scene.mjs'

export const vertexStride = 40
export const meshLimits = Object.freeze({
  triangles: 400000,
  vertices: 1200000,
  parts: 2048,
  textures: 512,
  pixels: 4194304,
})
const wraps = new Map([
  [ClampToEdgeWrapping, 33071],
  [MirroredRepeatWrapping, 33648],
  [RepeatWrapping, 10497],
])
const identity = new Matrix4()
const clamp = x => Math.max(0, Math.min(1, x))
const byte = x => Math.round(clamp(x) * 255)
const srgb = value =>
  byte(value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055)
function finite(v) {
  const n = Math.fround(v)
  if (!Number.isFinite(n))
    throw RangeError('The scene contains a non-finite vertex or texture coordinate.')
  return n
}

// A map owns a UV transform and a coordinate channel, both baked per
// vertex. Its pixel data can still be reused by other maps and instances.
function textureTable() {
  const lookup = new Map(),
    textures = []
  let pixels = 0
  function index(map) {
    if (!map) return -1
    const { width, height, data } = map.image
    const wrapS = wraps.get(map.wrapS),
      wrapT = wraps.get(map.wrapT)
    if (!wrapS || !wrapT || !(data instanceof Uint8Array) || data.length !== width * height * 4)
      throw TypeError('Expected an embedded RGBA image with a supported sampler.')
    let entries = lookup.get(data)
    if (!entries) lookup.set(data, (entries = new Map()))
    const key = wrapS + ',' + wrapT
    if (entries.has(key)) return entries.get(key)
    pixels += width * height
    if (pixels > meshLimits.pixels || textures.length >= meshLimits.textures)
      throw RangeError(
        'Scene textures exceed 4,194,304 RGBA pixels or 512 image and wrap combinations.',
      )
    const id = textures.length
    textures.push({ width, height, pixels: new Uint8Array(data), wrapS, wrapT })
    entries.set(key, id)
    return id
  }
  return { textures, index }
}

function materialInfo(m, table) {
  if (Array.isArray(m)) throw TypeError('Each mesh must use one material.')
  return {
    texture: table.index(m.map),
    unlit: !!m.isMeshBasicMaterial,
    metal: m.metalness ?? 0,
    rough: m.roughness ?? 1,
    cutoff: m.alphaTest ?? 0,
    double: m.side === DoubleSide,
    blend: m.transparent,
    emissive: m.emissive
      ? m.emissive.toArray().map(c => clamp(c * m.emissiveIntensity))
      : [0, 0, 0],
  }
}

// A runtime transform replaces each moving pivot. Descendants with static
// transforms are folded into that pivot's local coordinates. The two feet
// and scarf are children of body, never children of the world-space root.
function pivots(item) {
  const map = new Map([[item.group, 'root']])
  for (const key of ['body', 'scarf', 'light', 'flag', 'portal', 'rotor'])
    if (item[key]) map.set(item[key], key)
  if (item.feet) {
    map.set(item.feet[0], 'leftFoot')
    map.set(item.feet[1], 'rightFoot')
  }
  return map
}
function collect(level, nodes, registry, solid, unlit, assets, table, geometries) {
  const jobs = []
  let capacity = 0
  function visit(base, node, roles) {
    base.updateMatrixWorld(true)
    base.traverse(mesh => {
      if (!mesh.isMesh) return
      const geometry = mesh.geometry
      if (node < 0 || !nodes[node].asset) geometries.add(geometry)
      const position = geometry.getAttribute('position')
      const count = geometry.index?.count ?? position?.count
      if (!count || count % 3 !== 0 || position.itemSize !== 3)
        throw TypeError('Expected a triangle mesh.')
      capacity += count
      if (capacity > meshLimits.vertices || jobs.length >= meshLimits.parts)
        throw RangeError(
          'The mesh export fits 400,000 triangles and 2,048 parts including scenery. Simplify the models or place fewer copies.',
        )
      let pivot = mesh
      while (pivot && !roles.has(pivot)) pivot = pivot.parent
      if (!pivot) throw TypeError('A scene mesh has no animation root.')
      const matrix =
        pivot === mesh
          ? identity
          : new Matrix4().copy(pivot.matrixWorld).invert().multiply(mesh.matrixWorld)
      const material = mesh.material
      const map = material.map
      if (map?.matrixAutoUpdate) map.updateMatrix()
      const uv = map ? geometry.getAttribute(map.channel === 1 ? 'uv1' : 'uv') : null
      if (map && !uv) throw TypeError('The base colour texture needs UV coordinates.')
      jobs.push({
        node,
        role: roles.get(pivot),
        origin: pivot.position.toArray(),
        matrix,
        normals: new Matrix3().getNormalMatrix(matrix),
        count,
        position,
        index: geometry.index,
        normal: geometry.getAttribute('normal'),
        color: material.vertexColors ? geometry.getAttribute('color') : null,
        tint: material.color,
        opacity: material.opacity,
        uv,
        map,
        properties: materialInfo(material, table),
      })
    })
  }
  assets.setup(level, nodes)
  for (const [index, n] of nodes.entries()) {
    if (n.kind === 'group') continue
    const asset = assets.get(n.asset)
    const item = asset ? { group: asset.instance(n) } : makeModel(n, index, registry, solid, unlit)
    visit(item.group, index, pivots(item))
  }
  if ((level.appearance?.backdrop ?? 'classic') === 'classic') {
    const layer = new Group()
    const boats = harbour(layer, registry, solid, level.theme)
    visit(
      layer,
      -1,
      new Map([
        [layer, 'shore'],
        [boats, 'boats'],
      ]),
    )
  }
  return { jobs, capacity }
}

function pack({ jobs, capacity }) {
  // Allocate the flat stream only after all mesh and sampler counts fit.
  const data = new Uint8Array(capacity * vertexStride)
  const out = new DataView(data.buffer)
  const parts = []
  const positions = [new Vector3(), new Vector3(), new Vector3()]
  const indices = [0, 0, 0]
  const ab = new Vector3(),
    ac = new Vector3(),
    face = new Vector3(),
    unit = new Vector3()
  const uv = new Vector2()
  let cursor = 0
  for (const job of jobs) {
    const first = cursor
    const { node, role, origin, position, color, tint, normal, index, map } = job
    for (let i = 0; i < job.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const id = (indices[j] = index ? index.getX(i + j) : i + j)
        const v = positions[j].fromBufferAttribute(position, id).applyMatrix4(job.matrix)
        v.set(finite(v.x), finite(v.y), finite(v.z))
      }
      const [a, b, c] = positions
      face.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a))
      if (!face.lengthSq()) continue
      face.normalize()
      for (let j = 0; j < 3; j++) {
        const n = indices[j],
          p = positions[j]
        if (normal) unit.fromBufferAttribute(normal, n).applyMatrix3(job.normals)
        if (!normal || !unit.lengthSq()) unit.copy(face)
        else unit.normalize()
        if (map) {
          uv.fromBufferAttribute(job.uv, n).applyMatrix3(map.matrix)
          if (map.flipY) uv.y = 1 - uv.y
        } else uv.set(0, 0)
        const offset = cursor * vertexStride
        out.setFloat32(offset, p.x, true)
        out.setFloat32(offset + 4, p.y, true)
        out.setFloat32(offset + 8, p.z, true)
        out.setFloat32(offset + 12, finite(unit.x), true)
        out.setFloat32(offset + 16, finite(unit.y), true)
        out.setFloat32(offset + 20, finite(unit.z), true)
        out.setFloat32(offset + 24, finite(uv.x), true)
        out.setFloat32(offset + 28, finite(uv.y), true)
        data[offset + 32] = srgb(tint.r * (color ? color.getX(n) : 1))
        data[offset + 33] = srgb(tint.g * (color ? color.getY(n) : 1))
        data[offset + 34] = srgb(tint.b * (color ? color.getZ(n) : 1))
        data[offset + 35] = byte(job.opacity * (color?.itemSize === 4 ? color.getW(n) : 1))
        out.setUint32(offset + 36, parts.length, true)
        cursor++
      }
    }
    const count = cursor - first
    if (!count) throw RangeError('A mesh part contains only zero-area triangles.')
    parts.push({ node, role, first, count, origin, ...job.properties })
  }
  const bytes = cursor * vertexStride
  const vertices =
    bytes === data.length
      ? data
      : typeof data.buffer.transferToFixedLength === 'function'
        ? new Uint8Array(data.buffer.transferToFixedLength(bytes))
        : data.slice(0, bytes)
  return { vertices, parts }
}

export function bakeScene(input) {
  const level = readScene(input)
  if (level.nodes.some(n => n.clip && n.clip.mode !== 'pose')) {
    throw new RangeError(
      'Desktop export needs a fixed GLB pose. Choose a held pose or disable the clip for every animated model before building.',
    )
  }
  const nodes = ordered(level),
    palette = colours(level)
  const registry = geometrySet()
  const solid = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.015,
    flatShading: true,
  })
  const unlit = new MeshBasicMaterial({ vertexColors: true })
  const assets = new MeshAssets(),
    table = textureTable(),
    geometries = new Set()
  try {
    const plan = collect(level, nodes, registry, solid, unlit, assets, table, geometries)
    const { vertices, parts } = pack(plan)
    return { vertices, parts, textures: table.textures, palette }
  } finally {
    for (const geometry of geometries) geometry.dispose()
    assets.dispose()
    registry.dispose()
    solid.dispose()
    unlit.dispose()
  }
}
