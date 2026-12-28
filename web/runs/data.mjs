// Read the program's outputs only after the timed call. The browser never
// receives a pointer into a worker, nor code to run on the page.
const vector = (a, size) => a?.length === size && a.every(Number.isFinite)
const copy = a => a.slice()
function field(manifest, arrays) {
  const spec = manifest.worlds?.[0] ?? manifest.volumes?.[0]
  if (!spec) return
  const { name, width, height, depth, palette, kind } = spec
  const cells = arrays[name + '_cells']
  if (width * depth * height > 196608 || Math.max(width, height, depth) > 128 || !cells) return
  return {
    kind: 'world',
    name,
    width,
    height,
    depth,
    materials: palette.slice(0, 32),
    cells: copy(cells),
    volume: kind === 'volume',
  }
}
export function runData(vm, id, result) {
  const a = vm.arrays,
    m = vm.manifest
  const grid = field(m, a)
  if (grid) return grid
  if (vector(a.odds, 404)) return { kind: 'switches', odds: copy(a.odds) }
  if (vector(a.escape, 256 * 144)) return { kind: 'julia', image: copy(a.escape) }
  if (vector(a['path.x'], 481) && vector(a['path.y'], 481))
    return { kind: 'gravity', x: copy(a['path.x']), y: copy(a['path.y']) }
  if (vector(a.height, 16) && vector(a.level, 16))
    return { kind: 'basin', height: copy(a.height), level: copy(a.level) }
  if (
    vector(a.walls, 96) &&
    vector(a.path, 96) &&
    vector(a.distance, 96) &&
    Number.isInteger(result) &&
    result >= 0 &&
    result < 96
  ) {
    const path = a.path.slice(0, result + 1)
    if (!path.every(i => Number.isInteger(i) && i >= 0 && i < 96)) return null
    return { kind: 'route', walls: copy(a.walls), distance: copy(a.distance), path }
  }
  if (m.packets?.length) {
    const spec = m.packets[0]
    const bytes = a[spec.name + '_bytes']
    if (bytes && bytes.length <= 256)
      return {
        kind: 'packet',
        name: spec.name,
        fields: spec.fields.map(({ name, offset, size, ty }) => ({ name, offset, size, ty })),
        bytes: copy(bytes),
      }
  }
  if (vector(a.allowed, 32) && vector(a.even, 32) && vector(a.blocked, 32))
    return { kind: 'mask', allowed: copy(a.allowed), even: copy(a.even), blocked: copy(a.blocked) }
  if (m.networks?.length) {
    const net = m.networks[0]
    const values = key => a[net.name + '_' + key]?.slice(0, 8)
    return {
      kind: 'network',
      name: net.name,
      parameters: net.parameters,
      layers: net.layers.slice(0, 8).map(l => l.width),
      width: net.input,
      inputs: values('input'),
      output: values('output'),
      target: values('target'),
    }
  }
  if (id === 'motion' && a['stars.x']?.length === 65536 && a['stars.vx']?.length === 65536)
    return {
      kind: 'motion',
      x: a['stars.x'].at(-1),
      vx: a['stars.vx'].at(-1),
      count: a['stars.x'].length,
    }
  if (id === 'score' && Number.isFinite(result)) return { kind: 'score', hit: result }
  return null
}
