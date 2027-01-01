import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { installationInfo, registryVerified } from '../tools/npm/choices.mjs'
import { plan } from '../web/site/selection.mjs'
import { configs, manifest, release } from '../tools/npm/manifests.mjs'

test('each installation preserves its complete dependency closure without unrelated modules', () => {
  const info = installationInfo(),
    keys = Object.keys(info.items)
  const graph = new Map(configs.map(c => [c.id, manifest(c)]))
  assert.deepEqual([...keys].sort(), [...release.members].sort())
  for (let subset = 0; subset < 2 ** keys.length; subset++) {
    const requested = keys.filter((k, i) => subset & (1 << i))
    const expected = new Set(requested)
    for (const key of expected) {
      for (const dep of Object.keys(graph.get(key).dependencies ?? {}))
        if (dep.startsWith('@veyra-lang/')) expected.add(dep.split('/')[1])
    }
    const original = JSON.stringify(requested)
    for (const ready of [true, false]) {
      const current = { ...info, registry: ready }
      const p = plan(current, requested)
      const deps = JSON.parse(p.fragment).dependencies
      assert.deepEqual(new Set(p.packages), expected)
      assert.equal(JSON.stringify(requested), original)
      assert.doesNotMatch(p.command + p.fragment, /https?:|\.tgz|\.zip|file:/)
      for (const id of requested) {
        const { name, version } = graph.get(id)
        assert.equal(deps[name], ready ? '^' + version : version)
        assert.ok(p.command.split(' ').includes(ready ? name : name + '@' + version))
      }
      const scoped = plan(current, requested, { dev: true, peers: false })
      const dev = JSON.parse(scoped.fragment).devDependencies
      assert.equal(Object.keys(dev).length, requested.length)
      for (const id of requested) assert.equal(dev[graph.get(id).name], deps[graph.get(id).name])
    }
  }
  assert.throws(() => plan(info, ['constructor']), RangeError)
  assert.deepEqual(plan(info, ['relay']).packages, ['relay'])
  assert.deepEqual(plan(info, ['vite']).extras.sort(), ['typescript', 'vite'])
  const studio = plan(info, ['studio'])
  assert.deepEqual(studio.extras, [])
  assert.deepEqual(studio.packages.slice().sort(), ['engine', 'studio', 'veyra'])
  assert.deepEqual(plan(info, ['engine']).extras, [])
  assert.deepEqual(plan(info, ['engine']).packages.slice().sort(), ['engine', 'veyra'])
  for (const id of ['studio', 'engine']) {
    const pkg = graph.get(id)
    assert.equal(pkg.dependencies.fflate, graph.get('studio').dependencies.fflate)
    assert.match(pkg.dependencies.fflate, /^\d+\.\d+\.\d+$/)
    const peers = Object.keys(pkg.peerDependencies ?? {}).sort()
    assert.deepEqual(peers, id === 'engine' ? ['esbuild', 'playwright-core'] : [])
    for (const name of peers) assert.equal(pkg.peerDependenciesMeta[name].optional, true)
  }
  assert.deepEqual(plan(info, ['react']).extras.sort(), ['react', 'react-dom'])
})

test('normal npm names require a verified digest for every package at the intended version', () => {
  const records = configs.map(c => {
    const { name, version } = manifest(c)
    return {
      name,
      version,
      integrity: 'sha512-' + createHash('sha512').update(name).digest('base64'),
    }
  })
  const checked = { kit: release.kit, packages: structuredClone(records) }
  assert.equal(registryVerified(checked, records), true)
  assert.equal(registryVerified({ ...checked, kit: '0.0.0' }, records), false)
  assert.equal(registryVerified(checked, records.slice(1)), false)
  assert.equal(
    registryVerified({ ...checked, packages: checked.packages.slice(1) }, records),
    false,
  )
  for (const key of ['version', 'integrity', 'name']) {
    const wrong = structuredClone(checked)
    wrong.packages.at(-1)[key] += 'x'
    assert.equal(registryVerified(wrong, records), false)
  }
  assert.equal(registryVerified({}, records), false)
})
