import { assetLimits as limits, fail } from './bounds.mjs'

function damaged() {
  fail(
    'Invalid embedded glTF. Include the geometry and PNG textures as base64 data in the same file.',
    'Некорректный glTF. Встрой геометрию и текстуры PNG в этот же файл в формате base64.',
  )
}
function external() {
  fail(
    'Only embedded glTF is supported. Choose a self-contained .glb or embed each binary buffer and PNG as base64.',
    'Выбери один файл .glb или .gltf со встроенными данными. Отдельные .bin и внешние изображения не загружаются.',
  )
}
function complex() {
  fail(
    'Keep the file below 6 MiB and the model description below 512 KiB.',
    'Размер файла до 6 МиБ. Описание модели без двоичных данных — до 512 КиБ.',
  )
}

export function packGLB(doc, parts) {
  const json = new TextEncoder().encode(JSON.stringify(doc))
  const length = (json.length + 3) & ~3
  const size = doc.buffers[0].byteLength
  if (length > 524288 || size + length + 28 > limits.fileBytes) complex()
  const bytes = new Uint8Array(28 + length + size)
  const data = new DataView(bytes.buffer)
  for (const [offset, value] of [
    [0, 0x46546c67],
    [4, 2],
    [8, bytes.length],
    [12, length],
    [16, 0x4e4f534a],
    [20 + length, size],
    [24 + length, 0x004e4942],
  ])
    data.setUint32(offset, value, true)
  bytes.fill(32, 20, 20 + length)
  bytes.set(json, 20)
  for (const [offset, part] of parts) bytes.set(part, 28 + length + offset)
  return bytes
}

// The glTF document can be larger than GLB metadata because the binary
// data sits in JSON strings. Bound nesting and collection expansion before
// JSON.parse, then enforce the usual metadata ceiling after conversion.
function document(bytes) {
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    damaged()
  }
  let depth = 0,
    quoted = false,
    fields = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
      continue
    }
    if (c === '"') quoted = true
    else if (c === '[' || c === '{') {
      fields++
      if (++depth > 32) complex()
    } else if (c === ']' || c === '}') depth--
    else if (c === ',') fields++
    if (fields > 100000) complex()
  }
  try {
    return JSON.parse(text)
  } catch {
    damaged()
  }
}

function data(value, png = false) {
  if (typeof value !== 'string') external()
  const head = png
    ? /^data:image\/png;base64,/i
    : /^data:application\/(?:octet-stream|gltf-buffer);base64,/i
  const prefix = value.match(head)
  if (!prefix) external()
  const encoded = value.slice(prefix[0].length)
  if (!encoded.length || encoded.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) damaged()
  const length =
    (encoded.length / 4) * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0)
  return { encoded, length }
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function embeddedGLB(bytes, screen) {
  if (bytes.byteLength > limits.fileBytes) complex()
  const doc = document(bytes)
  if (
    !object(doc) ||
    !Array.isArray(doc.buffers) ||
    !doc.buffers.length ||
    !Array.isArray(doc.bufferViews) ||
    (doc.images !== undefined && !Array.isArray(doc.images))
  )
    damaged()
  if (
    doc.buffers.length > 32 ||
    doc.bufferViews.length > limits.views ||
    (doc.images?.length ?? 0) > 16
  )
    complex()
  const chunks = []
  let size = 0
  function reserve(part) {
    const offset = size
    size += (part.length + 3) & ~3
    if (size > limits.fileBytes) complex()
    chunks.push([offset, part.encoded])
    return offset
  }
  const offsets = doc.buffers.map(v => {
    if (!object(v)) damaged()
    const block = data(v.uri)
    if (v.byteLength !== block.length) damaged()
    delete v.uri
    return reserve(block)
  })
  // Verify every range against its original buffer before joining them.
  // A bad range must not reach a neighbour's bytes after relocation.
  for (const view of doc.bufferViews) {
    if (
      !object(view) ||
      !Number.isInteger(view.buffer) ||
      view.buffer < 0 ||
      view.buffer >= offsets.length
    )
      damaged()
    const start = view.byteOffset === undefined ? 0 : view.byteOffset
    const length = view.byteLength
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(length) ||
      length < 1 ||
      start + length > doc.buffers[view.buffer].byteLength
    )
      damaged()
    view.byteOffset = offsets[view.buffer] + start
    view.buffer = 0
  }
  const originalCount = doc.bufferViews.length
  if (!Array.isArray(doc.accessors) || doc.accessors.length > limits.accessors) damaged()
  for (const item of [...doc.accessors, ...(doc.images ?? [])]) {
    if (!object(item)) damaged()
    const id = item.bufferView
    if (id !== undefined && (!Number.isInteger(id) || id < 0 || id >= originalCount)) damaged()
  }
  for (const image of doc.images ?? []) {
    if (!object(image)) damaged()
    if (image.uri === undefined) continue
    if (
      image.bufferView !== undefined ||
      (image.mimeType !== undefined && image.mimeType !== 'image/png')
    )
      damaged()
    const block = data(image.uri, true)
    delete image.uri
    image.mimeType = 'image/png'
    image.bufferView = doc.bufferViews.length
    if (image.bufferView >= limits.views) complex()
    doc.bufferViews.push({ buffer: 0, byteOffset: reserve(block), byteLength: block.length })
  }
  // Inspect even metadata on the source buffers that will be discarded.
  screen(doc)
  doc.buffers = [{ byteLength: size }]
  const parts = chunks.map(([offset, raw]) => {
    let text
    try {
      text = atob(raw)
    } catch {
      damaged()
    }
    const bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
    return [offset, bytes]
  })
  return packGLB(doc, parts)
}
