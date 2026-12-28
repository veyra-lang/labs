// A trace samples immutable copies, never views into live WebAssembly memory.
// The first pass finds the exact event count. The second keeps the edges of
// the run (including the last steps before a fault) and stratifies the rest.
import { compile, instantiate, collection, bigInteger, version, RuntimeFault } from './index.mjs'
import { parseArguments } from './arguments.mjs'
export { mountTrace, traceHTML } from './trace-view.mjs'
const encoder = new TextEncoder()
const length = value => encoder.encode(JSON.stringify(value)).length
function scalar(n) {
  if (typeof n !== 'number') return n
  return Object.is(n, -0) ? '-0' : Number.isFinite(n) ? n : String(n)
}
function integer(name, n, min, max) {
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw RangeError(name + ' must be an integer from ' + min + ' to ' + max + '.')
  return n
}
const plain = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, scalar(v)]))
const series = (n, read) => Array.from({ length: n }, (_, i) => scalar(read(i)))
const cap = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s)
function network(vm, spec) {
  const { name, input, layers } = spec
  const get = key => vm.arrays[name + '_' + key]
  const weights = get('weights'),
    gradient = get('grad'),
    bias = get('bias')
  const nodes = [
    { width: input, act: 'input', values: series(Math.min(8, input), j => get('input')[j]) },
  ]
  let source = input,
    w = 0,
    b = 0
  for (const [i, { width, act }] of layers.slice(0, 8).entries()) {
    const out = get(i === layers.length - 1 ? 'output' : 'h' + (i + 1))
    const n = Math.min(width, 8),
      m = Math.min(source, 8)
    const offset = k => w + Math.floor(k / m) * source + (k % m)
    nodes.push({
      width,
      act,
      values: series(n, j => out[j]),
      bias: series(n, j => bias[b + j]),
      weights: series(n * m, j => weights[offset(j)]),
      gradient: series(n * m, j => gradient[offset(j)]),
    })
    w += width * source
    b += width
    source = width
  }
  const n = Math.min(8, layers.at(-1).width)
  return {
    kind: 'net',
    name,
    nodes,
    parameters: spec.parameters,
    depth: layers.length,
    target: series(n, j => get('target')[j]),
    output: series(n, j => get('output')[j]),
  }
}
function crossSection(vm, spec) {
  const { name, width, height, depth } = spec
  const cells = vm.arrays[name + '_cells']
  const plane = Math.floor(depth / 2)
  const columns = Math.min(28, width),
    rows = Math.min(24, height)
  const values = series(rows * columns, i => {
    const x = Math.floor(((i % columns) * width) / columns)
    const y = height - 1 - Math.floor((Math.floor(i / columns) * height) / rows)
    return cells[x + width * (plane + depth * y)]
  })
  return {
    kind: spec.kind === 'volume' ? 'volume' : 'world',
    name,
    columns,
    values,
    width,
    height,
    depth,
    plane,
    solid: vm.exports[name + '_solid'].value,
    palette: spec.palette.slice(0, 12),
  }
}
function storage(vm) {
  const { manifest: m } = vm
  const exclude = new Set()
  const streams = new Set(m.streams?.map(x => x.name))
  const readers = []
  const registered = []
  const groups = []
  const add = (name, read) => {
    readers.push(read)
    registered.push(name)
  }
  for (const spec of m.networks) {
    groups.push(spec.name + '_')
    add(spec.name, () => network(vm, spec))
  }
  for (const spec of [...m.worlds, ...(m.volumes ?? [])]) {
    groups.push(spec.name + '_')
    add(spec.name, () => crossSection(vm, spec))
  }
  for (const { name, nbytes, fields } of m.packets) {
    exclude.add(name + '_bytes')
    add(name, () => ({
      name,
      kind: 'packet',
      columns: 16,
      values: Array.from(vm.arrays[name + '_bytes'].subarray(0, 256)),
      length: nbytes,
      fields: fields.slice(0, 32).map(({ name, ty, offset, size }) => ({ name, ty, offset, size })),
    }))
  }
  for (const spec of m.collections ?? []) {
    const { name, kind } = spec
    const view = collection(vm, name)
    add(name, () => {
      const n = view.length
      const take = Math.min(n, 256)
      return {
        name,
        kind,
        length: n,
        capacity: view.capacity,
        limit: view.limit,
        values: series(take, i => view.at(i)),
        columns: Math.min(16, take) || 1,
        ...(kind === 'text'
          ? { text: new TextDecoder().decode(vm.arrays[spec.storage].subarray(0, take)) }
          : {}),
      }
    })
  }
  for (const spec of m.big ?? []) {
    const { name, precision } = spec
    const view = bigInteger(vm, name)
    add(name, () => {
      const data = view.string()
      const digits = data.length - Number(data.startsWith('-'))
      return {
        name,
        kind: 'big',
        digits,
        capacity: precision,
        text: data.length <= 128 ? data : data.slice(0, 64) + '…' + data.slice(-64),
      }
    })
  }
  for (const a of m.arrays) {
    const { name, size, shape } = a
    if (
      name.startsWith('_seq_') ||
      name.startsWith('_wide_') ||
      exclude.has(name) ||
      groups.some(p => name.startsWith(p))
    )
      continue
    add(name, () => {
      const buf = vm.arrays[name]
      const columns = shape?.at(-1) ?? Math.min(16, size)
      return {
        name,
        kind: shape ? 'tensor' : a.kind,
        shape,
        length: size,
        columns,
        values: series(Math.min(size, 256), i =>
          a.kind === 'mask' ? (buf[i >>> 5] >>> (i & 31)) & 1 : buf[i],
        ),
      }
    })
  }
  const globals = m.globals.filter(g => !/^(?:\$|_seq_|_wide_)/.test(g.name))
  return function sample(focus) {
    const values = globals.slice(0, 48).map(({ name, ty }) => {
      const v = vm.exports[name].value
      return [name, ty === 'bool' ? !!v : scalar(v)]
    })
    let ids = readers.map((_, i) => i)
    if (focus) {
      const id = registered.indexOf(focus)
      if (id < 0 && !globals.some(g => g.name === focus))
        throw RangeError('No state or buffer named ' + focus + '.')
      if (id >= 0) ids = [id, ...ids.filter(i => i !== id)]
      else if (!values.some(v => v[0] === focus))
        values.unshift([focus, scalar(vm.exports[focus].value)])
    }
    const panels = []
    let panelBytes = 0
    for (const id of ids.slice(0, 10)) {
      const sample = readers[id]()
      panelBytes += length(sample)
      if (panels.length && panelBytes > 49152) break
      panels.push(sample)
    }
    return {
      globals: Object.fromEntries(values),
      panels,
      bytes: vm.exports.memory?.buffer.byteLength ?? 0,
      omitted: readers.length - panels.length + Math.max(0, globals.length - values.length),
      ...(streams.size ? { streams: [...streams].slice(0, 12) } : {}),
    }
  }
}
// Do not always sample the same minibatch item or loop phase. Reserve an
// exact beginning and ending, then pick one event inside each middle band.
function selection(total, n) {
  if (n >= total) return null
  const head = Math.min(4, Math.floor(n / 3)),
    tail = Math.min(8, Math.ceil(n / 3))
  const set = new Set()
  for (let i = 1; i <= head; i++) set.add(i)
  for (let i = total - tail + 1; i <= total; i++) set.add(i)
  const k = n - head - tail,
    range = total - head - tail
  for (let j = 0; j < k; j++) {
    const offset = (Math.imul(0x9e3779b1, j + 1) >>> 0) / 4294967296
    const start = Math.floor((j * range) / k),
      end = Math.floor(((j + 1) * range) / k)
    set.add(1 + head + start + Math.floor((end - start) * offset))
  }
  return set
}
function run(vm, entry, args, recorder) {
  vm.inspector.observe(recorder)
  try {
    return { ok: true, result: scalar(vm.call(entry, ...args)) ?? null }
  } catch (e) {
    if (!(e instanceof RuntimeFault)) throw e
    // WebKit keeps Error.line and .column non-enumerable even after assignment.
    // Copy the coordinates explicitly when crossing the worker boundary.
    return {
      ok: false,
      fault: {
        ...plain(e),
        message: e.message,
        file: e.file,
        line: e.line,
        column: e.column,
        locals: plain(Object.fromEntries(Object.entries(e.locals ?? {}).slice(0, 48))),
      },
    }
  } finally {
    vm.inspector.observe(null)
  }
}
function location(debug, id) {
  const s = debug.sites[id]
  if (!s) return null
  return {
    file: debug.files[s.source],
    line: s.line,
    column: s.column,
    fn: s.fn,
    excerpt: debug.lines[s.source][s.line],
    kind: s.kind,
  }
}
// Debug a single tick from an existing, fixed-layout instance. Names,
// types and offsets must match. Debug and release builds have different
// private diagnostic globals, so never transfer those slots.
function seed(target, from) {
  if (!from) return
  const fresh = target.manifest,
    prior = from.manifest
  if (
    !prior ||
    prior.growth ||
    fresh.growth ||
    JSON.stringify(prior.arrays) !== JSON.stringify(fresh.arrays)
  )
    throw TypeError('Recording from a running instance needs the same fixed array layout.')
  const state = m => m.globals.filter(v => !v.name.startsWith('$'))
  if (JSON.stringify(state(fresh)) !== JSON.stringify(state(prior)))
    throw TypeError('State layout does not match the running program.')
  for (const key of ['big', 'collections', 'worlds', 'volumes', 'networks', 'packets', 'streams']) {
    if (JSON.stringify(fresh[key]) !== JSON.stringify(prior[key]))
      throw TypeError('The running program uses a different ' + key + ' layout.')
  }
  for (const { name } of state(fresh)) target.exports[name].value = from.exports[name].value
  for (const { name } of fresh.arrays) target.arrays[name].set(from.arrays[name])
}
export function recordTrace(source, opts = {}) {
  const requested = integer('frames', opts.frames ?? 360, 3, 2048)
  const budget = integer('budget', opts.budget ?? 28000000, 1, 2147483647)
  const maxBytes = integer(
    'traceBytes',
    opts.traceBytes ?? 4 * 1024 * 1024,
    65536,
    32 * 1024 * 1024,
  )
  const line = opts.line == null ? null : integer('line', opts.line, 1, 2147483647)
  const artifact = compile(source, {
    record: true,
    file: opts.file ?? 'main.vey',
    fuel: budget,
    tests: !!opts.test,
    maxBytes: opts.maxBytes ?? 64 * 1024 * 1024,
  })
  const m = artifact.manifest,
    debug = m.debug
  const test = opts.test && m.tests.find(t => t.title === opts.test)
  if (opts.test && !test) throw Error('No test named ' + opts.test + '.')
  const entry = test?.name ?? opts.entry ?? 'main'
  const args = parseArguments(m, entry, (opts.args ?? []).map(String))
  const module = new WebAssembly.Module(artifact.bytes)
  // Veyra programs import only pure math and the inspector. Replaying a
  // file cannot re-issue a network request or trigger a host callback.
  const operations = debug.sites.map(s => {
    if (!s.generated) return ''
    return s.fn.slice(s.fn.lastIndexOf('_') + 1)
  })
  let last = -1,
    regular = 0,
    effects = 0
  const visible = () =>
    line === null ||
    (last >= 0 &&
      debug.sites[last].line === line &&
      (!opts.lineFile || debug.files[debug.sites[last].source] === opts.lineFile))
  const counts = { train: 0, mesh: 0, pack: 0, unpack: 0 }
  let index = instantiate(module)
  seed(index, opts.from)
  const census = run(index, entry, args, {
    accept(id) {
      const op = operations[id]
      if (!op) last = id
      if (!visible()) return false
      if (op) {
        counts[op]++
        effects++
      } else regular++
      return false
    },
  })
  if (line !== null && regular + effects === 0)
    throw RangeError('Line ' + line + ' did not execute.')
  const actual = index.inspector.steps
  index = null
  const vm = instantiate(module)
  seed(vm, opts.from)
  const read = storage(vm)
  const per = Math.max(512, length(read(opts.focus)) + 384)
  const capacity = Math.max(2, Math.min(requested - 1, Math.floor(maxBytes / per) - 1))
  const reserve = Math.min(effects, Math.max(capacity - regular, Math.floor(capacity * 0.52)))
  const keep = [selection(regular, capacity - reserve), selection(effects, reserve)]
  let i = 0,
    k = 0
  const frames = []
  let bytes = 0
  const add = frame => {
    const size = length(frame) + 1
    frames.push(frame)
    bytes += size
    if (bytes > maxBytes && frames.length > 3) {
      // Collections may grow several orders of magnitude after the first
      // snapshot. Compact previously sampled frames instead of accumulating.
      const remove = Math.floor(frames.length / 3)
      for (let j = remove; j > 0; j--) {
        bytes -= length(frames[2 * j - 1]) + 1
        frames.splice(2 * j - 1, 1)
      }
    }
  }
  last = -1
  const result = run(vm, entry, args, {
    accept(id) {
      const op = operations[id]
      if (!op) last = id
      if (!visible()) return false
      const at = op ? ++k : ++i
      return keep[+!!op]?.has(at) ?? true
    },
    frame(id, step, locals) {
      const op = operations[id]
      const fn = debug.sites[id].fn
      const owner = op ? fn.slice(0, -op.length - 1) : null
      add({
        step,
        op: op || 'before',
        where: location(debug, last < 0 ? id : last),
        ...(owner ? { owner, number: k } : {}),
        locals: plain(locals),
        ...read(opts.focus),
      })
    },
  })
  if (
    actual !== vm.inspector.steps ||
    regular !== i ||
    effects !== k ||
    JSON.stringify(census) !== JSON.stringify(result)
  )
    throw Error('Replay diverged. No trace was saved.')
  const { fault } = result
  const where = fault
    ? {
        file: fault.file,
        line: fault.line,
        column: fault.column,
        fn: fault.fn,
        excerpt: fault.excerpt,
        kind: 'fault',
      }
    : location(debug, last)
  add({
    step: actual + 1,
    op: fault ? 'fault' : 'return',
    where,
    locals: fault?.locals ?? {},
    ...read(opts.focus),
  })
  const report = {
    format: 'veyra.trace.1',
    version,
    entry,
    args: args.map(scalar),
    ...(opts.from ? { resumed: true } : {}),
    ...(test ? { test: test.title } : {}),
    events: actual,
    matched: regular + effects,
    counts,
    ...result,
    frames,
  }
  while (length(report) > maxBytes && frames.length > 2) {
    frames.splice(1, frames.length - 2, ...frames.slice(1, -1).filter((_, j) => j % 2))
  }
  if (length(report) > maxBytes)
    throw RangeError('Increase traceBytes to include both the first and final snapshots.')
  return report
}
