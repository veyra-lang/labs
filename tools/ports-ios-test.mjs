// Use only a temporary device set and the debug bundles built by ports-test.
// This test never boots, overwrites or erases an existing developer device.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { examples } from './ports-fixtures.mjs'

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    out: { type: 'string' },
    runtime: { type: 'string' },
    device: { type: 'string' },
  },
})
assert.equal(process.platform, 'darwin', 'An installed iOS Simulator runtime is required.')
assert.ok(values.root && values.out, 'Use --root PORTS_TEST_OUTPUT --out NEW_REPORT_DIRECTORY')
const source = resolve(values.root)
const report = resolve(values.out)
mkdirSync(report)
const set = mkdtempSync(join(report, '.devices-'))
const sim = (...args) =>
  execFileSync('xcrun', ['simctl', '--set', set, ...args], {
    encoding: 'utf8',
    timeout: 240000,
  }).trim()
const load = path => JSON.parse(read(path, 'utf8'))
let device
try {
  const runtimes = JSON.parse(sim('list', 'runtimes', '--json'))
    .runtimes.filter(r => r.isAvailable && r.identifier.includes('.iOS-'))
    .sort((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }))
  const runtime = values.runtime
    ? runtimes.find(r => r.identifier === values.runtime)
    : runtimes.at(-1)
  assert.ok(runtime, 'Install an iOS Simulator runtime in Xcode first.')
  const types = runtime.supportedDeviceTypes?.some(t => t.name?.startsWith('iPhone'))
    ? runtime.supportedDeviceTypes
    : JSON.parse(sim('list', 'devicetypes', '--json')).devicetypes
  const type = values.device
    ? types.find(t => t.identifier === values.device)
    : (types.find(t => t.name === 'iPhone 17') ?? types.find(t => t.name.startsWith('iPhone')))
  assert.ok(type, 'Choose an installed iPhone device type for this iOS runtime.')
  device = sim('create', 'Veyra export test', type.identifier, runtime.identifier)
  assert.match(device, /^[0-9A-Fa-f-]{36}$/)
  sim('bootstatus', device, '-b')
  const runs = []
  for (const name of examples) {
    const base = join(source, name)
    const app = join(source, 'checks', name, 'simulator', 'build', 'Game.app')
    const manifest = load(join(base, 'manifest.json'))
    const native = manifest.mobileRuntime === 'native'
    if (native) {
      assert.ok(!existsSync(join(app, 'game.html')))
      for (const asset of ['art.bin', 'profile.json']) {
        assert.ok(read(join(app, asset)).equals(read(join(base, 'ios/Native', asset))))
      }
    } else assert.ok(read(join(app, 'game.html')).equals(read(join(base, 'ios/game.html'))))
    const id = manifest.applicationId
    assert.match(id, /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/)
    sim('install', device, app)
    sim('launch', device, id, native ? '-VeyraVerify' : '--verify-game')
    const data = sim('get_app_container', device, id, 'data')
    const path = join(
      data,
      native ? 'Library/Application Support/verify.json' : 'Documents/status.json',
    )
    for (let i = 0; i < 80 && !existsSync(path); i++) await delay(250)
    assert.ok(existsSync(path), name + ' did not finish verification')
    if (native) await delay(800)
    sim('io', device, 'screenshot', join(report, name + '.png'))
    const status = load(path)
    if (native) {
      const expected = load(join(source, 'abi-results.json')).find(row => row.name === name)
      assert.equal(expected.projectSHA256, manifest.projectSHA256)
      assert.equal(status.match, true)
      assert.equal(status.tick, expected.tick)
      assert.equal(status.result, expected.result)
      assert.equal(status.frame, expected.finish)
      runs.push({ name, ...status })
      sim('terminate', device, id)
      console.log(name, status.tick, status.frame)
      continue
    }
    assert.equal(status.error, '')
    assert.equal(status.wasm, true)
    assert.ok(status.width > 0 && status.height > 0)
    assert.equal(status.touch, load(join(base, 'input.json')).touch.length)
    assert.ok(status.title)
    runs.push({ name, ...status })
    sim('terminate', device, id)
    console.log(name, status.title, status.width, status.height)
  }
  write(
    join(report, 'ios.json'),
    JSON.stringify({ runtime: runtime.name, device: type.name, runs }, null, 2) + '\n',
  )
} finally {
  if (device && /^[0-9A-Fa-f-]{36}$/.test(device)) {
    try {
      sim('shutdown', device)
    } finally {
      sim('delete', device)
    }
  }
  rmSync(set, { recursive: true, force: true })
}
