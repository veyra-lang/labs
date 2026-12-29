// Inputs are fixed by a digest. The public Atlas harness still owns scheduling and timing.
import assert from 'node:assert/strict'
import { execFileSync as execute } from 'node:child_process'
import { copyFileSync, readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { instantiate } from '../../src/index.mjs'
import { suffix } from '../atlas/c-flags.mjs'
import { hash, score, summarize } from './review-v1.mjs'

const { values: options } = parseArgs({
  options: {
    out: { type: 'string' },
    inputs: { type: 'string' },
    'prepare-only': { type: 'boolean' },
  },
})
assert(options.out, 'Pass --out=NEW_DIRECTORY')
const source = fileURLToPath(new URL('../atlas/', import.meta.url))
const bin = resolve(source, '../../.tmp/atlas')
const directory = resolve(options.out)
const tools = JSON.parse(read(join(bin, 'tools.json')))
const known = tools.artifacts
const files = Object.keys(known.files)
const ids = ['veyra', 'rust', 'cpp', 'before']
function validate() {
  for (const file of files) assert.equal(hash(resolve(source, file)), known.files[file], file)
  for (const id of ids) {
    const wasm = id === 'veyra' ? 'after' : id
    assert.equal(hash(join(bin, id + '.wasm')), known.wasm[wasm], id + ' WebAssembly')
    assert.equal(hash(join(bin, id + suffix)), known.libraries[id], id + ' native')
  }
}
validate()
mkdirSync(directory)
const archive = file => join(directory, file)
const inputPath = archive('inputs.json')
if (options.inputs) copyFileSync(options.inputs, inputPath)
else
  execute('python3', ['-B', fileURLToPath(new URL('./inputs-v1.py', import.meta.url)), inputPath], {
    stdio: 'inherit',
  })
const digest = hash(inputPath)
assert.equal(digest, 'b9a2e938164e11bcd1a6ead7cfead7cea7600a60a455e4e288bc639606ef1c5f')
const fixtures = JSON.parse(read(inputPath))
copyFileSync(join(source, 'generated/tasks.json'), archive('tasks.json'))
const tasks = JSON.parse(read(archive('tasks.json')))
function replaceOnce(text, needle, value) {
  assert.equal(
    text.split(needle).length,
    2,
    'Check the Atlas input loader before updating ' + needle,
  )
  return text.replace(needle, value)
}
let web = read(join(source, 'wasm-run.mjs'), 'utf8')
web = replaceOnce(
  web,
  "'./inputs.mjs'",
  JSON.stringify(pathToFileURL(join(source, 'inputs.mjs')).href),
)
web = replaceOnce(web, 'x[i] = a[i] / 256', 'x[i] = data.x[i]')
web = replaceOnce(web, 'y[i] = b[i] / 256', 'y[i] = data.y[i]')
write(archive('web.mjs'), web)
const { candidate, wasmCandidate, webSuite } = await import(pathToFileURL(archive('web.mjs')))
let native = read(join(source, 'native-run.c'), 'utf8')
native = replaceOnce(native, '__TYPES__', tasks.map(t => +(t.kind === 'double')).join(','))
native = replaceOnce(
  native,
  'unsigned char bytes[8192];',
  'unsigned char bytes[8192];double custom[8192];',
)
native = replaceOnce(
  native,
  'fread(expected, sizeof(double), N, stdin) != N',
  'fread(custom, sizeof(double), 8192, stdin) != 8192 || fread(expected, sizeof(double), N, stdin) != N',
)
native = replaceOnce(native, 'x[i] = a[i] / 256.0;', 'x[i] = custom[i];')
native = replaceOnce(native, 'y[i] = b[i] / 256.0;', 'y[i] = custom[4096+i];')
write(archive('native.c'), native)
execute('cc', ['-O3', '-std=c11', archive('native.c'), '-o', archive('native'), '-lm', '-ldl'])
const hashes = Object.fromEntries(
  ['web.mjs', 'native.c', 'native', 'inputs.json', 'tasks.json'].map(f => [f, hash(archive(f))]),
)
const rounds = 15,
  ms = 2.4
const config = {
  version: 1,
  runtime: process.version,
  machine: cpus()[0].model,
  rounds,
  ms,
  hashes,
  tools,
}
write(archive('config.json'), JSON.stringify(config, null, 2))
const other = key =>
  new WebAssembly.Instance(new WebAssembly.Module(read(join(bin, key + '.wasm')))).exports
const metrics = { wasm: [], native: [] }
for (const fixture of fixtures) {
  const ordered = [...fixtures.filter(x => x !== fixture), fixture]
  const impl = [
    candidate('Veyra', instantiate(read(join(bin, 'veyra.wasm')))),
    wasmCandidate('Rust', other('rust')),
    wasmCandidate('C++', other('cpp')),
    candidate('Previous', instantiate(read(join(bin, 'before.wasm')))),
  ]
  const raw = Buffer.concat(
    ordered.flatMap(f => [
      Buffer.from(f.a),
      Buffer.from(f.b),
      ...['x', 'y', 'results'].map(k => Buffer.from(Float64Array.from(f[k]).buffer)),
    ]),
  )
  if (options['prepare-only']) {
    console.log('Prepared', directory)
    break
  }
  for (const target of ['wasm', 'native']) {
    console.log(new Date().toISOString(), target, fixture.id)
    const data =
      target === 'wasm'
        ? webSuite(tasks, ordered, impl, rounds, ms)
        : execute(
            archive('native'),
            [String(rounds), String(ms), ...ids.map(id => join(bin, id + suffix))],
            { input: raw, encoding: 'utf8', maxBuffer: 8 << 20 },
          )
            .trim()
            .split('\n')
            .map(l => {
              const [i, key, batch, attempts, ...log] = l.split('\t')
              const elapsed = log.slice(4 * Number(attempts)).map(Number)
              assert.equal(elapsed.length, rounds)
              return { i: +i, key, batch: +batch, samples: elapsed.map(ns => ns / Number(batch)) }
            })
    const rows = score(tasks, data, rounds)
    write(
      archive(target + '-' + fixture.id + '.json'),
      JSON.stringify({ target, input: fixture.id, rows, data }),
    )
    metrics[target].push(rows)
  }
}
validate()
for (const [file, value] of Object.entries(hashes)) assert.equal(hash(archive(file)), value, file)
if (!options['prepare-only']) {
  const summary = summarize(tasks, metrics)
  write(archive('decision.json'), JSON.stringify(summary, null, 2))
  for (const [target, { stats }] of Object.entries(summary)) console.log(target, stats)
}
