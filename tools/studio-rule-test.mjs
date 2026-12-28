// Check externally observable evidence (downloads and diagnostics) in both
// editors, including local HTML without a Studio server.
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const local = process.argv.find(arg => arg.startsWith('--files='))
const root = local
  ? pathToFileURL(resolve(local.slice(8))).href + '/'
  : process.argv.find(arg => arg.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/studio-rules'
mkdirSync(out, { recursive: true })

async function check(browser, stage, width) {
  const mobile = width === 320
  const tag = [
    browser.browserType().name(),
    local ? 'file' : 'http',
    width,
    stage ? 'scene' : 'board',
  ].join('-')
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 568 : 900 },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
  })
  const errors = []
  context.setDefaultTimeout(7500)
  const p = await context.newPage()
  p.on('pageerror', err => errors.push(err.message))
  const el = s => p.locator(s)
  const hit = s => (mobile ? el(s).tap() : el(s).click())
  const shoot = name => p.screenshot({ path: out + '/' + tag + '-' + name + '.png' })
  const edit = async () => {
    if (!(await el('#editor').isVisible())) await hit('button[data-pane=script]:visible')
    return el('#editor').inputValue()
  }
  const exportProject = async draft => {
    await hit(stage ? '#export' : '#publish')
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      hit(draft ? '#saveWork' : stage ? '#saveScene' : '#editable'),
    ])
    return JSON.parse(read(await download.path(), 'utf8'))
  }
  const source = stage ? 'script' : 'source'
  const applyCheck = async (good, regex) => {
    await hit('#validate')
    await el('#validate:enabled').waitFor()
    const detail = await el('#diagnostic').textContent()
    assert.equal(await el('#diagnostic.good').count(), good ? 1 : 0, detail)
    if (regex) assert.match(detail, regex)
  }
  const write = text => el('#editor').fill(text)
  const guard = () => el('#ruleGuard[open]').waitFor()
  try {
    await p.goto(
      root +
        'studio/' +
        (stage ? 'index.html#orchard' : 'play.html#sparks') +
        '/' +
        (mobile ? 'ru' : 'en'),
    )
    await el(stage ? '#canvas canvas' : '#workspace[data-ready=true]').waitFor()
    await p.evaluate(() => document.fonts.ready)
    let original = await edit()
    if (stage) {
      // The orchard has no hand-written regression. Author one, then
      // verify that deleting the test does not erase the old expectation.
      await applyCheck(true, /No source tests|нет тестов/)
      original +=
        '\ntest "first light" {\n    start()\n    hold(2, 45)\n    assert score == 100\n}\n'
      await write(original)
      await applyCheck(true, /Passed checks|Пройдено проверок/)
      await hit('#apply')
      await el('#apply:disabled').waitFor()
    }
    const before = await exportProject(false)
    assert.equal(before[source], original)
    const missing = original.slice(0, original.lastIndexOf('test "'))
    assert.ok(missing.length > 0 && missing.length < original.length - 5)
    await write(missing)
    await applyCheck(false, /Original tests missing|не сохранены исходные тесты/)
    await hit('#apply')
    await guard()
    await p.keyboard.press('Escape')
    await el('#ruleGuard').waitFor({ state: 'hidden' })
    assert.deepEqual(await exportProject(false), before)

    const wrong = stage
      ? original.replace('score += 100', 'score += 250')
      : original.replace('lit += 1', 'lit += 2')
    assert.notEqual(wrong, original)
    await write(wrong)
    await applyCheck(false, /Failed original tests|Исходные тесты не пройдены/)
    await shoot('failed')
    for (const key of ['Control', 'Meta']) {
      await el('#editor').focus()
      await p.keyboard.down(key)
      await p.keyboard.down('Enter')
      await guard()
      assert.equal(await p.evaluate(() => document.activeElement.id), 'keepDraft')
      await p.keyboard.down('Enter')
      await p.keyboard.up('Enter')
      await p.keyboard.up(key)
      await guard()
      await hit('#keepDraft')
      assert.equal(await edit(), wrong)
    }
    const backup = await exportProject(true)
    assert.deepEqual(backup, { format: 'veyra.workspace.1', data: before, draft: wrong })
    await hit('#apply')
    await guard()
    await shoot('guard')
    await hit('#forceApply')
    await el('#ruleGuard').waitFor({ state: 'hidden' })
    assert.match(
      await el('#message').textContent(),
      /without a passing check|без успешной проверки/,
    )
    assert.equal((await exportProject(false))[source], wrong)
    if (mobile) await hit('[data-pane=' + (stage ? 'tree' : 'scene') + ']:visible')
    await hit(mobile ? (stage ? '#mUndo' : '#backEdit') : '#undo')
    assert.equal(await edit(), original)
    assert.deepEqual(await exportProject(false), before)

    // The result for a previous edit cannot mark a new draft as safe.
    await write(wrong)
    await hit('#validate')
    const corrected = original + '\n// corrected'
    await write(corrected)
    await applyCheck(true, /Passed checks|Пройдено проверок/)
    await el('#editor').press('Control+Enter')
    await el('#apply:disabled').waitFor()
    assert.equal((await exportProject(false))[source], corrected)
    assert.deepEqual(errors, [])
    console.log(
      tag,
      'base tests, removed and failing tests, both shortcuts, backup, explicit override and undo passed',
    )
  } catch (error) {
    await shoot('error').catch(() => {})
    console.error(
      tag,
      errors,
      await el('#message,#diagnostic,#ruleGuardReason')
        .allTextContents()
        .catch(() => []),
    )
    throw error
  } finally {
    await context.close()
  }
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const stage of [true, false]) {
      for (const width of [1440, 320]) {
        await check(browser, stage, width)
      }
    }
  } finally {
    await browser.close()
  }
}
