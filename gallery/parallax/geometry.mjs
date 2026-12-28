export const W = 256,
  H = 144,
  N = W * H
export const sourceWidth = 768,
  sourceHeight = 432
export const modes = ['photo', 'depth', 'uncertainty', 'mesh']
export function indexBuffer(cells = N + 1) {
  const indices = new Uint32Array(cells * 6)
  for (let i = 0; i < cells; i++) {
    const at = i * 6,
      j = i * 4
    indices[at] = j
    indices[at + 1] = j + 1
    indices[at + 2] = j + 2
    indices[at + 3] = j
    indices[at + 4] = j + 2
    indices[at + 5] = j + 3
  }
  return indices
}

// Only the visible surface is exported. Do not silently include the guessed
// backing plane in a mesh someone may inspect in another application.
export function ply(arrays) {
  const vertices = N * 4,
    faces = N * 2
  const head = new TextEncoder().encode(
    [
      'ply',
      'format binary_little_endian 1.0',
      'comment Relative coordinates. Camera looks along positive Z. No metric scale.',
      'comment Independent quad corners preserve gaps at depth boundaries.',
      'element vertex ' + vertices,
      'property float x',
      'property float y',
      'property float z',
      'property uchar red',
      'property uchar green',
      'property uchar blue',
      'property uchar uncertainty',
      'element face ' + faces,
      'property list uchar int vertex_indices',
      'end_header',
      '',
    ].join('\n'),
  )
  const bytes = new Uint8Array(head.length + vertices * 16 + faces * 13)
  bytes.set(head)
  const data = new DataView(bytes.buffer)
  let cursor = head.length
  for (let i = 0; i < vertices; i++) {
    const p = i * 8,
      j = (i >> 2) * 4
    for (let k = 0; k < 3; k++) {
      data.setFloat32(cursor, arrays.mesh[p + k], true)
      cursor += 4
    }
    bytes[cursor++] = arrays.image[j]
    bytes[cursor++] = arrays.image[j + 1]
    bytes[cursor++] = arrays.image[j + 2]
    bytes[cursor++] = Math.round(255 * arrays.mesh[p + 6])
  }
  const indices = indexBuffer(N)
  for (let i = 0; i < faces; i++) {
    bytes[cursor++] = 3
    for (let j = 0; j < 3; j++) {
      data.setInt32(cursor, indices[i * 3 + j], true)
      cursor += 4
    }
  }
  return bytes
}

// A snapshot contains only two compact scalar planes. The photo and
// renderer scratch space do not multiply with the undo depth.
export function history(arrays, limit = 16) {
  const past = [],
    future = []
  const depth = arrays['cell.depth'],
    fixed = arrays['cell.fixed']
  function snapshot() {
    return [depth.slice(), fixed.slice()]
  }
  function restore(from, to) {
    if (!from.length) return false
    to.push(snapshot())
    const [values, touched] = from.pop()
    depth.set(values)
    fixed.set(touched)
    return true
  }
  return {
    push() {
      past.push(snapshot())
      if (past.length > limit) past.shift()
      future.length = 0
    },
    undo: () => restore(past, future),
    redo: () => restore(future, past),
    clear() {
      past.length = future.length = 0
    },
    get undoable() {
      return !!past.length
    },
    get redoable() {
      return !!future.length
    },
    get count() {
      return past.length + future.length
    },
  }
}
