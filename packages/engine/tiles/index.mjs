// Author with columns and markers. The runtime sees ordinary scene nodes.
// Only the chart kernel is cached. Each editor owns separate Wasm memory.
import { compile, instantiate } from '@veyra-lang/veyra'
import { tileSource } from '../gen/tiles.mjs'
import { node, scene } from '../scene.mjs'
import { Stage } from '../runtime.mjs'

export { tileSource }
export const tileSize = 1.6
export const tileHeight = 0.46
export const width = 24,
  depth = 16,
  area = width * depth
export const tileFormat = 'veyra.tiles.1'
export const marks = Object.freeze(['none', 'player', 'portal', 'light', 'hazard', 'tree', 'flag'])
export const materials = Object.freeze(['grass', 'sand', 'clay', 'slate'])
export const colors = Object.freeze(['#88ba64', '#ecb963', '#d36a45', '#6776a3'])
let artifact
const init = () =>
  instantiate((artifact ??= compile(tileSource, { simd: false, maxBytes: 131072 })))
const offset = (n, len) => (n - len / 2) * tileSize
const surface = h => (h - 1) * tileHeight
const square = code =>
  code === 0 ||
  (Number.isInteger(code) && code > 0 && code <= 56 && (code & 15) > 0 && (code & 15) <= 8)
function coordinate(x, z) {
  if (!Number.isInteger(x) || !Number.isInteger(z) || x < 0 || x >= width || z < 0 || z >= depth)
    throw RangeError('Choose a tile inside the 24 by 16 chart.')
  return x + z * width
}
const atX = i => i % width,
  atZ = i => Math.floor(i / width)
function read(input) {
  if (typeof input === 'string') {
    if (input.length > 32768) throw RangeError('Choose a chart under 32 KiB.')
    input = JSON.parse(input)
  }
  if (
    !input ||
    input.format !== tileFormat ||
    typeof input.name !== 'string' ||
    input.name.length > 48 ||
    !input.name.trim() ||
    /[\u0000-\u001f]/u.test(input.name)
  )
    throw TypeError('Expected a Veyra tile chart with a name.')
  if (!['morning', 'dusk', 'midnight'].includes(input.theme))
    throw TypeError('Unknown chart lighting.')
  if (
    !Array.isArray(input.columns) ||
    input.columns.length !== area ||
    !Array.isArray(input.marks) ||
    input.marks.length !== area
  )
    throw TypeError('Expected 384 columns and markers.')
  const counts = Array(marks.length).fill(0)
  for (let i = 0; i < area; i++) {
    const k = input.marks[i]
    if (
      !square(input.columns[i]) ||
      !Number.isInteger(k) ||
      k < 0 ||
      k >= marks.length ||
      (k && !input.columns[i])
    )
      throw RangeError('Invalid tile at ' + atX(i) + ', ' + atZ(i) + '.')
    counts[k]++
  }
  if (counts[1] > 1 || counts[2] > 1 || area - counts[0] > 64)
    throw RangeError('A chart has one start, one exit and up to 64 objects.')
  return input
}
export class TileMap {
  #vm = init()
  #name = 'Untitled'
  #theme = 'morning'
  constructor(input) {
    if (!input) return
    const c = read(input)
    this.#name = c.name
    this.#theme = c.theme
    for (let i = 0; i < area; i++) {
      const code = c.columns[i]
      if (code) this.#vm.exports.paint(atX(i), atZ(i), code & 15, 1 + (code >> 4))
      if (c.marks[i]) this.#vm.exports.place(atX(i), atZ(i), c.marks[i])
    }
  }
  get bytes() {
    return this.#vm.exports.memory.buffer.byteLength
  }
  get name() {
    return this.#name
  }
  get theme() {
    return this.#theme
  }
  setName(name) {
    this.#name = read({ ...this.data(), name }).name
  }
  setTheme(theme) {
    this.#theme = read({ ...this.data(), theme }).theme
  }
  data() {
    const a = this.#vm.arrays
    return {
      format: tileFormat,
      name: this.name,
      theme: this.theme,
      columns: Array.from(a.surface),
      marks: Array.from(a.marker),
    }
  }
  paint(x, z, h = 1, material = 'grass') {
    coordinate(x, z)
    const kind = materials.indexOf(material)
    if (kind < 0 || !Number.isInteger(h) || h < 0 || h > 8)
      throw RangeError('Expected a height of 0 to 8 and a known terrain material.')
    return !!this.#vm.exports.paint(x, z, h, kind + 1)
  }
  place(x, z, mark) {
    const i = coordinate(x, z)
    const key = marks.indexOf(mark)
    if (key < 0) throw RangeError('Unknown chart marker.')
    const a = this.#vm.arrays
    if (!a.surface[i]) return false
    if (
      key !== 0 &&
      !a.marker[i] &&
      !(key <= 2 && a.marker.includes(key)) &&
      a.marker.reduce((n, k) => n + Number(k > 0), 0) >= 64
    )
      throw RangeError('Keep at most 64 markers on the chart.')
    return !!this.#vm.exports.place(x, z, key)
  }
  summary() {
    const { exports: e, arrays: a } = this.#vm
    e.rebuild()
    const slabs = []
    for (let i = 0; i < e.plates.value; i++) {
      const code = a['terrace.code'][i]
      slabs.push({
        x: a['terrace.x'][i],
        z: a['terrace.z'][i],
        width: a['terrace.wide'][i],
        depth: a['terrace.deep'][i],
        height: code & 15,
        material: materials[code >> 4],
      })
    }
    return {
      slabs,
      land: e.land.value,
      blocks: e.blocks.value,
      start: e.origin.value,
      exit: e.finish.value,
      lights: e.lights.value,
      bytes: this.bytes,
    }
  }
  route() {
    const { exports: e, arrays: a } = this.#vm
    e.rebuild()
    const planned = !!e.plan()
    return {
      planned,
      reached: e.reached.value,
      tiles: Array.from(a.trail.subarray(0, e.length.value)),
    }
  }
  stage() {
    const { slabs, start, exit } = this.summary()
    if (start < 0 || exit < 0) throw Error('Place a start and a gate on dry land.')
    const { marker, surface: columns } = this.#vm.arrays
    const objects = []
    for (const [i, s] of slabs.entries()) {
      const y = surface(s.height)
      const kind = materials.indexOf(s.material)
      objects.push(
        node('floor', {
          id: 'land' + i,
          name: s.material[0].toUpperCase() + s.material.slice(1) + ' ' + (i + 1),
          x: offset(s.x + s.width / 2, width),
          z: offset(s.z + s.depth / 2, depth),
          y,
          width: s.width * tileSize,
          depth: s.depth * tileSize,
          height: y + 1.5,
          color: colors[kind],
        }),
      )
    }
    for (let i = 0; i < area; i++) {
      const k = marker[i]
      if (!k) continue
      const x = offset(atX(i) + 0.5, width),
        z = offset(atZ(i) + 0.5, depth),
        y = surface(columns[i] & 15)
      const kind = marks[k]
      const settings =
        k === 5
          ? { width: 1.55, height: 2.9, depth: 1.5, color: i % 3 === 0 ? '#d56646' : '#39735e' }
          : k === 4
            ? { width: 1.23, height: 0.35, depth: 1.23 }
            : {}
      objects.push(
        node(kind, {
          x,
          z,
          y: y + (k === 3 ? 0.22 : 0),
          id: kind + i,
          name: ['', 'Pip', 'Gate', 'Light', 'Spikes', 'Tree', 'Checkpoint'][k] + ' ' + i,
          ...settings,
        }),
      )
    }
    return scene({
      name: this.name,
      nodes: objects,
      theme: this.theme,
      camera: 19.2,
      shot: { mode: 'follow', pitch: 37, yaw: 12, x: 0, y: 0.85, z: 0, zoom: 1 },
    })
  }
  // The exported module rebuilds the exact columns and marks. Veyra expands
  // the world declaration into packed cells for both Wasm and native C.
  program() {
    const { slabs } = this.summary()
    const lines = ['', 'pub fn main() -> int {', '    resetChart()']
    for (const s of slabs)
      lines.push(
        '    Coast.fill(' +
          [s.x, 0, s.z, s.x + s.width, s.height, s.z + s.depth, 'Coast.' + s.material].join(', ') +
          ')',
      )
    lines.push('    rebuild()')
    for (const [i, k] of this.#vm.arrays.marker.entries())
      if (k)
        lines.push(
          '    place(' +
            [atX(i), atZ(i), ['', 'START', 'EXIT', 'LIGHT', 'HAZARD', 'TREE', 'FLAG'][k]].join(
              ', ',
            ) +
            ')',
        )
    lines.push(
      '    return rebuild()',
      '}',
      '',
      'test "rebuild the chart" {',
      '    assert main() == ' + slabs.length,
      '    assert blocks == ' + this.#vm.exports.blocks.value,
      '}',
      '',
    )
    return tileSource.trimEnd() + '\n' + lines.join('\n')
  }
  verify({ limit = 18000 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 36000)
      throw RangeError('Use a tick limit between 1 and 36,000.')
    const summary = this.summary()
    const route = this.route()
    let status =
      summary.start < 0
        ? 'start'
        : summary.exit < 0
          ? 'gate'
          : summary.lights > 12
            ? 'lights'
            : !route.planned
              ? 'route'
              : 'limit'
    if (!route.planned)
      return { status, route, summary, steps: 0, motion: [], replay: null, stoppedAt: null }
    const sim = new Stage(this.stage(), { historyTicks: 90, interval: 30 })
    const movement = this.#vm.exports
    const e = sim.vm.exports
    let at = movement.nextPoint.value,
      last = 0
    const motion = []
    try {
      while (sim.loop.tick < limit && !sim.won) {
        const command = movement.steer(
          e.playerX.value,
          e.playerZ.value,
          e.vx.value,
          e.vz.value,
          e.grounded.value,
        )
        if (!sim.step(command)) break
        if (sim.loop.tick % 6 === 0)
          motion.push([e.playerX.value, e.playerY.value, e.playerZ.value])
        if (e.falls.value) {
          status = 'fall'
          break
        }
        if (at !== movement.nextPoint.value) {
          at = movement.nextPoint.value
          last = sim.loop.tick
        }
        if (sim.loop.tick - last > 210) {
          status = 'stuck'
          break
        }
      }
      if (sim.won && e.lights.value === summary.lights && e.falls.value === 0) status = 'won'
      const stoppedAt = status === 'won' ? null : route.tiles[Math.min(at, route.tiles.length - 1)]
      return {
        status,
        route,
        summary,
        steps: sim.loop.tick,
        motion,
        replay: sim.replay(),
        stoppedAt,
      }
    } finally {
      sim.dispose()
    }
  }
}
