// Debug builds add callbacks. The fast path has no tracing imports or source text.
export function wireDebug(mod, manifest) {
  const offset = mod.imports.length
  function imported(name, ty, ...params) {
    const index = mod.imports.length
    mod.imports.push({ namespace: 'debug', name, ty, params: params.map(ty => ({ ty })), index })
    return index
  }
  const sites = [],
    lines = [],
    files = [],
    cache = new Map()
  mod.debug = {
    step: imported('step', 'int', 'int'),
    value: imported('value', 'void', 'double'),
    trap: imported('trap', 'void', 'int', 'double', 'double'),
    site(f, s, t, code, extra = {}) {
      t = t ?? s?.t ?? f.id
      const { file, line, col, column } = t
      if (!cache.has(file)) {
        cache.set(file, files.length)
        files.push(file.name)
        lines.push(Object.create(null))
      }
      const k = cache.get(file)
      lines[k][line] = (file.lines[line - 1] ?? '').slice(0, 320)
      const visible = (s?.visible || []).map(([name, v]) => [name, v.ty])
      return (
        sites.push({
          fn: f.name,
          code,
          ...(f.generated ? { generated: true } : {}),
          ...(code === 'V0000' && f.samples && s?.idx?.name === '$sample'
            ? { beginSamples: true }
            : {}),
          ...(code === 'V0000' && f.samples && s?.kind === 'init' && s.t === f.samples.inputs[0]
            ? { nextSample: true }
            : {}),
          source: k,
          line,
          column: col ?? column,
          visible,
          ...extra,
        }) - 1
      )
    },
  }
  if (mod.options.record) {
    mod.debug.frame = imported('frame', 'void', 'int')
    manifest.imports.push('debug.frame')
  }
  for (const fn of mod.funcs) fn.index += mod.imports.length - offset
  manifest.debug = { sites, files, lines }
  manifest.imports.push('debug.step', 'debug.value', 'debug.trap')
}
const numeric = n => (Number.isFinite(n) ? n : String(n))
const typed = (n, ty) => (ty === 'bool' ? !!n : numeric(n))
// Keep exact 64-bit values printable and JSON-safe. The callback ABI
// transports two exact 32-bit numbers rather than one rounded double.
const longWord = ty => ty === 'u64' || ty === 'i64'
export function faultWord(low, high, ty) {
  if (!longWord(ty)) return ty === 'u32' ? low >>> 0 : low
  const bits = (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)
  return String(ty === 'i64' ? BigInt.asIntN(64, bits) : bits)
}
function localValues(visible, values) {
  let i = 0
  const entries = []
  for (const [name, ty] of visible) {
    if (i >= values.length) break
    const low = values[i++]
    entries.push([name, longWord(ty) ? faultWord(low, values[i++], ty) : typed(low, ty)])
  }
  return Object.fromEntries(entries)
}
// The same V3001 status protects indices and enum tags. A tag limit is
// the number of cases, which can differ from the number of stored rows.
export function accessFault(detail, site, value, limit) {
  const buffer = site.buffer
  if (site.enumTag) {
    Object.assign(detail, { buffer, tag: value, caseCount: limit })
    return 'Invalid enum tag ' + value + ' for ' + buffer + ' (' + limit + ' cases).'
  }
  Object.assign(detail, { buffer, index: value, length: limit })
  return 'Index ' + value + ' is out of bounds for ' + buffer + ' (length ' + limit + ').'
}
export class RuntimeFault extends WebAssembly.RuntimeError {
  constructor(where, detail, message) {
    super(message)
    this.name = 'VeyraFault'
    Object.assign(this, where, detail)
  }
  toString() {
    if (!this.excerpt)
      return `${this.file}:${this.line}:${this.column}  ${this.code}  ${this.message}`
    return `${this.file}:${this.line}:${this.column}  ${this.code}  ${this.message}\n${this.excerpt}\n${' '.repeat(Math.max(0, Math.min(320, this.column - 1)))}^`
  }
}
export function debuggerFor({ sites, files, lines }) {
  let total = 0,
    limit = 0,
    stopAt = Infinity,
    position = 0,
    breakLine,
    breakFile
  const values = [],
    ring = []
  let hits,
    recorder,
    trial = -1
  function locate(id) {
    const s = sites[id]
    return {
      code: s.code,
      file: files[s.source],
      line: s.line,
      column: s.column,
      fn: s.fn,
      excerpt: lines[s.source][s.line],
    }
  }
  function watch({ trace = 0, step, line, file, skip = 0, coverage = false } = {}) {
    hits = coverage ? new Float64Array(sites.length) : undefined
    if (!Number.isInteger(trace) || trace < 0 || trace > 10000)
      throw RangeError('Keep between 0 and 10000 trace events.')
    for (const n of [step, line])
      if (n != null && (!Number.isSafeInteger(n) || n < 1))
        throw RangeError('Lines and steps start at one.')
    total = 0
    trial = -1
    limit = trace
    stopAt = step ?? Infinity
    position = skip
    breakLine = line
    breakFile = file
    values.length = 0
    ring.length = 0
  }
  function coverage() {
    if (!hits) return []
    const report = []
    for (let id = 0; id < sites.length; id++) {
      const s = sites[id]
      if (s.code !== 'V0000' || s.fn.startsWith('$') || s.generated) continue
      const { file, line, column, fn } = locate(id)
      report.push({ id, file, line, column, fn, hits: hits[id] })
    }
    return report
  }
  function history() {
    const n = ring.length
    return Array.from({ length: n }, (_, i) => ({
      step: total - n + i + 1,
      ...locate(ring[(total - n + i) % n]),
    }))
  }
  return {
    begin() {
      trial = -1
    },
    observe(listener) {
      recorder = listener
    },
    watch,
    history,
    coverage,
    get steps() {
      return total
    },
    hooks: {
      step(id) {
        const s = sites[id]
        if (s.beginSamples) trial = -1
        if (s.nextSample) trial++
        if (hits) hits[id]++
        if (limit) ring[total % limit] = id
        total++
        if (recorder) return +recorder.accept(id, total)
        return +(
          total === stopAt ||
          (total > position &&
            breakLine === s.line &&
            (!breakFile || breakFile === files[s.source]))
        )
      },
      value(n) {
        values.push(n)
      },
      frame(id) {
        const s = sites[id]
        const locals = localValues(s.visible, values)
        values.length = 0
        if (recorder) recorder.frame(id, total, locals)
        else throw new RuntimeFault(locate(id), { step: total, locals }, 'Paused before statement.')
      },
      trap(id, a, b) {
        const s = sites[id],
          where = locate(id)
        if (longWord(s.ty)) {
          b = faultWord(b, values.pop(), s.ty)
          a = faultWord(a, values.pop(), s.ty)
        }
        const locals = localValues(s.visible, values)
        values.length = 0
        const data = { step: total, locals, ...(trial >= 0 ? { trial } : {}) }
        let message
        switch (s.code) {
          case 'V3001':
            if (s.rangeLength !== undefined) {
              Object.assign(data, { buffer: s.buffer, start: a, end: b, length: s.rangeLength })
              message = `Cannot fill ${s.buffer} from ${a} to ${b}. Use 0 <= start <= end <= ${s.rangeLength}.`
              break
            }
            message = accessFault(data, s, a, b)
            break
          case 'V3002':
            data.left = a
            data.right = b
            data.operator = s.op
            message =
              b === 0 || b === '0'
                ? 'Integer division or remainder by zero.'
                : 'Signed integer division overflow.'
            break
          case 'V3003':
            message = 'Assertion failed.'
            if (s.op) {
              data.actual = typed(a, s.ty)
              data.expected = typed(b, s.ty)
              data.operator = s.op
              message = `Assertion failed. Expected ${data.actual} ${s.op} ${data.expected}.`
            }
            break
          case 'V3009':
            data.operation = s.operation
            data.left = a
            if (['add', 'sub', 'mul'].includes(s.operation)) data.right = b
            message = 'Integer result out of range (' + s.operation + ').'
            break
          case 'V3004':
            message = 'Execution budget exhausted.'
            break
          case 'V3007':
            data.big = s.big.name
            data.operation = s.big.operation
            data.precision = s.big.precision
            message =
              data.big +
              '.' +
              data.operation +
              ' failed. Check the ' +
              data.precision +
              '-digit capacity and any divisor.'
            break
          case 'V3006':
            data.stream = s.random.name
            data.operation = s.random.operation
            data.actual = b
            data.expected = a
            message =
              data.operation === 'roll'
                ? 'A die needs at least one side.'
                : 'Expected a non-empty random range with lo < hi. Received ' +
                  b +
                  ' and ' +
                  a +
                  '.'
            break
          case 'V3005': {
            const { name, operation, issue, capacity } = s.collection
            data.collection = name
            data.operation = operation
            data.capacity = capacity
            if (issue === 'index') {
              data.index = a
              if (s.op === '<') data.length = b
              message =
                a < 0
                  ? 'Negative index ' + a + ' for ' + name + '.'
                  : 'Index ' + a + ' is outside ' + name + ' (length ' + b + ').'
            } else if (issue === 'empty')
              message = 'Cannot call ' + operation + ' on empty ' + name + '.'
            else message = name + '.' + operation + ' exceeds capacity ' + capacity + '.'
            break
          }
          default:
            message = 'Paused before statement.'
        }
        throw new RuntimeFault(where, data, message)
      },
    },
  }
}
