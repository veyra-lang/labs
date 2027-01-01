import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync as read,
  readdirSync,
  rmSync,
  writeFileSync as write,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { enginePackage } from '../tools/lib/engine-package.mjs'
const fixture = enginePackage()
test.after(fixture.remove)
const {
  findBrowser,
  loadProject,
  openGame,
  recordFilm,
  serveGame,
  takeShots,
  templates,
  verifyGame,
} = await import(new URL('cli/index.mjs', fixture.root))
const { compileGame } = await import(new URL('cli/project.mjs', fixture.root))
import { stateHash } from '../packages/engine/app/simulation.mjs'

const main = fileURLToPath(new URL('cli/main.mjs', fixture.root))
const root = mkdtempSync(join(tmpdir(), 'veyra-cli-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
function cli(...args) {
  const child = spawnSync(process.execPath, [main, ...args, '--json'], { encoding: 'utf8' })
  assert.equal(child.stderr, '')
  return { status: child.status, data: JSON.parse(child.stdout) }
}
let browser = null
try {
  browser = findBrowser()
} catch {}

for (const template of Object.keys(templates))
  test('a new ' + template + ' game passes every check', async () => {
    const dir = join(root, 'game ' + template)
    const start = performance.now()
    const made = cli('new', dir, '--template', template, '--name', 'Test Yard')
    assert.equal(made.status, 0, JSON.stringify(made.data))
    assert.equal(made.data.name, 'Test Yard')
    const report = await verifyGame(dir)
    assert.equal(report.ok, true, JSON.stringify(report))
    assert(report.rules.length >= 4 && report.tests.passed >= 2)
    assert.equal(report.replays[0].outcome, 'won')
    assert(performance.now() - start < 60000)
    // No template word survives, also not in the hidden files.
    for (const name of made.data.files)
      assert.doesNotMatch(read(join(dir, name), 'utf8'), /__[A-Z]+__/, name)
    assert.match(read(join(dir, 'README.md'), 'utf8'), /^# Test Yard\n/)
    assert.match(read(join(dir, 'AGENTS.md'), 'utf8'), /^# Working on Test Yard\n/)
    assert(made.data.files.includes('.gitignore') && made.data.files.includes('AGENTS.md'))
    // The installed command is the one a person types.
    const bin = join(dir, 'node_modules/.bin/veyra-engine')
    if (process.platform !== 'win32')
      assert.match(spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout, /^\d+\.\d+\.\d+\n$/)
    const again = cli('new', dir)
    assert.equal(again.status, 1)
    assert.match(again.data.error.message, /already has files/)
  })

const base = join(root, 'game 2d'),
  world = join(root, 'game 3d')
test('playtest reports, saves and checks a run', () => {
  const a = cli('playtest', base, '--seed', '4', '--trace', '60', '--save', 'replays/four.json')
  assert.equal(a.status, 0)
  assert.equal(a.data.timeline.length, Math.floor(a.data.ticks / 60) + 1)
  assert.equal(a.data.metrics.values.pollen.last, a.data.state.pollen)
  assert.equal(a.data.metrics.events.gather, a.data.state.pollen)
  const b = cli('playtest', base, '--replay', 'replays/four.json')
  assert.equal(b.status, 0)
  assert.equal(b.data.hash, a.data.hash)
  assert.deepEqual(b.data.changes, [])

  const file = join(base, 'replays/four.json')
  const text = read(file, 'utf8')
  write(file, text.replace(a.data.hash, '00000000'))
  const c = cli('playtest', base, '--replay', 'replays/four.json')
  assert.equal(c.status, 1)
  assert.equal(c.data.expected, '00000000')
  write(file, text)

  const other = a.data.outcome === 'won' ? 'lost' : 'won'
  assert.equal(cli('playtest', base, '--seed', '4', '--expect', other).status, 1)
  const many = cli('playtest', base, '--random', '--runs', '4', '--ticks', '300')
  assert.equal(many.data.results.length, 4)
  assert.equal(new Set(many.data.results.map(r => r.hash)).size, 4)
  assert.equal(cli('playtest', base, '--runs', '0').status, 2)
  assert.equal(cli('playtest', base, '--replay', '../x.json').status, 1)
  rmSync(file)
})

test('file imports work without a modules list, keep game state separate and reject cycles', () => {
  const motion = join(base, 'motion.vey')
  const rules = join(base, 'rules.vey')
  const text = read(motion, 'utf8')
  const source = read(rules, 'utf8')
  const game = loadProject(base)
  assert.deepEqual(
    game.project.modules.map(u => u.name),
    ['motion.vey'],
  )
  assert.equal(game.paths.get('motion.vey'), 'motion.vey')
  const first = openGame(base)
  const second = openGame(base)
  assert.equal(first.hash, second.hash)
  for (let i = 0; i < 60; i++) first.step(1)
  assert.notEqual(first.hash, second.hash)
  assert.equal(second.tick, 0)
  try {
    write(motion, 'import Flight from "rules.vey" { steer }\n' + text)
    assert.throws(() => loadProject(base), /yclic source/)
    write(motion, text)
    write(rules, source.replace('motion.vey', '../motion.vey'))
    assert.throws(() => loadProject(base), /path|relative|local|inside/i)
  } finally {
    write(motion, text)
    write(rules, source)
  }
})

test('verify names a changed value and accepts it on request', async () => {
  const file = join(base, 'game.json')
  const text = read(file, 'utf8')
  write(file, text.replace('"value": 215', '"value": 190'))
  try {
    const report = await verifyGame(base)
    assert.equal(report.ok, false)
    assert(report.replays[0].changes.some(c => c.key === 'mothX'))
    assert.match(report.replays[0].error.hint, /--update/)
    const updated = await verifyGame(base, { update: true })
    assert.equal(updated.replays[0].updated, true)
    assert.equal((await verifyGame(base)).ok, true)
  } finally {
    write(file, text)
    await verifyGame(base, { update: true })
  }
})

test('errors name the file, line and column', () => {
  const rules = join(base, 'rules.vey'),
    config = join(base, 'game.json')
  const source = read(rules, 'utf8'),
    text = read(config, 'utf8')
  try {
    write(rules, source.replace('pollen += 1', 'pollen += nothing'))
    const bad = cli('verify', base)
    assert.equal(bad.status, 1)
    assert.equal(bad.data.error.file, 'rules.vey')
    const line = source.split('\n').findIndex(l => l.includes('pollen += 1')) + 1
    assert.equal(bad.data.error.line, line)
    write(rules, source.replace('assert lives == 2', 'assert lives == 9'))
    const failed = cli('verify', base)
    assert.equal(failed.status, 1)
    const row = failed.data.rules.find(t => !t.ok)
    assert.match(row.title, /bite/)
    assert.match(row.error.message, /9/)
    write(rules, source)
    write(config, text.replace('"hz": 60,', '"hz": 60'))
    assert.equal(cli('verify', base).data.error.file, 'game.json')
    write(config, text.replace('"hz": 60', '"speed": 60'))
    assert.match(cli('build', base).data.error.message, /Unknown setting speed/)
    write(config, text.replace('"hz": 60', '"modules": ["../secret.vey"], "hz": 60'))
    assert.match(cli('build', base).data.error.message, /inside the game folder/)
  } finally {
    write(rules, source)
    write(config, text)
  }
  assert.equal(cli('fly').status, 2)
  assert.match(cli('verify', root).data.error.hint, /veyra-engine new/)
})

test('a snapshot returns to the same state and hash', () => {
  const game = openGame(world)
  for (let i = 0; i < 90; i++) game.step((i >> 3) & 31)
  const saved = game.snapshot(),
    hash = game.hash
  for (let i = 0; i < 90; i++) game.step(1)
  assert.notEqual(game.hash, hash)
  const end = game.hash
  game.restore(saved)
  assert.equal(game.hash, hash)
  for (let i = 0; i < 90; i++) game.step(1)
  assert.equal(game.hash, end)
  // The work budget is host bookkeeping. It never enters the hash.
  game.vm.exports.$fuel.value = 1
  assert.equal(stateHash(game.vm), end)
  assert.throws(() => openGame(base).restore(saved), /different program/)
})

test('a runaway loop stops with an error instead of a hang', () => {
  const game = loadProject(world)
  const project = {
    ...game.project,
    source: game.project.source.replace('ground += 1', 'ground += 1\n    while ground > 0 {}'),
  }
  const sim = openGame({ ...game, project, fuel: 100000 })
  assert.throws(() => sim.step(0), WebAssembly.RuntimeError)
})

test('build writes one closed page without the compiler', () => {
  const made = cli('build', world)
  assert.equal(made.status, 0)
  const html = read(made.data.file, 'utf8')
  assert.equal(Buffer.byteLength(html), made.data.size.html)
  assert.match(html, /default-src 'none'; script-src 'wasm-unsafe-eval' 'sha256-/)
  assert.match(html, /connect-src 'none'/)
  assert.doesNotMatch(html, /<script[^>]+src=|<link rel="stylesheet"|_veyra\/events"\)\)/)
  assert(!html.includes('fn advance(command'), 'The page holds compiled rules only.')
  assert(made.data.size.html < 500000)
})

test('run rebuilds after a save and reports a broken one', { timeout: 30000 }, async t => {
  const log = []
  const server = await serveGame(base, { port: 0, log: e => log.push(e) })
  t.after(() => server.close())
  const page = await (await fetch(server.url)).text()
  assert.match(page, /connect-src 'self'/)
  assert.equal((await fetch(server.url + 'game.json')).status, 404)
  const foreign = await fetch(server.url, { headers: { Origin: 'https://example.com' } })
  assert.equal(foreign.status, 403)

  const events = await fetch(server.url + '_veyra/events')
  const reader = events.body.pipeThrough(new TextDecoderStream()).getReader()
  async function next(name) {
    let text = ''
    while (!text.includes('event: ' + name)) {
      const { value, done } = await reader.read()
      if (done) throw Error('The event stream ended.')
      text += value
    }
    return text
  }
  const file = join(base, 'rules.vey'),
    source = read(file, 'utf8')
  try {
    write(file, source.replace('outcome == 0 && left', 'outcome == 0 && lefft'))
    assert.match(await next('problem'), /"file":"rules.vey","line":\d+/)
    assert.equal((await fetch(server.url)).status, 200)
  } finally {
    write(file, source)
  }
  await next('reload')
  assert(log.some(e => e.ok === false) && log.at(-1).ok)

  const game = openGame(base)
  for (let i = 0; i < 40; i++) game.step(1)
  const run = {
    commands: [[1, 40]],
    tick: 40,
    outcome: 'running',
    hash: game.hash,
    state: game.state,
  }
  const send = body =>
    fetch(server.url + '_veyra/replay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: server.url.slice(0, -1) },
      body: JSON.stringify(body),
    })
  assert.equal((await send({ ...run, tick: 41 })).status, 400)
  const saved = await (await send(run)).json()
  assert.equal(cli('playtest', base, '--replay', saved.file).status, 0)
  rmSync(join(base, saved.file))
  await reader.cancel()
})

test('the run command prints its address and stops on a signal', { timeout: 20000 }, async () => {
  const child = spawn(process.execPath, [main, 'run', base, '--port', '0', '--json'])
  let text = ''
  child.stdout.setEncoding('utf8')
  for await (const part of child.stdout) {
    text += part
    if (text.includes('"ready"')) break
  }
  const { url } = JSON.parse(text.trim().split('\n').at(-1))
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  child.kill('SIGTERM')
  if (child.exitCode === null) await once(child, 'exit')
})

test('pictures and frames show the recorded run', { skip: !browser, timeout: 90000 }, async () => {
  const shots = await takeShots(world, { at: [0, 150], size: '480x270' })
  assert.equal(shots.ok, true, shots.problems.join('\n'))
  assert.deepEqual(
    shots.files.map(f => f.tick),
    [0, 150],
  )
  for (const { file } of shots.files) {
    const png = read(file)
    assert.equal(png.toString('latin1', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), 480)
    assert(png.length > 20000, 'A blank picture compresses to almost nothing.')
  }
  const options = { from: 100, to: 112, fps: 30, size: '320x180', frames: true }
  const first = await recordFilm(world, { ...options, out: 'clips/a' })
  await recordFilm(world, { ...options, out: 'clips/b' })
  assert.equal(first.frames, 6)
  const names = readdirSync(first.file)
  assert.equal(names.length, 6)
  const pictures = names.map(name => read(join(first.file, name)).toString('base64'))
  assert.equal(new Set(pictures).size, 6, 'Every frame shows a new moment.')
  for (const name of names)
    assert(
      read(join(first.file, name)).equals(read(join(world, 'clips/b', name))),
      'Two recordings differ in ' + name,
    )
})

test('a missing browser is explained', () => {
  assert.throws(() => findBrowser(join(root, 'none')), /No browser at/)
})

test('the page and Node agree on the last tick', { skip: !browser, timeout: 60000 }, async () => {
  const made = await takeShots(base, {
    at: [36000],
    size: '320x180',
    replay: 'replays/first-win.json',
  })
  const replay = JSON.parse(read(join(base, 'replays/first-win.json'), 'utf8'))
  assert.equal(made.files[0].hash, replay.hash)
  assert.equal(made.files[0].outcome, 'won')
})

test('compiled rules carry no source text or tests', () => {
  const { bytes } = compileGame(loadProject(base))
  assert(!WebAssembly.Module.exports(new WebAssembly.Module(bytes)).some(e => /test/i.test(e.name)))
})
