// Check the public controls and the bytes actually downloaded by the user.
import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { compile, load } from '../src/index.mjs'
import { Stage, sceneMemory, sceneSources } from '../packages/engine/index.mjs'

const args = process.argv.slice(2)
const url = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const dir = '.tmp/studio'
mkdirSync(dir, { recursive: true })
const issues = [],
  external = []
async function audit(page, tag) {
  const found = await page.evaluate(async () =>
    (
      await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
    ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
  )
  if (found.length) {
    issues.push([tag, found])
    console.log(tag, JSON.stringify(found))
  }
}
function checkMarkup(markup, scene) {
  assert.match(markup, /Content-Security-Policy/)
  assert.doesNotMatch(markup, /id="(?:ask|assistant|prompt)"|Ask an agent|Prepare an AI task/i)
  assert.doesNotMatch(markup, /'unsafe-eval'|<script\s+src=/)
  const data = JSON.parse(markup.match(/id="data">([^<]+)<\/script>/)[1])
  assert.deepEqual(data.scene, scene)
  const artifact = compile(sceneSources(scene), {
    maxBytes: sceneMemory(scene),
    fuel: 300000,
    optimize: 'speed',
    simd: false,
  })
  assert.deepEqual(Buffer.from(data.wasm, 'base64'), Buffer.from(artifact.bytes))
  return artifact.bytes
}
function rebuild(files, scene) {
  const target = mkdtempSync(join(tmpdir(), 'veyra-studio-game-'))
  try {
    return verifyProject(files, scene, target)
  } finally {
    rmSync(target, { force: true, recursive: true })
  }
}
function verifyProject(files, scene, target) {
  for (const [name, bytes] of Object.entries(files)) {
    assert.match(name, /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/)
    assert.ok(!name.includes('..'))
    mkdirSync(dirname(join(target, name)), { recursive: true })
    write(join(target, name), bytes)
  }
  const opts = { cwd: target, encoding: 'utf8', timeout: 120000, stdio: 'pipe' }
  const run = (cmd, list) => execFileSync(cmd, list, opts)
  const record = JSON.parse(read(join(target, 'recording.json')))
  const native = (...params) =>
    execFileSync('make', ['-s', ...params], { ...opts, cwd: join(target, 'desktop') })
  const verifyDesktop = expected => {
    const report = JSON.parse(native('check'))
    assert.equal(report.tick, expected.tick)
    assert.equal(report.result, expected.won ? 1 : 0)
    assert.deepEqual(
      report.values,
      Object.entries(expected)
        .filter(([key]) => key !== 'tick' && key !== 'won')
        .map(([, v]) => Number(v)),
    )
    if (process.platform === 'darwin') {
      native('game')
      const mac = JSON.parse(
        execFileSync(join(target, 'desktop/game'), ['--verify'], {
          ...opts,
          cwd: join(target, 'desktop'),
        }),
      )
      assert.deepEqual(mac.state, expected)
    }
  }
  // The downloaded sources work without Node or a package installation.
  verifyDesktop(record.state)
  let actual
  if (args.includes('--desktop-ui')) {
    assert.equal(process.platform, 'darwin', 'Use --desktop-ui on a Mac with Metal.')
    const path = join(target, 'mac-recording.json')
    const output = execFileSync(join(target, 'desktop/game'), ['--smoke-view', path], {
      ...opts,
      cwd: join(target, 'desktop'),
    })
    assert.match(output, /AppKit view advanced/)
    actual = read(path)
    assert.deepEqual(JSON.parse(actual), record)
    const image = read(path + '.png')
    assert.equal(image.readUInt32BE(0), 0x89504e47)
    assert.ok(image.readUInt32BE(16) >= 900 && image.readUInt32BE(20) >= 500)
    write(join(dir, 'appkit-stage.png'), image)
  }
  const studio = resolve('packages/studio/cli.mjs')
  const hook = resolve('tools/lib/studio-source.mjs')
  for (const [folder, inputs] of [
    ['from-replay', ['replay.json']],
    ['from-scene', ['scene.json', '--recording', 'recording.json']],
  ]) {
    run(process.execPath, ['--import', hook, studio, 'build', ...inputs, '--source', '-o', folder])
    for (const [name, bytes] of Object.entries(files))
      if (name.startsWith('desktop/'))
        assert.ok(
          read(join(target, folder, name.slice(8))).equals(Buffer.from(bytes)),
          name + ' differs from ' + folder,
        )
  }
  const cold = (...args) =>
    run('npm', ['--offline', '--cache', join(target, 'fresh-cache'), ...args])
  const pkg = JSON.parse(read(join(target, 'package.json')))
  assert.equal(pkg.dependencies['@veyra-lang/veyra'], 'file:vendor/veyra')
  assert.match(cold('test'), /Recording matched/)
  cold('run', 'preview')
  assert.deepEqual(read(join(target, 'dist/index.html')), Buffer.from(files['index.html']))
  const updated = scene.script.replace('score += 100', 'score += 321')
  assert.notEqual(updated, scene.script)
  write(join(target, 'rules.vey'), updated)
  assert.throws(
    () => cold('test'),
    e => /Replay mismatch/.test(String(e.stderr)),
  )
  cold('run', 'preview')
  checkMarkup(read(join(target, 'dist/index.html'), 'utf8'), { ...scene, script: updated })
  assert.deepEqual(read(join(target, 'index.html')), Buffer.from(files['index.html']))
  write(join(target, 'rules.vey'), scene.script)
  cold('run', 'build:desktop', '--', '--recording', 'recording.json')
  for (const name of ['game.c', 'game.h', 'board.c', 'scene.zlib'])
    assert.deepEqual(read(join(target, 'desktop', name)), Buffer.from(files['desktop/' + name]))
  run('npm', [
    'install',
    '--registry=https://registry.npmjs.org/',
    '--offline',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
  ])
  assert.equal(
    JSON.parse(read(join(target, 'package.json'))).dependencies['@veyra-lang/veyra'],
    'file:vendor/veyra',
  )
  assert.match(run('npm', ['test']), /Recording matched/)
  assert.match(run('npm', ['test', '--', '--recording', 'recording.json']), /Recording matched/)
  run('npm', ['run', 'build:desktop'])
  for (const name of ['game.c', 'game.h', 'board.c', 'scene.zlib']) {
    assert.ok(
      read(join(target, 'desktop', name)).equals(Buffer.from(files['desktop/' + name])),
      name + ' was not reproduced by the offline package',
    )
  }
  verifyDesktop(record.state)
  run('npm', ['run', 'build'])
  checkMarkup(read(join(target, 'dist/index.html'), 'utf8'), scene)
  assert.deepEqual(read(join(target, 'dist/game.wasm')), Buffer.from(files['game.wasm']))
  const cli = join(target, 'node_modules/.bin/veyra')
  run(cli, ['test', 'playthrough.vey', '--both'])
  run(cli, ['build', 'playthrough.vey', '--native', '-o', 'proof'])
  assert.equal(
    Number(run(join(target, process.platform === 'win32' ? 'proof.exe' : 'proof'), [])),
    500,
  )
  const changed = read(join(target, 'rules.vey'), 'utf8').replace('score += 100', 'score += 290')
  write(join(target, 'rules.vey'), changed)
  run('npm', ['run', 'build'])
  checkMarkup(read(join(target, 'dist/index.html'), 'utf8'), { ...scene, script: changed })
  assert.throws(
    () => run('npm', ['test']),
    error => /Replay mismatch/.test(String(error.stderr)),
  )
  run('npm', ['run', 'build:desktop'])
  assert.throws(
    () => native('check'),
    error => /differs/.test(String(error.stderr)),
  )
  const revised = new Stage({ ...scene, script: changed })
  try {
    for (const [mask, count] of record.commands)
      for (let i = 0; i < count; i++) assert.ok(revised.step(mask))
    const state = revised.state
    assert.notEqual(state.score, record.state.score)
    write(join(target, 'changed.json'), JSON.stringify({ ...record, state }))
    run('npm', ['test', '--', '--recording', 'changed.json'])
    run('npm', ['run', 'build:desktop', '--', '--recording', 'changed.json'])
    verifyDesktop(state)
  } finally {
    revised.dispose()
  }
  console.log(
    'Verified desktop sources, CLI and offline rebuilds against both original and revised recordings',
  )
  return actual
}
async function run(width, height) {
  const touch = width < 740,
    tag = engine.name() + width
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(10500)
  page.on('pageerror', err => {
    console.error(err.message)
    issues.push([tag, err.message])
  })
  page.on('console', m => {
    if (m.type() === 'error') console.log(tag, m.text().slice(-460))
  })
  const snap = id => page.screenshot({ path: dir + '/' + tag + '-' + id + '.png' })
  const click = async selector => {
    const el = page.locator(selector)
    if (touch) await el.tap()
    else await el.click()
  }
  const word = id => page.locator('#' + id).textContent()
  const select = key => click('button[data-pane="' + key + '"]:visible')
  const close = () => click('button[data-dismiss]')
  const get = async id => {
    const file = page.waitForEvent('download')
    await click('#' + id)
    const loaded = await file
    return read(await loaded.path())
  }
  const exporting = async id => {
    await click('#export')
    return get(id)
  }
  const take = async () => JSON.parse(await exporting('saveScene'))
  const wait = async () =>
    page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = async id => {
    const state = await page.evaluate(() => {
      const extra = []
      for (const s of [
        'body',
        '#app',
        '#workspace',
        '#viewport',
        '#tree',
        '#right',
        '#properties',
        '#script',
        '#rules',
        '#modal',
      ]) {
        const el = document.querySelector(s)
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          extra.push([s, el.clientWidth, el.scrollWidth])
      }
      return extra
    })
    assert.deepEqual(state, [], tag + ' ' + id + ' layout ' + JSON.stringify(state))
  }
  const loadFile = async path => {
    const pending = page.waitForEvent('filechooser')
    await click('#projects')
    await click('#load')
    const chooser = await pending
    await chooser.setFiles(path)
  }
  if (args.includes('--software'))
    await page.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name === 'webgl2' ? null : context.call(this, name, ...args)
      }
    })
  try {
    await page.goto(url + 'studio/index.html#orchard' + (width === 320 ? '/en' : ''))
    await page.locator('#canvas canvas').waitFor()
    await wait()
    await page.evaluate(axe)
    await size('home')
    await snap('edit')
    await audit(page, tag + ' edit')
    const base = await take()
    assert.equal(base.name, 'Orchard run')
    await page.fill('#prop-x', '-7')
    await page.locator('#prop-x').blur()
    assert.equal((await take()).nodes[0].x, -7)
    if (touch) await select('tree')
    await click(touch ? '#mUndo' : '#undo')
    assert.deepEqual(await take(), base)
    await click('#add')
    await click('[data-add=light]')
    await size('new light')
    const changed = await take()
    assert.equal(changed.nodes.length, base.nodes.length + 1)
    if (touch && !(await page.locator('#properties').isVisible())) await select('properties')
    for (const [field, value] of [
      ['rotationZ', '33'],
      ['scaleX', '1.75'],
    ]) {
      const input = page.locator('#prop-node-' + field)
      await input.fill(value)
      await input.blur()
    }
    await size('rotated light')
    const oriented = await take()
    assert.deepEqual(oriented.nodes.at(-1).transform, { rotationZ: 33, scaleX: 1.75 })
    checkMarkup((await exporting('saveGame')).toString(), oriented)
    await click('#resetTransform')
    assert.deepEqual(await take(), changed)
    await click('#act-clone')
    await click('#act-delete')
    assert.deepEqual(await take(), changed)
    await select('rules')
    await size('rules')
    await click('#addRule')
    await snap('rules')
    const withAction = await take()
    assert.equal(withAction.actions.length, 2)
    assert.equal(withAction.actions[1].do, 'award')
    await select('script')
    await size('code')
    await snap('code')
    await page.fill('#editor', 'fn onStep() { let t = missing + 7 }')
    await click('#apply')
    assert.ok((await word('diagnostic')).length > 5)
    await click('#restore')
    await click('#assistant')
    assert.match(await page.inputValue('#brief'), /COLLECTED/)
    await close()
    await click('#projects')
    await click('[data-project=orchard]')
    assert.deepEqual(await take(), base)
    await click('#demo')
    await page.locator('#finish').waitFor({ timeout: 26000 })
    await wait()
    await snap('finish')
    assert.match(await word('result'), /500/)
    await size('finish')
    const raw = await exporting('saveReplay')
    const replay = JSON.parse(raw)
    assert.equal(replay.state.tick, 366)
    const game = Stage.fromReplay(replay)
    assert.equal(game.state.score, 500)
    const proof = await exporting('testSource')
    assert.equal(proof.toString(), game.testSource())
    const check = load(proof.toString(), { tests: true, fuel: 10000000 })
    check.call('$test0')
    assert.equal(check.exports.score.value, 500)
    const zipped = unzipSync(await exporting('zip'))
    assert.deepEqual(JSON.parse(strFromU8(zipped['scene.json'])), replay.scene)
    assert.deepEqual(JSON.parse(strFromU8(zipped['replay.json'])), replay)
    assert.equal(strFromU8(zipped['rules.vey']), base.script)
    const compact = JSON.parse(strFromU8(zipped['recording.json']))
    assert.deepEqual(compact, {
      format: replay.format,
      commands: replay.commands,
      state: replay.state,
    })
    const desktop = unzipSync(await exporting('nativeSource'))
    assert.deepEqual(
      Object.keys(desktop).sort(),
      Object.keys(zipped)
        .filter(name => name.startsWith('desktop/'))
        .sort(),
    )
    for (const [name, data] of Object.entries(desktop))
      assert.ok(Buffer.from(data).equals(zipped[name]), name)
    for (const name of [
      'desktop/game.c',
      'desktop/board.c',
      'desktop/scene.zlib',
      'desktop/metal.m',
      'desktop/metal.h',
      'desktop/stage.metal',
      'desktop/Makefile',
      'desktop/LICENSE',
      'engine/mesh/index.mjs',
      'engine/bridge.mjs',
      'engine/stage.mjs',
    ]) {
      assert.ok(zipped[name]?.length, name)
    }
    game.dispose()
    const html = (await exporting('saveGame')).toString()
    const bytes = checkMarkup(html, replay.scene)
    assert.deepEqual(bytes, zipped['game.wasm'])
    assert.equal(html, strFromU8(zipped['index.html']))
    const buildProject = width === 1440 && engine === chromium && args.includes('--rebuild')
    const returned = buildProject ? rebuild(zipped, replay.scene) : null
    await click('#back')
    assert.equal(await page.inputValue('#seek'), '246')
    const before = await page.inputValue('#seek')
    await click('#trace')
    await page.locator('#traceView #chart').waitFor()
    await click('#traceView #close')
    assert.equal(await page.inputValue('#seek'), before)
    const loadCompact = data =>
      loadFile({
        name: 'recording.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      })
    // Even from a paused run, malformed input must leave the current frame
    // intact, and a valid compact recording must start from tick zero.
    await loadCompact({ ...compact, state: { tick: compact.state.tick } })
    await page
      .locator('#message')
      .filter({ hasText: /complete final state/ })
      .waitFor()
    assert.equal(await page.inputValue('#seek'), before)
    const draft = base.script + '\n// keep my local edit'
    if (!touch) {
      await select('script')
      await page.fill('#editor', draft)
    }
    if (returned)
      await loadFile({ name: 'mac-recording.json', mimeType: 'application/json', buffer: returned })
    else await loadCompact(compact)
    await page.locator('#finish').waitFor({ timeout: 26000 })
    await page
      .locator('#message')
      .filter({ hasText: /matches/ })
      .waitFor()
    assert.equal(await page.inputValue('#seek'), String(compact.state.tick))
    assert.deepEqual(await take(), base)
    if (!touch) {
      assert.equal(await page.inputValue('#editor'), draft)
      await click('#restore')
    }
    await click('#stop')
    await loadFile({ name: 'route.json', mimeType: 'application/json', buffer: raw })
    await page.locator('#finish').waitFor({ timeout: 26000 })
    await page.locator('#message').filter({ hasText: /match/ }).waitFor()
    await click('#stop')
    await click('#projects')
    await click('[data-project=empty]')
    const baseline = await take()
    await click('#play')
    await wait()
    await snap('play')
    if (touch) {
      const key = page.locator('[data-control=right]')
      const rect = await key.boundingBox()
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
      await page.mouse.down()
    } else await page.keyboard.down('d')
    await page.locator('#finish').waitFor()
    if (touch) await page.mouse.up()
    else await page.keyboard.up('d')
    const fast = JSON.parse(await exporting('saveReplay'))
    assert.equal(fast.state.won, true)
    assert.equal(fast.state.falls, 0)
    const side = unzipSync(await exporting('nativeSource'))
    assert.ok(side['desktop/scene.zlib']?.length > 20)
    assert.ok(side['desktop/game.c']?.length > 500)
    const local = (await exporting('saveGame')).toString()
    checkMarkup(local, baseline)
    await click('#stop')
    await click('#projects')
    await click('[data-project=midnight]')
    await wait()
    await snap('night')
    await click('#demo')
    await page.locator('#finish').waitFor({ timeout: 26000 })
    assert.match(await word('result'), /300/)
    await click('#stop')
    await click('#play')
    await wait()
    await click('#play')
    await wait()
    const paused = await page.inputValue('#seek')
    await select('script')
    await page.fill('#editor', base.script.replace('score += 100', 'score += 370'))
    await click('#apply')
    assert.equal(await word('diagnostic'), '')
    assert.equal((await take()).script.includes('score += 370'), true)
    assert.equal(await page.inputValue('#seek'), paused)
    await click('#stop')
    if (buildProject) {
      const large = structuredClone(base)
      const tree = large.nodes.find(n => n.kind === 'tree')
      while (large.nodes.length < 512) large.nodes.push({ ...tree, id: 'oak' + large.nodes.length })
      await loadFile({
        name: 'orchard.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(large)),
      })
      await page.waitForFunction(() =>
        document.querySelector('#summary').textContent.includes('512'),
      )
      await click('#export')
      await click('#nativeSource')
      await page.locator('#modalError').waitFor()
      assert.match(await word('modalError'), /400,000 triangles/)
      const fallback = unzipSync(await get('zip'))
      assert.ok(fallback['desktop/BUILD-NOTE.txt'] && !fallback['desktop/game.c'])
      checkMarkup(strFromU8(fallback['index.html']), large)
    }
    const dest = resolve(dir, 'offline-' + tag + '.html')
    write(dest, local)
    await page.context().route(/^https?:/, r => {
      external.push(r.request().url())
      return r.abort()
    })
    await page.goto(pathToFileURL(dest).href)
    await page.locator('#game canvas').waitFor()
    await page.keyboard.down('d')
    await page.locator('#finish').waitFor()
    await page.keyboard.up('d')
    assert.match(await word('result'), /^0 /)
    await click('#again')
    assert.ok(await page.locator('#finish').isHidden())
    console.log(
      tag,
      'replay, hot edit, 3D and side-view finish, standalone HTML, archive and recorded Veyra test checked',
    )
  } catch (e) {
    await snap('failure')
    console.log(
      tag,
      'failed at',
      page.url(),
      await page.locator('#message').allTextContents(),
      await page.locator('#modalError').allTextContents(),
    )
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 740],
  ]) {
    if (args.some(s => /^\d+$/.test(s)) && !args.includes(String(width))) continue
    await run(width, height)
  }
  assert.deepEqual(external, [])
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
