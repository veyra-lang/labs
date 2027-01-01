import { Group, Mat3, Mat4, Flat, Standard } from '../render/index.mjs'
import { workspace } from '../render/kernel.mjs'
import { geometrySet, harbour, makeModel } from '../art.mjs'
import { MeshAssets } from '../render/glb.mjs'
import { colours } from '../appearance.mjs'
import { bases } from '../transforms.mjs'
import { ordered, readScene } from '../scene.mjs'
import { bytes, layout } from './pack-bytes.mjs'

export const vertexStride = 40
export const meshLimits = Object.freeze({
  triangles: 400000,
  vertices: 1200000,
  parts: 2048,
  textures: 512,
  pixels: 4194304,
})
const wraps = new Map([
  ['clamp', 33071],
  ['mirror', 33648],
  ['repeat', 10497],
])
const identity = new Mat4()
const clamp = x => Math.max(0, Math.min(1, x))

// A map owns a UV transform and a coordinate channel, both baked per
// vertex. Its pixel data can still be reused by other maps and instances.
function textureTable() {
  const lookup = new Map(),
    textures = []
  let pixels = 0
  function index(map) {
    if (!map) return -1
    const { width, height, data } = map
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
    unlit: m.kind === 'flat',
    metal: m.metalness ?? 0,
    rough: m.roughness ?? 1,
    cutoff: m.alphaTest ?? 0,
    double: m.side === 'both',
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
          : new Mat4().copy(pivot.matrixWorld).invert().multiply(mesh.matrixWorld)
      const material = mesh.material
      const map = material.map
      const uv = map ? geometry.getAttribute(map.channel === 1 ? 'uv1' : 'uv') : null
      if (map && !uv) throw TypeError('The base colour texture needs UV coordinates.')
      jobs.push({
        node,
        role: roles.get(pivot),
        origin: pivot.position.toArray(),
        matrix,
        normals: new Mat3().getNormalMatrix(matrix),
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

// One corner per vertex. Shared vertices are read once for each triangle.
function gather(to, attribute, size, index, first, n) {
  for (let i = 0; i < n; i++) {
    const id = index ? index.getX(first + i) : first + i
    for (let k = 0; k < size; k++) to[size * i + k] = attribute.getComponent(id, k)
  }
}
let kernel
function pack({ jobs, capacity }) {
  // Allocate the flat stream only after all mesh and sampler counts fit.
  const data = new Uint8Array(capacity * vertexStride)
  const parts = []
  const store = (kernel ??= workspace(bytes, layout)),
    { api, points, rows } = store,
    room = points.length / 3,
    packed = new Uint8Array(rows.buffer, rows.byteOffset, rows.byteLength)
  let cursor = 0
  for (const job of jobs) {
    const first = cursor
    const { node, role, origin, position, color, tint, normal, uv, index, map } = job
    store.matrix.set(job.matrix.elements)
    store.upright.set(job.normals.elements)
    store.tint.set([tint.r, tint.g, tint.b, job.opacity])
    if (map) {
      if (map.matrixAutoUpdate) map.updateMatrix()
      store.sheet.set(map.matrix.elements)
    }
    for (let i = 0; i < job.count; i += room) {
      const n = Math.min(room, job.count - i),
        clear = color?.itemSize === 4
      gather(points, position, 3, index, i, n)
      if (normal) gather(store.normals, normal, 3, index, i, n)
      if (map) gather(store.uv, uv, 2, index, i, n)
      // The fourth column stays unused for a colour without opacity.
      if (color) gather(store.tones, color, 4, index, i, n)
      const count = api.pack(n, !!normal, !!map, !!map?.flipY, !!color, clear, parts.length)
      if (count < 0)
        throw RangeError('The scene contains a non-finite vertex or texture coordinate.')
      data.set(packed.subarray(0, count * vertexStride), cursor * vertexStride)
      cursor += count
    }
    const count = cursor - first
    if (!count) throw RangeError('A mesh part contains only zero-area triangles.')
    parts.push({ node, role, first, count, origin, ...job.properties })
  }
  const used = cursor * vertexStride
  const vertices =
    used === data.length
      ? data
      : typeof data.buffer.transferToFixedLength === 'function'
        ? new Uint8Array(data.buffer.transferToFixedLength(used))
        : data.slice(0, used)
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
  const solid = new Standard({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.015,
    flatShading: true,
  })
  const unlit = new Flat({ vertexColors: true })
  const assets = new MeshAssets(),
    table = textureTable(),
    geometries = new Set()
  try {
    const plan = collect(level, nodes, registry, solid, unlit, assets, table, geometries)
    const { vertices, parts } = pack(plan)
    const frames = bases(nodes, level.mode === '2d')
    return {
      vertices,
      parts,
      textures: table.textures,
      palette,
      ...(frames.size ? { bases: nodes.map(n => frames.get(n.id)?.map(Math.fround) ?? null) } : {}),
    }
  } finally {
    for (const geometry of geometries) geometry.dispose()
    assets.dispose()
    registry.dispose()
    solid.dispose()
    unlit.dispose()
  }
}
