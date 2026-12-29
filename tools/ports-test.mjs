// Portable release gate. All mutable output stays under a fresh directory.
import './ports-source.mjs'
import assert from 'node:assert/strict'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  statSync,
  symlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { example, examples } from './ports-fixtures.mjs'
const { checkExport, checkSteam, exportGame, plan, readProject } =
  await import('../packages/studio/ports/index.mjs')

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    zig: { type: 'string' },
    macos: { type: 'boolean' },
    simulator: { type: 'boolean' },
    sanitizer: { type: 'boolean' },
    asan: { type: 'boolean' },
    desktop: { type: 'boolean' },
  },
})
assert.ok(values.out, 'Use --out NEW_SCRATCH_DIRECTORY')
const base = resolve(values.out)
mkdirSync(base)
const temp = join(base, 'checks')
mkdirSync(temp)
const target = ['web', 'source', 'abi', 'unreal', 'android', 'ios']
if (values.macos) target.push('macos')
if (values.zig) target.push('linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64')
if (values.desktop) target.push('desktop')
const depots = {}
for (const name of new Set(target.filter(t => /^(macos|linux-|win32-)/.test(t))))
  depots[name] = 1001 + Object.keys(depots).length
const steam = Object.keys(depots).length
  ? { appId: 1000, depots, description: 'Local test only' }
  : undefined
const metrics = []
const run = (bin, args, cwd) =>
  exec(bin, args, {
    cwd,
    encoding: 'utf8',
    timeout: 150000,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = path => read(path)
const digest = path => hash(bytes(path))
const cli = fileURLToPath(new URL('../packages/studio/ports/cli.mjs', import.meta.url))
const preload = fileURLToPath(new URL('./ports-source.mjs', import.meta.url))
const command = (...args) =>
  JSON.parse(run(process.execPath, ['--import', preload, cli, ...args, '--json'], temp))

for (const id of examples) {
  const tape = example(id)
  const project = tape.scene ?? tape.project
  const path = join(base, id)
  const get = (...names) => join(path, ...names)
  const scratch = join(temp, id)
  mkdirSync(scratch)
  const data = join(scratch, 'input.json')
  write(data, JSON.stringify(tape))
  const initial = digest(data)
  assert.equal(command('plan', data).recordedTicks, tape.state.tick)
  assert.deepEqual(plan(tape, { target: 'web' }), plan(project, { target: 'web', recording: tape }))
  const manifest = exportGame(tape, { target, zig: values.zig, steam, out: path })
  const checked = checkExport(path)
  assert.equal(checked.verified, true)
  assert.equal(checked.files, manifest.files.length)
  assert.throws(() => exportGame(tape, { target: 'web', out: path }), /new output/)
  assert.equal(digest(data), initial)
  const forged = structuredClone(tape)
  forged.state.tick++
  assert.throws(() => plan(forged))
  const untrusted = structuredClone(tape)
  untrusted.scene = { format: 'bogus' }
  untrusted.project = { format: 'bogus' }
  assert.equal(plan(project, { recording: untrusted }).recordedTicks, tape.state.tick)
  for (const [file, edge] of [
    ['web/icon-192.png', 192],
    ['web/icon-512.png', 512],
    ['ios/Assets.xcassets/AppIcon.appiconset/icon.png', 1024],
    ['android/app/src/main/res/drawable-nodpi/game_icon.png', 192],
  ]) {
    const icon = read(get(file))
    assert.equal(icon.readUInt32BE(16), edge)
    assert.equal(icon.readUInt32BE(20), edge)
    assert.equal(icon[25], 2, 'Launcher icons must use opaque RGB')
  }
  const mobile = get('ios/game.html')
  assert.equal(digest(mobile), digest(get('android/app/src/main/assets/game.html')))
  assert.ok(
    !read(get('android/app/src/main/AndroidManifest.xml'), 'utf8').includes(
      'android.permission.INTERNET',
    ),
  )
  const web = read(get('web/index.html'), 'utf8')
  assert.match(web, /manifest-src 'self'/)
  assert.doesNotMatch(read(mobile, 'utf8'), /serviceWorker\.register\(/)
  const payload = JSON.parse(web.match(/<script[^>]+id="data"[^>]*>(.*?)<\/script>/s)[1])
  const wasm = Buffer.from(payload.wasm, 'base64')
  assert.ok(WebAssembly.validate(wasm))
  assert.equal(hash(wasm), manifest.artifacts.find(x => x.type === 'web').wasm)
  const unreal = get('unreal/Plugins/VeyraGame/Source/VeyraGame/Private/Generated')
  for (const name of ['board.h', 'board.c', 'game.c', 'game.h'])
    assert.equal(digest(join(unreal, name)), digest(get('source', name)))
  const bridge = run('sh', [get('unreal/Tests/run.sh')], scratch)
  assert.match(bridge, new RegExp('verified ' + tape.state.tick + ' ticks'))
  const host = join(scratch, 'abi')
  cpSync(get('abi'), host, { recursive: true })
  run(
    'cc',
    [
      '-std=c11',
      '-O2',
      '-fno-math-errno',
      '-ffp-contract=off',
      'game.c',
      'board.c',
      'veyra_port.c',
      'verify.c',
      '-lm',
      '-o',
      'verify',
    ],
    host,
  )
  const verified = JSON.parse(run(join(host, 'verify'), [], host))
  assert.ok(bridge.endsWith('BGRA frame ' + verified.finish))
  assert.equal(verified.tick, tape.state.tick)
  for (const name of [
    'veyra_port.h',
    'veyra_port.c',
    'art.h',
    'port_config.h',
    'display.h',
    'scene-render.h',
    'board-render.h',
  ]) {
    assert.equal(digest(join(unreal, name)), digest(join(host, name)))
  }
  const plugin = get('unreal/Plugins/VeyraGame')
  for (const name of ['art.bin', 'profile.json'])
    assert.equal(digest(join(plugin, 'Content', name)), digest(join(host, name)))
  assert.match(
    read(join(plugin, 'Source/VeyraGame/VeyraGame.Build.cs'), 'utf8'),
    /StagedFileType\.UFS/,
  )
  assert.match(
    read(join(plugin, 'Source/VeyraGame/Private/VeyraGameComponent.cpp'), 'utf8'),
    /UpdateTextureRegions\(/,
  )
  const bin = join(scratch, 'capture')
  const flags =
    values.sanitizer || values.asan
      ? [
          '-fsanitize=' + (values.asan ? 'address,' : '') + 'undefined,bounds,float-cast-overflow',
          '-fno-sanitize-recover=all',
          '-O1',
        ]
      : ['-O2']
  run(
    process.env.CC || 'cc',
    [
      '-std=c11',
      '-ffp-contract=off',
      '-fno-math-errno',
      ...flags,
      'main.c',
      'board.c',
      'game.c',
      'art.S',
      '-lm',
      '-o',
      bin,
    ],
    get('source'),
  )
  const render = (...args) => JSON.parse(run(bin, args, scratch))
  const first = render('--smoke')
  assert.equal(first.tick, 0)
  const final = render('--verify')
  assert.equal(final.tick, tape.state.tick)
  assert.equal(final.result, 1)
  assert.ok(tape.scene ? final.nodes > 0 : final.shapes > 0)
  assert.notEqual(first.frame, final.frame)
  const snap = join(scratch, 'preview.png')
  const preview = render('--frame', '30', snap)
  assert.equal(preview.tick, 30)
  assert.equal(read(snap).subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(spawnSync(bin, ['--frame', '30', snap], { cwd: scratch }).status, 5)
  assert.equal(
    spawnSync(bin, ['--frame', String(final.tick + 1), join(scratch, 'bad.png')], { cwd: scratch })
      .status,
    2,
  )
  assert.equal(existsSync(join(scratch, 'bad.png')), false)
  if (values.macos) {
    const native = JSON.parse(run(get('macos/Game.app/Contents/MacOS/Game'), ['--verify'], scratch))
    assert.deepEqual(native.state, tape.state)
  }
  if (values.simulator) {
    const folder = join(scratch, 'simulator')
    cpSync(get('ios'), folder, { recursive: true })
    run('sh', ['simulator.sh'], folder)
    assert.ok(statSync(join(folder, 'build/Game.app/Game')).size > 0)
  }
  if (steam) {
    const plan = command('steam-check', get('steam'))
    assert.equal(plan.uploaded, false)
    assert.equal(plan.depots, Object.keys(depots).length)
    const launch = JSON.parse(read(get('steam/launch-options.json')))
    assert.equal(launch.options.length, Object.keys(depots).length)
    assert.equal(launch.appId, 1000)
    assert.equal(new Set(launch.options.map(o => o.executable)).size, launch.options.length)
    for (const option of launch.options) {
      assert.deepEqual(option.arguments, [])
      assert.deepEqual(option.replayCheck, ['--verify'])
      assert.equal(depots[option.target], option.depotId)
      assert.ok(option.executable.startsWith(option.target + '/'))
      assert.ok(existsSync(get('steam', option.localBinary)))
      const vdf = read(get('steam/scripts/depot_' + option.depotId + '.vdf'), 'utf8')
      assert.ok(vdf.includes('"DepotPath" "' + option.target + '"'))
      const local = process.platform === 'darwin' ? 'macos' : process.platform + '-' + process.arch
      if (option.target === local) {
        const result = JSON.parse(
          run(get('steam', option.localBinary), option.replayCheck, scratch),
        )
        if (local === 'macos') assert.deepEqual(result.state, tape.state)
        else assert.equal(result.tick, tape.state.tick)
      }
    }
    const preview = read(get('steam/scripts/preview_1000.vdf'), 'utf8')
    assert.match(preview, /"Preview" "1"/)
    assert.doesNotMatch(preview, /SetLive|login|password/i)
    const template = get('steam/scripts/upload_1000.vdf.example')
    assert.ok(!existsSync(get('steam/scripts/upload_1000.vdf')))
    assert.equal(read(template, 'utf8'), preview.replace('"Preview" "1"', '"Preview" "0"'))
    const test = join(scratch, 'steam-tamper')
    cpSync(get('steam'), test, { recursive: true })
    write(join(test, 'scripts/preview_1000.vdf'), preview.replace('"Preview" "1"', '"Preview" "0"'))
    assert.throws(() => checkSteam(test), /script mismatch/)
    write(join(test, 'scripts/preview_1000.vdf'), preview)
    const guard = join(test, 'scripts/upload_1000.vdf.example')
    write(guard, preview)
    assert.throws(() => checkSteam(test), /script mismatch/)
    write(guard, read(template))
    const localOptions = join(test, 'launch-options.json')
    launch.options[0].executable = '../unexpected'
    write(localOptions, JSON.stringify(launch))
    assert.throws(() => checkSteam(test), /launch options mismatch/)
    write(localOptions, read(get('steam/launch-options.json')))
    write(join(test, 'content', Object.keys(depots)[0], 'extra.txt'), 'unmapped')
    assert.throws(() => checkSteam(test), /Unexpected file/)
  }
  assert.equal(checkExport(path).verified, true)
  const binaries = manifest.artifacts.filter(a => /^(linux-|win32-|macos)/.test(a.type))
  metrics.push({
    id,
    ticks: final.tick,
    observation: final.values,
    wasm: hash(wasm),
    png: digest(snap),
    binaries: Object.fromEntries(binaries.map(a => [a.type, digest(get(a.entry))])),
  })
  console.log(id, final.tick, 'ticks,', checked.files, 'artifacts checked')
}
const exampleGame = example('sparks')
assert.throws(() => plan(exampleGame, { target: '../web' }), /Unknown/)
assert.throws(
  () => plan(exampleGame, { target: 'steam', steam: { appId: 0, depots: { macos: 1 } } }),
  /numeric/,
)
assert.throws(
  () =>
    plan(exampleGame, {
      target: 'steam',
      steam: { appId: 1, depots: { macos: 2, 'linux-x64': 2 } },
    }),
  /unique/,
)
assert.throws(
  () =>
    plan(exampleGame, {
      target: 'steam',
      steam: { appId: 1, depots: { macos: 2 }, description: '"\n"SetLive' },
    }),
  /description/,
)
assert.throws(() => plan(exampleGame, { target: 'ios', applicationId: 'bad<id>' }), /identifier/)
assert.throws(() =>
  exportGame(exampleGame, {
    target: 'win32-x64',
    out: join(temp, 'missing'),
    zig: join(temp, 'absent-tool'),
  }),
)
assert.equal(existsSync(join(temp, 'missing')), false)
const raw = join(temp, 'raw.json')
write(raw, JSON.stringify(exampleGame.project))
const basic = command('build', raw, '-t', 'web', '-o', join(temp, 'web-only'))
assert.equal(basic.recordedTicks, 0)
assert.deepEqual(basic.targets, ['web'])
assert.equal(command('check', join(temp, 'web-only')).verified, true)
write(join(temp, 'web-only/web/index.html'), 'changed')
assert.throws(() => checkExport(join(temp, 'web-only')), /changed/)
// The source ZIP keeps a snapshot inside JSON for the editor. Only the
// current authoring files should affect the next native or browser build.
const folder = join(temp, 'authoring')
mkdirSync(folder)
for (const name of ['assets', 'modules']) mkdirSync(join(folder, name))
const { importAsset, assetBytes } = await import('@veyra-lang/engine/assets')
const { gameIcon } = await import('../packages/studio/ports/web.mjs')
const initialBoard = structuredClone(exampleGame.project)
const artwork = gameIcon(32, { project: { surface: 'water' } })
const replacement = gameIcon(32, { project: { surface: 'paper' } })
initialBoard.assets = [importAsset(artwork, { id: 'token', name: 'Badge' })]
initialBoard.modules = [{ name: 'bonus.vey', source: 'pub fn bonus() -> int = 1' }]
write(join(folder, 'game.json'), JSON.stringify(initialBoard))
write(join(folder, 'assets/token.png'), replacement)
write(join(folder, 'modules/bonus.vey'), 'pub fn bonus() -> int = 21')
write(
  join(folder, 'rules.vey'),
  initialBoard.source + '\npub fn doubleBonus() -> int = bonus()*2\n',
)
const current = readProject(folder)
assert.ok(Buffer.from(assetBytes(current.project.assets[0])).equals(replacement))
assert.match(current.project.modules[0].source, /21$/)
assert.match(current.project.source, /doubleBonus/)
const fresh = join(temp, 'fresh')
exportGame(current.project, { target: 'web', out: fresh })
const page = read(join(fresh, 'web/index.html'), 'utf8')
const result = JSON.parse(page.match(/<script[^>]+id="data"[^>]*>(.*?)<\/script>/s)[1])
const { instantiate } = await import('@veyra-lang/veyra')
const vm = instantiate(Buffer.from(result.wasm, 'base64'))
if (vm.exports.$fuel) vm.exports.$fuel.value = 1000000
assert.equal(vm.call('doubleBonus'), 42)
if (process.platform !== 'win32') {
  const linked = join(temp, 'linked-project')
  mkdirSync(linked)
  symlinkSync(join(folder, 'game.json'), join(linked, 'game.json'))
  assert.throws(() => readProject(linked), /linked/)
}
write(join(base, 'evidence.json'), JSON.stringify(metrics, null, 2) + '\n')
console.log('Verified six project exports and failure paths.')
