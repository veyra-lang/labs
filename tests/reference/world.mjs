import { worldLayout } from './world-layout.mjs'
import template from './gen/world.mjs'
import { volumeSource, volumeMethods, volumeMembers, volumeReserved } from './volume.mjs'
import { generated, fail } from '../../src/parser.mjs'
import { constantScope } from '../../src/check.mjs'

const members = new Set(
  'width height depth side chunks chunkX chunkY chunkZ dirty solid hitX hitY hitZ nx ny nz distance faces filled cells'.split(
    ' ',
  ),
)
const methods = new Set(
  'inside index get set chunkId markAll rebuild fill replace ball line count top overlaps neighbors pick mesh noise'.split(
    ' ',
  ),
)

// Coordinate draws use half-open extents. X is the contiguous coordinate.
// The native implementation of world operations is Veyra itself.
export function worldSource(spec) {
  return worldLayout(spec, template)
}

export function lowerWorlds(defs) {
  const consts = constantScope(),
    worlds = new Map(),
    out = []
  for (const d of defs) {
    consts.record(d)
    const smooth = d.kind === 'volume'
    if (!smooth && d.kind !== 'world') {
      out.push(d)
      continue
    }
    const name = d.id.text
    if (worlds.has(name)) fail(d.id, 'Duplicate world ' + name)
    const dims = d.dims.map(a => consts.readInt(a)),
      side = consts.readInt(d.chunk)
    if (
      dims.length !== 3 ||
      dims.some(v => !Number.isInteger(v) || v < 1 || v > 2048) ||
      dims[0] * dims[1] * dims[2] > 67108864
    )
      fail(
        d.id,
        'World dimensions are [width,height,depth] in 1..2048 with at most 67,108,864 cells.',
      )
    if (![4, 8, 16, 32].includes(side)) fail(d.chunk.t, 'Chunk edge length must be 4, 8, 16 or 32.')
    const palette = d.palette.map(p => p.text)
    if (palette[0] !== 'air' || palette.length < 2 || palette.length > 256)
      fail(d.id, 'List air first, then 1 to 255 materials.')
    for (const [i, t] of d.palette.entries())
      if (
        palette.indexOf(t.text) !== i ||
        (smooth
          ? volumeReserved.has(t.text)
          : members.has(t.text) || methods.has(t.text) || ['shift', 'colors'].includes(t.text)) ||
        ['plane', 'touch', 'random'].includes(t.text)
      )
        fail(t, 'Duplicate or reserved material name ' + t.text)
    const spec = { name, width: dims[0], height: dims[1], depth: dims[2], side, palette }
    worlds.set(name, spec)
    if (smooth) spec.kind = 'volume'
    out.push(
      ...generated(
        smooth ? volumeSource(spec) : worldSource(spec),
        '<' + d.kind + ' ' + name + '>',
      ),
    )
  }
  const lit = (value, t) => ({ kind: 'num', value, t, type: 'int' })
  const call = (t, name, args) => ({
    kind: 'call',
    t: { ...t, text: name },
    name,
    args: args.map(x => ({ x })),
  })
  function visit(o) {
    if (!o || typeof o !== 'object') return
    if (Array.isArray(o)) {
      for (const x of o) visit(x)
      return
    }
    if (o.kind === 'volumeLoop') {
      const w = worlds.get(o.world.text)
      if (!w) fail(o.world, 'Expected a world name.')
      const dims = o.ids.length === 2 ? [w.width, w.depth] : [w.width, w.height, w.depth]
      const order = o.ids.length === 2 ? [0, 1] : [0, 2, 1]
      let inner = o.body
      for (const i of order)
        inner = [
          {
            kind: 'range',
            t: o.t,
            id: o.ids[i],
            start: lit(0, o.t),
            end: lit(dims[i], o.t),
            body: inner,
          },
        ]
      Object.assign(o, inner[0])
    }
    if (o.kind === 'set' || o.kind === 'pair') {
      for (const field of o.kind === 'pair' ? [o.a, o.b] : [o.a]) {
        const node = field?.kind === 'index' ? field.a : field
        if (node?.kind === 'member' && worlds.get(node.a?.name)?.kind === 'volume')
          fail(
            node.t,
            'Volume buffers and counters are read-only. Use set, ball, carve, stroke, paint or detail.',
          )
      }
    }
    if (o.kind === 'set' && o.a.kind === 'index' && o.a.a.kind === 'id' && worlds.has(o.a.a.name)) {
      const lhs = o.a
      if (!lhs.third || o.op !== '=') fail(o.t, 'Use world[x,y,z] = material.')
      o.kind = 'discard'
      o.x = call(lhs.t, lhs.a.name + '_set', [lhs.index, lhs.second, lhs.third, o.x])
      delete o.a
    }
    for (const name of Object.keys(o)) if (name !== 't' && name !== 'file') visit(o[name])
    if (o.kind === 'index' && o.a.kind === 'id' && worlds.has(o.a.name)) {
      if (!o.third) fail(o.t, 'Use all three world coordinates.')
      Object.assign(o, call(o.t, o.a.name + '_get', [o.index, o.second, o.third]))
      delete o.a
      delete o.index
      delete o.second
      delete o.third
    } else if (o.kind === 'member' && o.a.kind === 'id' && worlds.has(o.a.name)) {
      const w = worlds.get(o.a.name)
      if (
        !(w.kind === 'volume' ? volumeMembers : members).has(o.prop) &&
        !w.palette.includes(o.prop)
      )
        fail(o.t, 'Unknown world property ' + o.prop)
      o.kind = 'id'
      o.name = w.name + '_' + o.prop
      o.t = { ...o.t, text: o.name }
      delete o.a
    } else if (o.kind === 'call' && o.name.includes('.')) {
      const [owner, method] = o.name.split('.')
      if (worlds.has(owner)) {
        if (!(worlds.get(owner).kind === 'volume' ? volumeMethods : methods).has(method))
          fail(o.t, 'Unknown ' + (worlds.get(owner).kind || 'world') + ' method ' + method)
        o.name = owner + '_' + method
        o.t = { ...o.t, text: o.name }
      }
    }
  }
  for (const d of out) visit(d)
  return {
    defs: out,
    worlds: [...worlds.values()].filter(s => !s.kind),
    volumes: [...worlds.values()].filter(s => s.kind === 'volume'),
  }
}
