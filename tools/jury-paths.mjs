// Acceptance checks using visible labels, native pointer gestures and actual downloads only.
// All inputs are synthetic. Saved results stay local.
import { pathFor } from './lib/entry-links.mjs'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync as write, readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { catalog } from '../gallery/catalog.mjs'
import { studioPaths } from './jury-studio-paths.mjs'
import { demoPaths } from './jury-demo-paths.mjs'
import { gamePaths } from './jury-game-paths.mjs'
import { workshopPaths, workshopURLs } from './jury-workshop-paths.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) =>
  args.find(s => s.startsWith('--' + name + '='))?.split('=')[1] ?? fallback
const origin = args.includes('--local') ? 'http://127.0.0.1:42179/' : 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const visual = args.includes('--visual')
const phase = args.includes('--after') ? 'after' : 'before'
const out = resolve(
  visual ? '.tmp/visual-review/games/' + phase + '/gallery' : '.tmp/jury-studio/release',
)
mkdirSync(out, { recursive: true })
const heights = { 320: 568, 390: 844, 568: 320, 844: 390, 1440: 900 }
const requested = option('widths', '320,1440').split(',').map(Number)
const list = option('only', '').split(',').filter(Boolean)
const projects = Object.fromEntries(catalog.map(m => [m.id, m.url + 'index.html']))
Object.assign(projects, workshopURLs)
projects.lab = 'lab/index.html'
projects.rpc = 'rpc/index.html'
projects.meet = 'meet/index.html'
projects.network = 'network/index.html'
for (const id of Object.keys(studioPaths)) projects[id] = 'studio/start.html#' + id.slice(7) + '/'
for (const width of requested) assert(heights[width], 'Unknown width ' + width)
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})

async function inspect(id, width, run) {
  const mobile = width < 1000,
    height = heights[width],
    routeMode = (visual ? args.includes('--legacy') : mobile) ? 'legacy' : 'direct'
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
    permissions: [],
    locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
    deviceScaleFactor: 1,
    ...(id.startsWith('studio-') ? { reducedMotion: 'reduce' } : {}),
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7500)
  const tag =
    (args.includes('--preview') ? 'preview-' : 'path-') +
    engine.name() +
    '-' +
    width +
    '-' +
    id +
    (visual ? '-' + routeMode : '')
  const proof = {
    id,
    width,
    height,
    engine: engine.name(),
    touch: mobile,
    errors: [],
    blocked: [],
    gestures: [],
    files: [],
  }
  const save = () => write(out + '/' + tag + '.json', JSON.stringify(proof, null, 2))
  const shot = name => page.screenshot({ path: out + '/' + tag + '-' + name + '.png' })
  page.on('pageerror', error => proof.errors.push(error.message.slice(0, 200)))
  page.on('console', message => {
    if (message.type() === 'error') proof.errors.push(message.text().slice(0, 220))
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(origin)) return request.continue()
    proof.blocked.push(new URL(request.request().url()).hostname)
    return request.abort()
  })
  const loc = sel => page.locator(sel),
    pause = ms => page.waitForTimeout(ms)
  const cdp = mobile && engine === chromium ? await page.context().newCDPSession(page) : null
  async function swipe(x, y, x1, y1) {
    proof.gestures.push(['swipe', x, y, x1, y1])
    if (cdp) {
      const touch = (type, X, Y) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: X, y: Y, id: 1 }],
        })
      await touch('touchStart', x, y)
      for (let i = 1; i <= 12; i++) {
        await touch('touchMove', x + ((x1 - x) * i) / 12, y + ((y1 - y) * i) / 12)
        await pause(15)
      }
      await pause(120)
      await touch('touchEnd', x1, y1)
    } else {
      assert(!mobile, 'Continuous touchscreen input requires Chromium')
      await page.mouse.move(x, y)
      await page.mouse.wheel(x - x1, y - y1)
    }
    await pause(200)
  }
  async function inspect(sel) {
    return loc(sel).evaluate(n => {
      const r = n.getBoundingClientRect(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2,
        top = document.elementFromPoint(x, y)
      const id = e => e?.id || e?.className || e?.tagName
      const scrolling = []
      for (let e = n.parentElement; e; e = e.parentElement) {
        const s = getComputedStyle(e)
        if (e.scrollHeight > e.clientHeight + 1 || s.overflowY === 'auto')
          scrolling.push([
            id(e),
            Math.round(e.scrollTop),
            e.scrollHeight,
            e.clientHeight,
            s.overflowY,
            s.touchAction,
          ])
      }
      return { x, y, hit: n.contains(top), top: id(top), scrolling }
    })
  }
  async function reveal(sel, pane) {
    for (let i = 0; i < 8; i++) {
      const target = await inspect(sel)
      if (target.hit) return
      if (mobile && !cdp) {
        // WebKit can position a control for a native tap. Keep continuous
        // swipes and drag tests on their separate input path.
        proof.gestures.push(['scroll-into-view', sel])
        await loc(sel).scrollIntoViewIfNeeded()
        await pause(120)
        continue
      }
      const { x, y, height: h } = pane ? await loc(pane).boundingBox() : { x: 0, y: 0, height }
      const change = Math.max(-h * 0.68, Math.min(h * 0.68, target.y - y - h * 0.5))
      const [from, to] =
        change > 0 ? [y + h * 0.84, y + h * 0.84 - change] : [y + h * 0.16, y + h * 0.16 - change]
      await swipe(x + 3, from, x + 3, to)
    }
    assert.fail('Gesture could not reveal ' + sel + ' ' + JSON.stringify(await inspect(sel)))
  }
  async function drag(sel) {
    const { x, y, width: w, height: h } = await loc(sel).boundingBox()
    const begin = [x + w * 0.43, y + h * 0.36],
      end = [x + w * 0.61, y + h * 0.68]
    if (mobile) await swipe(...begin, ...end)
    else {
      await page.mouse.move(...begin)
      await page.mouse.down()
      await page.mouse.move(...end, { steps: 10 })
      await page.mouse.up()
    }
    await pause(290)
  }
  async function click(sel) {
    const details = await inspect(sel),
      { x, y, hit } = details
    assert(hit, 'Target out of reach ' + sel + ' ' + JSON.stringify(details))
    assert(await loc(sel).isEnabled(), 'Disabled ' + sel)
    proof.gestures.push(['click', sel, Math.round(x), Math.round(y)])
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    await pause(70)
  }
  async function record(file) {
    const data = read(await file.path())
    const name = file.suggestedFilename().replace(/[^a-zA-Z0-9._-]/g, '-')
    proof.files.push([name, data.length])
    if (!visual) write(out + '/' + tag + '-' + proof.files.length + '-' + name, data)
    return data
  }
  const extraFiles = []
  if (Object.hasOwn(gamePaths, id))
    page.on('download', file => {
      extraFiles.push(
        record(file).then(
          () => {},
          error => proof.errors.push(error.message),
        ),
      )
    })
  async function download(sel) {
    const [file] = await Promise.all([page.waitForEvent('download'), click(sel)])
    return record(file)
  }
  async function upload(sel, name, mimeType, buffer) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click(sel)])
    await chooser.setFiles({ name, mimeType, buffer })
    await pause(450)
  }
  try {
    const url = projects[id]
    const response = await page.goto(origin + pathFor(url, routeMode))
    assert.equal(response.status(), 200)
    if (url.startsWith('d/')) await loc('body[data-ready=true]').waitFor({ timeout: 14000 })
    await page.evaluate(() => document.fonts.ready)
    await pause(340)
    if (visual && Object.hasOwn(gamePaths, id)) {
      if (id === 'play') await loc('#loading').waitFor({ state: 'hidden', timeout: 18000 })
      await shot('opening')
      const menus = {
        play: ['#settings', '#closeSettings'],
        cards: ['#lawsInfo', '#leaveBook'],
        chess: ['#gameMenu', '#closeOptions'],
      }
      const [show, close] = menus[id] ?? ['#study', '#dismiss']
      if (await loc(show).isVisible()) {
        await click(show)
        await loc(close).waitFor()
        await pause(200)
        await shot('menu')
        await click(close)
        await pause(150)
      }
    }
    await run({
      page,
      cdp,
      id,
      width,
      height,
      routeMode,
      mobile,
      proof,
      shot,
      inspect,
      swipe,
      click,
      download,
      upload,
      loc,
      pause,
      reveal,
      drag,
    })
    await shot('final')
  } catch (error) {
    proof.errors.push(error.stack.slice(0, 1100))
    await shot('error').catch(() => {})
  } finally {
    await Promise.all(extraFiles)
    save()
    await context.close()
  }
  if (proof.errors.length) process.exitCode = 1
  console.log(tag, proof.gestures.length, 'actions', proof.files.length, 'files', proof.errors)
}
const paths = {
  ...demoPaths,
  ...studioPaths,
  async lab({
    page,
    width,
    height,
    proof,
    shot,
    inspect,
    swipe,
    click,
    download,
    loc,
    pause,
    reveal,
  }) {
    const run = async action => {
      await reveal('#' + action)
      await click('#' + action)
      await loc('#execute:enabled').waitFor()
      return loc('#status').textContent()
    }
    const fill = async (sel, text) => {
      await reveal(sel)
      await click(sel)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText(text)
      assert.equal(await loc(sel).inputValue(), text)
    }
    const code = 'pub fn main(n: int = 7) -> int = n * 6\n\ntest "crate" { assert main(7) == 42 }\n'
    proof.initial = await run('execute')
    await fill('#editor', code.replace('n * 6', 'missing'))
    proof.error = await run('check')
    assert.match(proof.error, /Stopped|unknown|error/i)
    await shot('failure')
    await fill('#editor', code)
    proof.check = await run('check')
    proof.test = await run('test')
    assert.match(proof.test, /passed/)
    await fill('#args', '11')
    proof.run = await run('execute')
    assert.match(proof.run, /66/)
    await reveal('#source')
    const source = await download('#source')
    assert.equal(source.toString('utf8'), code)
    await reveal('#binary')
    const binary = await download('#binary')
    assert(WebAssembly.validate(binary))
    const { instance } = await WebAssembly.instantiate(binary, {})
    proof.compiled = instance.exports.main(11)
    assert.equal(proof.compiled, 66)
    await reveal('#status')
    // Round-trip a local proposal. The assistant pane never sends the text.
    await reveal('#pair')
    await click('#pair')
    await loc('#copy-prompt:enabled').waitFor()
    const task = await loc('#task-text').inputValue()
    assert(task.includes('crate') && task.includes('n * 6'))
    const check = async expression => {
      await reveal('#proposal', '#assistant')
      await click('#proposal')
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText('pub fn main(n: int = 7) -> int = ' + expression + '\n')
      await reveal('#verify', '#assistant')
      await click('#verify')
      await loc('#verify:enabled').waitFor()
      return loc('#pair-status').textContent()
    }
    proof.rejected = await check('n * 5')
    assert.match(proof.rejected, /Original kept/)
    assert(await loc('#use-answer').isDisabled())
    assert.equal(await loc('#editor').inputValue(), code)
    await shot('rejected')
    proof.accepted = await check('6 * n')
    assert.match(proof.accepted, /passed/)
    await reveal('#use-answer', '#assistant')
    await click('#use-answer')
    const revised = await loc('#editor').inputValue()
    assert.match(revised, /6 \* n/)
    assert.match(revised, /test "crate"/)
    assert.match(await run('test'), /passed/)
    await reveal('#undo-proposal')
    await click('#undo-proposal')
    assert.equal(await loc('#editor').inputValue(), code)
    proof.undo = true
  },
  async loop({ proof, shot, click, download, loc, reveal }) {
    assert.match(await loc('#delivered').textContent(), /22 \/ 45/)
    await reveal('#preview', '#extra')
    await click('#preview')
    await shot('plan')
    await reveal('#apply', '#extra')
    await click('#apply')
    assert.match(await loc('#delivered').textContent(), /45 \/ 45/)
    await reveal('#export', '#extra')
    const trace = String(await download('#export'))
    assert.match(trace, /\$timescale 10 ns \$end/)
    assert.equal((trace.match(/\$var wire/g) ?? []).length, 6)
    assert.ok(!trace.split('\n').includes('1d'))
    await reveal('#save', '#extra')
    const saved = JSON.parse(await download('#save'))
    assert.deepEqual(saved.starts, [1, 7, 16, 27, 31, 44, 51, 57])
    proof.totalShift = saved.starts.reduce(
      (n, t, i) => n + Math.abs(t - [2, 6, 16, 28, 31, 44, 51, 57][i]),
      0,
    )
    assert.equal(proof.totalShift, 3)
    await reveal('#undo', '#extra')
    await click('#undo')
    await loc('#pattern').selectOption('3')
    assert.ok(await loc('#apply').isDisabled())
    await reveal('#tickets button:nth-child(2)', '#extra')
    await click('#tickets button:nth-child(2)')
    await reveal('#pin', '#extra')
    await click('#pin')
    await reveal('#apply', '#extra')
    await click('#apply')
    assert.match(await loc('#delivered').textContent(), /63 \/ 63/)
  },
  async parallax({
    page,
    mobile,
    width,
    height,
    proof,
    shot,
    inspect,
    swipe,
    click,
    download,
    upload,
    loc,
    pause,
    reveal,
    drag,
  }) {
    proof.initial = await inspect('#dp-open')
    if (!proof.initial.hit && mobile) {
      await swipe(width * 0.48, height * 0.59, width * 0.48, height * 0.81)
      proof.afterDown = await inspect('#dp-open')
      await swipe(width * 0.48, height * 0.81, width * 0.48, height * 0.43)
      proof.afterUp = await inspect('#dp-open')
      await shot('swipe')
    }
    assert(proof.initial.hit, 'Photo button inaccessible')
    const sceneInitial = await loc('#dp-x').inputValue()
    const currentScroll = () => loc('#dp-shell').evaluate(el => el.scrollTop)
    const scrollBefore = await currentScroll()
    await drag('#dp-frame')
    assert.notEqual(await loc('#dp-x').inputValue(), sceneInitial)
    assert.equal(await currentScroll(), scrollBefore)
    proof.rotated = true
    const before = await download('#dp-png')
    assert.equal(before.readUInt32BE(0), 0x89504e47)
    await upload('#dp-open', 'scene.png', 'image/png', before)
    assert.equal(await loc('#dp-source').inputValue(), 'local')
    const original = await download('#dp-depth')
    const pane = '#dp-panel'
    await reveal('#dp-paint', pane)
    await click('#dp-paint')
    await reveal('#dp-frame', '#dp-shell')
    await drag('#dp-frame')
    const painted = await download('#dp-depth')
    assert(!original.equals(painted), 'Brush had no effect')
    await reveal('#dp-camera', pane)
    await click('#dp-camera')
    const mesh = await download('#dp-ply')
    proof.geometry = mesh.subarray(0, 440).toString('ascii').split('end_header')[0]
    const vertices = Number(proof.geometry.match(/element vertex (\d+)/)[1])
    const faces = Number(proof.geometry.match(/element face (\d+)/)[1])
    let cursor = mesh.indexOf('end_header\n') + 'end_header\n'.length
    assert(vertices > 0 && faces > 0)
    assert.equal(cursor + vertices * 16 + faces * 13, mesh.length)
    for (let i = 0; i < vertices; i++, cursor += 16) {
      for (const field of [0, 4, 8]) assert(Number.isFinite(mesh.readFloatLE(cursor + field)))
      assert(mesh.readFloatLE(cursor + 8) > 0)
    }
    for (let i = 0; i < faces; i++, cursor += 13) {
      assert.equal(mesh[cursor], 3)
      const corners = [1, 5, 9].map(offset => mesh.readUInt32LE(cursor + offset))
      assert(corners.every(v => v < vertices))
      assert.equal(new Set(corners).size, 3)
    }
    proof.vertices = vertices
    proof.faces = faces
    await upload('#dp-import', 'map.png', 'image/png', original)
    assert.equal(await loc('#dp-method').inputValue(), '5')
    const reopened = await download('#dp-depth')
    proof.identicalDepth = original.equals(reopened)
    assert(proof.identicalDepth, 'Reopened depth pixels changed')
    await reveal('#dp-play', pane)
    await shot('controls')
    await click('#dp-play')
    await pause(300)
    await click('#dp-play')
    await reveal('#dp-open', pane)
    assert((await inspect('#dp-method')).hit)
    await pause(100)
  },
  async verse({
    page,
    mobile,
    width,
    height,
    proof,
    shot,
    inspect,
    swipe,
    click,
    download,
    upload,
    loc,
    pause,
    reveal,
  }) {
    proof.initial = await inspect('#vs-about')
    await click('#vs-train')
    await page.waitForFunction(
      () => document.querySelector('#vs-step').textContent.replace(/\D/g, '') === '2500',
      null,
      { timeout: 35000 },
    )
    const output = await loc('.vs-output').textContent()
    assert.equal((await download('#vs-export')).toString('utf8'), output)
    const model = await download('#vs-save')
    const saved = JSON.parse(model)
    assert.equal(saved.step, 2500)
    assert.equal(saved.weights.length, 11136)
    assert(!Object.hasOwn(saved, 'corpus') && !Object.hasOwn(saved, 'text'))
    proof.heldOut = await loc('#vs-validation').textContent()
    await click('#vs-one')
    await upload('#vs-open', 'trained.json', 'application/json', model)
    assert.equal(await loc('.vs-output').textContent(), output)
    const restored = JSON.parse(await download('#vs-save'))
    assert.deepEqual(restored.weights, saved.weights)
    assert.equal(restored.step, 2500)
    proof.equalWeights = true
    if (!proof.initial.hit && mobile) {
      await reveal('#vs-about', '#extra')
      proof.afterUp = await inspect('#vs-about')
      await shot('swipe')
    }
    await click('#vs-about')
    await loc('#vs-guide[open]').waitFor()
    await pause(100)
  },
}
try {
  const choices =
    list.length || args.includes('--all')
      ? { ...paths, ...gamePaths, ...workshopPaths }
      : args.includes('--games')
        ? gamePaths
        : args.includes('--workshop')
          ? workshopPaths
          : paths
  for (const id of list) assert(Object.hasOwn(choices, id), 'Unknown journey ' + id)
  for (const [id, run] of Object.entries(choices)) {
    if (list.length && !list.includes(id)) continue
    for (const width of requested) await inspect(id, width, run)
  }
} finally {
  await browser.close()
}
