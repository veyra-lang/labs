import { islandKernel } from './source.mjs'
export { islandKernel }
export const brushes = Object.freeze({
  grass: 0,
  path: 1,
  river: 2,
  flowers: 3,
  lemon: 4,
  cypress: 5,
  olive: 6,
  stone: 7,
  planter: 8,
  erase: 9,
})
export const dimensions = Object.freeze({
  columns: 48,
  rows: 40,
  spacing: 0.68,
  heightsX: 97,
  heightsZ: 81,
  maxHomes: 36,
  maxBridges: 16,
  maxUndo: 47,
})
export function islandSource(logic = '') {
  if (typeof logic !== 'string') throw TypeError('Expected Veyra source text')
  return islandKernel + '\n' + logic
}
export function bindIsland(module) {
  const wasm =
    module instanceof WebAssembly.Module
      ? module
      : module instanceof Uint8Array
        ? new WebAssembly.Module(module)
        : null
  const section = wasm && WebAssembly.Module.customSections(wasm, 'veyra')[0]
  const info = section ? JSON.parse(new TextDecoder().decode(section)) : module?.manifest
  if (!info?.arrays?.length) throw TypeError('Compile islandSource() with metadata')
  const api = wasm ? new WebAssembly.Instance(wasm, { math: Math }).exports : module?.exports
  if (!api?.buildVillage || !info?.arrays?.length)
    throw TypeError('Compile islandSource() with metadata')
  const a = Object.create(null),
    s = Object.create(null)
  for (const r of info.arrays) {
    const [label, key] = r.name.split('.')
    const Type =
      r.storage === 'byte'
        ? Uint8Array
        : r.ty === 'real'
          ? Float32Array
          : r.ty === 'double'
            ? Float64Array
            : Int32Array
    const values = new Type(api.memory.buffer, r.offset, r.size)
    if (key) (a[label] ??= Object.create(null))[key] = values
    else a[label] = values
  }
  for (const v of info.globals)
    if (api[v.name])
      Object.defineProperty(s, v.name, {
        get: () => (v.ty === 'bool' ? !!api[v.name].value : api[v.name].value),
      })
  // Empty land is the first valid undo point even if the first input is a
  // malformed file. Rebinding an already running VM preserves its history.
  if (s.revision === 0) api.emptyIsland(1229)
  const length = a.snapshotWords.byteLength + a.snapshotPaint.byteLength
  function save() {
    api.writePlan()
    const bytes = new Uint8Array(length)
    bytes.set(
      new Uint8Array(
        a.snapshotWords.buffer,
        a.snapshotWords.byteOffset,
        a.snapshotWords.byteLength,
      ),
    )
    bytes.set(a.snapshotPaint, a.snapshotWords.byteLength)
    return bytes
  }
  function restore(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== length) return false
    if (s.drawing) throw Error('Finish the current edit first')
    new Uint8Array(
      a.snapshotWords.buffer,
      a.snapshotWords.byteOffset,
      a.snapshotWords.byteLength,
    ).set(bytes.subarray(0, a.snapshotWords.byteLength))
    a.snapshotPaint.set(bytes.subarray(a.snapshotWords.byteLength))
    return !!api.loadPlan()
  }
  function edit(callback) {
    if (s.drawing) throw Error('Finish the current edit first')
    api.beginEdit()
    try {
      const value = callback(api)
      if (value && typeof value.then === 'function') throw TypeError('Edits must be synchronous')
      api.commit()
      return value
    } catch (error) {
      api.cancelEdit()
      throw error
    }
  }
  const valid = (n, min, max) => {
    if (!Number.isInteger(n) || n < min || n > max)
      throw RangeError('Expected a whole number in ' + min + '…' + max)
    return n
  }
  const x = n => valid(n, 0, 47),
    z = n => valid(n, 0, 39)
  return {
    api,
    a,
    s,
    save,
    restore,
    edit,
    planBytes: length,
    reset() {
      api.village()
    },
    clear(seed = 1229) {
      api.emptyIsland(valid(seed, 0, 2147483647))
      api.restartWalk()
    },
    home(u, v, w, d, style = 0) {
      return edit(e => e.addHouse(x(u), z(v), valid(w, 2, 10), valid(d, 2, 10), valid(style, 0, 3)))
    },
    stroke(tool, from, to = from, radius = 0) {
      const n = valid(brushes[tool], 0, 9)
      return edit(e =>
        e.paintLine(x(from[0]), z(from[1]), x(to[0]), z(to[1]), n, valid(radius, 0, 3)),
      )
    },
    bridge(from, to) {
      return edit(e => e.addBridge(x(from[0]), z(from[1]), x(to[0]), z(to[1])))
    },
    undo: () => !!api.undo(),
    redo: () => !!api.redo(),
    get selected() {
      return s.selected
    },
    get memory() {
      return api.memory.buffer.byteLength
    },
  }
}
