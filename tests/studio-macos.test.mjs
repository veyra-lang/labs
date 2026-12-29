import '../tools/ports-source.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  readdirSync,
  rmSync,
  writeFileSync as write,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkUniversal, macFlags, macOptions } from '../packages/studio/desktop/macos.mjs'
import { example } from '../tools/ports-fixtures.mjs'

// A source checkout may use the local resolver instead of installed packages.
// Let ports-source register its hooks before linking the application graph.
const { buildDesktop, desktopSources } = await import('../packages/studio/desktop/index.mjs')
const { checkExport, exportGame, plan } = await import('../packages/studio/ports/index.mjs')

const cli = resolve('packages/studio/cli.mjs')
const ports = resolve('packages/studio/ports/cli.mjs')
const preload = pathToFileURL(resolve('tools/ports-source.mjs')).href
const mac = { skip: process.platform === 'darwin' ? false : 'The Mac compiler requires macOS.' }
const digest = file => createHash('sha256').update(read(file)).digest('hex')

function folder(t) {
  const name = mkdtempSync(join(tmpdir(), 'veyra Mac tests '))
  t.after(() => rmSync(name, { force: true, recursive: true }))
  return name
}
function command(program, args, cwd, env) {
  const result = spawnSync(process.execPath, ['--import', preload, program, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
    env,
  })
  if (result.error) throw result.error
  return result
}
function apple(name, ...args) {
  return execFileSync('/usr/bin/' + name, args, { encoding: 'utf8', timeout: 30000 }).trim()
}

// Metadata only. Actual signed executables are built and run below on macOS.
function header() {
  const b = Buffer.alloc(384)
  b.writeUInt32BE(0xcafebabe)
  b.writeUInt32BE(2, 4)
  for (const [descriptor, base, cpu] of [
    [8, 128, 0x01000007],
    [28, 256, 0x0100000c],
  ]) {
    b.writeUInt32BE(cpu, descriptor)
    b.writeUInt32BE(base, descriptor + 8)
    b.writeUInt32BE(128, descriptor + 12)
    b.writeUInt32BE(7, descriptor + 16)
    b.writeUInt32LE(0xfeedfacf, base)
    b.writeUInt32LE(cpu, base + 4)
    b.writeUInt32LE(2, base + 12)
    b.writeUInt32LE(1, base + 16)
    b.writeUInt32LE(24, base + 20)
    b.writeUInt32LE(0x32, base + 32)
    b.writeUInt32LE(24, base + 36)
    b.writeUInt32LE(1, base + 40)
    b.writeUInt32LE(13 << 16, base + 44)
  }
  return b
}

test('Both executable slices must target macOS 13, even during a check on another OS', () => {
  checkUniversal(header())
  for (const mutate of [
    b => b.writeUInt32BE(1, 4),
    b => b.writeUInt32BE(0x01000007, 28),
    b => b.writeUInt32BE(128, 36),
    b => b.writeUInt32BE(257, 36),
    b => b.writeUInt32BE(0xffffffff, 40),
    b => b.writeUInt32LE(0x01000007, 260),
    b => b.writeUInt32LE(1, 140),
    b => b.writeUInt32LE(0xffffffff, 144),
    b => b.writeUInt32LE(0, 164),
    b => b.writeUInt32LE(2, 296),
    b => b.writeUInt32LE(12 << 16, 300),
    b => b.writeUInt32LE(14 << 16, 172),
  ]) {
    const bytes = header()
    mutate(bytes)
    assert.throws(() => checkUniversal(bytes), /universal macOS 13/)
  }
  for (const length of [0, 16, 48, 127, 383])
    assert.throws(() => checkUniversal(header().subarray(0, length)), /universal macOS 13/)
})

test('Host builds keep their defaults. Only an explicit macos target accepts a universal plan', t => {
  const root = folder(t)
  const out = join(root, 'export')
  const game = example('sparks')
  assert.deepEqual(macOptions(), { universal: false, signLocal: false })
  assert.deepEqual(macFlags(false), [])
  assert.deepEqual(macOptions({ signLocal: true }), { universal: false, signLocal: true })
  assert.deepEqual(macOptions({ universal: true, signLocal: false }), {
    universal: true,
    signLocal: true,
  })
  for (const bad of [null, 0, 'true', [], {}]) {
    assert.throws(() => macOptions({ universal: bad }), /boolean/)
    assert.throws(() => macOptions({ signLocal: bad }), /boolean/)
  }
  const ordinary = plan(game, { target: 'macos' })
  assert.ok(!Object.hasOwn(ordinary, 'universal'))
  assert.deepEqual(plan(game, { target: 'macos', universal: false }), ordinary)
  const both = plan(game, { target: 'macos', universal: true })
  assert.deepEqual(both, { ...ordinary, universal: true })
  const steam = { appId: 1000, depots: { macos: 1001 } }
  assert.equal(plan(game, { target: 'steam', universal: true, steam }).universal, true)
  for (const target of ['web', 'linux-x64', 'win32-arm64', 'source', 'ios', 'android']) {
    assert.throws(() => plan(game, { target, universal: true }), /Select macos/)
    assert.throws(() => exportGame(game, { target, out, universal: true }), /Select macos/)
  }
  assert.throws(() => desktopSources(game, out, { universal: true }), /Mac app/)
  if (process.platform !== 'darwin') {
    assert.throws(() => plan(game, { target: 'desktop', universal: true }), /Select macos/)
    assert.throws(() => buildDesktop(game, out + '.app', { universal: true }), /macOS/)
    assert.throws(() => exportGame(game, { target: 'macos', out, universal: true }), /needs a Mac/)
  }
  assert.deepEqual(readdirSync(root), [])
})

test('CLI rejects misplaced build flags before touching the destination', t => {
  const root = folder(t)
  write(join(root, 'game.json'), JSON.stringify(example('sparks')))
  for (const args of [
    ['app', '--universal', '--universal', '-o', 'Duplicate.app'],
    ['app', '-o', 'Bad.app', '--size'],
    ['build', 'game.json', '--universal', '-o', 'game.html'],
    ['build', 'game.json', '--sign-local', '--source', '-o', 'source'],
    ['build', 'game.json', '--native', '--universal', '--universal', '-o', 'Test.app'],
  ]) {
    const result = command(cli, args, root)
    assert.equal(result.status, 1)
    assert.match(
      result.stderr,
      args[0] === 'build' && !args.includes('--native')
        ? /Use --native on macOS/
        : /veyra-studio app/,
    )
  }
  for (const args of [
    ['plan', 'game.json', '--target', 'linux-arm64'],
    ['build', 'game.json', '--target', 'web', '--out', 'release'],
    ['doctor'],
    ['check', 'missing'],
    ['steam-check', 'missing'],
  ]) {
    const result = command(ports, [...args, '--universal', '--json'], root)
    assert.equal(result.status, 1)
    assert.match(JSON.parse(result.stderr).error, /macos/)
  }
  assert.deepEqual(readdirSync(root), ['game.json'])
})

test(
  'A universal player replays a board. Changing the resource invalidates the signed bundle',
  mac,
  t => {
    const root = folder(t)
    const game = example('sparks')
    const out = join(root, 'release')
    const manifest = exportGame(game, { out, target: 'macos', universal: true })
    assert.equal(manifest.universal, true)
    assert.equal(manifest.artifacts[0].architecture, 'universal')
    const checked = checkExport(out)
    assert.equal(checked.verified, true)
    assert.equal(checked.macSignatureCheck, 'verified')
    const app = join(out, 'macos/Game.app')
    const binary = join(app, 'Contents/MacOS/Game')
    assert.deepEqual(apple('lipo', '-archs', binary).split(/\s+/).sort(), ['arm64', 'x86_64'])
    const plist = join(app, 'Contents/Info.plist')
    assert.equal(apple('plutil', '-extract', 'LSMinimumSystemVersion', 'raw', plist), '13.0')
    assert.equal(
      apple('plutil', '-extract', 'CFBundleIdentifier', 'raw', plist),
      manifest.applicationId + '.mac',
    )
    const finish = JSON.parse(execFileSync(binary, ['--verify'], { timeout: 30000 }))
    assert.deepEqual(finish.state, game.state)
    const index = join(out, 'manifest.json')
    const original = read(index)
    write(index, JSON.stringify({ ...manifest, universal: false }))
    assert.throws(() => checkExport(out), /Universal Mac app metadata/)
    write(index, original)
    const icon = join(app, 'Contents/Resources/game.icns')
    const old = digest(icon)
    appendFileSync(icon, 'changed')
    assert.notEqual(digest(icon), old)
    assert.throws(() => apple('codesign', '--verify', '--strict', '--all-architectures', app))
    assert.throws(() => checkExport(out), /exported files have changed/)
    assert.throws(
      () => buildDesktop(game, app, { signLocal: true }),
      /original output is unchanged/,
    )
    assert.notEqual(digest(icon), old)
  },
)

test('A failed compiler leaves no partial Mac app or temporary staging folder', mac, t => {
  const root = folder(t)
  const input = join(root, 'game.json')
  write(input, JSON.stringify(example('sparks')))
  const out = join(root, 'Failed.app')
  const result = command(cli, ['build', input, '--native', '--universal', '-o', out], root, {
    PATH: '/usr/bin:/bin',
    HOME: root,
    TMPDIR: root,
    CC: '/usr/bin/false',
  })
  assert.equal(result.status, 1)
  assert.equal(existsSync(out), false)
  assert.deepEqual(readdirSync(root), ['game.json'])
})

test('A single-architecture compiler cannot leave a partial universal app', mac, t => {
  const root = folder(t)
  const input = join(root, 'game.json')
  const compiler = join(root, 'host-only cc')
  const out = join(root, 'No fallback.app')
  write(input, JSON.stringify(example('sparks')))
  write(
    compiler,
    [
      '#!/bin/bash',
      'set -eu',
      'args=()',
      'while [ "$#" -gt 0 ]; do',
      '  if [ "$1" = "-arch" ]; then shift 2; else args+=("$1"); shift; fi',
      'done',
      'exec /usr/bin/cc "${args[@]}"',
      '',
    ].join('\n'),
    { mode: 0o755 },
  )
  const result = command(cli, ['build', input, '--native', '--universal', '-o', out], root, {
    PATH: '/usr/bin:/bin',
    HOME: root,
    TMPDIR: root,
    CC: compiler,
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Expected a universal macOS 13 app/)
  assert.equal(existsSync(out), false)
  assert.deepEqual(
    readdirSync(root).filter(name => /^\.veyra-game-|^veyra-desktop-/.test(name)),
    [],
  )
})
