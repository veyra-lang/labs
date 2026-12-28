export const volumeMethods = new Set(
  'inside index chunkId get material markAll detail set clear sample ray ball carve paint stroke tunnel mesh'.split(
    ' ',
  ),
)
export const volumeMembers = new Set(
  'width height depth side chunks chunkX chunkY chunkZ spacing solid vertices triangles dirty cells density filled indices positions normals materials block smooth faceted hitX hitY hitZ distance'.split(
    ' ',
  ),
)
export function densityVolume(vm, name) {
  const spec = vm.manifest?.volumes?.find(v => v.name === name)
  if (!spec) throw Error('Volume not found: ' + name)
  const at = k => vm.arrays[name + '_' + k]
  const current = k => vm.exports[name + '_' + k].value
  const methods = {}
  for (const method of volumeMethods)
    methods[method] = (...args) => vm.call(name + '_' + method, ...args)
  function dirtyChunks() {
    const ids = []
    for (const [i, value] of at('dirty').entries()) {
      let bits = value >>> 0
      while (bits) {
        const index = i * 32 + 31 - Math.clz32(bits & -bits)
        if (index < spec.chunks) ids.push(index)
        bits = (bits & (bits - 1)) >>> 0
      }
    }
    return ids
  }
  function mesh(chunk, style = 2, copy = false) {
    if (!Number.isInteger(chunk) || chunk < 0 || chunk >= spec.chunks)
      throw RangeError('Bad chunk index')
    if (!Number.isInteger(style) || style < 0 || style > 2)
      throw RangeError('Use style 0 (blocks), 1 (facets) or 2 (smooth).')
    const n = vm.call(name + '_mesh', chunk, style)
    if (n < 0) throw Error('Invalid volume extraction')
    const count = current('vertices')
    const data = (key, length) => (copy ? at(key).slice(0, length) : at(key).subarray(0, length))
    return {
      positions: data('positions', count * 3),
      normals: data('normals', count * 3),
      indices: data('indices', n * 3),
      materials: data('materials', count),
      vertices: count,
      triangles: n,
    }
  }
  return {
    ...methods,
    spec,
    dirtyChunks,
    mesh,
    get cells() {
      return at('cells')
    },
    get density() {
      return at('density')
    },
    get solid() {
      return current('solid')
    },
    get spacing() {
      return current('spacing')
    },
    get hit() {
      const distance = current('distance')
      return distance < 0
        ? null
        : { x: current('hitX'), y: current('hitY'), z: current('hitZ'), distance }
    },
  }
}
