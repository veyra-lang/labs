// Transfer deterministic Veyra scan lines into renderer textures. The
// WebAssembly workspace is reused synchronously. No view escapes a bake.
import * as R from '../render/index.mjs'
import { materialBytes, materialLayout } from './field-bytes.mjs'

const kinds = ['brass', 'obsidian', 'marble', 'amber', 'ceramic', 'granite', 'leaf']
const gain = [3.65, 0.94, 2.35, 2.26, 2.53, 2.65, 3]
let shared = null
function fieldKernel() {
  if (shared) return shared
  const bytes = Uint8Array.from(atob(materialBytes), c => c.charCodeAt(0))
  const api = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math }).exports
  const buffers = {}
  for (const [name, [address, count, kind]] of Object.entries(materialLayout)) {
    const View = kind === 'byte' ? Uint8Array : kind === 'int' ? Int32Array : Float32Array
    buffers[name] = new View(api.memory.buffer, address, count)
  }
  const hdr = new Uint16Array(
    api.memory.buffer,
    buffers.panorama.byteOffset,
    buffers.panorama.length * 2,
  )
  shared = { api, buffers, hdr }
  return shared
}
export function randomSeed(seed) {
  let x = seed | 0
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) | 0
    return (x >>> 0) / 4294967296
  }
}
export function tile(u, v, w, h = w) {
  validateGrid(u, v, w, h)
  return fieldKernel().api.tile(u, v, w, h)
}
export function strata(u, v, w = 4, h = 4) {
  validateGrid(u, v, w, h)
  return fieldKernel().api.strata(u, v, w, h)
}
function validateGrid(u, v, w, h) {
  if (
    ![u, v].every(Number.isFinite) ||
    ![w, h].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 65536)
  )
    throw RangeError('Use finite coordinates and a positive grid size up to 65,536.')
}
function data(bytes, size, repeat, linear = false) {
  const map = new R.Texture(bytes, size, size)
  map.wrapS = map.wrapT = 'repeat'
  map.repeat = new R.Vec2(...repeat)
  map.generateMipmaps = true
  map.minFilter = 'linear-mip-linear'
  map.magFilter = 'linear'
  map.anisotropy = 4
  map.colorSpace = linear ? 'linear' : 'srgb'
  map.needsUpdate = true
  return map
}

export function bakeField(kind, { size = 256, repeat = [1, 1] } = {}) {
  const material = kinds.indexOf(kind)
  if (material < 0) throw RangeError('Unknown material.')
  if (!Number.isInteger(size) || size < 16 || size > 1024)
    throw RangeError('Expected a texture size from 16 to 1024.')
  if (
    !Array.isArray(repeat) ||
    repeat.length !== 2 ||
    !repeat.every(x => Number.isFinite(x) && x > 0)
  )
    throw RangeError('Invalid texture repeat.')
  const { api, buffers: b } = fieldKernel()
  const pixels = size * size * 4,
    albedo = new Uint8Array(pixels),
    normal = new Uint8Array(pixels),
    packed = new Uint8Array(pixels)
  const stride = 4 * size
  function line(y) {
    api.material(material, y, size)
    albedo.set(b.colour.subarray(0, stride), stride * y)
    packed.set(b.packed.subarray(0, stride), stride * y)
  }
  // Wrap the first and last row so the central differences cross the tile
  // seam. Retain only three rows, independent of output texture height.
  line(size - 1)
  b.previous.set(b.height)
  line(0)
  b.current.set(b.height)
  for (let y = 0; y < size; y++) {
    line((y + 1) % size)
    b.following.set(b.height)
    api.gradient(size, gain[material])
    normal.set(b.normals.subarray(0, stride), stride * y)
    b.previous.set(b.current)
    b.current.set(b.following)
  }
  return {
    map: data(albedo, size, repeat),
    normalMap: data(normal, size, repeat, true),
    roughnessMap: data(packed, size, repeat, true),
  }
}

export function skyPixels(look, w = 1024, h = w / 2) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 32 || h < 16 || w * h > 4194304)
    throw RangeError('Invalid sky dimensions.')
  const sun = new R.Vec3(...look.sunDir).normalize(),
    upper = new R.RGB(look.upper),
    lower = new R.RGB(look.lower),
    tint = new R.RGB(look.sun)
  const { api, buffers: b, hdr } = fieldKernel()
  b.sky.set([
    sun.x,
    sun.y,
    sun.z,
    lower.r,
    lower.g,
    lower.b,
    upper.r,
    upper.g,
    upper.b,
    tint.r,
    tint.g,
    tint.b,
  ])
  const pixels = new Uint16Array(w * h * 4)
  for (let start = 0; start < w; start += 1024) {
    const count = Math.min(1024, w - start)
    api.horizon(start, w, count)
    for (let y = 0; y < h; y++) {
      api.atmosphere(start, w, count, y / h, look.style)
      pixels.set(hdr.subarray(0, count * 4), (y * w + start) * 4)
    }
  }
  const map = new R.Texture(pixels, w, h, 'rgba', 'half')
  map.mapping = 'equirectangular'
  map.wrapS = 'repeat'
  map.wrapT = 'clamp'
  map.minFilter = map.magFilter = 'linear'
  map.needsUpdate = true
  return map
}
