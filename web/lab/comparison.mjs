// Called only by the disposable playground worker. The compiler binary is
// embedded at site build time. The only program input is local source text.
import { createCompiler } from '../../compiler/browser.mjs'
import { instantiate, readManifest, supportsSIMD, version } from '../../src/index.mjs'
import { parseArguments } from '../../src/arguments.mjs'

const section = [
  'Custom data',
  'Signatures',
  'Imports',
  'Defined functions',
  'Tables',
  'Memory',
  'Globals',
  'Exports',
  'Start function',
  'Elements',
  'Instructions',
  'Initial data',
  'Data count',
]
function sizes(bytes) {
  let index = 8
  const parts = [{ name: 'File header', bytes: 8, offset: 0 }]
  while (index < bytes.length) {
    const offset = index,
      type = bytes[index++]
    let length = 0,
      shift = 0,
      byte
    do {
      if (index === bytes.length || shift >= 35) throw Error('Invalid section length')
      byte = bytes[index++]
      length += (byte & 127) * 2 ** shift
      shift += 7
    } while (byte & 128)
    index += length
    if (index > bytes.length) throw Error('Invalid module section')
    parts.push({ name: section[type] ?? 'Section ' + type, offset, bytes: index - offset })
  }
  return parts
}
function timed(job, n) {
  const begin = performance.now()
  for (let i = 0; i < n; i++) job()
  return performance.now() - begin
}
function interval(job) {
  let n = 1
  while (timed(job, n) < 1.5 && n < 32) n *= 2
  return n
}
const firstDifference = (a, b) => {
  const left = a.manifest.globals.filter(v => !v.name.startsWith('$')).map(v => v.name)
  const right = b.manifest.globals.filter(v => !v.name.startsWith('$')).map(v => v.name)
  for (const name of new Set([...left, ...right])) {
    if (
      !a.exports[name] ||
      !b.exports[name] ||
      !Object.is(a.exports[name].value, b.exports[name].value)
    )
      return 'Global ' + name
  }
  const names = new Set([...Object.keys(a.arrays), ...Object.keys(b.arrays)])
  for (const name of names) {
    const x = a.arrays[name],
      y = b.arrays[name]
    if (!x || !y || x.constructor !== y.constructor || x.length !== y.length)
      return 'Layout of ' + name
    for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return name + '[' + i + ']'
  }
}
function verify(rows, entry, values) {
  if (rows.some(r => r.error)) return { error: 'Fix the source before comparing the two builds.' }
  const out = [],
    machines = []
  for (const row of rows) {
    try {
      const machine = instantiate(row.bytes)
      const args = parseArguments(machine.manifest, entry, values)
      const value = machine.call(entry, ...args)
      out.push(value)
      machines.push(machine)
      row.output = value === undefined ? 'void' : Object.is(value, -0) ? '-0' : String(value)
    } catch (error) {
      row.trap = String(error).slice(0, 320)
    }
  }
  if (machines.length !== rows.length)
    return { error: 'One or both calls stopped. Use Trace for the failing line.' }
  const field = !Object.is(...out) ? 'Function result' : firstDifference(...machines)
  if (field) return { error: 'First difference · ' + field }
  return {
    ok: true,
    entry,
    message:
      'Both calls returned ' +
      rows[0].output +
      '. Global values and array contents also matched for this input.',
  }
}
export function compareBuilds({ source, execute, entry, values }, binary) {
  const flags = { file: 'main.vey', metadata: true, maxBytes: 16 * 1024 * 1024 }
  const simd = supportsSIMD()
  let engine, initError
  const start = performance.now()
  try {
    engine = createCompiler(binary())
  } catch (e) {
    initError = e
  }
  const setup = performance.now() - start
  const jobs = [
    { ...flags, optimize: false, simd: false },
    { ...flags, optimize: true, simd },
  ].map(options => () => {
    if (initError) throw initError
    return engine.compile(source, options)
  })
  const records = jobs.map((job, index) => {
    const id = index ? 'optimised' : 'scalar'
    try {
      const at = performance.now()
      const artifact = job()
      const first = performance.now() - at
      const { bytes } = artifact,
        module = new WebAssembly.Module(bytes),
        manifest = readManifest(module)
      if (!manifest) throw Error('This build has no module description.')
      return {
        id,
        bytes,
        first,
        memory: manifest.memory,
        storage: manifest.footprint?.payload,
        sizes: sizes(bytes),
        exports: WebAssembly.Module.exports(module)
          .filter(v => v.kind === 'function')
          .map(v => v.name)
          .slice(0, 120),
        decisions: manifest.optimizations?.map(o => o.kind).filter((k, i, a) => a.indexOf(k) === i),
        samples: [],
      }
    } catch (e) {
      return { id, error: String(e).slice(0, 360), line: e.line }
    }
  })
  // Keep the expensive failures useful. Only take repeated samples for
  // programs that finish both initial builds in the worker's time budget.
  if (records.every(r => !r.error && r.first < 80)) {
    const batches = jobs.map(interval)
    for (let round = 0; round < 10; round++)
      for (let j = 0; j < 2; j++) {
        const index = (round + j) % 2
        records[index].batch = batches[index]
        records[index].samples.push(timed(jobs[index], batches[index]) / batches[index])
      }
    for (const row of records) {
      const samples = [...row.samples].sort((a, b) => a - b)
      row.median = (samples[4] + samples[5]) / 2
    }
  }
  const run = execute ? verify(records, entry, values) : undefined
  let c, cError
  if (engine && !records[0].error) {
    try {
      c = engine.emitC(source, flags)
    } catch (e) {
      cError = String(e).slice(0, 200)
    }
  }
  return {
    type: 'comparison',
    records,
    version,
    workspace: engine?.workspaceBytes,
    setup,
    simd,
    run,
    c,
    cError,
  }
}
