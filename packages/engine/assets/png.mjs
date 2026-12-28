import { assetLimits, fail, imageSpace, unpack } from './bounds.mjs'

const signature = [137, 80, 78, 71, 13, 10, 26, 10]
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let x = i
  for (let j = 0; j < 8; j++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1
  return x
})
function crc(bytes, start, end) {
  let x = -1
  for (let i = start; i < end; i++) x = table[(x ^ bytes[i]) & 255] ^ (x >>> 8)
  return (x ^ -1) >>> 0
}
function bad() {
  fail('Damaged PNG. Export the image again.', 'Повреждённый PNG. Сохрани изображение заново.')
}
function paeth(a, b, c) {
  const p = a + b - c
  const x = Math.abs(p - a),
    y = Math.abs(p - b),
    z = Math.abs(p - c)
  return x <= y && x <= z ? a : y <= z ? b : c
}

export function isPNG(bytes) {
  return bytes.length >= 8 && signature.every((v, i) => bytes[i] === v)
}

// No browser image loaders or URL processing. Only the pixel chunks, the
// optional palette and the transparency table influence the result.
export function decodePNG(bytes, budget = { pixels: assetLimits.pixels }) {
  if (!isPNG(bytes) || bytes.length < 45 || bytes.length > assetLimits.fileBytes) bad()
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let width = 0,
    height = 0,
    type = 0,
    depth = 0,
    channels = 0
  let palette,
    alpha,
    finished = false,
    total = 0,
    chunks = 0,
    closed = false
  const payload = []
  for (let i = 8; i < bytes.length;) {
    if (i + 12 > bytes.length || ++chunks > 2048) bad()
    const n = d.getUint32(i)
    const begin = i + 8,
      end = begin + n
    if (end + 4 > bytes.length || crc(bytes, i + 4, end) !== d.getUint32(end)) bad()
    const tag = String.fromCharCode(...bytes.subarray(i + 4, i + 8))
    if (i === 8 && tag !== 'IHDR') bad()
    if (tag !== 'IDAT' && payload.length) closed = true
    if (tag === 'IHDR') {
      if (n !== 13 || i !== 8) bad()
      width = d.getUint32(begin)
      height = d.getUint32(begin + 4)
      imageSpace(width, height, budget)
      depth = bytes[begin + 8]
      type = bytes[begin + 9]
      channels = [1, 0, 3, 1, 2, 0, 4][type]
      if (
        !channels ||
        !(((type === 0 || type === 3) && [1, 2, 4, 8].includes(depth)) || depth === 8) ||
        bytes[begin + 10] !== 0 ||
        bytes[begin + 11] !== 0 ||
        bytes[begin + 12] !== 0
      )
        fail(
          'Export a non-interlaced, 8-bit PNG. RGB, grayscale, indexed colour and alpha are supported.',
          'Сохрани PNG без чересстрочной развёртки, по 8 бит на канал. Можно использовать палитру и прозрачность.',
        )
    } else if (tag === 'PLTE') {
      if (palette || total || !n || n > 768 || n % 3 || (type === 3 && n > 3 * (1 << depth))) bad()
      palette = bytes.subarray(begin, end)
    } else if (tag === 'tRNS') {
      if (
        alpha ||
        total ||
        !n ||
        (type === 3
          ? !palette || n > palette.length / 3
          : type === 0
            ? n !== 2
            : type === 2
              ? n !== 6
              : true)
      )
        bad()
      alpha = bytes.subarray(begin, end)
    } else if (tag === 'IDAT') {
      if (closed || (type === 3 && !palette)) bad()
      payload.push(bytes.subarray(begin, end))
      total += n
    } else if (tag === 'IEND') {
      if (!total || n !== 0 || end + 4 !== bytes.length) bad()
      finished = true
    } else if (['acTL', 'fcTL', 'fdAT'].includes(tag)) {
      fail('Use a single static PNG frame.', 'Выбери один неподвижный кадр PNG.')
    } else if (!/^[a-z][A-Za-z]{3}$/.test(tag)) bad()
    i = end + 4
  }
  if (!finished) bad()
  const encoded = new Uint8Array(total)
  let used = 0
  for (const part of payload) {
    encoded.set(part, used)
    used += part.length
  }
  const rowBytes = Math.ceil((width * channels * depth) / 8)
  const stride = Math.ceil((channels * depth) / 8)
  const data = unpack(
    encoded,
    (rowBytes + 1) * height,
    4 * assetLimits.pixels + assetLimits.imageEdge,
  )
  const pixels = new Uint8Array(width * height * 4)
  const maximum = (1 << depth) - 1
  for (let y = 0; y < height; y++) {
    const start = y * (rowBytes + 1) + 1
    const filter = data[start - 1]
    if (filter > 4) bad()
    for (let j = 0; j < rowBytes; j++) {
      const i = start + j
      const a = j >= stride ? data[i - stride] : 0
      const b = y ? data[i - rowBytes - 1] : 0
      const c = y && j >= stride ? data[i - rowBytes - 1 - stride] : 0
      if (filter === 1) data[i] += a
      else if (filter === 2) data[i] += b
      else if (filter === 3) data[i] += (a + b) >> 1
      else if (filter === 4) data[i] += paeth(a, b, c)
    }
    for (let x = 0; x < width; x++) {
      const pixel = 4 * (y * width + x)
      const i = start + Math.floor((x * channels * depth) / 8)
      const value = depth === 8 ? data[i] : (data[i] >> (8 - depth - ((x * depth) % 8))) & maximum
      if (type === 3) {
        if (value * 3 >= palette.length) bad()
        pixels[pixel] = palette[value * 3]
        pixels[pixel + 1] = palette[value * 3 + 1]
        pixels[pixel + 2] = palette[value * 3 + 2]
        pixels[pixel + 3] = alpha?.[value] ?? 255
      } else if (type === 0 || type === 4) {
        pixels[pixel] = pixels[pixel + 1] = pixels[pixel + 2] = Math.round((255 * value) / maximum)
        pixels[pixel + 3] =
          type === 4 ? data[i + 1] : alpha && value === alpha[1] + 256 * alpha[0] ? 0 : 255
      } else {
        pixels[pixel] = data[i]
        pixels[pixel + 1] = data[i + 1]
        pixels[pixel + 2] = data[i + 2]
        pixels[pixel + 3] =
          type === 6
            ? data[i + 3]
            : alpha &&
                data[i] === 256 * alpha[0] + alpha[1] &&
                data[i + 1] === 256 * alpha[2] + alpha[3] &&
                data[i + 2] === 256 * alpha[4] + alpha[5]
              ? 0
              : 255
      }
    }
  }
  return { width, height, pixels }
}
