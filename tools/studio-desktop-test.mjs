// Compare the native game board with the actual Wasm frame API, including
// the hidden observations and timestamped effects that don't appear in PNGs.
import assert from 'node:assert/strict'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import {
  existsSync,
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { endianness } from 'node:os'
import { join, resolve } from 'node:path'
import { Game, expandCommands } from '../packages/engine/play/index.mjs'
import { templates } from '../web/studio/games/project.mjs'

const args = process.argv.slice(2)
const installed = args.find(a => a.startsWith('--cli='))?.slice(6)
const cmd = installed
  ? [resolve(installed)]
  : ['--import', resolve('tools/lib/studio-source.mjs'), resolve('packages/studio/cli.mjs')]
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync(resolve('.tmp/native-game-'))
const keep = args.includes('--keep')
const mac = process.platform === 'darwin' && !args.includes('--source-only')
const cc = process.env.CC || 'cc'
const save = (name, data) => write(join(dir, name + '.json'), JSON.stringify(data, null, 2))
const run = (file, args = [], cwd = dir) =>
  exec(file, args, { cwd, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'inherit'] })
const build = (...params) => run(process.execPath, [...cmd, 'build', ...params])
function rejects(pattern, ...params) {
  const res = spawnSync(process.execPath, [...cmd, 'build', ...params], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
  })
  assert.equal(res.status, 1, res.stdout + res.stderr)
  assert.match(res.stderr, pattern)
}
let checks = 0,
  frames = 0,
  events = 0,
  items = 0,
  files = 0
function compare(board, tape) {
  const data = read(join(board, 'frames.bin'))
  const game = new Game(tape.project)
  const p = game.project
  let at = 0
  const get = endianness() === 'BE' ? () => data.readDoubleBE(at) : () => data.readDoubleLE(at)
  const value = (n, field) => {
    const actual = get()
    if (!Object.is(n, actual))
      assert.equal(actual, n, field + ' at tick ' + game.tick + ' offset ' + at)
    checks++
    at += 8
  }
  function match() {
    const f = game.frame()
    const { state } = game
    frames++
    value(f.tick, 'tick')
    value(['running', 'won', 'lost'].indexOf(f.result), 'result')
    value(p.width, 'width')
    value(p.height, 'height')
    value(p.hz, 'hz')
    value(f.graphics.length, 'graphics')
    value(f.events.length, 'events')
    value(p.values.length, 'observations')
    for (const v of p.values) value(state[v.id], v.id)
    for (const shape of f.graphics) {
      items++
      value(
        p.graphics.findIndex(l => l.id === shape.id),
        'layer',
      )
      value(shape.index, 'row')
      value(Number.parseInt(shape.color.slice(1), 16), 'color')
      for (const field of [
        'x',
        'y',
        'x2',
        'y2',
        'width',
        'height',
        'radius',
        'angle',
        'alpha',
        'value',
        'strokeWidth',
        'glow',
        'shadow',
      ])
        value(shape[field], shape.id + '.' + field)
    }
    for (const e of f.events) {
      events++
      value(
        p.events.findIndex(v => v.id === e.id),
        'event type',
      )
      value(e.tick, 'time')
      value(e.serial, 'serial')
      value(e.seed >>> 0, 'seed')
      for (const field of ['x', 'y', 'dx', 'dy', 'value', 'age'])
        value(e[field], e.id + '.' + field)
    }
  }
  for (const word of expandCommands(tape.commands)) {
    if (game.tick % 7 === 0) match()
    assert(game.step(word))
  }
  match()
  assert.deepEqual(tape.state, game.state)
  const f = game.frame()
  const expected = {
    tick: f.tick,
    result: tape.state.won ? 1 : tape.state.lost ? 2 : 0,
    shapes: f.graphics.length,
    effects: f.events.length,
    values: p.values.map(v => game.state[v.id]),
  }
  game.reset()
  match()
  assert.equal(at, data.length)
  game.dispose()
  return expected
}
function capture(executable, id, tick, p) {
  const img = id + '-' + tick + '.png'
  const result = JSON.parse(run(executable, ['--frame', String(tick), img]))
  const bytes = read(join(dir, img))
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16), p.width)
  assert.equal(bytes.readUInt32BE(20), p.height)
  assert.equal(result.state.tick, tick)
  assert(bytes.length > 100)
  files++
  return result
}
function trial(name, small) {
  const template = templates[name]
  const game = new Game(template.create())
  const p = game.project
  for (const word of template.run()) if (!game.step(word)) break
  const tape = game.replay()
  const { project, ...compact } = tape
  assert(tape.state.won, name + ' should reach the goal')
  save(name, p)
  save(name + '-take', tape)
  save(name + '-run', compact)
  const board = join(dir, name)
  build(
    name + '.json',
    '--recording',
    name + '-run.json',
    '--source',
    ...(small ? ['--size'] : []),
    '-o',
    name,
  )
  assert(existsSync(join(board, 'README.md')))
  assert(existsSync(join(board, 'LICENSE')))
  const flags = ['-std=c11', small ? '-Os' : '-O3', '-ffp-contract=off', 'game.c', 'board.c', '-I.']
  if (args.includes('--sanitize'))
    flags.unshift('-fsanitize=address,undefined', '-fno-sanitize-recover=all')
  run(cc, [...flags, resolve('tools/lib/board-check.c'), '-lm', '-o', 'check'], board)
  run(join(board, 'check'), [], board)
  const expected = compare(board, tape)
  run(cc, [...flags, 'replay.c', '-lm', '-o', 'replay'], board)
  assert.deepEqual(JSON.parse(run(join(board, 'replay'), [], board)), expected)
  rejects(/does not exist/, name + '.json', '--source', '-o', name)
  if (mac) {
    const app = name + '.app'
    const exe = join(dir, app, 'Contents/MacOS/Game')
    console.log(
      build(name + '-take.json', '--native', ...(small ? ['--size'] : []), '-o', app).trim(),
    )
    const deps = run('otool', ['-L', exe])
    assert.match(deps, /AppKit/)
    assert.doesNotMatch(deps, /WebKit|JavaScriptCore|Electron|node\.dylib|wasmtime/)
    const final = JSON.parse(run(exe, ['--verify']))
    assert.deepEqual(final.state, tape.state)
    assert.equal(final.shapes, expected.shapes)
    assert.equal(final.effects, expected.effects)
    for (const tick of new Set([0, Math.floor(tape.state.tick / 2), tape.state.tick]))
      capture(exe, name, tick, p)
    if (args.includes('--view') || args.includes('--browser')) {
      const recorded = name + '-check.json'
      assert.match(run(exe, ['--smoke-view', recorded]), /reset/)
      assert.deepEqual(JSON.parse(read(join(dir, recorded))), compact)
      assert(existsSync(join(dir, recorded + '.png')))
    }
    assert.equal(spawnSync(exe, ['--frame', '0', name + '-0.png'], { cwd: dir }).status, 5)
    rejects(/does not exist/, name + '.json', '--native', '-o', app)
  }
  console.log(
    name,
    expected.tick,
    expected.result === 1 ? 'won' : 'failed',
    expected.shapes,
    'final shapes',
  )
  game.dispose()
}
try {
  console.log('Working directory', dir)
  const selection = args.filter(v => Object.hasOwn(templates, v) && templates[v].run)
  const names = selection.length ? selection : ['sparks', 'prism9', 'tidepost']
  for (const [index, name] of names.entries()) trial(name, index % 2 === 1)
  save('other', { format: 'wrong' })
  rejects(/veyra.game.1/, 'other.json', '--source', '-o', 'invalid')
  assert(!existsSync(join(dir, 'invalid')))
  rejects(/--native/, 'other.json', '--source', '--native', '-o', 'unused')
  if (mac && existsSync(join(dir, 'sparks-take.json'))) {
    const take = JSON.parse(read(join(dir, 'sparks-take.json')))
    take.state.won = false
    save('mismatch', take)
    build('mismatch.json', '--native', '-o', 'Mismatch.app')
    const result = spawnSync(join(dir, 'Mismatch.app/Contents/MacOS/Game'), ['--verify'], {
      cwd: dir,
      encoding: 'utf8',
    })
    assert.equal(result.status, 4)
    assert.equal(result.stderr.trim(), 'Recording differs at won. Expected 0, received 1.')
    assert.equal(result.stdout, '')
  }
  console.log({ mac, checks, frames, events, items, files })
  if (mac && args.includes('--browser')) {
    const { desktopBrowser } = await import('./lib/board-browser.mjs')
    await desktopBrowser(
      args.find(a => a.startsWith('http')) || 'http://127.0.0.1:42173/',
      dir,
      names,
    )
  }
} finally {
  if (!keep) rmSync(dir, { recursive: true, force: true })
}
