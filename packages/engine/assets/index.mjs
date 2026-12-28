import { zlibSync } from 'fflate'
import {
  assetLimits as limits,
  fail,
  invalid,
  storageError,
  asBase64,
  packedLength,
  fromBase64,
  unpack,
} from './bounds.mjs'
import { decodeGLB, screenJSON } from './glb.mjs'
import { embeddedGLB } from './embedded.mjs'
import { decodePNG, isPNG } from './png.mjs'
import { readClip, accountPose, poseBudget } from './clips.mjs'
export { AssetError, assetLimits } from './bounds.mjs'
export { createPose } from './pose.mjs'
export { modelFrame, frozenClip, remapClip } from './clips.mjs'
const empty = Object.freeze([])

// Only small immutable summaries follow scene copies. Meshes, pixels and
// textures are owned by a view and can be released independently of Undo.
const verified = new WeakMap()
const ids = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const recordKeys = new Set(['id', 'name', 'kind', 'bytes', 'data'])
function title(id, name) {
  if (typeof id !== 'string' || !ids.test(id))
    invalid('Invalid asset ID.', 'Неверный идентификатор файла.')
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 96 ||
    /[\x00-\x1f\x7f<>/\\]/.test(name)
  )
    invalid(
      'Use a filename up to 96 characters, without paths.',
      'Выбери имя длиной до 96 символов без пути к файлу.',
    )
}
function checkSize(n) {
  if (!Number.isSafeInteger(n) || n < 8 || n > limits.fileBytes)
    fail(
      'Choose a GLB or PNG from 8 bytes to 6 MiB.',
      'Выбери GLB или PNG размером от 8 байт до 6 МиБ.',
    )
}
function readHeader(source) {
  if (
    !source ||
    typeof source !== 'object' ||
    Array.isArray(source) ||
    Object.keys(source).some(k => !recordKeys.has(k))
  )
    invalid(
      'Expected embedded asset data without extra fields or links.',
      'Нужны встроенные данные без дополнительных полей и ссылок.',
    )
  const { id, name, kind, bytes, data } = source
  title(id, name)
  if (kind !== 'png' && kind !== 'glb')
    invalid('Only GLB and PNG assets are supported.', 'Поддерживаются только файлы GLB и PNG.')
  checkSize(bytes)
  return { id, name, kind, bytes, data }
}
function raw(record) {
  return unpack(fromBase64(record.data), record.bytes, limits.fileBytes)
}
function packet(bytes, kind, budget) {
  if (kind === 'png') {
    const image = decodePNG(bytes, budget)
    return { ...image, kind, area: image.width * image.height, depth: 0 }
  }
  return Object.assign(decodeGLB(bytes, budget), { kind })
}
function summary(model, bytes, packedBytes) {
  const sprite = model.kind === 'png'
  return Object.freeze({
    kind: model.kind,
    bytes,
    packedBytes,
    width: model.width,
    height: model.height,
    depth: model.depth,
    pixels: sprite ? model.area : model.pixels,
    images: sprite ? 1 : model.images,
    vertices: sprite ? 4 : model.vertices,
    triangles: sprite ? 2 : model.triangles,
    parts: sprite ? 1 : model.parts.length,
    materials: sprite ? 1 : model.materials,
    geometryBytes: sprite ? 0 : model.geometryBytes,
    clips: model.clips ?? empty,
    skins: model.skins ?? 0,
    joints: model.joints ?? 0,
    poseNodes: model.poseNodes ?? 0,
    poseBytes: model.poseBytes ?? 0,
  })
}
function remember(item, stats) {
  verified.set(item, { data: item.data, stats })
}
function readOne(header, input, left) {
  const memo = verified.get(input)
  let info
  if (
    memo &&
    memo.data === header.data &&
    memo.stats.kind === header.kind &&
    memo.stats.bytes === header.bytes
  ) {
    info = memo.stats
    if (info.pixels > left.pixels) imageBudget()
    left.pixels -= info.pixels
  } else {
    const model = packet(raw(header), header.kind, left)
    info = summary(model, header.bytes, packedLength(header.data))
    remember(input, info)
  }
  left.vertices -= info.vertices
  left.geometry -= info.geometryBytes
  if (left.vertices < 0 || left.geometry < 0) geometryBudget()
  remember(header, info)
  return info
}
function geometryBudget() {
  fail(
    'Use fewer mesh instances. The scene supports 300,000 stored vertices, 400,000 visible triangles and 1,024 parts.',
    'Уменьши число копий. Сцена вмещает 300 000 вершин, 400 000 треугольников с учётом копий и 1024 части.',
  )
}
function imageBudget() {
  fail(
    'Reduce the texture size. The scene limit is 4,194,304 pixels.',
    'Уменьши разрешение текстур. Лимит сцены — 4 194 304 пикселя.',
  )
}
function budget() {
  return { pixels: limits.pixels, vertices: limits.sceneVertices, geometry: 24 * 1024 * 1024 }
}

export function importAsset(input, { id = 'art1', name } = {}) {
  if (!(input instanceof ArrayBuffer || input instanceof Uint8Array))
    throw TypeError('Expected an ArrayBuffer or Uint8Array.')
  checkSize(input.byteLength)
  let bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (typeof name === 'string' && /\.gltf$/i.test(name)) {
    title(id, name)
    bytes = embeddedGLB(bytes, screenJSON)
    name = name.slice(0, -5) + '.glb'
  }
  const kind = isPNG(bytes)
    ? 'png'
    : String.fromCharCode(...bytes.subarray(0, 4)) === 'glTF'
      ? 'glb'
      : null
  if (!kind)
    fail(
      'Choose a PNG sprite or a self-contained glTF 2.0 model (.glb or .gltf).',
      'Выбери спрайт PNG или модель glTF 2.0 со встроенными данными (.glb или .gltf).',
    )
  name ??= id + '.' + kind
  title(id, name)
  const model = packet(bytes, kind, budget())
  const compressed = zlibSync(bytes, { level: 6, mem: 6 })
  if (compressed.length > limits.packedBytes) storageError()
  const asset = { id, name, kind, bytes: bytes.length, data: asBase64(compressed) }
  remember(asset, summary(model, bytes.length, compressed.length))
  return asset
}

// Validate all declared sizes before opening a single compressed stream.
export function readAssets(input = [], nodes = []) {
  if (!Array.isArray(input) || input.length > limits.files) storageError()
  const records = [],
    seen = new Set()
  let bytes = 0,
    packed = 0
  for (const entry of input) {
    const header = readHeader(entry)
    bytes += header.bytes
    const memo = verified.get(entry)
    packed += memo && memo.data === header.data ? memo.stats.packedBytes : packedLength(header.data)
    if (bytes > limits.sourceBytes || packed > limits.packedBytes) storageError()
    if (seen.has(header.id))
      invalid('Each asset needs a unique ID.', 'Каждому файлу нужен свой идентификатор.')
    seen.add(header.id)
    records.push(header)
  }
  const left = budget()
  const descriptions = new Map()
  for (const [i, record] of records.entries())
    descriptions.set(record.id, readOne(record, input[i], left))
  let triangles = 0,
    draws = 0
  const poses = poseBudget()
  for (const n of nodes) {
    if (n.asset === undefined && n.clip === undefined) continue
    const info = descriptions.get(n.asset)
    if (!info)
      invalid('An object refers to a missing asset.', 'Объект ссылается на отсутствующий файл.')
    if (n.clip !== undefined) {
      readClip(n.clip, n.kind, info)
      accountPose(poses, info)
    }
    triangles += info.triangles
    draws += info.parts
    if (triangles > limits.sceneTriangles || draws > limits.draws) geometryBudget()
  }
  return records
}

export function assetInfo(input) {
  const header = readHeader(input)
  return readOne(header, input, budget())
}
export function assetBytes(input) {
  const [record] = readAssets([input])
  return raw(record)
}
export function decodeAsset(input) {
  const header = readHeader(input)
  return packet(raw(header), header.kind, budget())
}

export function visualFields(kind, source, identifier) {
  if (source.asset === undefined || source.asset === null) {
    if (source.clip !== undefined)
      fail('Choose a GLB before selecting a clip.', 'Для выбора анимации нужна модель GLB.')
    return {}
  }
  if (kind === 'group')
    fail('Apply the asset to an object in the group.', 'Назначь файл одному из объектов в группе.')
  const result = { asset: identifier(source.asset) }
  if (source.clip !== undefined) result.clip = readClip(source.clip, kind)
  for (const key of ['rotationX', 'rotationY', 'rotationZ', 'scale']) {
    const v = source[key]
    if (v === undefined) continue
    const scale = key === 'scale'
    if (!Number.isFinite(v) || (scale ? v < 0.05 || v > 12 : Math.abs(v) > 360))
      fail(
        'Use scale 0.05–12 and angles between −360° and 360°.',
        'Масштаб от 0,05 до 12. Углы от −360° до 360°.',
      )
    if (v !== (scale ? 1 : 0)) result[key] = v
  }
  return result
}
