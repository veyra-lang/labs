import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
} from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { Stage } from '../packages/engine/runtime.mjs'
import { assetInfo, assetBytes } from '../packages/engine/assets/index.mjs'
import { decodePNG } from '../packages/engine/assets/png.mjs'
import { boat, sprite } from './studio-assets-fixtures.mjs'
import { northHead } from './studio-assets-coast.mjs'

const args = process.argv.slice(2)
const option = k => args.includes('--' + k)
const engine = option('webkit') ? webkit : chromium
const root = args.find(k => k.startsWith('http://127.0.0.1:')) ?? 'http://127.0.0.1:42173/'
const dir = '.tmp/studio-assets'
mkdirSync(dir, { recursive: true })
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const sizes = [
  [1440, 900],
  [390, 844],
  [320, 568],
]
const chosen = args.filter(arg => /^\d+$/.test(arg)).map(Number)
const matrix = chosen.length ? sizes.filter(([width]) => chosen.includes(width)) : sizes
const signal = boat()
const ring = sprite()
const solid = sprite('solid')
const external = boat(d => {
  d.images[0].uri = 'https://outside.invalid/blocked.png'
})
const issues = []
let coast

function bytesEqual(actual, expected, what) {
  assert.ok(Buffer.from(actual).equals(Buffer.from(expected)), what)
}

function checkHTML(html, scene) {
  assert.match(html, /Content-Security-Policy/)
  assert.doesNotMatch(html, /<script\s+src=/)
  const data = JSON.parse(html.match(/id="data">([^<]+)<\/script>/)[1])
  assert.deepEqual(data.scene, scene)
  assert.ok(WebAssembly.validate(Buffer.from(data.wasm, 'base64')))
}

function rebuild(files, scene) {
  const dest = mkdtempSync(resolve(dir, 'rebuild-'))
  for (const [name, bytes] of Object.entries(files)) {
    assert.match(name, /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/)
    assert.ok(!name.includes('..'))
    const path = join(dest, name)
    mkdirSync(dirname(path), { recursive: true })
    write(path, bytes)
  }
  // Resolve the compiler from the current checkout without contacting npm.
  const scope = join(dest, 'node_modules/@veyra-lang')
  mkdirSync(scope, { recursive: true })
  symlinkSync(resolve('.'), join(scope, 'veyra'), 'dir')
  const opts = { cwd: dest, stdio: 'pipe', timeout: 45000, encoding: 'utf8' }
  const build = () => execFileSync(process.execPath, ['build.mjs'], opts)
  const verify = (expectedError = null) => {
    const task = spawnSync(process.execPath, ['build.mjs', '--test'], opts)
    if (expectedError) {
      assert.notEqual(task.status, 0)
      assert.match(task.stderr, expectedError)
    } else assert.equal(task.status, 0, task.stderr)
    return task.stdout
  }
  assert.equal(JSON.parse(strFromU8(files['package.json'])).scripts.test, 'node build.mjs --test')
  assert.match(strFromU8(files['AGENTS.md']), /rules\.vey/)
  const exercise = strFromU8(files['TASK.md']).match(/```veyra\n([\s\S]*?)\n```/)[1]
  assert.match(verify(), /Recording matched/)
  // A stale export snapshot must never hide an edit to the current source.
  write(join(dest, 'game.vey'), 'deliberately stale')
  const rules = join(dest, 'rules.vey')
  write(rules, scene.script + '\n' + exercise + '\n')
  assert.match(verify(), /Passed the scene has its expected objects/)
  write(rules, scene.script + '\nfn broken() { missingCurrent = 1 }\n')
  verify(/rules\.vey/)
  write(rules, scene.script + '\ntest "fresh failure" { assert false }\n')
  verify(/Test failed.*fresh failure/)
  write(rules, scene.script.replace('score = 0', 'score = 37'))
  verify(/Replay mismatch.*score expected 0, received 37/)
  write(rules, scene.script)
  write(join(dest, 'scene.json'), JSON.stringify({ ...scene, speed: scene.speed * 0.5 }))
  verify(/Replay mismatch/)
  write(join(dest, 'scene.json'), JSON.stringify(scene))
  assert.match(verify(), /Recording matched/)
  build()
  const rebuilt = () => JSON.parse(read(join(dest, 'dist/stage.json')))
  assert.deepEqual(rebuilt(), scene)
  checkHTML(read(join(dest, 'dist/index.html'), 'utf8'), scene)
  bytesEqual(read(join(dest, 'dist/game.wasm')), files['game.wasm'], 'rebuilt WebAssembly')
  const model = scene.assets.find(v => v.kind === 'glb')
  const alt = boat(d => {
    d.materials[0].pbrMetallicRoughness.baseColorFactor = [1, 0.3, 0.2, 1]
  })
  write(join(dest, 'assets/' + model.id + '.glb'), alt)
  build()
  const changed = rebuilt()
  bytesEqual(assetBytes(changed.assets.find(v => v.id === model.id)), alt, 'edited local file')
  assert.deepEqual(changed.nodes, scene.nodes)
}

async function run(width, height) {
  const touch = width < 740
  const tag = engine.name() + '-' + width + (option('software') ? '-soft' : '')
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(11000)
  const requests = []
  await page.context().route(/^https?:/, request => {
    if (!request.request().url().startsWith(root)) {
      requests.push(request.request().url())
      return request.abort()
    }
    return request.continue()
  })
  page.on('pageerror', err => issues.push([tag, err.message]))
  page.on('console', m => {
    if (m.type() === 'error') issues.push([tag, m.text().slice(-300)])
  })
  if (option('software'))
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name === 'webgl2' ? null : get.call(this, name, ...args)
      }
    })
  const el = sel => page.locator(sel)
  const click = sel => (touch ? el(sel).tap() : el(sel).click())
  const at = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  const frame = () =>
    page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  async function shot(id) {
    await frame()
    await page.screenshot({ path: dir + '/' + tag + '-' + id + '.png' })
  }
  const tree = async () => {
    if (touch) await click('button[data-pane="tree"]:visible')
  }
  const select = async id => {
    await tree()
    await click('[data-node="' + id + '"]')
  }
  const active = () => el('#objects button.active').getAttribute('data-node')
  const close = () => click('button[data-dismiss]')
  const waitClosed = () => el('#modal').waitFor({ state: 'hidden' })
  async function get(sel) {
    const [download] = await Promise.all([page.waitForEvent('download'), click(sel)])
    return read(await download.path())
  }
  const exportFile = async id => {
    await click('#export')
    return get('#' + id)
  }
  const take = async () => JSON.parse(await exportFile('saveScene'))
  async function send(sel, name, buffer) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click(sel)])
    const mimeType = name.endsWith('.glb')
      ? 'model/gltf-binary'
      : name.endsWith('.png')
        ? 'image/png'
        : 'application/json'
    await chooser.setFiles({ name, buffer, mimeType })
  }
  async function add(name, buffer) {
    await tree()
    await click('#add')
    await send('#importAsset', name, buffer)
    await waitClosed()
    await el('#prop-scale').waitFor()
    return active()
  }
  async function library() {
    await tree()
    await click('#assets')
    await el('#modal').waitFor()
  }
  async function value(key, x) {
    const field = el('#prop-' + key)
    await field.fill(String(x))
    await field.blur()
    assert.equal(+(await el('#prop-' + key).inputValue()), x)
  }
  async function layout() {
    const bad = await page.evaluate(() => {
      const all = []
      for (const selector of [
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
        '.asset-foot',
        '.artItem',
        '.artActions',
        '.artSources',
      ]) {
        for (const node of document.querySelectorAll(selector)) {
          if (node.clientWidth && node.scrollWidth > node.clientWidth + 2)
            all.push([selector, node.clientWidth, node.scrollWidth])
        }
      }
      return all
    })
    assert.deepEqual(bad, [], tag + ' layout ' + JSON.stringify(bad))
  }
  async function audit(id) {
    if (option('skip-axe')) return
    const problems = await page.evaluate(async () =>
      (
        await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
      ).violations.map(v => [v.id, v.nodes.flatMap(n => n.target)]),
    )
    if (problems.length) issues.push([tag, id, problems])
  }
  async function nextTemplate() {
    await click('#projects')
    await click('[data-project=empty]')
    await frame()
  }
  async function finish(standalone = false) {
    if (!standalone) await click('#play')
    if (!touch) {
      await page.keyboard.down('d')
      await el('#finish').waitFor()
      await page.keyboard.up('d')
      return
    }
    const box = await el('[data-control=right]').boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    if (engine === chromium) {
      const session = await page.context().newCDPSession(page)
      try {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y, id: 1 }],
        })
        await el('#finish').waitFor()
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await session.detach()
      }
    } else {
      // Playwright exposes taps for WebKit. Hold the same on-screen pad
      // with the pointer API for sustained movement.
      await page.mouse.move(x, y)
      await page.mouse.down()
      await el('#finish').waitFor()
      await page.mouse.up()
    }
  }
  try {
    await page.goto(root + 'studio/index.html#empty/' + (width === 320 ? 'ru' : 'en'))
    await el('#canvas canvas').waitFor()
    await page.evaluate(axe)
    const clean = await take()
    assert.equal(Object.hasOwn(clean, 'assets'), false)
    const vessel = await add('mail-boat.glb', signal)
    await value('rotationY', 27)
    await value('scale', 1.25)
    await layout()
    await shot('boat')
    const scene = await take()
    assert.equal(scene.assets.length, 1)
    bytesEqual(assetBytes(scene.assets[0]), signal, 'model byte identity')
    assert.equal(scene.nodes.find(n => n.id === vessel).rotationY, 27)
    const photo = await exportFile('saveFrame')
    write(dir + '/' + tag + '-snapshot.png', photo)
    const snap = decodePNG(photo)
    // Test the footprint of the left sail itself. Lighting changes the
    // brightness on the folded face, so classify by hue and position.
    const u = Math.min(snap.width / 17, snap.height / 7.5)
    let red = 0
    for (let y = Math.floor(snap.height / 2 - u * 1.9); y < snap.height / 2 - u * 0.6; y++) {
      for (let x = Math.floor(snap.width / 2 - u * 0.81); x < snap.width / 2 - u * 0.08; x++) {
        const at = (y * snap.width + x) * 4,
          v = snap.pixels[at]
        if (v > 105 && v > snap.pixels[at + 1] * 2.35 && v > snap.pixels[at + 2] * 3) red++
      }
    }
    assert.ok(red > 0.07 * u * u, 'snapshot needs the red sail, saw ' + red + ' pixels')
    await click('#animate')
    await click('#pathLift')
    await shot('path')
    await click('#pathApply')
    await el('#animation').waitFor({ state: 'hidden' })
    const motion = await take()
    assert.ok(motion.nodes.find(n => n.id === vessel).track)
    await click('#act-clone')
    const twin = await active()
    const doubled = await take()
    assert.equal(doubled.assets.length, 1)
    assert.equal(doubled.nodes.filter(n => n.asset === scene.assets[0].id).length, 2)
    assert.deepEqual(
      doubled.nodes.find(n => n.id === twin).track,
      motion.nodes.find(n => n.id === vessel).track,
    )
    await click('#act-delete')
    assert.deepEqual(await take(), motion)
    const pennant = await add('roundel.png', ring)
    await el('#prop-parent').selectOption(vessel)
    await select(vessel)
    await click('#act-save')
    await click('#act-clone')
    const group = await take()
    assert.equal(group.nodes.length, motion.nodes.length + 3)
    assert.equal(group.assets.length, 2)
    assert.equal(group.nodes.filter(n => n.asset).length, 4)
    await click('#act-delete')
    const pair = await take()
    assert.equal(pair.nodes.find(n => n.id === pennant).parent, vessel)
    await page.reload()
    await el('#canvas canvas').waitFor()
    assert.deepEqual(await take(), pair)
    await nextTemplate()
    const terrain = await add('north-head.glb', coast.smooth.bytes)
    await value('scale', 1.8)
    await shot('north')
    const land = await take()
    assert.equal(assetInfo(land.assets[0]).triangles, coast.smooth.count)
    await tree()
    await click('#prefabs')
    await click('#modalBody .option:first-of-type')
    const restored = await take()
    assert.equal(restored.assets.length, 3)
    assert.equal(restored.nodes.filter(n => n.asset).length, 3)
    const original = restored.assets.find(a => a.name === 'mail-boat.glb')
    assert.notEqual(original.id, land.assets[0].id)
    const rootId = restored.nodes.find(n => n.asset === original.id).id
    assert.ok(restored.nodes.find(n => n.parent === rootId && n.asset))
    await library()
    await layout()
    await shot('library')
    await page.evaluate(axe)
    await audit('library')
    const target = '[data-art="' + land.assets[0].id + '"] '
    bytesEqual(
      await get(target + '[data-art-action=download]'),
      coast.smooth.bytes,
      'downloaded original',
    )
    await send(target + '[data-art-action=replace]', 'blocked.glb', external)
    await el('#modalError')
      .filter({ hasText: /External|внешние/i })
      .waitFor()
    await shot('rejected')
    await send(target + '[data-art-action=replace]', 'faceted.glb', coast.faceted.bytes)
    await waitClosed()
    const replaced = await take()
    assert.equal(assetInfo(replaced.assets[0]).triangles, coast.faceted.count)
    assert.deepEqual(
      replaced.nodes.find(n => n.id === terrain),
      land.nodes.find(n => n.id === terrain),
    )
    await library()
    await click(target + '[data-art-action=remove]')
    await click(target + '[data-art-action=confirm]')
    assert.equal(await el('[data-art]').count(), 2)
    await close()
    const deleted = await take()
    const bare = deleted.nodes.find(n => n.id === terrain)
    assert.equal(bare.asset, undefined)
    assert.equal(bare.scale, undefined)
    await tree()
    await click(touch ? '#mUndo' : '#undo')
    assert.deepEqual(await take(), replaced)
    await finish()
    const replay = JSON.parse(await exportFile('saveReplay'))
    const game = Stage.fromReplay(replay)
    assert.equal(game.state.won, true)
    game.dispose()
    const zipped = unzipSync(await exportFile('zip'))
    const html = (await exportFile('saveGame')).toString('utf8')
    assert.deepEqual(JSON.parse(strFromU8(zipped['scene.json'])), replaced)
    assert.equal(strFromU8(zipped['index.html']), html)
    checkHTML(html, replaced)
    for (const file of replaced.assets)
      bytesEqual(zipped['assets/' + file.id + '.' + file.kind], assetBytes(file), 'project asset')
    assert.ok(zipped['engine/assets/glb.mjs'] && zipped['engine/assets/png.mjs'])
    if (width === 1440 && engine === chromium && option('rebuild')) rebuild(zipped, replaced)
    await click('#stop')
    await click('#projects')
    await send('#load', 'recording.json', Buffer.from(JSON.stringify(replay)))
    await el('#finish').waitFor()
    await el('#message')
      .filter({ hasText: /match|совпало/ })
      .waitFor()
    await click('#stop')

    await nextTemplate()
    await el('#prop-mode').selectOption('2d')
    const under = await add('under.png', solid)
    const over = await add('sun.png', ring)
    const flat = await take()
    const top = flat.nodes.find(n => n.id === over)
    await select(under)
    await value('x', top.x)
    await value('y', top.y)
    await select(over)
    await shot('sprite')
    const canvas = await el('#canvas canvas').boundingBox()
    const unit = Math.min(canvas.width / flat.camera, canvas.height / 7)
    const x = canvas.x + canvas.width * 0.5,
      y = canvas.y + canvas.height * 0.5 - 1.2 * unit
    await at(x, y)
    assert.equal(await active(), under, 'transparent centre must pass through')
    await at(x + 0.74 * unit, y)
    assert.equal(await active(), over, 'opaque rim must select the sprite')
    await value('rotationZ', 90)
    await value('scale', 0.85)
    await shot('turn')
    await layout()
    await click('#detachArt')
    assert.equal((await take()).nodes.find(n => n.id === over).asset, undefined)
    await click('#chooseArt')
    await click('[data-art="' + top.asset + '"] [data-art-action=attach]')
    await waitClosed()
    assert.equal((await take()).nodes.find(n => n.id === over).asset, top.asset)

    const local = resolve(dir, 'offline-' + tag + '.html')
    write(local, html)
    await page.context().route(/^https?:/, r => {
      requests.push(r.request().url())
      return r.abort()
    })
    await page.goto(pathToFileURL(local).href)
    await el('#game canvas').waitFor()
    await shot('offline')
    await finish(true)
    assert.deepEqual(requests, [])
    console.log(
      tag,
      '3D and PNG, alpha picking, animation, group, undo, restore, export, replay and offline finish',
      html.length,
    )
  } catch (error) {
    await shot('error').catch(() => {})
    console.error(
      tag,
      error.message.slice(0, 800),
      error.stack?.split('\n').slice(-5).join('\n'),
      await el('#message,#modalError').allTextContents(),
    )
    issues.push([tag, error.message.slice(0, 500)])
  } finally {
    await page.close()
  }
}

try {
  coast = option('reuse')
    ? Object.fromEntries(
        [
          ['smooth', 38716],
          ['faceted', 9376],
        ].map(([key, count]) => [key, { bytes: read(dir + '/north-head-' + key + '.glb'), count }]),
      )
    : await northHead(browser, root, ['smooth', 'faceted'])
  for (const [w, h] of matrix) await run(w, h)
  assert.ok(matrix.length)
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
