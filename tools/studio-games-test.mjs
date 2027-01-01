// Play and edit using only public controls. Open the exported HTML with all
// network access blocked, then check the downloaded project in a clean folder.
import { chromium, webkit } from 'playwright-core'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
import { Resvg } from '@resvg/resvg-js'
import { compile, instantiate } from '../src/index.mjs'
import { Game, gameLimits, gameSources, readGame } from '../packages/engine/play/index.mjs'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const base = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const out = '.tmp/studio-games'
mkdirSync(out, { recursive: true })
const problems = []
const dir = mkdtempSync(join(tmpdir(), 'veyra-runtime-'))
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
function verify(html, project) {
  assert.match(html, /Content-Security-Policy/)
  assert.doesNotMatch(html, /id="(?:ask|assistant|prompt)"|Ask an agent|Prepare an AI task/i)
  assert.doesNotMatch(html, /<script\s+src=|'unsafe-eval'/)
  const data = JSON.parse(html.match(/<script id="data" type="text\/plain">([^<]+)<\/script>/)[1])
  assert.deepEqual(data.scene, project)
  const artifact = compile(gameSources(project), {
    simd: false,
    fuel: gameLimits.budget,
    optimize: 'speed',
    maxBytes: gameLimits.bytes,
  })
  assert.deepEqual(Buffer.from(data.wasm, 'base64'), Buffer.from(artifact.bytes))
  return artifact.bytes
}
function runTest(source, shouldPass = true) {
  for (const settings of [{}, { optimize: false, simd: false }]) {
    const built = compile(source, { ...settings, tests: true, debug: true })
    const t = built.manifest.tests.at(-1)
    assert.equal(t.title, 'recorded game')
    const run = () => instantiate(built).call(t.name)
    if (shouldPass) run()
    else assert.throws(run)
  }
}
function checkProject(files, project, id) {
  const folder = join(dir, id)
  for (const [name, bytes] of Object.entries(files)) {
    assert.ok(!name.includes('..') && /^[a-zA-Z0-9._/-]+$/.test(name) && !name.startsWith('/'))
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    write(join(folder, name), bytes)
  }
  const opts = { cwd: folder, timeout: 120000, encoding: 'utf8', stdio: 'pipe' }
  const run = (cmd, list) => execFileSync(cmd, list, opts)
  const cold = (...args) =>
    run('npm', ['--offline', '--cache', join(folder, 'fresh-cache'), ...args])
  assert.equal(
    JSON.parse(read(join(folder, 'package.json'))).dependencies['@veyra-lang/veyra'],
    'file:vendor/veyra',
  )
  assert.match(cold('test'), /matched the recorded final values/)
  cold('run', 'preview')
  assert.deepEqual(read(join(folder, 'dist/index.html')), Buffer.from(files['index.html']))
  const updated = { ...project, source: project.source + '\nfn offlineEdit() -> int = 123\n' }
  write(join(folder, 'rules.vey'), updated.source)
  cold('run', 'preview')
  verify(read(join(folder, 'dist/index.html'), 'utf8'), updated)
  assert.deepEqual(read(join(folder, 'index.html')), Buffer.from(files['index.html']))
  write(join(folder, 'rules.vey'), project.source)
  cold('run', 'build:desktop', '--', '--recording', 'recording.json')
  for (const name of ['game.c', 'game.h', 'board.c'])
    assert.deepEqual(read(join(folder, 'desktop', name)), Buffer.from(files['desktop/' + name]))
  run('npm', [
    'install',
    '--offline',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
    '--registry=https://registry.npmjs.org/',
  ])
  const outcome = run('npm', ['test'])
  assert.match(outcome, /matched the recorded final values/)
  run('npm', ['run', 'build'])
  verify(read(join(folder, 'dist/index.html'), 'utf8'), project)
  assert.deepEqual(JSON.parse(read(join(folder, 'dist/game.json'))), project)
  assert.deepEqual(read(join(folder, 'dist/game.wasm')), Buffer.from(files['game.wasm']))
  // The downloaded desktop project builds before any Node setup on the player's machine.
  // Rebuild after loading the editable sources, checking the C and frame bindings byte for byte.
  const native = (...params) =>
    execFileSync('make', ['-s', ...params], { ...opts, cwd: join(folder, 'desktop') })
  const result = JSON.parse(native())
  const original = read(join(folder, 'recording.json'))
  const recorded = JSON.parse(original)
  assert.equal(result.tick, recorded.state.tick)
  assert.equal(result.result, 1)
  assert.deepEqual(
    result.values,
    project.values.map(v => recorded.state[v.id]),
  )
  if (process.platform === 'darwin') {
    native('game')
    const game = JSON.parse(run(join(folder, 'desktop/game'), ['--verify']))
    assert.deepEqual(game.state, recorded.state)
  }
  run('npm', ['run', 'build:desktop'])
  for (const name of ['game.c', 'game.h', 'board.c'])
    assert.deepEqual(read(join(folder, 'desktop', name)), Buffer.from(files['desktop/' + name]))
  const studioCLI = resolve('packages/studio/cli.mjs')
  run(process.execPath, [
    '--import',
    resolve('tools/lib/studio-source.mjs'),
    studioCLI,
    'build',
    'game.json',
    '--recording',
    'recording.json',
    '--source',
    '-o',
    'other',
  ])
  for (const [name, bytes] of Object.entries(files))
    if (name.startsWith('desktop/'))
      assert.deepEqual(read(join(folder, 'other', name.slice(8))), Buffer.from(bytes))

  const take = JSON.parse(original)
  take.state.tick = 1
  write(join(folder, 'returned.json'), JSON.stringify(take))
  assert.throws(
    () => run('npm', ['test', '--', '--recording', 'returned.json']),
    e => /Replay mismatch/.test(e.stderr),
  )
  assert.deepEqual(read(join(folder, 'recording.json')), original)
  write(join(folder, 'recording.json'), JSON.stringify(take))
  assert.throws(
    () => run('npm', ['test']),
    e => /Replay mismatch/.test(e.stderr),
  )
  write(join(folder, 'recording.json'), original)
  const source = strFromU8(files['rules.vey'])
  write(join(folder, 'rules.vey'), source + '\ntest "new rule" { assert false }\n')
  assert.throws(
    () => run('npm', ['test']),
    e => /Review failed/.test(e.stderr),
  )
  write(join(folder, 'rules.vey'), source + '\nfn missing(')
  assert.throws(() => run('npm', ['run', 'build']))
  assert.deepEqual(read(join(folder, 'dist/game.wasm')), Buffer.from(files['game.wasm']))
  assert.deepEqual(read(join(folder, 'recording.json')), original)
  const cli = join(folder, 'node_modules/.bin/veyra')
  run(cli, ['test', 'playthrough.vey', '--both'])
  run(cli, ['build', 'playthrough.vey', '--native', '-o', 'proof'])
  assert.equal(Number(run(join(folder, 'proof'), [])), JSON.parse(original).state.tick)
  console.log(
    id,
    'rebuilt, replayed natively, caught a changed expectation, new failing test and syntax error',
  )
}
const b = await engine.launch({ headless: true })
async function run(width, height, id) {
  const mobile = width < 1000
  const tag = engine.name() + width + '-' + id
  const ctx = await b.newContext({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: { width, height },
    acceptDownloads: true,
  })
  const p = await ctx.newPage()
  const track = page => page.on('pageerror', err => problems.push([tag, err.message]))
  track(p)
  ctx.setDefaultTimeout(7500)
  const snap = name => p.screenshot({ path: out + '/' + tag + '-' + name + '.png' })
  const hit = async (selector, page = p) =>
    mobile ? page.locator(selector).tap() : page.locator(selector).click()
  const nav = name => hit('button[data-pane=' + name + ']:visible')
  const download = async selector => {
    const [file] = await Promise.all([p.waitForEvent('download'), hit(selector)])
    return read(await file.path())
  }
  async function get(id) {
    await hit('#publish')
    return download('#' + id)
  }
  async function layout(stage) {
    const errors = await p.evaluate(() => {
      const bad = []
      for (const selector of [
        'body',
        'main',
        '#workspace',
        '#inspector',
        '#work',
        '#stage',
        '#scene',
        '#script',
        '#tree',
        '#toolset',
        '#timeline',
        '#mobileTools',
        '#modal',
        '#takeDialog',
      ]) {
        const el = document.querySelector(selector)
        if (!el?.clientWidth) continue
        const rect = el.getBoundingClientRect()
        if (
          rect.x < -1 ||
          rect.right > innerWidth + 1 ||
          rect.bottom > innerHeight + 1 ||
          rect.height < 1 ||
          el.scrollWidth > el.clientWidth + 2
        )
          bad.push([selector, rect.x, rect.y, rect.width, rect.height, el.scrollWidth])
      }
      return bad
    })
    if (errors.length) problems.push([tag, stage, errors])
  }
  const readProject = async () => JSON.parse(await get('editable'))
  async function openFile(input) {
    await hit('#projects')
    const [file] = await Promise.all([p.waitForEvent('filechooser'), hit('#load')])
    await file.setFiles({ name: 'input.json', mimeType: 'application/json', buffer: input })
  }
  try {
    await p.goto(base + 'studio/play.html#' + id + (mobile ? '/en' : ''))
    await p.locator('#workspace[data-ready=true]').waitFor()
    await p.waitForFunction(() => document.querySelector('#canvas').width > 100)
    await snap('edit')
    await layout('edit')
    if (args.includes('--audit')) {
      await p.evaluate(axe)
      const failures = await p.evaluate(async () =>
        (
          await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
        ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
      )
      if (failures.length) problems.push([tag, 'axe', failures])
    }
    const original = await readProject()
    const play = new Game(original)
    const f = play.frame()
    play.dispose()
    assert.ok(f.graphics.length)
    if (id === 'sparks') {
      await hit('#play')
      await p.locator('#workspace[data-mode=run]').waitFor()
      await layout('running')
      const box = await p.locator('#canvas').boundingBox()
      const scale = Math.min(box.width / original.width, box.height / original.height)
      for (const n of original.objects) {
        const x = box.x + box.width / 2 + (n.x - original.width / 2) * scale,
          y = box.y + box.height / 2 + (n.y - original.height / 2) * scale
        if (mobile) await p.touchscreen.tap(x, y)
        else await p.mouse.click(x, y)
        await p.waitForTimeout(70)
      }
    } else await hit('#demo')
    if (id === 'tidepost') {
      await p.waitForFunction(() => Number(document.querySelector('#seek').max) >= 73)
      await snap('playing')
      await layout('playing')
      await hit('#play')
      await p.locator('#workspace[data-mode=paused]').waitFor()
      const tick = await p.inputValue('#seek')
      await hit('#trace')
      await p.locator('#traceView #chart').waitFor()
      await hit('#traceView #close')
      await p.locator('#traceView #play').waitFor({ state: 'detached' })
      assert.equal(await p.inputValue('#seek'), tick)
      await hit('#play')
    }
    await p.locator('#result').waitFor({ timeout: id === 'tidepost' ? 105000 : 12500 })
    assert.match(await p.textContent('#outcome'), /You won/)
    await layout('done')
    await snap('finish')
    const record = await get('saveRecording')
    const run = JSON.parse(record)
    assert.ok(run.state.won)
    const game = Game.fromReplay(run)
    assert.deepEqual(game.state, run.state)
    game.dispose()
    const files = unzipSync(await get('archive'))
    const desktop = unzipSync(await get('nativeSource'))
    assert.deepEqual(
      Object.keys(desktop).sort(),
      Object.keys(files)
        .filter(name => name.startsWith('desktop/'))
        .sort(),
    )
    for (const [name, data] of Object.entries(desktop)) assert.deepEqual(data, files[name])
    for (const name of [
      'TASK.md',
      'AGENTS.md',
      'README.md',
      'player.mjs',
      'game.json',
      'game.wasm',
      'rules.vey',
      'desktop/game.c',
      'desktop/replay.c',
      'desktop/board.c',
      'desktop/board.h',
      'desktop/Makefile',
      'recording.json',
      'reference.vey',
      'playthrough.vey',
    ])
      assert.ok(files[name], name)
    assert.deepEqual(JSON.parse(strFromU8(files['game.json'])), original)
    const html = (await get('offline')).toString('utf8')
    assert.equal(strFromU8(files['index.html']), html)
    const bytes = verify(html, original)
    assert.deepEqual(files['game.wasm'], bytes)
    runTest(strFromU8(files['playthrough.vey']))
    const frame = await get('frame')
    assert.equal(frame.readUInt32BE(16), original.width * 2)
    assert.equal(frame.readUInt32BE(20), original.height * 2)
    const standalone = join(dir, tag + '.html')
    write(standalone, html)
    const viewer = await ctx.newPage()
    track(viewer)
    const calls = []
    await viewer.route('**/*', route => {
      const url = route.request().url()
      if (/^(file:|data:|blob:)/.test(url)) return route.continue()
      calls.push(url)
      return route.abort()
    })
    await viewer.goto(pathToFileURL(standalone).href)
    await hit('#play', viewer)
    await viewer.locator('#pause').waitFor()
    if (id === 'sparks') {
      const box = await viewer.locator('canvas').boundingBox()
      const s = Math.min(box.width / original.width, box.height / original.height)
      for (const n of original.objects) {
        const x = box.x + box.width / 2 + (n.x - original.width / 2) * s,
          y = box.y + box.height / 2 + (n.y - original.height / 2) * s
        if (mobile) await viewer.touchscreen.tap(x, y)
        else await viewer.mouse.click(x, y)
        await viewer.waitForTimeout(60)
      }
      await viewer.locator('#shade').waitFor()
      assert.match(await viewer.textContent('#heading'), /You won/)
    } else {
      await hit('#pause', viewer)
      await viewer.locator('#restart').waitFor()
    }
    assert.deepEqual(calls, [])
    await viewer.close()
    await p.bringToFront()
    if (args.includes('--rebuild') && engine === chromium && width === 1440)
      checkProject(files, original, id)
    await hit('#pin')
    await hit('#stop')
    if (id === 'sparks') {
      await nav('script')
      const source = await p.inputValue('#editor')
      assert.equal(source, original.source)
      await p.fill('#editor', source.replace('lit += 1', 'lit += 2'))
      await hit('#validate')
      await p
        .locator('#diagnostic')
        .filter({ hasText: /original tests/ })
        .waitFor()
      await hit('#compareCode')
      await p.locator('#firstChange').waitFor()
      await layout('diff')
      await snap('comparison')
      const failed = (await download('#takeTest')).toString()
      runTest(failed, false)
      await hit('#closeTake')
      await hit('#discard')
      await hit('#validate')
      await p.locator('#diagnostic.good').waitFor()
      await p.fill('#editor', source + '\n// Working code\n')
      await hit('#apply')
      await p.locator('#workspace[data-storage=saved]').waitFor()
      await p.reload()
      await p.locator('#workspace[data-ready=true]').waitFor()
      assert.match((await readProject()).source, /Working code/)
      if (mobile) await nav('scene')
      await hit('#add')
      await hit('#newObject')
      await p.locator('#prop-name,#prop-label').first().waitFor()
      const after = await readProject()
      assert.equal(after.objects.length, original.objects.length + 1)
      if (mobile) await nav('scene')
      await hit(mobile ? '#backEdit' : '#undo')
      const restored = await readProject()
      assert.deepEqual(restored.objects, original.objects)
      const image = new Resvg(
        '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="48"><path d="M2 42L30 5L69 42Z" fill="#db5415"/></svg>',
      )
        .render()
        .asPng()
      if (mobile) await nav('scene')
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), hit('#import')])
      await chooser.setFiles({ name: 'flag.png', mimeType: 'image/png', buffer: image })
      await p.locator('#prop-asset').waitFor()
      const changed = await readProject()
      assert.equal(changed.assets.length, 1)
      assert.equal(changed.graphics.at(-1).width, 72)
      verify((await get('offline')).toString(), changed)
    } else if (id === 'prism') {
      await nav('tune')
      await p.fill('#param-pointsPerLens', '150')
      await p.locator('#param-pointsPerLens').press('Tab')
      await p.locator('#workspace[data-storage=saved]').waitFor()
      const changed = await readProject()
      assert.equal(changed.parameters.find(t => t.id === 'pointsPerLens').value, 150)
      await nav('script')
      await hit('#compareCode')
      await p.locator('#firstChange').waitFor()
      assert.match(await p.textContent('#firstChange'), /\d+/)
      await snap('comparison')
      await hit('#closeTake')
      await openFile(record)
      await p.locator('#result').waitFor({ timeout: 15000 })
      assert.match(await p.textContent('#outcome'), /You won/)
    }
    console.log(tag, run.state.tick, 'ticks, replay + source verified. No offline requests.')
  } catch (error) {
    problems.push([
      tag,
      error.message.slice(0, 470),
      await p
        .locator('#message,#diagnostic,#menuError')
        .allTextContents()
        .catch(() => []),
    ])
    await snap('issue').catch(() => {})
  } finally {
    await ctx.close()
  }
}
try {
  const scenes = args.filter(k => ['prism', 'tidepost', 'sparks'].includes(k))
  const sizes = args.filter(k => /^\d+$/.test(k))
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
  ]) {
    if (sizes.length && !sizes.includes(String(width))) continue
    for (const id of scenes.length ? scenes : ['sparks', 'prism', 'tidepost'])
      await run(width, height, id)
  }
} finally {
  await b.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(JSON.stringify(problems).slice(0, 4500))
if (problems.length) process.exitCode = 1
