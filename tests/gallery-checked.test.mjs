// Compile the exact units a player downloads, including extension rules.
// Large seeded island tests exceed the interactive editor's default fuel.
import { readdirSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gallerySource } from '../tools/lib/gallery-source.mjs'
import { compile, instantiate } from '../src/index.mjs'

for (const id of readdirSync('gallery').sort()) {
  if (!existsSync('gallery/' + id + '/sim.vey')) continue
  test('Checked arithmetic in gallery/' + id, () => {
    const { source } = gallerySource(id)
    const { bytes, manifest } = compile(source, {
      tests: true,
      checked: true,
      fuel: 250000000,
      maxBytes: 256 << 20,
      file: id + '.vey',
    })
    const module = new WebAssembly.Module(bytes)
    assert.ok(manifest.tests.length, 'Missing exercise for ' + id)
    for (const { name, title } of manifest.tests) {
      const vm = instantiate(module)
      assert.doesNotThrow(() => vm.call(name), title)
    }
  })
}
