import assert from 'node:assert/strict'
import test from 'node:test'
import { nativeRegistryVerified, nativePackages } from '../tools/npm/native-status.mjs'
import { configs, manifest } from '../tools/npm/manifests.mjs'

test('the native installation guide needs a matching receipt for every platform and selector', () => {
  const { version, revision, packages } = nativePackages
  const receipt = { kit: version, revision, packages }
  assert.equal(nativeRegistryVerified(receipt), true)
  assert.equal(nativeRegistryVerified(null), false)
  assert.equal(nativeRegistryVerified({ ...receipt, revision: 'previous' }), false)
  assert.equal(nativeRegistryVerified({ ...receipt, packages: packages.slice(1) }), false)
  for (const change of [
    { bytes: 0 },
    { sha256: '0'.repeat(64) },
    { integrity: 'tampered' },
    { version: 'previous' },
    { name: packages[1].name },
  ]) {
    const records = [{ ...packages[0], ...change }, ...packages.slice(1)]
    assert.equal(nativeRegistryVerified({ ...receipt, packages: records }), false)
  }
})
test('Studio and Engine send consumers to their upstream project', () => {
  for (const id of ['studio', 'engine']) {
    const pkg = manifest(configs.find(config => config.id === id))
    assert.equal(pkg.repository.url, 'https://github.com/veyra-lang/engine.git')
    assert.equal(pkg.repository.directory, 'packages/' + id)
    assert.equal(pkg.bugs.url, 'https://github.com/veyra-lang/engine/issues')
  }
})
