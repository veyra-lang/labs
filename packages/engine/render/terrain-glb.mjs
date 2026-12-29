// Static terrain carries linear vertex colours. We can lay out the entire
// binary chunk in advance and fill it in one pass, without image encoders,
// a temporary scene graph or Base64 copies.
const align = n => Math.ceil(n / 4) * 4
const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
function writeArray(output, start, array) {
  if (littleEndian || array.BYTES_PER_ELEMENT === 1) {
    output.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), start)
    return
  }
  const bytes = new DataView(output.buffer, start, array.byteLength)
  const setter =
    array instanceof Float32Array
      ? 'setFloat32'
      : array instanceof Uint16Array
        ? 'setUint16'
        : 'setUint32'
  for (let i = 0; i < array.length; ++i) bytes[setter](i * array.BYTES_PER_ELEMENT, array[i], true)
}
function vertexStream(attribute, role) {
  const source = attribute?.array
  if (!(source instanceof Float32Array) || attribute.itemSize !== 3)
    throw TypeError('Expected three floats per vertex for ' + role)
  let result = source
  function replace(i, v) {
    if (result === source) result = source.slice()
    result[i] = v
  }
  for (let i = 0; i < source.length; ++i) {
    const value = source[i]
    if (!Number.isFinite(value)) throw RangeError('Non-finite terrain ' + role)
    if (role === 'color' && (value < 0 || value > 1)) replace(i, Math.min(1, Math.max(0, value)))
    if (role === 'normal' && i % 3 === 0) {
      const x = source[i],
        y = source[i + 1],
        z = source[i + 2],
        len = Math.hypot(x, y, z)
      if (Math.abs(len - 1) > 1e-6) {
        replace(i, len ? x / len : 0)
        replace(i + 1, len ? y / len : 1)
        replace(i + 2, len ? z / len : 0)
      }
    }
  }
  return result
}
export function terrainBinary(view) {
  const root = {
    name: view.group.name,
    extras: { style: view.style, spacing: view.volume.spacing, triangles: view.triangles },
  }
  const doc = {
    asset: { version: '2.0', generator: 'Veyra Engine' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [root],
  }
  const arrays = []
  let length = 0
  function stream(source, options = {}) {
    const index = arrays.length
    const vector = source instanceof Float32Array
    const componentType = vector
      ? 5126
      : source instanceof Uint16Array
        ? 5123
        : source instanceof Uint32Array
          ? 5125
          : 5121
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: length,
      byteLength: source.byteLength,
      target: vector ? 34962 : 34963,
    })
    doc.accessors.push({
      bufferView: index,
      componentType,
      count: source.length / (vector ? 3 : 1),
      type: vector ? 'VEC3' : 'SCALAR',
      ...options,
    })
    arrays.push(source)
    length += align(source.byteLength)
    if (length > 0xffffffff) throw RangeError('Split this terrain into smaller exports')
    return index
  }
  if (view.chunks.size) {
    root.children = []
    Object.assign(doc, {
      meshes: [],
      materials: [{ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.93 } }],
      bufferViews: [],
      accessors: [],
    })
    for (const [chunk, { mesh }] of [...view.chunks].sort(([a], [b]) => a - b)) {
      const geo = mesh.geometry,
        { position, normal, color } = geo.attributes,
        box = geo.computeBoundingBox()
      if (!position.count || normal.count !== position.count || color.count !== position.count)
        throw Error('Incomplete terrain chunk ' + chunk)
      const primitive = {
        attributes: {
          POSITION: stream(vertexStream(position, 'position'), {
            min: box.min.toArray(),
            max: box.max.toArray(),
          }),
          NORMAL: stream(vertexStream(normal, 'normal')),
          COLOR_0: stream(vertexStream(color, 'color')),
        },
        mode: 4,
        material: 0,
      }
      if (geo.index) {
        const ids = geo.index.array
        if (
          ids.length % 3 ||
          !(ids instanceof Uint8Array || ids instanceof Uint16Array || ids instanceof Uint32Array)
        )
          throw Error('Invalid terrain triangles')
        for (const i of ids)
          if (i >= position.count) throw RangeError('Missing vertex in terrain chunk ' + chunk)
        primitive.indices = stream(ids)
      } else if (position.count % 3) throw Error('Incomplete triangle in terrain chunk ' + chunk)
      root.children.push(doc.nodes.length)
      doc.nodes.push({ name: 'chunk-' + chunk, mesh: doc.meshes.length })
      doc.meshes.push({ primitives: [primitive] })
    }
    doc.buffers = [{ byteLength: length }]
  }
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    jsonBytes = align(json.byteLength)
  const total = 20 + jsonBytes + (length ? 8 + length : 0)
  if (total > 0xffffffff) throw RangeError('GLB file exceeds four gigabytes')
  const output = new Uint8Array(total)
  const dv = new DataView(output.buffer)
  const word = (k, n) => dv.setUint32(k, n, true)
  word(0, 0x46546c67)
  word(4, 2)
  word(8, total)
  word(12, jsonBytes)
  word(16, 0x4e4f534a)
  output.set(json, 20)
  output.fill(32, 20 + json.length, 20 + jsonBytes)
  if (length) {
    const block = 20 + jsonBytes
    word(block, length)
    word(block + 4, 0x004e4942)
    for (let i = 0; i < arrays.length; i++)
      writeArray(output, block + 8 + doc.bufferViews[i].byteOffset, arrays[i])
  }
  return output.buffer
}
