// Compare every tick of a Veyra stage to a separately compiled native program.
// --metal additionally checks scene resources, alpha, snapshots, AppKit and replay.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
  existsSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { endianness } from 'node:os'
import { unzlibSync } from 'fflate'
import assert from 'node:assert/strict'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { expandInputs, events, node } from '../packages/engine/scene.mjs'
import { bakeScene } from '../packages/engine/mesh/index.mjs'
import { importAsset } from '../packages/engine/assets/index.mjs'
import { decodePNG } from '../packages/engine/assets/png.mjs'
import { courses } from '../web/studio/courses.mjs'
import { boat, sprite } from './studio-assets-fixtures.mjs'

const args = process.argv.slice(2)
const installed = args.find(a => a.startsWith('--cli='))?.slice(6)
const cmd = installed
  ? [resolve(installed)]
  : ['--import', resolve('tools/lib/studio-source.mjs'), resolve('packages/studio/cli.mjs')]
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync(resolve('.tmp/native-stage-'))
const metal = args.includes('--metal')
const keep = args.includes('--keep')
const cc = process.env.CC || 'cc'
const run = (bin, params = [], cwd = dir) =>
  execFileSync(bin, params, {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
const build = (...params) => run(process.execPath, [...cmd, 'build', ...params])
const expectFailure = (code, bin, params) => {
  const report = spawnSync(bin, params, { cwd: dir, timeout: 60000, encoding: 'utf8' })
  assert.equal(report.status, code, report.stderr)
  if (code === 4) assert.equal(report.stdout, '')
  return report.stderr
}
const save = (name, data) => write(join(dir, name + '.json'), JSON.stringify(data, null, 2))
const counts = { frames: 0, locations: 0, events: 0, numbers: 0, shots: 0, verifiedTapes: 0 }
function frames(game, tape, bin) {
  const readNumber =
    endianness() === 'BE' ? offset => bin.readDoubleBE(offset) : offset => bin.readDoubleLE(offset)
  const names = Object.keys(game.state).filter(k => k !== 'tick' && k !== 'won')
  const nodes = game.objects.length
  let at = 0
  const same = (want, field) => {
    const actual = readNumber(at)
    if (!Object.is(actual, want))
      assert.equal(
        actual,
        want,
        'Mismatch in ' + field + ' at tick ' + game.loop.tick + ', byte ' + at,
      )
    at += 8
    counts.numbers++
  }
  function frame() {
    // Reset installs a fresh instance, including its array views.
    const p = game.vm.arrays
    const state = game.state,
      message = game.events
    counts.frames++
    same(state.tick, 'tick')
    same(+state.won, 'result')
    same(1280, 'width')
    same(720, 'height')
    same(120, 'hz')
    same(0, 'shapes')
    same(message.length, 'events')
    same(names.length, 'values')
    for (const n of names) same(+state[n], n)
    same(nodes, 'nodes')
    for (let i = 0; i < nodes; i++) {
      counts.locations++
      for (const field of ['x', 'y', 'z', 'enabled', 'active'])
        same(p['item.' + field][i], 'item.' + field)
    }
    for (const m of message) {
      counts.events++
      same(events.indexOf(m.kind), 'event kind')
      same(m.tick, 'event tick')
      same(m.index, 'event order')
      for (let j = 0; j < 5; j++) same(0, 'unused')
      same(m.object, 'event node')
      same((state.tick - m.tick) / 120, 'event age')
    }
  }
  for (const w of expandInputs(tape.commands)) {
    frame()
    assert(game.step(w))
  }
  frame()
  assert.deepEqual(game.state, tape.state)
  game.reset()
  frame()
  assert.equal(at, bin.length)
}
function testScene(id) {
  const custom = id === 'art'
  const sample = custom ? 'empty' : id
  const level = sampleScene(sample)
  if (custom) {
    level.shot = { mode: 'fixed', x: 0, y: 0.75, z: 0, pitch: 18, yaw: 6, zoom: 1.55 }
    level.appearance = { backdrop: 'transparent' }
    level.assets = [importAsset(boat(), { id: 'boat' }), importAsset(sprite(), { id: 'badge' })]
    level.nodes.push(
      node('group', {
        id: 'display',
        transform: { rotationZ: 12, scaleX: 1.2, scaleY: 0.9 },
      }),
      node('decor', {
        parent: 'display',
        transform: { rotationZ: 9 },
        asset: 'boat',
        id: 'ship',
        x: 0,
        z: -1,
        y: 1,
        width: 3,
        height: 2,
        depth: 2,
        rotationY: 32,
      }),
      node('decor', {
        parent: 'display',
        asset: 'badge',
        id: 'badge1',
        x: -2,
        z: 0,
        y: 1,
        width: 1.55,
        height: 1.55,
        depth: 0.1,
      }),
    )
  }
  const game = new Stage(level)
  for (const word of expandInputs(courses[sample])) if (!game.step(word)) break
  const tape = game.replay()
  const { scene, ...compact } = tape
  assert(tape.state.won, id)
  save(id, scene)
  save(id + '-take', tape)
  save(id + '-commands', compact)
  const board = join(dir, id)
  build(
    id + '.json',
    '--recording',
    id + '-commands.json',
    '--source',
    ...(custom ? ['--size'] : []),
    '-o',
    id,
  )
  const geometry = bakeScene(scene)
  const bytes = unzlibSync(read(join(board, 'scene.zlib')))
  assert.deepEqual(bytes.subarray(0, geometry.vertices.length), geometry.vertices)
  let offset = geometry.vertices.length
  for (const image of geometry.textures) {
    assert.deepEqual(bytes.subarray(offset, offset + image.pixels.length), image.pixels)
    offset += image.pixels.length
  }
  assert.equal(bytes.length, offset)
  if (custom) {
    assert(geometry.textures.length > 0)
    assert.equal(geometry.bases.filter(Boolean).length, 3)
  }
  const cflags = [
    '-std=c11',
    custom ? '-Os' : '-O3',
    '-ffp-contract=off',
    'game.c',
    'board.c',
    '-I.',
  ]
  if (args.includes('--sanitize'))
    cflags.push('-fsanitize=address,undefined', '-fno-sanitize-recover=all')
  run(cc, [...cflags, resolve('tools/lib/board-check.c'), '-lm', '-o', 'check'], board)
  run(join(board, 'check'), [], board)
  game.reset()
  frames(game, tape, read(join(board, 'frames.bin')))
  const portable = JSON.parse(run('make', ['-s', 'check'], board))
  assert.equal(portable.tick, tape.state.tick)
  assert.equal(portable.result, 1)
  const summary = {
    id,
    steps: tape.state.tick,
    score: tape.state.score,
    triangles: geometry.vertices.byteLength / 120,
  }
  if (process.platform === 'darwin' && !args.includes('--source-only')) {
    console.log(build(id + '-take.json', '--native', '-o', id + '.app').trim())
    const exe = join(dir, id + '.app/Contents/MacOS/Game')
    const deps = run('otool', ['-L', exe])
    assert.match(deps, /Metal\.framework/)
    assert.doesNotMatch(deps, /WebKit|JavaScriptCore|Electron|node\.dylib|wasmtime/)
    const result = JSON.parse(run(exe, ['--verify']))
    assert.deepEqual(result.state, tape.state)
    assert.equal(result.nodes, scene.nodes.length)
    if (metal) {
      const recorded = join(dir, id + '-check.json')
      assert.match(run(exe, ['--smoke-view', recorded]), /reset/)
      assert.deepEqual(JSON.parse(read(recorded)), compact)
      counts.verifiedTapes++
      for (const step of [0, Math.floor(tape.state.tick / 2), tape.state.tick]) {
        const target = join(dir, id + '-' + step + '.png')
        const snap = JSON.parse(run(exe, ['--frame', String(step), target]))
        assert.equal(snap.state.tick, step)
        const image = decodePNG(read(target))
        assert.deepEqual([image.width, image.height], [1280, 720])
        const pixels = image.pixels
        const colors = new Set()
        let alpha = 0
        for (let i = 0; i < pixels.length; i += 4 * 31) {
          colors.add((pixels[i] << 16) + (pixels[i + 1] << 8) + pixels[i + 2])
          if (pixels[i + 3] === 0) alpha++
        }
        assert(colors.size > 120, 'Too few colours in ' + id)
        assert.equal(alpha > 0, custom)
        counts.shots++
      }
      if (custom) {
        const path = join(dir, id + '.app/Contents/Resources/scene.zlib')
        const payload = read(path)
        write(path, payload.subarray(0, 10))
        assert.match(expectFailure(5, exe, ['--frame', '0', 'truncated.png']), /geometry/)
        assert(!existsSync(join(dir, 'truncated.png')))
        write(path, payload)
      }
    }
  }
  game.dispose()
  console.log(summary)
}
try {
  console.log('Working directory', dir)
  for (const name of ['orchard', 'crossing', 'midnight', 'art']) testScene(name)
  const broken = JSON.parse(read(join(dir, 'orchard-take.json')))
  broken.state.score++
  save('broken', broken)
  build('broken.json', '--source', '-o', 'broken')
  const other = join(dir, 'broken')
  run('make', ['-s', 'replay'], other)
  const message = 'Recording differs at score. Expected 501, received 500.'
  assert.equal(expectFailure(4, join(other, 'replay'), []).trim(), message)
  if (process.platform === 'darwin') {
    run('make', ['-s', 'game'], other)
    assert.equal(expectFailure(4, join(other, 'game'), ['--verify']).trim(), message)
  }
  console.log(counts)
} finally {
  if (!keep) rmSync(dir, { recursive: true, force: true })
}
