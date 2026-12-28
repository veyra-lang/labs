import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createCompiler } from '../compiler/browser.mjs'
import { buildCompilerWasm } from '../compiler/build.mjs'
import { compile, instantiate } from '../src/index.mjs'

export function buildPlanner({ check = false } = {}) {
  const engine = createCompiler(buildCompilerWasm())
  function prepare(name) {
    const file = name + '.vey'
    const source = read(new URL('../packages/build/' + file, import.meta.url), 'utf8')
    const tests = compile(source, { file, tests: true })
    for (const test of tests.manifest.tests) instantiate(tests).call(test.name)
    const target = new URL('../packages/build/' + name + '.wasm', import.meta.url)
    return { target, bytes: engine.compile(source).bytes, manifest: tests.manifest }
  }
  const graph = prepare('graph'),
    markup = prepare('markup')
  // lib/markup.mjs reads these fixed regions directly in the stripped module.
  assert.deepEqual(
    markup.manifest.arrays.map(a => [a.name, a.offset, a.bytes]),
    [
      ['source', 0, 65536],
      ['marks', 65536, 32768],
    ],
  )
  for (const { target, bytes } of [graph, markup]) {
    if (check) {
      if (!read(target).equals(Buffer.from(bytes)))
        throw Error('Run node tools/builder-kernels.mjs')
    } else write(target, bytes)
  }
  return {
    bytes: graph.bytes.length,
    tests: graph.manifest.tests.length,
    markupBytes: markup.bytes.length,
    markupTests: markup.manifest.tests.length,
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(buildPlanner({ check: process.argv.includes('--check') }))
