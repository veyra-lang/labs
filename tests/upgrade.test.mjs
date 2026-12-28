import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  existsSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync as remove,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { planUpgrade, applyUpgrade, reservedEdits } from '../src/upgrade.mjs'

const core = '@veyra-lang/veyra',
  lib = '@veyra-lang/net'
const lookup = async name =>
  new Map(
    (name === core ? ['0.1.3', '0.2.0', '0.3.0'] : ['0.1.3', '0.2.0']).map(v => [
      v,
      { integrity: 'test' },
    ]),
  )
function project(t, other = {}) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-upgrade-'))
  t.after(() => remove(root, { recursive: true, force: true }))
  const file = name => join(root, name)
  const get = name => read(file(name), 'utf8')
  const set = (name, body) => write(file(name), body)
  const body = {
    name: 'project',
    private: true,
    dependencies: {
      [core]: 'https://veyra-lang.github.io/veyra/downloads/veyra-lang-veyra-0.1.3.tgz',
      three: '0.187.0',
    },
    devDependencies: { [lib]: '^0.1.3' },
    ...other,
  }
  set('package.json', JSON.stringify(body, null, 4) + '\n')
  set('package-lock.json', '{"lockfileVersion":3}\n')
  set('main.vey', 'pub fn main()->int=42\n')
  return { root, file, get, set, body }
}
test('preview selects the newest shared version, changes no files and preserves dependency groups', async t => {
  const p = project(t)
  const initial = p.get('package.json')
  const v = await planUpgrade({ dir: p.root }, lookup)
  assert.equal(p.get('package.json'), initial)
  assert.equal(v.target, '0.2.0')
  assert.equal(v.checks[0].entry, 'main.vey')
  assert.equal(v.changes.length, 2)
  const next = JSON.parse(v.proposed)
  assert.equal(next.dependencies[core], '0.2.0')
  assert.equal(next.devDependencies[lib], '0.2.0')
  assert.equal(next.dependencies.three, '0.187.0')
  await assert.rejects(planUpgrade({ dir: p.root, to: '0.3.0' }, lookup), /matching/)
  await assert.rejects(planUpgrade({ dir: p.root, to: 'latest' }, lookup), /exact/)
  await assert.rejects(
    planUpgrade({ dir: p.root }, async () => new Map([['0.1.2', {}]])),
    /downgrade/,
  )
  await assert.rejects(
    planUpgrade({ dir: p.root }, async () => new Map([['0.0.0-stage', {}]])),
    /matching/,
  )
})
test('migration is optional and lexical, includes linked inputs and preserves comments, strings and line endings', async t => {
  const p = project(t, { veyra: { check: [{ entry: 'main.vey', with: ['types.vey'] }] } })
  p.set('types.vey', 'state legacyRng=1\r\nstate rng=2\r\n')
  p.set(
    'main.vey',
    '// rng volume\r\npub fn main()->int = rng + legacyRng\r\ntest "rng" {assert main()==3}\r\n',
  )
  const plan = await planUpgrade({ dir: p.root }, lookup)
  assert.equal(
    plan.edits.get('main.vey').after,
    '// rng volume\r\npub fn main()->int = legacyRng_ + legacyRng\r\ntest "rng" {assert main()==3}\r\n',
  )
  assert.equal(plan.edits.get('types.vey').after, 'state legacyRng=1\r\nstate legacyRng_=2\r\n')
  assert.throws(() => applyUpgrade(plan), /--migrate/)
  const actions = []
  applyUpgrade(
    plan,
    { migrate: true },
    {
      install() {
        actions.push(1)
      },
      check() {
        actions.push(2)
      },
    },
  )
  assert.deepEqual(actions, [1, 2])
  assert.ok(p.get('main.vey').includes('legacyRng_'))
  assert.ok(!existsSync(p.file('.veyra-upgrade-lock')))
  assert.equal(reservedEdits(new Map([['one.vey', '// volume\nconst volumeOfBox = 5']])).size, 0)
})
test('a failed source check restores both manifests and migrated files byte for byte', async t => {
  const p = project(t)
  p.set('main.vey', 'state volume = 1\npub fn main()->int=volume\n')
  const original = ['main.vey', 'package.json', 'package-lock.json'].map(p.get)
  const plan = await planUpgrade({ dir: p.root }, lookup)
  let calls = 0
  assert.throws(
    () =>
      applyUpgrade(
        plan,
        { migrate: true },
        {
          install() {
            p.set('package-lock.json', '{"test":' + ++calls + '}')
          },
          check() {
            throw Error('wrong result')
          },
        },
      ),
    /wrong result.*Restored/,
  )
  assert.equal(calls, 2)
  assert.deepEqual(['main.vey', 'package.json', 'package-lock.json'].map(p.get), original)
  assert.ok(!existsSync(p.file('.veyra-upgrade-lock')))
})
test('npm cache failures keep project paths and registry output private', async t => {
  const p = project(t)
  const plan = await planUpgrade({ dir: p.root }, lookup)
  const before = ['package.json', 'package-lock.json'].map(p.get)
  const detail = 'private-example/logs\nhttps://registry.example.invalid/private-package'
  let stderr
  const run = t.mock.method(childProcess, 'spawnSync', (_cmd, args) => {
    assert.ok(args.includes('--offline') && args.includes('--ignore-scripts'))
    return { status: 1, stderr, stdout: detail }
  })
  syncBuiltinESMExports()
  try {
    for (const [line, missing] of [
      ['npm error code ENOTCACHED', true],
      ['npm ERR! code ENOTCACHED\r', true],
      ['npm error code ERESOLVE', false],
      ['npm error dependency named ENOTCACHED', false],
    ]) {
      stderr = detail + '\n' + line + '\n' + detail
      assert.throws(
        () => applyUpgrade(plan, { offline: true }),
        error => {
          assert.equal(error.message.includes('ENOTCACHED'), missing)
          assert.ok(!/private-example|example\.invalid/.test(error.message))
          assert.match(error.message, /Restored.*npm install --ignore-scripts --offline/)
          return true
        },
      )
      assert.deepEqual(['package.json', 'package-lock.json'].map(p.get), before)
      assert.ok(!existsSync(p.file('.veyra-upgrade-lock')))
    }
    assert.equal(run.mock.callCount(), 8)
  } finally {
    run.mock.restore()
    syncBuiltinESMExports()
  }
})
test('write mode refuses custom workspaces, symlinks, competing edits and package managers', async t => {
  const p = project(t)
  const plan = await planUpgrade({ dir: p.root }, lookup)
  const no = {
    install() {
      assert.fail('install should not run')
    },
  }
  p.set('main.vey', '// new\n')
  assert.throws(() => applyUpgrade(plan, {}, no), /changed/)
  p.set('yarn.lock', '')
  assert.throws(() => applyUpgrade(plan, {}, no), /different lock/)
  const q = project(t, { packageManager: 'pnpm@10.0.0' })
  assert.throws(() => applyUpgrade(planWithManager(plan, q), {}, no), /different lock/)
  function planWithManager(plan, ctx) {
    return { ...plan, root: ctx.root, manager: 'pnpm' }
  }
  const fork = project(t, { dependencies: { [core]: 'workspace:*' } })
  await assert.rejects(planUpgrade({ dir: fork.root }, lookup), /custom dependency/)
  if (process.platform !== 'win32') {
    symlinkSync(p.file('main.vey'), q.file('linked.vey'))
    await assert.rejects(planUpgrade({ dir: q.root, check: ['linked.vey'] }, lookup), /regular/)
  }
})
test('a changed or ambiguous local kit is rejected before npm runs', async t => {
  const p = project(t)
  p.set(
    'manifest.json',
    JSON.stringify([
      { name: core, version: '0.2.0', archive: 'veyra-lang-veyra-0.2.0.tgz', integrity: 'test' },
    ]),
  )
  p.set('veyra-lang-veyra-0.2.0.tgz', 'changed')
  await assert.rejects(planUpgrade({ dir: p.root, kit: p.root, offline: true }), /integrity/)
  await assert.rejects(planUpgrade({ dir: p.root, offline: true }), /--kit/)
})

test('world migrations update the affected palette and references without renaming ordinary variables', async () => {
  const { load } = await import('../src/index.mjs')
  const sources = new Map([
    ['one.vey', 'world A[8,8,8] { air, colors, shift }\n'],
    [
      'two.vey',
      'const colors = 17\nconst shift = 1\nconst legacyColors = 0\nconst A_shift = 4\npub fn main()->int = A.colors+colors+A.shift+shift+A_shift\n',
    ],
  ])
  const changes = reservedEdits(sources)
  assert.equal(changes.get('one.vey').after, 'world A[8,8,8] { air, legacyColors_, legacyShift }\n')
  assert.match(
    changes.get('two.vey').after,
    /A\.legacyColors_\+colors\+A\.legacyShift\+shift\+legacyA_shift/,
  )
  assert.equal(load([...changes.values()].map(v => v.after).join('\n')).call('main'), 25)
  assert.equal(
    reservedEdits(new Map([['p.vey', 'const shift=0\npub fn main()->int = shift']])).size,
    0,
  )
})
