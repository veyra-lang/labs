// Untimed identity controls. Neither the timed compiler nor its inputs are modified.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read, readdirSync, writeFileSync as write } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { createCompiler } from '../../compiler/browser.mjs'
import { standaloneGlue } from '../atlas/native-glue.mjs'
export const atlas = fileURLToPath(new URL('../atlas/', import.meta.url))
export const compiler = fileURLToPath(new URL('../../compiler/', import.meta.url))
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const names = 'abrtxyzw'
export const padding = 79
export const suite = read(join(atlas, 'generated/suite.vey'), 'utf8')
export const tasks = JSON.parse(read(join(atlas, 'generated/tasks.json'), 'utf8'))
const api = createCompiler(read(join(compiler, 'veyrac.wasm')))
export function moduleBodies(bytes) {
  let index = 8
  function uint() {
    let n = 0,
      factor = 1
    for (let k = 0; k < 5; k++) {
      const v = bytes[index++]
      n += (v & 127) * factor
      if (v < 128) return n
      factor *= 128
    }
    throw Error('Invalid WebAssembly section length')
  }
  while (index < bytes.length) {
    const tag = bytes[index++]
    const len = uint()
    const stop = index + len
    if (tag === 10) {
      const size = uint()
      const result = []
      for (let j = 0; j < size; j++) {
        const count = uint()
        result.push(digest(bytes.subarray(index, index + count)))
        index += count
      }
      assert.equal(index, stop)
      return result
    }
    index = stop
  }
  throw Error('Missing code section')
}
export function rename(seed) {
  const aliases = new Map()
  const fresh = name => {
    if (!aliases.has(name)) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      aliases.set(name, 'entry' + seed.toString(36) + 'Key')
    }
    return aliases.get(name)
  }
  const clean = suite.replace(/^\/\/[^\n]*/gm, '')
  const other = clean.replace(/\b(?:task\d+|[abrtxyzw]|v_\w+)\b/g, fresh)
  const parts = other.split(/(?=^pub fn )/m)
  const header = parts.shift()
  assert.equal(parts.length, tasks.length)
  const inverse = new Map(Array.from(aliases, ([original, next]) => [next, original]))
  const restore = source =>
    source.replace(/\bvx_(\w+)\b/g, (_, name) => 'vx_' + (inverse.get(name) ?? name))
  const glue = standaloneGlue(tasks).replace(
    /\bvx_(\w+)\b/g,
    (_, name) => 'vx_' + aliases.get(name),
  )
  const declarations = header.split('\n').filter(line => line.startsWith('buffer '))
  assert.equal(declarations.length, 8)
  const padded =
    declarations
      .reverse()
      .map(line => line.replace('[4096]', '[' + (4096 + padding) + ']'))
      .join('\n') +
    '\n' +
    parts.join('\n')
  return { other, padded, permuted: header + parts.reverse().join('\n'), aliases, restore, glue }
}
const optimized = { metadata: true }
export const scalar = { metadata: true, optimize: false, simd: false }
export function compile(source, opts = optimized) {
  const { bytes } = api.compile(source, opts)
  const module = new WebAssembly.Module(bytes)
  const [info] = WebAssembly.Module.customSections(module, 'veyra')
  const manifest = JSON.parse(new TextDecoder().decode(info))
  const native = api.inspect(source, { ...opts, native: true })
  const code = api.emitC(source, { module: true, optimize: opts.optimize, simd: opts.simd })
  return { bytes, module, manifest, native, code, bodies: moduleBodies(bytes) }
}
function plan(manifest, fn) {
  return manifest.optimizations.filter(row => row.fn === fn).map(({ fn: unused, ...rest }) => rest)
}
function searchCompiler() {
  const dir = join(compiler, 'engine')
  const files = readdirSync(dir, { recursive: true })
    .filter(p => p.endsWith('.vey'))
    .sort()
  const hits = []
  for (const name of files) {
    read(join(dir, name), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (/\b(?:atlas|task\d+|341098|20261223|788732)\b/i.test(line)) hits.push([name, i + 1])
      })
  }
  return { sourceFiles: files.length, literalHits: hits }
}
export function controls(seed) {
  const variant = rename(seed)
  const original = compile(suite)
  const unoptimized = compile(suite, scalar)
  const renamed = compile(variant.other)
  const permuted = compile(variant.permuted)
  const padded = compile(variant.padded)
  const differences = []
  const paddedDifferences = []
  const records = tasks.map(({ id }, i) => {
    const label = 'task' + i
    const next = variant.aliases.get(label)
    const result = { id }
    for (const [target, key] of [
      ['web', 'manifest'],
      ['native', 'native'],
    ]) {
      result[target] = plan(original[key], label)
      if (JSON.stringify(plan(padded[key], next)) !== JSON.stringify(result[target]))
        paddedDifferences.push({ id, target })
      for (const [kind, item] of [
        ['renamed', renamed],
        ['permuted', permuted],
      ]) {
        if (JSON.stringify(plan(item[key], next)) !== JSON.stringify(result[target]))
          differences.push({ id, target, kind })
      }
    }
    return result
  })
  const identity = {
    seed,
    compiler: digest(read(join(compiler, 'veyrac.wasm'))),
    sources: {
      original: digest(suite),
      renamed: digest(variant.other),
      permuted: digest(variant.permuted),
      padded: digest(variant.padded),
    },
    wasm: digest(original.bytes),
    native: digest(original.code),
    wasmBodyCount: original.bodies.length,
    permutedCodeEqual:
      JSON.stringify(original.bodies) === JSON.stringify(permuted.bodies.slice().reverse()),
    wasmCodeEqual: JSON.stringify(original.bodies) === JSON.stringify(renamed.bodies),
    nativeTextEqual: original.code === variant.restore(renamed.code),
    labelDifferences: differences,
    paddedLabelDifferences: paddedDifferences,
    padding,
    scalarLabels: [
      unoptimized.manifest.optimizations.length,
      unoptimized.native.optimizations.length,
    ],
    ...searchCompiler(),
    records,
  }
  return { identity, variant, original, unoptimized, renamed, permuted, padded }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { identity } = controls(2601287331)
  if (process.argv[2]) write(resolve(process.argv[2]), JSON.stringify(identity, null, 2) + '\n')
  const { records, ...summary } = identity
  console.log(JSON.stringify(summary))
}
