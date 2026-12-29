// Follow only the same steering cue shown to the player. The browser
// drives a real page in wall time. No simulation functions or game memory
// are used to choose the next command.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { createHash } from 'node:crypto'
import { buildPowder } from '../web/powder/build.mjs'
import { archive, restore } from '../web/powder/record.mjs'
import { runtime } from '../web/powder/runtime.mjs'
import { unzipSync } from 'fflate'
import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)
const output = resolve('.tmp/powder-check')
mkdirSync(output, { recursive: true })
const source = read('web/powder/last-light.vey', 'utf8')
const rules = createHash('sha256').update(source).digest('hex')
const compiler = createCompiler(read('compiler/veyrac.wasm'))
const binary = compiler.compile(source, { metadata: true }).bytes
const file = pathToFileURL(output + '/powder/index.html').href
await buildPowder(output)

async function open(browser, width, fragment = '', density = 1) {
  const touch = width < 1000
  const height = { 1440: 900, 320: 568, 390: 844, 568: 320, 768: 1024 }[width]
  const tag =
    browser.browserType().name() +
    '-' +
    width +
    '-' +
    (fragment.replaceAll('/', '-') || 'home') +
    '-' +
    density +
    'x'
  const page = await browser.newPage({
    viewport: { width, height },
    locale: 'fr-FR',
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: density,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 200))
  })
  page.on('pageerror', msg => errors.push(msg.message.slice(0, 200)))
  await page.route('**/*', route => {
    const url = route.request().url()
    if (
      url === file ||
      url.startsWith('file://' + output + '/kit/') ||
      url.startsWith('data:') ||
      url.startsWith('blob:')
    )
      return route.continue()
    errors.push('Unexpected request ' + new URL(url).protocol)
    return route.abort()
  })
  await page.goto(file + (fragment ? '#' + fragment : ''))
  const code = fragment.split('/').at(-1) === 'code'
  await page.locator(code ? '#code-panel:visible' : 'body[data-state=look]').waitFor()
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#hill')
    return (
      canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) &&
      canvas.height === Math.round(canvas.clientHeight * devicePixelRatio)
    )
  })
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.locator('#locale, #stop-locale, #copy, #code-note').count(), 0)
  assert.doesNotMatch(await page.locator('body').innerText(), /\p{Script=Cyrillic}/u)
  await page.evaluate(() => document.fonts.ready)
  const id = name => page.locator('#' + name)
  const click = name => id(name)[touch ? 'tap' : 'click']()
  const state = name => page.locator('body[data-state=' + name + ']').waitFor()
  const screenshot = name => page.screenshot({ path: output + '/' + tag + '-' + name + '.png' })
  const download = async name => {
    const pending = page.waitForEvent('download')
    await click(name)
    const result = await pending
    assert.equal(await result.failure(), null)
    return read(await result.path())
  }
  const clean = async () => {
    assert.deepEqual(errors, [])
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('button,a,dialog,select')]
        .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 3)
        .map(el => el.id),
    )
    assert.deepEqual(clipped, [], tag)
    assert.doesNotMatch(
      await page.locator('body').innerText(),
      /\bundefined\b|\p{Script=Cyrillic}/u,
    )
  }
  return { id, click, state, screenshot, download, clean, page, tag, width, height, touch }
}

async function race(browser, width, route, control) {
  const ui = await open(browser, width)
  const { page, click, id, state, screenshot, download, clean, tag, height } = ui
  const key = control === 'keys'
  const pointer = control === 'mouse'
  const session = !key && !pointer ? await page.context().newCDPSession(page) : null
  try {
    await page.locator('[data-route="' + route + '"]')[ui.touch ? 'tap' : 'click']()
    await screenshot('home-' + route)
    await click('start')
    await state('count')
    const touch = async (type, direction) => {
      const touchPoints =
        type === 'touchEnd'
          ? []
          : [{ x: width * (0.5 + 0.38 * direction), y: height * 0.58, id: 1 }]
      await session.send('Input.dispatchTouchEvent', { type, touchPoints })
    }
    if (key) await page.keyboard.down('w')
    else if (pointer) {
      await page.mouse.move(width * 0.5, height * 0.58)
      await page.mouse.down()
    } else await touch('touchStart', 0)
    await state('riding')
    const began = Date.now()
    let previous = 0,
      commands = 0,
      photo = false,
      seen = false
    const steer = async direction => {
      if (previous === direction) return
      if (key) {
        if (previous) await page.keyboard.up(previous < 0 ? 'a' : 'd')
        if (direction) await page.keyboard.down(direction < 0 ? 'a' : 'd')
      } else if (pointer) await page.mouse.move(width * (0.5 + 0.38 * direction), height * 0.58)
      else await touch('touchMove', direction)
      previous = direction
      commands++
    }
    while (Date.now() - began < 125000) {
      const cue = await id('marker').innerText()
      if (await id('stop').isVisible()) break
      const direction = /^Left/.test(cue) ? -1 : /^Right/.test(cue) ? 1 : 0
      await steer(direction)
      if (!photo && commands >= 3) {
        await screenshot('turn-' + route + '-' + control)
        photo = true
      }
      if (!seen && Date.now() - began > 23500) {
        await screenshot('evening-' + route + '-' + control)
        seen = true
      }
      await page.waitForTimeout(120)
    }
    if (key) {
      await page.keyboard.up('w')
      await steer(0)
    } else if (pointer) await page.mouse.up()
    else await touch('touchEnd', 0)
    await state('finished')
    await screenshot('finish-' + route + '-' + control)
    const tape = await download('save')
    write(output + '/' + tag + '-' + route + '-' + control + '.json', tape)
    const record = restore(binary, tape.toString(), rules)
    const { tick, captured, hits, outcome, arches } = record.state
    console.log(
      JSON.stringify({
        tag,
        route,
        control,
        tick,
        captured,
        hits,
        outcome,
        arches,
        commands,
        wallSeconds: (Date.now() - began) / 1000,
      }),
    )
    assert.equal(record.state.guideEnd, 0)
    assert.equal(record.state.mode, 0)
    assert.equal(record.state.branched, false)
    assert.equal(outcome, 1)
    assert.equal(captured, arches)
    await clean()
  } finally {
    await page.close()
  }
}

async function inspectPanel(browser, width) {
  const ui = await open(browser, width, width === 1440 ? 'en' : 'ru')
  const { page, click, id, state, screenshot, download, clean, tag, touch } = ui
  const show = async (action, value) =>
    page.waitForFunction(
      ([selector, value]) => document.querySelector(selector).textContent.includes(value),
      ['#' + action, value],
    )
  async function choose(contents) {
    const waiting = page.waitForEvent('filechooser')
    await click('open')
    const chooser = await waiting
    await chooser.setFiles({
      name: 'run.json',
      mimeType: 'application/json',
      buffer: Buffer.from(contents),
    })
  }
  const filename = output + '/' + tag
  const host = browser.browserType().name()
  try {
    await screenshot('home')
    await clean()
    await click('help')
    await page.locator('#help-panel:visible').waitFor()
    await screenshot('help')
    await click('close')
    await click('source')
    await clean()
    for (const fn of ['moveBoard', 'pilot', 'takeOver', 'drawLine', 'crossGate']) {
      await id('topic').selectOption(fn)
      const snippet = await id('snippet').textContent()
      assert.ok(snippet.includes('fn ' + fn + '(') && source.includes(snippet))
      assert.ok((await id('lesson').textContent()).length > 45)
    }
    await page.locator('summary').click()
    await clean()
    await screenshot('source')
    assert.equal((await download('rules')).toString(), source)
    if (width === 1440 && host === 'chromium') await verifyProject(await download('project'))
    await click('close')
    await click('scout')
    await page.locator('#survey:visible').waitFor()
    await id('inspect').press('End')
    await show('survey-position', '520 m /')
    await screenshot('survey')
    await click('survey-train')
    await state('riding')
    await clean()
    await show('time-name', 'No sunset')
    await page.waitForTimeout(360)
    if (touch) await click('jump')
    else await page.keyboard.press('Space')
    await page.waitForTimeout(230)
    if (touch) await click('pause')
    else await page.keyboard.press('Escape')
    await state('paused')
    const stopped = await id('cursor').inputValue()
    await page.waitForTimeout(170)
    assert.equal(await id('cursor').inputValue(), stopped)
    await screenshot('paused')
    const practice = JSON.parse(await download('save'))
    assert.equal(practice.mode, 2)
    assert.ok(
      practice.commands.some(word => (word & 16) !== 0),
      'jump survived short frame',
    )
    await id('cursor').press('Home')
    await show('position', '0.0 s')
    await click('resume')
    await state('riding')
    await page.locator('#compare:visible').waitFor()
    await click('compare')
    await show('compare', 'Show blue line')
    await click('compare')
    await show('compare', 'Hide blue line')
    await click('view')
    await page.waitForTimeout(180)
    await screenshot('comparison')
    await click('pause')
    await state('paused')
    const fork = JSON.parse(await download('save'))
    assert.equal(fork.branch, 0)
    await click('menu')
    await state('look')
    await choose('{')
    await show('toast', 'Choose a Last Light recording.')
    await click('recent')
    await state('paused')
    assert.deepEqual(JSON.parse(await download('save')), fork)
    await click('menu')
    await state('look')
    await choose(' '.repeat(65537))
    await show('toast', '64')
    const guest = runtime(binary)
    assert.equal(guest.api.main(1), 10)
    const take = archive(guest, rules)
    await choose(take)
    await state('paused')
    await show('stop-title', 'Picture complete')
    assert.equal((await download('save')).toString(), take)
    await screenshot('finished')
    await clean()
    await click('summary')
    await page.locator('#art-panel:visible').waitFor()
    const photo = await download('print')
    assert.equal(photo.readUInt32BE(16), 1440)
    assert.equal(photo.readUInt32BE(20), 960)
    assert.ok(photo.length > 40000)
    await page.waitForFunction(() => {
      const el = document.getElementById('hill')
      return (
        el.width === Math.round(el.clientWidth * devicePixelRatio) &&
        el.height === Math.round(el.clientHeight * devicePixelRatio)
      )
    })
    write(filename + '-print.png', photo)
    await screenshot('postcard')
    await click('close')
    await click('repair')
    await show('stop-title', 'Review')
    await click('watch')
    await state('replay')
    await page.waitForTimeout(150)
    await click('handover')
    await state('riding')
    await page.waitForTimeout(300)
    await click('pause')
    await state('paused')
    const second = JSON.parse(await download('save'))
    assert.ok(second.branch > 0 && second.branch === second.guide)
    const restored = restore(binary, JSON.stringify(second), rules)
    assert.equal(restored.state.assisted, true)
    await click('stop-help')
    await page.locator('#help-panel:visible').waitFor()
    await click('close')
    await click('stop-source')
    await page.locator('#code-panel:visible').waitFor()
    await click('close')
    await show('stop-title', 'Pause')
    await screenshot('branch')
    await clean()
    if (width === 1440 && host === 'chromium') {
      await page.goto(pathToFileURL(output + '/kit/index.html').href + '#en')
      await state('look')
      await click('demo')
      await state('riding')
      await show('role', 'Pilot riding')
      await page.waitForTimeout(250)
      await click('pause')
      await state('paused')
      const demo = JSON.parse(await download('save'))
      assert.ok(demo.guide > 0 && demo.guide === demo.commands.length)
    }
    console.log(
      tag,
      'scouting, jump, pause, branching, bad files, import, postcard and takeover passed',
    )
  } catch (error) {
    console.log(
      tag,
      await page
        .locator('body')
        .innerText()
        .then(s => s.slice(0, 760)),
    )
    await screenshot('failed')
    throw error
  } finally {
    await page.close()
  }
}

async function verifyProject(contents) {
  const root = output + '/kit'
  mkdirSync(root, { recursive: true })
  const files = unzipSync(contents)
  for (const [name, bytes] of Object.entries(files)) {
    assert.match(name, /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/)
    write(root + '/' + name, bytes)
  }
  assert.ok(files['labels.mjs'])
  assert.ok(!files['i18n.mjs'])
  for (const name of [
    'app.mjs',
    'screen.html',
    'labels.mjs',
    'index.html',
    'README.md',
    'TASK.md',
  ]) {
    // The full license uses "agent" as a legal term. Keep and verify its
    // exact text while inspecting the playable portion independently.
    let text = Buffer.from(files[name]).toString()
    if (name === 'index.html') {
      const notices = Buffer.from(files['NOTICES.txt']).toString()
      assert.ok(text.includes('<script type="text/plain" id="licenses">' + notices + '</script>'))
      text = text.replace(notices, '').replace(/[A-Za-z0-9+/]{256,}={0,2}/g, '')
    }
    const invalid =
      /\p{Script=Cyrillic}|navigator\.(?:language|clipboard)|:lang\(|\b(?:AI|agent|prompt)\b/iu
    assert.equal(text.match(invalid)?.[0], undefined, name)
  }
  const original = read(root + '/last-light.vey', 'utf8')
  assert.equal(original, source)
  const invoke = flags =>
    spawnSync(process.execPath, ['build.mjs', ...flags], {
      cwd: root,
      env: {},
      encoding: 'utf8',
      timeout: 15000,
    })
  write(root + '/last-light.vey', original + '\ntest "new check" { assert main(0)==11 }\n')
  const fail = invoke(['--test'])
  assert.equal(fail.status, 1)
  assert.match(fail.stderr, /new check/)
  write(root + '/last-light.vey', original)
  const pass = invoke(['--test'])
  assert.equal(pass.status, 0, pass.stderr)
  const page = invoke([])
  assert.equal(page.status, 0, page.stderr)
  assert.deepEqual(read(root + '/index.html'), Buffer.from(files['index.html']))
  console.log('Offline ZIP rebuilt byte-for-byte, new failing test detected')
}

// Exercise the shared link, including the two earlier path prefixes.
// The same link opened mid-ride must keep the actual recorded commands.
async function links(browser) {
  for (const [width, fragment, density] of [
    [1440, 'code', 2],
    [390, 'ru/code', 3],
    [320, 'en/code', 2],
    [568, 'code', 2],
  ]) {
    const ui = await open(browser, width, fragment, density)
    const { page, id, click, state, screenshot, clean, download, tag, touch } = ui
    try {
      assert.match(await id('snippet').textContent(), /fn crossGate/)
      assert.match(await id('values').textContent(), /before .*after/)
      await clean()
      await screenshot('gate')
      await click('close')
      await state('paused')
      await click('menu')
      await state('look')
      await screenshot('home')
      await click('train')
      await state('riding')
      if (touch && browser.browserType() === chromium) {
        const client = await page.context().newCDPSession(page)
        const touchPoints = []
        for (const key of ['left', 'brake', 'jump']) {
          const box = await id(key).boundingBox()
          assert.ok(box.width >= 44 && box.height >= 44)
          touchPoints.push({
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
            id: touchPoints.length + 1,
          })
          await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
        }
        await page.locator('#jump.held').waitFor()
        await screenshot('chord')
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await client.detach()
      } else {
        for (const key of ['ArrowLeft', 'ArrowDown', 'Space']) await page.keyboard.down(key)
        await page.locator('#jump.held').waitFor()
        await screenshot('chord')
        for (const key of ['ArrowLeft', 'ArrowDown', 'Space']) await page.keyboard.up(key)
      }
      await page.waitForFunction(() => !document.querySelector('#pads .held'))
      // The DOM can release between two 60 Hz simulation steps on fast
      // displays. Wait for recorded time to advance before opening the link.
      await page.waitForFunction(
        previous => document.getElementById('clock').innerText !== previous,
        await id('clock').innerText(),
      )
      await page.evaluate(() => {
        location.hash = location.hash === '#code' ? '#ru/code' : '#code'
      })
      await page.locator('#code-panel:visible').waitFor()
      await click('close')
      await state('paused')
      const saved = await download('save')
      const run = JSON.parse(saved)
      assert.equal(run.mode, 2)
      assert.ok(run.commands.includes(1 | 8 | 16), tag)
      assert.ok(run.commands.at(-1) === 0)
      restore(binary, saved.toString(), rules)
      await clean()
      console.log(tag, 'first gate, native density, simultaneous inputs and active link passed')
    } finally {
      await page.close()
    }
  }
}

async function cover(browser) {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 630 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(7500)
  try {
    await page.goto(file + '#en/code')
    await page.locator('#code-panel:visible').waitFor()
    assert.match(await page.locator('#snippet').textContent(), /fn crossGate/)
    assert.match(await page.locator('#values').textContent(), /before .*after/)
    await page.screenshot({ path: output + '/why-code.png' })
    await page.locator('#close').click()
    const frame = async (t, path) => {
      await page.locator('#cursor').fill(String(t))
      await page.waitForFunction(
        t => document.querySelector('#position').textContent.includes('· ' + t + ' /'),
        t,
      )
      await page.screenshot({
        path,
        type: 'jpeg',
        quality: 96,
        style: '#stage > :not(canvas){visibility:hidden !important}',
      })
    }
    if (args.includes('--choices')) {
      for (const t of [295, 315, 363, 488, 523, 548, 697, 724, 884, 1012, 1267, 1329])
        await frame(t, output + '/cover-' + t + '.jpg')
    } else await frame(724, 'web/static/assets/powder.jpg')
  } finally {
    await page.close()
  }
}
const kind = args.includes('--webkit') ? webkit : chromium
const browser = await kind.launch({ headless: true })
try {
  if (args.includes('--all-races')) {
    assert.equal(kind, chromium)
    for (const [width, control] of [
      [1440, 'mouse'],
      [320, 'touch'],
      [1440, 'keys'],
      [390, 'touch'],
    ]) {
      for (const route of [0, 1, 2]) await race(browser, width, route, control)
    }
  } else if (args.includes('--links')) await links(browser)
  else if (args.includes('--cover')) await cover(browser)
  else if (args.includes('--race')) {
    const control = args.includes('--touch') ? 'touch' : args.includes('--mouse') ? 'mouse' : 'keys'
    const routes = args.filter(v => /^[012]$/.test(v)).map(Number)
    const widths = args.filter(v => /^[0-9]{3,4}$/.test(v)).map(Number)
    for (const route of routes.length ? routes : [0, 1, 2])
      await race(browser, widths[0] ?? (control === 'touch' ? 390 : 1440), route, control)
  } else {
    const widths = args.filter(v => /^[0-9]{3,4}$/.test(v)).map(Number)
    for (const width of widths.length ? widths : [1440, 320, 390, 568])
      await inspectPanel(browser, width)
  }
} finally {
  await browser.close()
}
