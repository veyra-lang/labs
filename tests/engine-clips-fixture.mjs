import { glb, readGLB } from '../tools/studio-assets-fixtures.mjs'

export function embedded(bytes, change = () => {}) {
  const { doc, bin } = readGLB(bytes)
  doc.buffers[0].uri =
    'data:application/gltf-buffer;base64,' +
    bin.subarray(0, doc.buffers[0].byteLength).toString('base64')
  change(doc, bin)
  return Buffer.from(JSON.stringify(doc))
}

// A 3-vertex pennant. The mesh node has a deliberate offset of 40 m
// that must never be applied to a skinned shape. Joint 2 rotates about
// x=1. The middle vertex blends two bones. A separate vane is rigid.
export function pennant(edit = () => {}) {
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: 'anchor', translation: [2, 0, 0], children: [1, 3] },
      { name: 'root', children: [2] },
      { name: 'tip', translation: [1, 0, 0], children: [4] },
      { name: 'cloth', translation: [40, 0, 0], skin: 0, mesh: 0 },
      { name: 'vane', mesh: 1, translation: [0, 1, 0] },
    ],
    accessors: [],
    bufferViews: [],
    buffers: [],
    meshes: [],
    animations: [],
    materials: [
      {
        name: 'Cloth',
        doubleSided: true,
        pbrMetallicRoughness: { baseColorFactor: [1, 0.62, 0.08, 1], metallicFactor: 0 },
      },
    ],
  }
  const pieces = []
  let size = 0
  function raw(data, type, { normalized = false, target, range } = {}) {
    const componentType = new Map([
      [Float32Array, 5126],
      [Uint8Array, 5121],
      [Uint16Array, 5123],
      [Int8Array, 5120],
      [Int16Array, 5122],
    ]).get(data.constructor)
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    const bufferView = doc.bufferViews.length
    const index = doc.accessors.length
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: size,
      byteLength: data.byteLength,
      ...(target ? { target } : {}),
    })
    doc.accessors.push({
      bufferView,
      type,
      componentType,
      count: data.length / width,
      ...(range ? { min: range[0], max: range[1] } : {}),
      ...(normalized ? { normalized: true } : {}),
    })
    pieces.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength))
    const pad = (4 - (data.byteLength % 4)) % 4
    if (pad) pieces.push(Buffer.alloc(pad))
    size += data.byteLength + pad
    return index
  }
  const vec = (values, n, options = {}) => raw(new Float32Array(values), 'VEC' + n, options)
  const map = {
    POSITION: vec([0, 0, 0, 1, 1, 0, 2, 0, 0], 3, {
      target: 34962,
      range: [
        [0, 0, 0],
        [2, 1, 0],
      ],
    }),
    NORMAL: vec([0, 0, 1, 0, 0, 1, 0, 0, 1], 3, { target: 34962 }),
    JOINTS_0: raw(new Uint8Array([0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0]), 'VEC4', { target: 34962 }),
    WEIGHTS_0: raw(new Uint8Array([255, 0, 0, 0, 127, 128, 0, 0, 255, 0, 0, 0]), 'VEC4', {
      target: 34962,
      normalized: true,
    }),
  }
  doc.meshes.push(
    { primitives: [{ attributes: map, material: 0 }] },
    { primitives: [{ attributes: { POSITION: map.POSITION, NORMAL: map.NORMAL }, material: 0 }] },
  )
  const inverse = x => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]
  const ibm = raw(new Float32Array([...inverse(0), ...inverse(-1)]), 'MAT4')
  doc.skins = [{ joints: [1, 2], skeleton: 1, inverseBindMatrices: ibm }]
  const times = raw(new Float32Array([0, 1]), 'SCALAR', { range: [[0], [1]] })
  const h = Math.SQRT1_2
  function clip(name, node, path, output, interpolation = 'LINEAR', input = times) {
    doc.animations.push({
      name,
      channels: [{ sampler: 0, target: { node, path } }],
      samplers: [{ input, output, interpolation }],
    })
  }
  clip('Bend', 2, 'rotation', vec([0, 0, 0, 1, 0, 0, h, h], 4))
  clip('Blink', 0, 'translation', vec([2, 0, 0, 4, 0, 0], 3), 'STEP')
  const later = raw(new Float32Array([0.5, 2.5]), 'SCALAR', { range: [[0.5], [2.5]] })
  clip(
    'Rise',
    0,
    'translation',
    vec([0, 0, 0, 2, 0, 0, 0, 1, 0, 0, -1, 0, 4, 0, 0, 0, 0, 0], 3),
    'CUBICSPLINE',
    later,
  )
  clip('Scale', 4, 'scale', vec([1, 1, 1, 2, 3, 1], 3))
  clip(
    'Quantized',
    2,
    'rotation',
    raw(new Int16Array([0, 0, 0, 32767, 0, 0, -23170, -23170]), 'VEC4', { normalized: true }),
  )
  clip(
    'Cubic turn',
    2,
    'rotation',
    vec([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, h, h, 0, 0, 0, 0], 4),
    'CUBICSPLINE',
  )
  edit(doc, { raw, vec, times, map, ibm, pieces })
  doc.buffers = [{ byteLength: size }]
  return glb(doc, Buffer.concat(pieces))
}
