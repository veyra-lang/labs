// Feed the public Veyra compiler the same source on both targets.
// No JavaScript frontend, source rewrite, target-specific algorithms or
// alternative compiler on failure. Verify the exact bytes that are timed.
import { readFileSync as read } from 'node:fs'
import { createCompiler } from '../../compiler/browser.mjs'
import { compilerSource } from '../../compiler/source.mjs'
import { hash } from './baseline.mjs'
import assert from 'node:assert/strict'

export function currentPrograms(source) {
  const wasm = read(new URL('../../compiler/veyrac.wasm', import.meta.url))
  const compiler = createCompiler(wasm)
  const unit = compilerSource()
  assert.equal(hash(compiler.compile(unit).bytes), hash(wasm), 'Rebuild the Veyra compiler')
  const { bytes } = compiler.compile(source, { metadata: true })
  const sections = WebAssembly.Module.customSections(new WebAssembly.Module(bytes), 'veyra')
  assert.equal(sections.length, 1)
  const manifest = JSON.parse(new TextDecoder().decode(sections[0]))
  const code = compiler.emitC(source, { module: true })
  const nativeManifest = compiler.inspect(source, { native: true })
  assert.deepEqual(nativeManifest.functions, manifest.functions)
  assert.deepEqual(nativeManifest.arrays, manifest.arrays)
  return {
    wasm: { bytes, manifest },
    native: { code, manifest: nativeManifest },
    backend: { implementation: 'Veyra', compiler: hash(wasm), source: hash(unit) },
  }
}
