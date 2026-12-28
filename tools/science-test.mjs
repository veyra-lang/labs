import assert from 'node:assert/strict'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const has = name => process.argv.includes('--' + name)
const engine = has('webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin' && !has('cpu')
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const mobileOnly = has('mobile'),
  deskOnly = has('desktop')
const names = process.argv.slice(2).filter(n => !n.startsWith('--'))
const problems = []

async function run(id, mobile, fn) {
  const ctx = await browser.newContext({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1120, height: 710 },
    permissions: [],
  })
  const page = await ctx.newPage()
  const tag = id + (mobile ? '-mobile' : '')
  page.setDefaultTimeout(25000)
  page.on('pageerror', error => problems.push([tag, error.message]))
  page.on('console', message => {
    if (message.type() === 'error') problems.push([tag, message.text().slice(0, 130)])
  })
  await page.addInitScript({ content: read('node_modules/axe-core/axe.min.js', 'utf8') })
  const click = name => page.locator('#' + name).click()
  const state = () => page.evaluate(() => window.sample.scene.state())
  const value = name => page.evaluate(key => window.sample.app.e[key].value, name)
  const slider = (name, n) =>
    page.locator('#' + name).evaluate((el, n) => {
      el.value = String(n)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
  const shot = async label => {
    await page.mouse.move(0, 0)
    await page.waitForTimeout(100)
    await page.screenshot({ path: '.tmp/science-' + tag + '-' + label + '.png' })
    if (has('cover') && !mobile && ['cover', 'pair'].includes(label))
      await page.screenshot({
        path: '.tmp/science-' + id + (label === 'pair' ? '-pair' : '') + '.jpg',
        quality: 94,
      })
  }
  async function audit() {
    const items = await page.evaluate(async () => {
      const result = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return result.violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)])
    })
    if (items.length) problems.push([tag, items])
  }
  async function save(button, extension) {
    const [download] = await Promise.all([page.waitForEvent('download'), click(button)])
    assert.ok(download.suggestedFilename().endsWith(extension))
    const bytes = read(await download.path())
    assert.ok(bytes.length > 100)
    return bytes
  }
  async function png(button, expected) {
    const file = await save(button, '.png')
    assert.deepEqual([...file.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    const result = await page.evaluate(
      async ({ data, expected }) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + data
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const g = canvas.getContext('2d', { willReadFrequently: true })
        g.drawImage(img, 0, 0)
        const pixels = g.getImageData(0, 0, img.width, img.height).data
        const compare = expected ? window.sample.app.a[expected] : null
        let min = 255,
          max = 0,
          mismatch = 0,
          opaque = 0
        for (let i = 0; i < pixels.length; i += 4) {
          min = Math.min(min, pixels[i])
          max = Math.max(max, pixels[i])
          if (pixels[i + 3] === 255) opaque++
          if (compare) for (let k = 0; k < 4; k++) if (pixels[i + k] !== compare[i + k]) mismatch++
        }
        return { width: img.width, height: img.height, min, max, mismatch, opaque }
      },
      { data: file.toString('base64'), expected },
    )
    assert.ok(result.max - result.min > 50 && result.opaque > 10000)
    assert.equal(result.mismatch, 0)
    return result
  }
  async function drag(from, to) {
    if (mobile && engine === chromium) {
      const cdp = await ctx.newCDPSession(page)
      const send = (type, points) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
      await send('touchStart', [from])
      for (let i = 1; i <= 8; i++)
        await send('touchMove', [
          { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 },
        ])
      await send('touchEnd', [])
      await cdp.detach()
    } else {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 10 })
      await page.mouse.up()
    }
  }
  async function tap(p) {
    if (mobile) return page.touchscreen.tap(p.x, p.y)
    await page.mouse.click(p.x, p.y)
  }
  async function point(x, y) {
    return page.evaluate(
      ([x, y]) => {
        const { app } = window.sample,
          r = app.c.getBoundingClientRect()
        return { x: r.x + (x / app.w) * r.width, y: r.y + (y / app.h) * r.height }
      },
      [x, y],
    )
  }
  try {
    await page.goto(
      pathToFileURL(resolve('docs/d/' + id + '/index.html')).href +
        '?test=1&' +
        (id === 'orbit' ? 'capture=1&' : '') +
        'lang=' +
        (mobile ? 'ru' : 'en'),
    )
    await page.waitForFunction(() => window.sample)
    await page.evaluate(() => document.fonts.ready)
    await fn({
      page,
      click,
      state,
      value,
      slider,
      shot,
      audit,
      png,
      save,
      drag,
      tap,
      point,
      mobile,
    })
    const leaks = await page.evaluate(() =>
      ['header', '#tools'].filter(name => {
        const el = document.querySelector(name)
        return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
      }),
    )
    if (leaks.length) problems.push([tag, 'overflow', leaks])
    console.log(tag, engine.name(), 'passed')
  } catch (error) {
    await shot('failure')
    console.log(JSON.stringify(problems))
    throw error
  } finally {
    await ctx.close()
  }
}

async function wind({
  page,
  click,
  state,
  value,
  slider,
  shot,
  audit,
  png,
  save,
  drag,
  tap,
  point,
  mobile,
}) {
  await shot('cover')
  const s = await state()
  const cell = (x, y) =>
    point(
      s.box.x + (s.box.phone ? y : x) * s.box.z,
      s.box.y + (s.box.phone ? 432 - x : y) * s.box.z,
    )
  assert.deepEqual(s.costs, [0, 401])
  assert.ok(Math.abs((1 / (await value('relax')) - 0.5) / 3 - 0.028) < 1e-6)
  await audit()
  await click('compare')
  await page.waitForFunction(() => !!window.sample.scene.state().pair)
  const pair = (await state()).pair
  assert.ok(pair[1].mean < pair[0].mean)
  assert.equal(pair[0].repairs + pair[1].repairs, 0)
  assert.equal(
    await page.locator('.comparison:visible').textContent(),
    mobile ? 'B к A · средняя -37.2% · пик +11.2%' : 'B vs A · mean -37.2% · peak +11.2%',
  )
  await shot('pair')
  await audit()
  const csv = (await save('wind-csv', '.csv')).toString('utf8').trim().split('\n')
  assert.equal(csv.length, 25)
  for (const [i, row] of csv.slice(1).entries()) {
    const data = row.split(',')
    assert.equal(data[0], i < 12 ? 'A' : 'B')
    assert.equal(+data[1], i < 12 ? 0 : 401)
    assert.equal(+data[9], 750 + 30 * (i % 12))
    assert.ok(+data[10] <= +data[11])
    assert.equal(+data[12], 0)
  }
  await png('save')
  await click('compare')
  await click('tool2')
  await drag(await cell(253, 70), await cell(294, 117))
  const region = (await state()).zone
  assert.ok(Math.abs(region[0] - 253) < 2 && Math.abs(region[2] - 41) < 2)
  await click('tool0')
  await tap(await cell(265, 85))
  assert.equal((await state()).costs[0], 0)
  await drag(await cell(224, 51), await cell(224, 139))
  assert.equal((await state()).costs[0], 640)
  await click('tool1')
  await tap(await cell(224, 65))
  assert.ok((await state()).costs[0] < 640)
  await click('copy-plan')
  const copied = (await state()).costs
  assert.equal(copied[0], copied[1])
  await slider('viscosity', 0.038)
  assert.ok(Math.abs((1 / (await value('relax')) - 0.5) / 3 - 0.038) < 1e-6)
  await click('cells')
  await shot('edit')
  await click('compare')
  await click('compare')
  assert.equal((await state()).busy, false)
  assert.equal((await state()).pair, undefined)
  await click('wind-help')
  await audit()
  await click('wind-close')
  await click('body1')
  await slider('speed', 0.089)
  assert.equal(await value('repairs'), 0)
  console.log('wind recovery', mobile, pair)
}

async function orbit({
  page,
  click,
  state,
  value,
  slider,
  shot,
  audit,
  png,
  save,
  drag,
  tap,
  point,
  mobile,
}) {
  const tick = (n, dt = 0.035) =>
    page.evaluate(
      ([n, dt]) => {
        const { app, scene } = window.sample
        for (let i = 0; i < n; i++) scene.update(dt)
        scene.draw()
      },
      [n, dt],
    )
  const content = () => page.evaluate(() => window.sample.app.c.toDataURL('image/png'))
  const checkImages = (a, b) => {
    assert.ok(a === b, 'rewind must restore the exact rendered frame')
  }
  const restored = async (s, image) => {
    const after = await state()
    for (const k of ['gravity', 'time', 'ids', 'start', 'mean', 'companion', 'records'])
      assert.deepEqual(after[k], s[k])
    assert.equal(+(await page.locator('#force').inputValue()), s.gravity)
    assert.equal(await page.locator('#force + output').textContent(), s.gravity.toFixed(2))
    assert.equal(await page.locator('#epoch').textContent(), 't = ' + s.time.toFixed(2))
    assert.equal(await page.locator('#distance').textContent(), s.mean.toFixed(2))
    checkImages(await content(), image)
  }
  await tick(82)
  const base = await state()
  assert.equal(base.selected, 8)
  assert.ok(base.mean > 20)
  assert.ok(
    !(await page
      .locator('.scope')
      .textContent()
      .then(s => s.includes('↗'))),
  )
  await shot('cover')
  await audit()
  const original = await content()
  await click('pause')
  await slider('force', 1.75)
  assert.equal(await value('gravity'), 1.75)
  await click('rewind')
  assert.equal((await state()).paused, true)
  await restored(base, original)
  await click('core')
  const reduced = await state()
  assert.equal(reduced.companion, 0)
  assert.equal(reduced.mean, 0)
  assert.equal(reduced.start, reduced.time)
  assert.notEqual((await content()) === original, true)
  await click('resume')
  await tick(11)
  const run = await state()
  assert.ok(run.mean > 0)
  assert.ok(run.time > reduced.time)
  const csv = (await save('orbit-csv', '.csv')).toString('utf8').trim().split('\n')
  const samples = csv.slice(1).map(row => row.split(',').map(Number))
  assert.equal(samples.length, 12 * run.selected)
  const gaps = []
  for (const [index, row] of samples.entries()) {
    assert.equal(row.length, 14)
    assert.equal(row[0], Math.floor(index / 8))
    assert.equal(row[2], base.ids[index % 8])
    assert.ok(
      Math.abs(row[9] - Math.hypot(row[3] - row[6], row[4] - row[7], row[5] - row[8])) < 1e-8,
    )
    if (index < 8) assert.equal(row[9], 0)
    if (index >= samples.length - 8) {
      assert.equal(row[1], run.time)
      gaps.push(row[9])
    }
    assert.equal(row[10], base.gravity)
    assert.equal(row[12], 1)
    assert.equal(row[13], base.time)
  }
  assert.ok(Math.abs(gaps.reduce((a, b) => a + b) / 8 - run.mean) < 1e-4)
  const image = await png('save')
  assert.deepEqual(
    [image.width, image.height],
    await page.evaluate(() => [window.sample.app.c.width, window.sample.app.c.height]),
  )
  await click('rewind')
  await restored(base, original)
  await click('cohort')
  assert.equal((await state()).picking, true)
  await tap(await point(...base.target))
  const selected = await state()
  assert.equal(selected.picking, false)
  assert.equal(selected.selected, 8)
  assert.notDeepEqual(selected.ids, base.ids)
  assert.equal(selected.mean, 0)
  await click('rewind')
  await restored(base, original)
  await click('near')
  const from = await point(...base.target)
  await drag(from, { x: from.x - 40, y: from.y + 30 })
  const moved = await state()
  assert.ok(moved.angle !== base.angle && moved.zoom < base.zoom)
  await click('far')
  await shot('inspect')
  await audit()
  await slider('separation', 105)
  assert.equal((await state()).time, 0)
  assert.equal(await value('reach'), 105)
  await click('resume')
  await tick(5)
  await page.locator('#backend').selectOption('webgpu')
  await page.waitForFunction(() => !window.sample.scene.state().busy)
  const engine = (await state()).engine
  await tick(1)
  await page.waitForFunction(() => !window.sample.scene.state().busy)
  assert.ok((await state()).mean > 0)
  await page.locator('#backend').selectOption('wasm')
  await page.waitForFunction(() => !window.sample.scene.state().busy)
  await click('restart')
  assert.equal((await state()).companion, 1)
  console.log('orbit', engine, base.mean, 'gap, PNG', image.width, image.height)
}

async function stack({
  page,
  click,
  state,
  value,
  slider,
  shot,
  audit,
  png,
  drag,
  tap,
  point,
  mobile,
}) {
  const alignments = s => {
    assert.deepEqual(s.dx, [0, -1, 4, -4, 1, 6, -2, 3])
    assert.deepEqual(s.dy, [0, 2, -2, 5, 1, -3, 4, 0])
  }
  const done = () => page.waitForFunction(() => !window.sample.scene.state().pending)
  const frame = async index => {
    const { bounds: b } = await state(),
      [x, y] = b.coords[index]
    await tap(await point(x + b.tw / 2, y + b.th / 2))
    assert.equal((await state()).focus, index)
  }
  const start = await state()
  alignments(start)
  assert.equal(start.focus, 4)
  assert.ok(start.raw > start.rms * 2 && start.rms < 5.4)
  assert.ok(start.marked > 2000 && start.cleaned > 12000)
  await shot('cover')
  await audit()
  await click('freeze')
  const average = await state()
  assert.ok(average.subject > 4 * start.subject)
  assert.ok(average.rms > start.rms)
  await shot('average')
  await click('freeze')
  await click('show-mask')
  await shot('mask')
  const output = await png('save', 'composite')
  const mask = await png('mask-png', 'matte')
  assert.equal(output.width, 720)
  assert.equal(output.height, 405)
  assert.equal(mask.min, 0)
  assert.equal(mask.max, 255)
  await frame(7)
  const local = (
    await page.evaluate(() => {
      const { app } = window.sample,
        c = document.createElement('canvas')
      c.width = 720
      c.height = 405
      const g = c.getContext('2d')
      return [0, 1, 2].map(i => {
        const a = app.a.shots,
          n = 720 * 405 * 4
        g.putImageData(
          new ImageData(new Uint8ClampedArray(a.buffer, a.byteOffset + n * i, n), 720, 405),
          0,
          0,
        )
        return c.toDataURL('image/png').split(',')[1]
      })
    })
  ).map((data, index) => ({
    name: 'sample-' + index + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  }))
  const b = start.bounds
  await drag(
    await point(b.x + b.sw * start.split, b.y + b.sh / 2),
    await point(b.x + b.sw * 0.24, b.y + b.sh / 2),
  )
  const divided = await state()
  assert.ok(Math.abs(divided.split - 0.24) < 0.02)
  await tap(await point(b.x + b.sw * 0.72, b.y + b.sh * 0.68))
  const crop = (await state()).probe
  assert.ok(Math.abs(crop.x - 720 * 0.72) < 3 && Math.abs(crop.y - 405 * 0.68) < 3)
  await slider('frames', 3)
  await slider('cutoff', 57)
  await click('align')
  await click('freeze')
  const setup = await state()
  assert.equal(setup.align, false)
  assert.equal(setup.freeze, false)
  await slider('grain', 31)
  await slider('grain', 44)
  await done()
  const changed = await state()
  alignments(changed)
  assert.equal(await value('noise'), 44)
  assert.equal(changed.focus, 7)
  assert.equal(changed.n, 3)
  for (const key of ['n', 'focus', 'align', 'freeze', 'threshold', 'showMask', 'probe', 'split'])
    assert.deepEqual(changed[key], setup[key])
  await slider('frames', 1)
  assert.equal((await state()).rms, (await state()).raw)
  assert.equal((await state()).marked, 0)
  await slider('grain', 5)
  await done()
  alignments(await state())
  await click('stack-help')
  await audit()
  await click('stack-close')
  await page.locator('input[type=file]').setInputFiles(local)
  await page.waitForFunction(() => !window.sample.scene.state().simulated)
  const custom = await state()
  assert.equal(custom.n, 3)
  assert.equal(custom.rms, -1)
  assert.equal(custom.raw, -1)
  assert.equal(await page.locator('#grain').isDisabled(), true)
  assert.equal(await page.locator('#grain').isVisible(), false)
  assert.deepEqual(custom.dx, [0, -1, 4])
  assert.deepEqual(custom.dy, [0, 2, -2])
  await frame(2)
  await png('save', 'composite')
  await png('mask-png', 'matte')
  await shot('local')
  await click('restart')
  assert.equal((await state()).focus, 4)
  assert.equal((await state()).rms, start.rms)
  await page.keyboard.press('2')
  assert.equal((await state()).focus, 1)
  await audit()
  console.log(
    'stack',
    start.rms,
    'from',
    start.raw,
    'subject',
    start.subject,
    'average',
    average.subject,
  )
}

const suite = { wind, orbit, stack }
try {
  for (const [id, fn] of Object.entries(suite)) {
    if (names.length && !names.includes(id)) continue
    if (!mobileOnly) await run(id, false, fn)
    if (!deskOnly) await run(id, true, fn)
  }
  assert.deepEqual(problems, [])
} finally {
  await browser.close()
}
