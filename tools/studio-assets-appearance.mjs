import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { decodePNG } from '../packages/engine/assets/png.mjs'
import { readScene } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'

const args = process.argv.slice(2)
const flag = name => args.includes('--' + name)
const root = args.find(s => s.startsWith('http://127.0.0.1:')) ?? 'http://127.0.0.1:42173/'
const out = resolve('.tmp/studio-appearance')
mkdirSync(out, { recursive: true })
const engine = flag('webkit') ? webkit : chromium
const prefix = engine.name() + (flag('software') ? '-soft' : '')
const selected = args.filter(s => /^\d+$/.test(s)).map(Number)
const sizes = [
  [1440, 900],
  [390, 844],
  [320, 568],
  [844, 390],
  [568, 320],
].filter(([w, h]) => (selected.length ? selected.includes(w) : h > w || w === 1440))
const errors = []
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
function delta(a, b, region = 0) {
  assert.equal(a.width, b.width)
  assert.equal(a.height, b.height)
  let changed = 0,
    all = 0,
    error = 0
  for (let y = Math.ceil(a.height * region); y < Math.floor(a.height * (1 - region)); y++) {
    for (let x = 0; x < a.width; x++) {
      const i = 4 * (x + y * a.width)
      let difference = 0
      for (let j = 0; j < 4; j++)
        difference = Math.max(difference, Math.abs(a.pixels[i + j] - b.pixels[i + j]))
      changed += difference > 22
      error += difference
      all++
    }
  }
  return { fraction: +(changed / all).toFixed(5), mean: +(error / all).toFixed(3) }
}
function visible(png) {
  let clear = 0,
    solid = 0
  for (let i = 3; i < png.pixels.length; i += 4) {
    clear += png.pixels[i] === 0
    solid += png.pixels[i] === 255
  }
  assert.ok(
    clear > png.width * png.height * 0.16 && solid > png.width * png.height * 0.005,
    'transparent PNG must contain both background and scene',
  )
  return +(clear / (png.width * png.height)).toFixed(4)
}
async function run(width, height) {
  const touch = width < 1050
  const tag = prefix + '-' + width
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  const local = id => out + '/' + tag + '-' + id
  const result = { engine: engine.name(), width, height, touch }
  const bad = []
  page.setDefaultTimeout(12500)
  page.on('pageerror', err => bad.push(err.message))
  page.on('console', m => {
    if (m.type() === 'error') bad.push(m.text().slice(-300))
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(root)) return request.continue()
    bad.push('An external resource was requested.')
    return request.abort()
  })
  if (flag('software'))
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name === 'webgl2' ? null : get.call(this, name, ...args)
      }
    })
  const el = sel => page.locator(sel)
  const click = sel => (touch ? el(sel).tap() : el(sel).click())
  const wait = () =>
    page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  async function shot(id) {
    await wait()
    await page.screenshot({ path: local(id + '.png') })
  }
  async function file(id) {
    await click('#export')
    const [download] = await Promise.all([page.waitForEvent('download'), click('#' + id)])
    return read(await download.path())
  }
  async function sample(id) {
    await wait()
    const bytes = await file('saveFrame')
    write(local(id + '.png'), bytes)
    return decodePNG(bytes)
  }
  const scene = async () => JSON.parse(await file('saveScene'))
  async function select(key, value) {
    await el('#prop-' + key).selectOption(value)
    await wait()
    assert.equal(await el('#prop-' + key).inputValue(), value)
  }
  async function number(key, n) {
    const target = el('#prop-shot-' + key)
    await target.fill(String(n))
    await target.blur()
    assert.equal(+(await target.inputValue()), n)
  }
  async function colour(key, value) {
    const control = el('#prop-tone-' + key)
    await control.fill(value)
    await control.blur()
    await wait()
    assert.equal(await control.inputValue(), value)
  }
  async function layout() {
    const over = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'body,#app,#workspace,#viewport,#properties,#sceneLook,.sceneSwatches,.paletteOptions,.savedCameraActions',
        ),
      ]
        .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 2)
        .map(node => [node.id || node.className, node.clientWidth, node.scrollWidth]),
    )
    assert.deepEqual(over, [])
  }
  async function undo() {
    if (!touch) return click('#undo')
    await click('button[data-pane="tree"]:visible')
    await click('#mUndo')
    await click('button[data-pane="properties"]:visible')
  }
  async function drag(tool, dx, dy) {
    await click('[data-tool=' + tool + ']')
    const b = await el('#canvas canvas').boundingBox()
    const point = i => ({
      x: b.x + b.width * (0.5 + (dx * i) / 10),
      y: b.y + b.height * (0.5 + (dy * i) / 10),
    })
    if (touch && engine === chromium) {
      const session = await page.context().newCDPSession(page)
      try {
        for (let i = 0; i <= 10; i++)
          await session.send('Input.dispatchTouchEvent', {
            type: i === 0 ? 'touchStart' : 'touchMove',
            touchPoints: [{ ...point(i), id: 10 }],
          })
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await session.detach()
      }
    } else {
      const a = point(0),
        b = point(10)
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 10 })
      await page.mouse.up()
    }
    await wait()
  }
  async function measurement() {
    return page.evaluate(async () => {
      const next = () => new Promise(resolve => requestAnimationFrame(resolve))
      const durations = []
      let t = await next()
      for (let i = 0; i < 30; i++) {
        const end = await next()
        durations.push(end - t)
        t = end
      }
      durations.sort((a, b) => a - b)
      return {
        medianFrameIntervalMs: +durations[14].toFixed(2),
        p95FrameIntervalMs: +durations[28].toFixed(2),
      }
    })
  }
  try {
    await page.goto(root + 'studio/index.html#orchard/' + (width === 320 ? 'ru' : 'en'))
    await el('#canvas canvas').waitFor()
    result.renderer = await el('#path').textContent()
    const gl = result.renderer === 'WebGL 2'
    const clean = await scene()
    assert.ok(!('appearance' in clean) && !('shot' in clean))
    await click('#jumpAppearance')
    await select('backdrop', 'city')
    await click('#jumpAppearance')
    await shot('city-ui')
    const city = await sample('city')
    result.cityTiming = await measurement()
    await layout()
    await click('#palette-violet')
    const violet = await sample('violet')
    result.paletteDifference = delta(city, violet)
    assert.ok(result.paletteDifference.fraction > 0.38, 'palette should visibly change the scene')
    await click('#clearPalette')
    await select('backdrop', 'draft')
    const plan = await sample('draft')
    result.planDifference = delta(city, plan)
    assert.ok(result.planDifference.fraction > 0.42)
    await select('backdrop', 'plain')
    await colour('sky', '#713172')
    const plain = await sample('plain')
    assert.deepEqual([...plain.pixels.slice(0, 4)], [113, 49, 114, 255])
    await select('backdrop', 'transparent')
    const isolated = await sample('transparent')
    result.transparent = visible(isolated)
    await shot('transparent-ui')
    await select('backdrop', 'city')
    await click('#clearPalette')
    if (gl) await drag('orbit', 0.21, 0.11)
    await drag('pan', 0.075, -0.04)
    await click('#plus')
    const before = await sample('before-save')
    await click('#saveShot')
    await wait()
    const captured = await scene()
    assert.equal(captured.shot.mode, 'fixed')
    assert.equal(captured.shot.zoom, 1.24)
    assert.ok(Math.abs(captured.shot.x) > 0.01)
    if (gl) assert.ok(Math.abs(captured.shot.yaw - 17.76) > 3)
    const after = await sample('captured')
    result.captureDifference = delta(before, after)
    assert.ok(result.captureDifference.fraction < 0.02, 'save must preserve the camera framing')
    await click('#home')
    const wide = await sample('default')
    assert.ok(delta(wide, after).fraction > 0.05)
    await click('#showShot')
    assert.ok(delta(after, await sample('restored')).fraction < 0.02)
    await click('#clearShot')
    assert.ok(!(await scene()).shot)
    await undo()
    assert.deepEqual((await scene()).shot, captured.shot)
    await select('shot-mode', 'follow')
    assert.equal((await scene()).shot.mode, 'follow')
    await select('shot-mode', 'fixed')
    await number('x', 1.25)
    await number('y', 0.65)
    await number('z', 0)
    await number('yaw', -23)
    await number('pitch', 34)
    await number('zoom', 0.93)
    await shot('camera-ui')
    await layout()
    const saved = await scene()
    assert.deepEqual(saved.shot, {
      mode: 'fixed',
      x: 1.25,
      y: 0.65,
      z: 0,
      yaw: -23,
      pitch: 34,
      zoom: 0.93,
    })
    assert.deepEqual(readScene(saved), saved)
    await el('#app[data-storage=saved]').waitFor()
    await page.reload()
    await el('#canvas canvas').waitFor()
    assert.deepEqual(await scene(), saved)
    assert.ok(await el('#demo').isVisible())
    await click('#demo')
    await el('#finish').waitFor({ timeout: 26000 })
    const recording = JSON.parse(await file('saveReplay'))
    const game = Stage.fromReplay(recording)
    assert.equal(game.state.score, 500)
    assert.equal(game.state.tick, 366)
    game.dispose()
    await shot('finish')
    const project = unzipSync(await file('zip'))
    assert.ok(project['engine/appearance.mjs'])
    assert.deepEqual(JSON.parse(strFromU8(project['scene.json'])), saved)
    await click('#stop')
    await select('mode', '2d')
    await select('backdrop', 'draft')
    await sample('side-draft')
    await select('backdrop', 'transparent')
    result.sideClear = visible(await sample('side-alpha'))
    await select('backdrop', 'city')
    await select('theme', 'midnight')
    await sample('side-city')
    await layout()
    await click('#projects')
    await click('[data-project=empty]')
    await select('backdrop', 'plain')
    await colour('sky', '#31516d')
    await click('#saveShot')
    await number('x', -1)
    await number('yaw', -38)
    await number('pitch', 42)
    await number('zoom', 1.15)
    const localGame = await scene()
    const proof = await sample('fixed')
    const html = (await file('saveGame')).toString()
    assert.deepEqual(JSON.parse(html.match(/id="data">([^<]+)<\/script>/)[1]).scene, localGame)
    const offline = local('offline.html')
    write(offline, html)
    await page.setViewportSize({ width: proof.width, height: proof.height })
    await page.goto(pathToFileURL(offline).href)
    await el('#game canvas').waitFor()
    await wait()
    // Match the editor's bare snapshot at its exact dimensions. A locator
    // screenshot also captures overlaid sibling controls unless hidden.
    const rendered = decodePNG(
      await el('#game canvas').screenshot({
        path: local('offline.png'),
        style: 'header,#tip,#pad{visibility:hidden!important}',
      }),
    )
    result.offlineDifference = delta(proof, rendered)
    assert.ok(
      result.offlineDifference.fraction < 0.08,
      'standalone player must keep the saved shot',
    )
    await page.setViewportSize({ width, height })
    await shot('offline-play')
    if (!touch) {
      await page.keyboard.down('d')
      await el('#finish').waitFor()
      await page.keyboard.up('d')
    } else {
      const b = await el('[data-control=right]').boundingBox()
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2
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
        await page.mouse.move(x, y)
        await page.mouse.down()
        await el('#finish').waitFor()
        await page.mouse.up()
      }
    }
    await shot('offline-finish')
    assert.deepEqual(bad, [])
    result.finish = true
    console.log(tag, JSON.stringify(result))
  } catch (error) {
    await shot('error').catch(() => {})
    const detail = {
      tag,
      error: error.message.slice(0, 900),
      trace: error.stack?.split('\n').slice(-5),
      bad,
      partial: result,
    }
    console.error(detail)
    errors.push(detail)
  } finally {
    write(local('evidence.json'), JSON.stringify(result, null, 2) + '\n')
    await page.close()
  }
}

try {
  assert.ok(sizes.length)
  for (const [w, h] of sizes) await run(w, h)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
