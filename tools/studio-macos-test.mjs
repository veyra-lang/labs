// Produce two independent universal builds in a fresh directory. Only the
// players' own offscreen views are exercised when --graphics is requested.
import './ports-source.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync as read,
  readdirSync,
  writeFileSync as write,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { version } from '@veyra-lang/veyra'
import { example, examples } from './ports-fixtures.mjs'

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    all: { type: 'boolean' },
    graphics: { type: 'boolean' },
    rosetta: { type: 'boolean' },
    cli: { type: 'string' },
  },
})
if (process.platform !== 'darwin')
  throw Error('This build check requires macOS and Apple developer tools.')
assert.ok(values.out, 'Use --out NEW_DIRECTORY [--all] [--graphics] [--rosetta]')
const out = resolve(values.out)
mkdirSync(out)
const selected = values.all ? examples : ['orchard', 'sparks']
const cli = values.cli
  ? [resolve(values.cli)]
  : ['--import', resolve('tools/ports-source.mjs'), resolve('packages/studio/cli.mjs')]
const cpus = values.rosetta ? ['arm64', 'x86_64'] : [process.arch === 'arm64' ? 'arm64' : 'x86_64']
const save = (path, data) => write(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const sha = path => createHash('sha256').update(read(path)).digest('hex')
const command = (file, ...args) =>
  execFileSync(file, args, { cwd: out, encoding: 'utf8', timeout: 180000 }).trim()
const studio = (...args) => command(process.execPath, ...cli, ...args)
const run = (binary, cpu, ...args) => command('/usr/bin/arch', '-' + cpu, binary, ...args)

function inventory(dir, prefix = '') {
  const list = []
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name)
    const stat = lstatSync(path)
    if (stat.isDirectory()) list.push(...inventory(path, prefix + name + '/'))
    else {
      assert.ok(stat.isFile(), 'Unexpected link in the app')
      list.push({
        name: prefix + name,
        mode: stat.mode & 0o777,
        bytes: stat.size,
        sha256: sha(path),
      })
    }
  }
  return list
}

function inspect(bundle, executable, universal) {
  const file = join(bundle, 'Contents/MacOS', executable)
  const plist = join(bundle, 'Contents/Info.plist')
  const property = key => command('/usr/bin/plutil', '-extract', key, 'raw', plist)
  command('/usr/bin/codesign', '--verify', '--strict', '--all-architectures', bundle)
  assert.ok(lstatSync(join(bundle, 'Contents/_CodeSignature/CodeResources')).size > 0)
  assert.equal(property('CFBundleShortVersionString'), version)
  const arches = command('/usr/bin/lipo', '-archs', file).split(/\s+/).sort()
  if (universal) {
    assert.equal(property('LSMinimumSystemVersion'), '13.0')
    assert.deepEqual(arches, ['arm64', 'x86_64'])
    for (const cpu of arches)
      assert.match(command('/usr/bin/otool', '-arch', cpu, '-l', file), /\bminos 13\.0\b/)
  }
  return { file, id: property('CFBundleIdentifier'), arches, binarySHA256: sha(file) }
}

function inspectPlayer(game, app, name) {
  const runs = []
  for (const cpu of cpus) {
    const final = JSON.parse(run(app, cpu, '--verify'))
    assert.deepEqual(final.state, game.state)
    const record = { cpu, tick: final.state.tick, won: final.state.won }
    if (values.graphics) {
      const prefix = join(out, name + '-' + cpu)
      const png = prefix + '.png'
      const input = prefix + '.json'
      const frame = JSON.parse(run(app, cpu, '--frame', '30', png))
      assert.equal(frame.state.tick, 30)
      assert.equal(read(png).subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      assert.match(run(app, cpu, '--smoke-view', input), /advanced, paused and reset/)
      const saved = JSON.parse(read(input))
      assert.deepEqual(saved.commands, game.commands)
      assert.deepEqual(saved.state, game.state)
      if (game.scene) assert.match(run(app, cpu, '--smoke-layer'), /Metal layer received/)
      record.frame30SHA256 = sha(png)
    }
    runs.push(record)
  }
  return runs
}

const editor = 'Veyra Studio.app'
const first = join(out, 'first')
const second = join(out, 'second')
const names = new Set()
for (const folder of [first, second]) {
  const games = join(folder, 'Veyra Games')
  const replays = join(games, 'Replays')
  mkdirSync(replays, { recursive: true })
  studio('app', '--universal', '-o', join(folder, editor))
  for (const key of selected) {
    const tape = example(key)
    const title = (tape.scene ?? tape.project).name
    const input = join(replays, key + '.json')
    save(input, tape)
    const bundle = join(games, title + '.app')
    studio('build', input, '--native', '--universal', '-o', bundle)
    if (folder === first) names.add(title)
  }
  console.log('Built Studio and', selected.length, 'players.')
}
assert.equal(names.size, selected.length)
const files = inventory(first)
assert.deepEqual(inventory(second), files, 'The repeated universal build differs')
const app = inspect(join(first, editor), 'Studio', true)
assert.equal(app.id, 'io.github.veyra-lang.studio')
const evidence = {
  version,
  host: process.arch,
  repeated: true,
  editor: { id: app.id, arches: app.arches, binarySHA256: app.binarySHA256 },
  games: [],
}
for (const key of selected) {
  const games = join(first, 'Veyra Games')
  const tape = JSON.parse(read(join(games, 'Replays', key + '.json')))
  const title = (tape.scene ?? tape.project).name
  const bundle = join(games, title + '.app')
  const universal = inspect(bundle, 'Game', true)
  const player = inspectPlayer(tape, universal.file, key)
  evidence.games.push({
    key,
    title,
    bundleId: universal.id,
    arches: universal.arches,
    executableSHA256: universal.binarySHA256,
    player,
  })
  console.log(title, player.length, 'verified runs at tick', tape.state.tick)
}

// The single-Mac signature switch composes with the compact recording
// format and the original size and drawing-cache controls.
const tape = example('sparks')
const title = tape.project.name
const host = join(out, title + '.app')
const game = join(out, 'game.json')
const take = join(out, 'recording.json')
const { project, ...input } = tape
save(game, project)
save(take, input)
studio(
  'build',
  game,
  '--recording',
  take,
  '--native',
  '--size',
  '--no-drawing-cache',
  '--sign-local',
  '-o',
  host,
)
const local = inspect(host, 'Game', false)
assert.equal(local.id, evidence.games.find(g => g.key === 'sparks').bundleId)
assert.deepEqual(JSON.parse(command(local.file, '--verify')).state, tape.state)
assert.ok(!existsSync(join(host, 'Contents/Resources/stage.metal')))
evidence.sealedHost = { id: local.id, arches: local.arches, tick: tape.state.tick }
evidence.files = files
save(join(out, 'verification.json'), evidence)
console.log(
  'Verified the repeated bundle bytes, both architecture headers and all local signatures.',
)
