import { crc32, deflateSync } from 'node:zlib'

function chunk(tag, data) {
  const block = Buffer.alloc(12 + data.length)
  block.writeUInt32BE(data.length)
  block.write(tag, 4)
  data.copy(block, 8)
  block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4)
  return block
}

export function png(width, height, rows, { type = 6, depth = 8, extras = [], interlace = 0 } = {}) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = depth
  header[9] = type
  header[12] = interlace
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    ...extras.map(([tag, bytes]) => chunk(tag, bytes)),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// An asymmetric paper sun with an actual transparent centre. The two
// coloured rays also make accidental flips and missing rotations visible.
export function sprite(style = 'ring', size = 96) {
  const width = 4 * size + 1
  const pixels = Buffer.alloc(width * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size - 0.5
      const r = Math.hypot(u, v),
        angle = Math.atan2(v, u)
      const p = y * width + 1 + x * 4
      let color
      if (style === 'solid') color = [36, 224, 184, 255]
      else if (style === 'flag') color = x < size / 2 ? [250, 238, 169, 255] : [230, 56, 89, 255]
      else if (r < 0.205 || r > 0.418 + 0.078 * Math.cos(8 * angle)) color = [0, 0, 0, 0]
      else if (r < 0.255) color = [253, 233, 168, 158]
      else if (Math.abs(angle + 0.5 * Math.PI) < 0.21) color = [230, 41, 97, 255]
      else color = style === 'blue' ? [40, 102, 243, 255] : [255, 139, 36, 255]
      pixels.set(color, p)
    }
  return png(size, size, pixels)
}

export function glb(doc, bin) {
  const bytes = Buffer.from(JSON.stringify(doc), 'utf8')
  const json = Buffer.alloc((bytes.length + 3) & ~3, 32)
  bytes.copy(json)
  const data = Buffer.alloc((bin.length + 3) & ~3)
  Buffer.from(bin).copy(data)
  const file = Buffer.alloc(28 + json.length + data.length)
  file.write('glTF', 0)
  file.writeUInt32LE(2, 4)
  file.writeUInt32LE(file.length, 8)
  file.writeUInt32LE(json.length, 12)
  file.write('JSON', 16)
  json.copy(file, 20)
  file.writeUInt32LE(data.length, 20 + json.length)
  file.write('BIN', 24 + json.length)
  data.copy(file, 28 + json.length)
  return file
}

export function readGLB(file) {
  const start = 20 + file.readUInt32LE(12)
  return { doc: JSON.parse(file.toString('utf8', 20, start)), bin: file.subarray(start + 8) }
}

export function boat(edit = () => {}) {
  const doc = {
    asset: { version: '2.0', generator: 'Veyra local test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { children: [1, 2], translation: [3, 2, -1] },
      { name: 'Hull', mesh: 0 },
      { name: 'Canvas', mesh: 1 },
    ],
    meshes: [{ primitives: [] }, { primitives: [] }],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  }
  const bytes = []
  let length = 0
  function buffer(data, target) {
    if (length % 4) {
      bytes.push(Buffer.alloc(4 - (length % 4)))
      length += 4 - (length % 4)
    }
    const id = doc.bufferViews.length
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: length,
      byteLength: data.length,
      ...(target && { target }),
    })
    bytes.push(data)
    length += data.length
    return id
  }
  function attribute(values, n) {
    const data = new Float32Array(values)
    const id = doc.accessors.length
    const axes = Array.from({ length: n }, (_, i) => data.filter((_, k) => k % n === i))
    doc.accessors.push({
      bufferView: buffer(Buffer.from(data.buffer), 34962),
      componentType: 5126,
      count: data.length / n,
      type: 'VEC' + n,
      min: axes.map(x => Math.min(...x)),
      max: axes.map(x => Math.max(...x)),
    })
    return id
  }
  const material = (color, texture = false) => {
    const id = doc.materials.length
    const p = { baseColorFactor: color, metallicFactor: 0.1, roughnessFactor: 0.78 }
    if (texture) p.baseColorTexture = { index: 0 }
    doc.materials.push({ pbrMetallicRoughness: p, doubleSided: true })
    return id
  }
  function part(mesh, positions, indices, material, uv) {
    const attributes = { POSITION: attribute(positions, 3) }
    if (uv) attributes.TEXCOORD_0 = attribute(uv, 2)
    const index = doc.accessors.length
    doc.accessors.push({
      bufferView: buffer(Buffer.from(new Uint16Array(indices).buffer), 34963),
      componentType: 5123,
      count: indices.length,
      type: 'SCALAR',
    })
    doc.meshes[mesh].primitives.push({ attributes, indices: index, material })
  }
  const base = material([0.036, 0.39, 0.45, 1])
  part(
    0,
    [
      -1, 0.35, 0.33, 1, 0.35, 0.33, 0.68, 0, 0.24, -0.67, 0, 0.24, -1, 0.35, -0.33, 1, 0.35, -0.33,
      0.68, 0, -0.24, -0.67, 0, -0.24,
    ],
    [
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3,
      7, 6, 3, 6, 2,
    ],
    base,
  )
  part(
    1,
    [-0.14, 0.42, 0, -0.14, 1.93, 0, 0.84, 0.42, 0],
    [0, 2, 1],
    material([1, 1, 1, 1], true),
    [0, 1, 0, 0, 1, 1],
  )
  part(1, [-0.22, 0.42, 0, -0.22, 1.77, 0, -0.93, 0.42, 0], [0, 1, 2], material([1, 0.07, 0.02, 1]))
  part(
    1,
    [-0.19, 0.33, 0.03, -0.15, 0.33, 0.03, -0.15, 1.97, 0.03, -0.19, 1.97, 0.03],
    [0, 1, 2, 0, 2, 3],
    material([0.11, 0.055, 0.04, 1]),
  )
  doc.images = [{ bufferView: buffer(sprite('flag', 8)), mimeType: 'image/png' }]
  doc.textures = [{ source: 0 }]
  doc.buffers.push({ byteLength: length })
  const bin = Buffer.concat(bytes)
  edit(doc, bin)
  return glb(doc, bin)
}
