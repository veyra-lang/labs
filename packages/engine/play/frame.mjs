import { gameLimits, numericKeys } from './format.mjs'

const cache = new WeakMap()
const clamp = (v, limit) => Math.max(0, Math.min(v, limit))
function finite(value, key) {
  if (!Number.isFinite(value)) throw RangeError('Non-finite game value ' + key + '.')
  return value
}
function compileReader(p, vm) {
  const { manifest, exports: e, arrays: a } = vm
  if (!manifest || !e.playTick || !a['playMessage.tick'])
    throw TypeError('Expected a compiled Veyra game with metadata.')
  const globals = new Set(manifest.globals.map(g => g.name))
  const parameters = new Map(
    p.parameters.map(v => [v.id, v.type === 'real' ? Math.fround(v.value) : v.value]),
  )
  const buffers = new Map(
    manifest.arrays.filter(b => b.kind === 'buffer').map(b => [b.name, b.size]),
  )
  const scalar = key => {
    if (!globals.has(key)) throw TypeError('Missing state ' + key + '.')
    const cell = e[key]
    return () => finite(cell.value, key)
  }
  const values = p.values.map(v => ({ ...v, access: scalar(v.read) }))
  const visible = values.filter(v => !v.hidden)
  const status = p.outcome && scalar(p.outcome.read)
  if (status && !['int', 'bool'].includes(manifest.globals.find(g => g.name === p.outcome.read).ty))
    throw TypeError('Use an int or bool state for the result.')
  function result() {
    if (!status) return 'running'
    const state = status()
    return state === p.outcome.win ? 'won' : state === p.outcome.lose ? 'lost' : 'running'
  }
  function state() {
    const outcome = result()
    const out = { tick: e.playTick.value, won: outcome === 'won', lost: outcome === 'lost' }
    for (const v of values) out[v.id] = v.access()
    return out
  }
  function readValues() {
    return visible.map(({ id, label, unit, digits, access }) => ({
      id,
      label,
      unit,
      digits,
      value: access(),
    }))
  }
  let items = 0,
    sprites = 0
  const layers = p.graphics.map(g => {
    let capacity
    if (g.field !== undefined) {
      const name = [...buffers.keys()].find(key => key === g.field || key.startsWith(g.field + '.'))
      if (!name) throw TypeError('Missing field or buffer ' + g.field + ' for ' + g.id + '.')
      capacity = buffers.get(name)
    }
    const count = Math.min(
      g.field === 'playObject' ? p.objects.length : (capacity ?? 1),
      g.limit ?? Infinity,
    )
    items += count
    if (items > gameLimits.items)
      throw RangeError(
        'Use at most 8,192 possible shapes across all layers. Reduce the field limits.',
      )
    if (g.asset && (sprites += count) > 1024)
      throw RangeError('Use at most 1,024 sprite instances.')
    function make(input) {
      if (typeof input === 'number') return () => input
      const { read, scale = 1, offset = 0 } = typeof input === 'string' ? { read: input } : input
      if (globals.has(read)) {
        const get = scalar(read)
        return () => finite(get() * scale + offset, read)
      }
      if (parameters.has(read)) {
        const value = finite(parameters.get(read) * scale + offset, read)
        return () => value
      }
      if (!buffers.has(read))
        throw TypeError('Missing state, parameter or lane ' + read + ' for ' + g.id + '.')
      if (buffers.get(read) !== capacity)
        throw TypeError('Use fields with the same capacity for ' + g.id + ' and ' + read + '.')
      const data = a[read]
      return index => finite(data[index] * scale + offset, read)
    }
    const refs = {}
    for (const key of numericKeys) if (g[key] !== undefined) refs[key] = make(g[key])
    const check = g.when && make(g.when.read)
    const radius = ['rect', 'line', 'text'].includes(g.kind) ? 0 : 10
    const weight = g.kind === 'ring' ? 3 : g.stroke ? 1 : 0
    return out => {
      for (let i = 0; i < count; i++) {
        if ((refs.active && refs.active(i) === 0) || (check && check(i) !== g.when.equals)) continue
        const r = clamp(refs.radius?.(i) ?? radius, 1e5)
        const diameter = radius ? 2 * r : 20
        const tint = refs.tint ? Math.trunc(refs.tint(i)) : 0
        const item = {
          id: g.id,
          label: g.label,
          kind: g.kind,
          index: g.field ? i : -1,
          x: refs.x?.(i) ?? 0,
          y: refs.y?.(i) ?? 0,
          x2: refs.x2?.(i) ?? 0,
          y2: refs.y2?.(i) ?? 0,
          width: clamp(refs.width?.(i) ?? (g.kind === 'line' ? 2 : diameter), 1e5),
          height: clamp(refs.height?.(i) ?? diameter, 1e5),
          radius: r,
          angle: refs.angle?.(i) ?? 0,
          alpha: clamp(refs.alpha?.(i) ?? 1, 1),
          color: g.palette?.[tint] ?? g.color,
          tint,
          value: refs.value?.(i) ?? 0,
          text: g.text ?? '',
          finish: g.finish,
          strokeWidth: clamp(refs.strokeWidth?.(i) ?? weight, 1e5),
          glow: clamp(refs.glow?.(i) ?? 0, 96),
          shadow: clamp(refs.shadow?.(i) ?? 0, 32),
        }
        if (g.stroke) item.stroke = g.stroke
        if (g.asset) item.asset = g.asset
        if (g.sides) item.sides = g.sides
        if (g.points) item.points = g.points.slice()
        if (g.field === 'playObject') item.object = p.objects[i].id
        if (
          Math.max(Math.abs(item.x), Math.abs(item.y), Math.abs(item.x2), Math.abs(item.y2)) > 1e8
        )
          throw RangeError('Coordinates for ' + g.id + ' left the drawing area.')
        out.push(item)
      }
    }
  })
  function events() {
    const count = e.playCount.value,
      tick = e.playTick.value
    const out = []
    for (let serial = Math.max(0, count - gameLimits.messages); serial < count; serial++) {
      const index = serial & (gameLimits.messages - 1)
      const kind = a['playMessage.kind'][index]
      const entry = p.events[kind]
      if (!entry) throw RangeError('Unknown event code ' + kind + '. Use an EVT_ constant.')
      const at = a['playMessage.tick'][index]
      const age = (tick - at) / p.hz
      if (age < 0 || age >= entry.duration) continue
      const seed = (Math.imul(serial + 1, 16807) + Math.imul(at, 31)) | 0
      const item = { ...entry, tick: at, serial, seed, age }
      for (const key of ['x', 'y', 'value', 'dx', 'dy'])
        item[key] = finite(a['playMessage.' + key][index], entry.id + '.' + key)
      out.push(item)
    }
    return out
  }
  const clock = e.playTick
  const messages = e.playCount
  const objects = e.playObjects
  const checks = values.map(v => ({ cell: e[v.read], name: v.read }))
  function validate(tick) {
    const n = messages.value
    if (clock.value !== tick || n < 0 || objects.value !== p.objects.length)
      throw RangeError('The script changed a reserved clock, event count or object count.')
    if (status) status()
    for (let i = 0; i < checks.length; i++) {
      const v = checks[i]
      finite(v.cell.value, v.name)
    }
    for (let i = n - 1; i >= Math.max(0, n - gameLimits.messages); i--) {
      const index = i & (gameLimits.messages - 1)
      if (a['playMessage.tick'][index] !== tick) break
      if (!p.events[a['playMessage.kind'][index]])
        throw RangeError('Unknown event code. Use an EVT_ constant.')
      for (const key of ['x', 'y', 'value', 'dx', 'dy']) finite(a['playMessage.' + key][index], key)
    }
  }
  function frame() {
    const graphics = []
    for (const append of layers) append(graphics)
    const tick = e.playTick.value
    return {
      tick,
      time: tick / p.hz,
      width: p.width,
      height: p.height,
      background: p.background,
      surface: p.surface,
      result: result(),
      values: readValues(),
      graphics,
      events: events(),
    }
  }
  return { state, values: readValues, result, events, frame, validate }
}

// A VM pins neither the old project nor its replacement. The hot path
// resolves names just once and only reads the declared numeric lanes.
export function readers(project, vm) {
  let projects = cache.get(vm)
  if (!projects) cache.set(vm, (projects = new WeakMap()))
  let reader = projects.get(project)
  if (!reader) projects.set(project, (reader = compileReader(project, vm)))
  return reader
}
export function readFrame(project, vm) {
  return readers(project, vm).frame()
}
