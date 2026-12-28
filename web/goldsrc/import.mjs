import { inflateSync } from 'fflate'
import duskData from './gen/dusk.mjs'
import data from './gen/de-assault.mjs'

const fail = () => {
  throw new RangeError('This arena is damaged or was built by a different version.')
}
function open(bytes) {
  if (bytes.length < 16 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'VYAR') fail()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const at = 16 + view.getUint32(4, true),
    end = at + view.getUint32(8, true)
  if (at > 16384 || end + view.getUint32(12, true) !== bytes.length) fail()
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(16, at)))
  const { format, nx, nz, x0, z0, cell, unit, intervals } = meta
  if (
    format !== 'VYAR/1' ||
    nx < 1 ||
    nx > 256 ||
    nz < 1 ||
    nz > 256 ||
    intervals > 6 * nx * nz ||
    unit !== 40
  )
    fail()
  const counts = nx * nz,
    limit = counts + intervals * 4
  const grid = inflateSync(bytes.subarray(at, end), { out: new Uint8Array(limit + 1) })
  if (grid.length !== limit) fail()
  const offsets = new Int32Array(counts + 1)
  for (let i = 0; i < counts; i++) {
    if (grid[i] > 6) fail()
    offsets[i + 1] = offsets[i] + grid[i]
  }
  if (offsets[counts] !== intervals) fail()
  const heights = new DataView(grid.buffer, grid.byteOffset + counts)
  const spans = new Float32Array(intervals * 2)
  for (let i = 0; i < spans.length; i++) spans[i] = heights.getInt16(2 * i, true) / (16 * unit)
  return { ...meta, grid: { nx, nz, x0, z0, cell, offsets, spans }, render: bytes.subarray(end) }
}
let saved, dusk
export async function readArena(id = 4) {
  if (!saved) {
    const input = atob(data),
      bytes = new Uint8Array(input.length)
    for (let i = 0; i < input.length; i++) bytes[i] = input.charCodeAt(i)
    saved = open(bytes)
  }
  if (id === 5) {
    dusk ??= open(Uint8Array.from(atob(duskData), c => c.charCodeAt(0)))
    return dusk
  }
  return saved
}

export function polygons(arena) {
  const bytes = inflateSync(arena.render, { out: new Uint8Array(4 << 20) })
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sizes = [0, 4, 8, 12].map(i => view.getUint32(i, true))
  const [n, indices, axes, faces] = sizes
  if (n > 65535 || indices !== arena.triangles + 2 * faces || faces !== arena.faces || axes > 8192)
    fail()
  let cursor = 16
  function slice(Type, size) {
    const begin = cursor
    cursor += Type.BYTES_PER_ELEMENT * size
    if (cursor > bytes.length) fail()
    return new Type(bytes.buffer, bytes.byteOffset + begin, size)
  }
  const positions = slice(Float32Array, 3 * n)
  const transform = slice(Float32Array, 10 * axes)
  const refs = slice(Uint16Array, indices)
  const description = slice(Int16Array, 5 * faces)
  const material = slice(Uint8Array, axes)
  const light = slice(Uint8Array, arena.samples)
  if (cursor !== bytes.length) fail()
  return { positions, transform, refs, description, material, light }
}

export function mapBytes(id = 4) {
  const str = atob(id === 5 ? duskData : data)
  return Uint8Array.from(str, c => c.charCodeAt(0))
}
