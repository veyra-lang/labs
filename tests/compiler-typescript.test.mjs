import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compile, instantiate } from '../src/index.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { recordHost } from '../bench/compile/host.mjs'

// A real client of veyrac. Check each result before presenting the next
// input to the same instance, including transitions into and out of TS
// diagnostics. Positions and compacted code are part of the interface.
function inspect({ arrays: a, exports: e }, bytes, expected, label) {
  if (e.$fuel) e.$fuel.value = 12000000
  a.source.set(bytes)
  const status = e.check(bytes.length)
  assert.equal(status, expected, label)
  const result = {
    error: e.error.value,
    tokens: e.total.value,
    location: e.location.value,
    actual: e.actual.value,
    wanted: e.wanted.value,
  }
  if (!status) {
    result.code = Array.from({ length: bytes.length }, (_, i) => a.output[i])
    if (e.$fuel) e.$fuel.value = 12000000
    const length = e.readable(bytes.length)
    assert.ok(length >= 0 && length <= bytes.length, label)
    result.compact = Array.from({ length }, (_, i) => a.output[i])
  }
  return result
}
function exercise() {
  const source = read('packages/typescript/compiler.vey', 'utf8')
  const { cases, outside } = JSON.parse(read('results/typescript.json', 'utf8'))
  const direct = createCompiler(read('compiler/veyrac.wasm'))
  const fast = instantiate(direct.compile(source, { metadata: true }))
  const plain = instantiate(compile(source, { optimize: false, simd: false }))
  const packaged = instantiate(read('packages/typescript/compiler.wasm'))
  const host = recordHost(fast)
  let output = 0
  for (const item of [...cases, ...outside]) {
    const bytes = Buffer.from(item.text, 'utf8')
    const expected = item.unsupported ? 90001 : item.veyra === 'ok' ? 0 : item.veyra
    const a = inspect(host.api, bytes, expected, item.text)
    const b = inspect(plain, bytes, expected, item.text)
    const c = inspect(packaged, bytes, expected, item.text)
    assert.deepEqual(a, b, item.text)
    assert.deepEqual(a, c, item.text)
    if (a.code) output += a.code.length + a.compact.length
    assert(
      Buffer.from(fast.exports.memory.buffer).equals(Buffer.from(plain.exports.memory.buffer)),
      item.text,
    )
  }
  const transcript = host.finish()
  return {
    checks: transcript.checks,
    inputs: cases.length + outside.length,
    output,
    code: direct.emitC(source, { module: true }) + transcript.code,
    input: transcript.input,
  }
}
test('the full TypeScript fixture corpus agrees in three Wasm builds and direct C output', async t => {
  const result = exercise()
  t.diagnostic(
    result.inputs + ' sources, ' + result.output + ' bytes of positioned and readable JavaScript',
  )
  assert(result.inputs > 0 && result.output > 0)
  await t.test(
    'replay the exact reads, writes and function results through C11',
    {
      skip: spawnSync('cc', ['--version']).status !== 0,
    },
    sub => {
      const dir = mkdtempSync(join(tmpdir(), 'veyra-ts-frontend-'))
      sub.after(() => rmSync(dir, { recursive: true, force: true }))
      const file = join(dir, 'frontend.c'),
        binary = join(dir, process.platform === 'win32' ? 'frontend.exe' : 'frontend')
      write(file, result.code)
      execFileSync(
        'cc',
        ['-std=c11', '-ffp-contract=off', '-fno-math-errno', file, '-lm', '-o', binary],
        { timeout: 30000 },
      )
      const out = execFileSync(binary, [], {
        input: result.input,
        encoding: 'utf8',
        timeout: 30000,
      })
      assert.equal(out.trim(), 'ok')
      sub.diagnostic(result.checks + ' observations')
    },
  )
})
