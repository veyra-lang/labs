import { Inflate } from 'fflate'

const MiB = 1024 * 1024
// Bound each representation separately. A short file can still describe
// a large pixel surface, many instances or a much larger decoded buffer.
export const assetLimits = Object.freeze({
  files: 16,
  fileBytes: 6 * MiB,
  sourceBytes: 10 * MiB,
  packedBytes: 2 * MiB,
  sceneBytes: 6 * MiB,
  imageEdge: 2048,
  pixels: 4 * MiB,
  nodes: 256,
  views: 2048,
  accessors: 2048,
  materials: 128,
  primitives: 256,
  vertices: 160000,
  triangles: 100000,
  sceneVertices: 300000,
  sceneTriangles: 400000,
  draws: 1024,
  clips: 32,
  clipSeconds: 3600,
  tracks: 512,
  keyframes: 65536,
  skins: 16,
  joints: 128,
  scenePoses: 64,
  poseVertices: 160000,
  poseTriangles: 100000,
  poseNodes: 4096,
  poseTracks: 4096,
})

export class AssetError extends Error {
  constructor(message, ru) {
    super(message)
    this.name = 'AssetError'
    this.ru = ru
  }
}
export function fail(en, ru) {
  throw new AssetError(en, ru)
}
export function invalid(message = 'Damaged file.', ru = 'Повреждённый файл.') {
  fail(message, ru)
}
export function storageError() {
  fail(
    'Keep the scene within 16 files, 10 MiB of source data and 2 MiB after packing.',
    'В сцене помещается до 16 файлов, 10 МиБ исходных данных и 2 МиБ после сжатия.',
  )
}
export function imageSpace(width, height, left) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > assetLimits.imageEdge ||
    height > assetLimits.imageEdge ||
    width * height > left.pixels
  )
    fail(
      'Use images up to 2,048 px per side and 4,194,304 pixels across the scene.',
      'Сторона изображения не больше 2048 пикселей. В сцене помещается до 4 194 304 пикселей.',
    )
  left.pixels -= width * height
}

function adler32(data) {
  let a = 1,
    b = 0
  for (let offset = 0; offset < data.length; offset += 4096) {
    const end = Math.min(offset + 4096, data.length)
    for (let i = offset; i < end; i++) {
      a += data[i]
      b += a
    }
    a %= 65521
    b %= 65521
  }
  return ((b << 16) | a) >>> 0
}

// Supply a fixed destination and feed short slices. Abort the stream at
// the first overrun. A false size declaration cannot expand the target.
export function unpack(bytes, size, maximum) {
  const corrupt = () =>
    invalid('Invalid compressed data or size.', 'Неверные сжатые данные или размер.')
  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > maximum ||
    bytes.length < 8 ||
    (bytes[0] & 15) !== 8 ||
    bytes[0] >> 4 > 7 ||
    (bytes[1] & 32) !== 0 ||
    (bytes[0] * 256 + bytes[1]) % 31 !== 0
  )
    corrupt()
  const output = new Uint8Array(size)
  let written = 0
  const stream = new Inflate(chunk => {
    if (chunk.length > size - written) corrupt()
    output.set(chunk, written)
    written += chunk.length
  })
  const end = bytes.length - 4
  try {
    for (let i = 2; i < end; i += 1024)
      stream.push(bytes.subarray(i, Math.min(end, i + 1024)), i + 1024 >= end)
  } catch {
    corrupt()
  }
  const checksum = new DataView(bytes.buffer, bytes.byteOffset + end, 4).getUint32(0)
  if (written !== size || adler32(output) !== checksum) corrupt()
  return output
}

export function asBase64(bytes) {
  const parts = []
  for (let i = 0; i < bytes.length; i += 16384)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 16384)))
  return btoa(parts.join(''))
}
export function packedLength(data) {
  if (
    typeof data !== 'string' ||
    !data.length ||
    data.length % 4 ||
    data.length > 4 * Math.ceil(assetLimits.packedBytes / 3)
  )
    storageError()
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    invalid('Expected embedded base64 data.', 'Нужны встроенные данные base64.')
  return (data.length / 4) * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
}
export function fromBase64(data) {
  if (packedLength(data) > assetLimits.packedBytes) storageError()
  let text
  try {
    text = atob(data)
  } catch {
    invalid()
  }
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}
