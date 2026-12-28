// Run from the checkout. Supply a local, trusted Godot executable. No
// editor distribution or binary from a downloaded project is executed.
import './lib/studio-source.mjs'
import { spawnSync } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  existsSync,
  readdirSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'
import { templates } from '../web/studio/games/project.mjs'
import { courses } from '../web/studio/courses.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { load } from '../src/index.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const [path, ...args] = process.argv.slice(2)
if (!path || path.startsWith('-'))
  throw Error(
    'Use node tools/godot-test.mjs path-to-godot [orchard|traffic|...] [--cli=path] [--capture] [--release]',
  )
const godot = resolve(path)
const installed = args.find(a => a.startsWith('--cli='))?.slice(6)
const cli = installed
  ? [resolve(installed)]
  : ['--import', resolve('tools/lib/studio-source.mjs'), resolve('packages/studio/cli.mjs')]
const names = ['traffic', 'orchard', 'crossing', 'midnight', 'sparks', 'prism', 'tidepost']
const chosen = args.filter(s => names.includes(s))
if (!chosen.length) chosen.push(...names)
for (const arg of args)
  if (![...names, '--capture', '--release'].includes(arg) && !arg.startsWith('--cli='))
    throw Error('Unknown option ' + arg)
mkdirSync('.tmp', { recursive: true })
const base = mkdtempSync(resolve('.tmp/godot-run-'))
console.log('Folder', base)
function call(bin, argv, dir, log) {
  const res = spawnSync(bin, argv, {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 8 << 20,
  })
  const lines = res.stdout + '\n' + res.stderr
  write(join(base, log + '.txt'), lines)
  assert.equal(res.status, 0, log + ' ' + (res.error || res.signal || '') + ' ' + lines.slice(-900))
  // Headless macOS in a sandbox can deny system trust-list access even
  // when this offline exercise uses no sockets. Retain the complete log.
  const relevant = lines.replaceAll(
    'ERROR: Condition "ret != noErr" is true. Returning: ""\n   at: get_system_ca_certificates (platform/macos/os_macos.mm:1015)',
    '',
  )
  assert(
    !/ERROR:|Warning treated as error|Parse Error|WARNING: .*leaked|Invalid call/.test(relevant),
    log + ' ' + relevant.trim().slice(-1100),
  )
  return res.stdout
}
function tape(id) {
  const board = templates[id]
  const scene = board ? new Game(board.create()) : new Stage(sampleScene(id))
  for (const word of board ? board.run() : expandInputs(courses[id])) if (!scene.step(word)) break
  const saved = scene.replay()
  scene.dispose()
  assert(saved.state.won, id)
  return saved
}
for (const id of chosen) {
  const kernel = id === 'traffic'
  const out = join(base, id)
  const input = kernel ? resolve('examples/traffic.vey') : join(base, id + '.json')
  const original = kernel ? null : tape(id)
  if (original) write(input, JSON.stringify(original, null, 2))
  const extra = kernel ? ['--class', 'Traffic'] : []
  call(
    process.execPath,
    [...cli, 'build', input, '--godot', godot, ...extra, '-o', out],
    base,
    id + '-build',
  )
  const host = (label, ...rest) =>
    call(godot, ['--headless', '--path', '.', '--no-header', ...rest], out, id + '-' + label)
  copyFileSync('tools/lib/godot-play.gd', join(out, 'exercise.gd'))
  if (kernel) copyFileSync('tools/lib/godot-kernel.gd', join(out, 'verify.gd'))
  assert(!existsSync(join(out, 'source/game.wasm')))
  host('import', '--import')
  host('start', '--quit-after', '3')
  const report = host('verify', '--script', 'verify.gd', '--quit-after', '20')
  if (kernel) {
    assert(report.includes('Kernel extension verified'))
    assert.equal(load(read(input, 'utf8')).call('main'), 38)
  } else {
    const frame = JSON.parse(report.split('\n').find(x => x.startsWith('{')))
    assert.equal(frame.ticks, original.state.tick)
    assert.equal(frame.result, 1)
    const fields = JSON.parse(read(join(out, 'game.vdata'))).values
    assert.deepEqual(
      frame.values,
      fields.map(p => Number(original.state[p.id])),
    )
  }
  function exercise(suffix) {
    const text = host('control' + suffix, '--script', 'exercise.gd', '--quit-after', '64')
    assert(text.includes(kernel ? 'Kernel view ready' : 'Scene control checked'), text)
  }
  exercise('')
  if (existsSync(join(out, 'assemble.gd'))) {
    const generated = host('assemble', '--script', 'assemble.gd', '--quit-after', '3')
    assert.match(generated, /Baked \d+ parts\. Status 0/)
    assert(existsSync(join(out, 'geometry.tscn')))
    exercise('-saved')
  }
  if (args.includes('--capture')) {
    const images = join(base, 'captures')
    mkdirSync(images, { recursive: true })
    const output = call(
      godot,
      [
        '--path',
        '.',
        '--no-header',
        '--audio-driver',
        'Dummy',
        '--resolution',
        '1440x900',
        '--position',
        '-8000,-8000',
        '--script',
        'exercise.gd',
        '--quit-after',
        '180',
        '--',
        join(images, id + '-'),
      ],
      out,
      id + '-capture',
    )
    assert(output.includes(kernel ? 'Kernel view ready' : 'Scene control checked'))
    for (const phase of kernel ? ['kernel'] : ['initial', 'half', 'finish']) {
      const picture = read(join(images, id + '-' + phase + '.png'))
      assert(picture.length > 3000 && picture.readUInt32BE(0) === 0x89504e47)
    }
  }
  if (args.includes('--release')) {
    const app = join(base, id + '.app')
    host('release', '--export-release', 'macOS', app)
    const folder = join(app, 'Contents', 'MacOS')
    const bin = readdirSync(folder)
    assert.equal(bin.length, 1)
    const text = call(
      join(folder, bin[0]),
      ['--headless', '--no-header', '--quit-after', '6', '--', '--verify'],
      base,
      id + '-standalone',
    )
    assert(text.includes('VERIFIED ') && text.includes('release=true'), text)
    if (!kernel) assert(text.includes('VERIFIED ' + original.state.tick + ' 1 '), text)
  }
  console.log(id, report.trim())
}
console.log(chosen.length, 'exports verified')
