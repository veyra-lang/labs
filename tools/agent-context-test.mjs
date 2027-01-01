// Real browser inputs against a private, fully offline build. Do not read
// the desktop clipboard or send example source to any external host.
import { chromium, webkit } from 'playwright-core'
import { buildAgentContext } from '../web/agent-context/build.mjs'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createCompiler } from '@veyra-lang/veyra/compiler'
const engine = createCompiler(read('compiler/veyrac.wasm'))
const report = JSON.parse(read('bench/prompts/report.json'))
const rows = [...report.projects.rows, ...report.lessons.rows]
const out = resolve('.tmp/agent-review')
await buildAgentContext(out)
const file = pathToFileURL(out + '/context/index.html').href
const short = process.argv.includes('--short')
const digest = s => createHash('sha256').update(s).digest('hex')
async function inspect(browser, width) {
  const type = browser.browserType().name(),
    touch = width < 920
  const height = width === 320 ? 568 : width === 568 ? 320 : width === 390 ? 844 : 900
  const tag = type + '-' + width
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(11000)
  const errors = []
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const address = route.request().url()
    if (address === file || address.startsWith('blob:') || address.startsWith('data:'))
      return route.continue()
    errors.push('Unexpected request ' + new URL(address).protocol)
    return route.abort()
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async text => {
          window.copied = text
        },
      },
    })
  })
  const select = id => page.locator('#' + id)
  const use = id => select(id)[touch ? 'tap' : 'click']()
  const shot = (state, fullPage = false) =>
    page.screenshot({ path: out + '/' + tag + '-' + state + '.png', fullPage })
  const saved = async id => {
    const receipt = page.waitForEvent('download')
    await use(id)
    const file = await receipt
    assert.ok(!(await file.failure()))
    return read(await file.path(), 'utf8')
  }
  const result = async kind => page.locator('#result[data-kind=' + kind + ']:visible').waitFor()
  const loaded = async () => page.locator('#check:enabled').waitFor()
  const clean = async () => {
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      tag,
    )
    assert.deepEqual(errors, [])
  }
  try {
    await page.goto(file)
    await loaded()
    await page.evaluate(() => document.fonts.ready)
    await clean()
    await shot('start')
    await shot('page', true)
    await use('copy')
    await page.waitForFunction(() => window.copied)
    assert.equal(
      digest(await page.evaluate(() => window.copied)),
      rows.find(r => r.id === 'flight').hashes.prompt,
    )
    await use('full')
    assert.match(await select('excerpt').textContent(), /net Pilot/)
    await use('full')
    await use('unchanged')
    await result('failed')
    assert.match(await select('outcome').textContent(), /V3003/)
    if (touch) await use('check')
    else await select('replacement').press('Control+Enter')
    await result('passed')
    assert.match(await select('outcome').textContent(), /9 original/)
    await shot('checked')
    const baseline = await saved('save')
    assert.equal(digest(baseline), rows.find(r => r.id === 'flight').hashes.answer)
    await use('show')
    assert.match(await select('after').textContent(), /OPENING \+ 1\.0/)
    await shot('changes')
    if (touch) await use('close')
    else await page.keyboard.press('Escape')
    const excerpt = await saved('module')
    assert.match(excerpt, /fn mark/)
    engine.compile(excerpt, { tests: true, metadata: true })
    await use('side')
    await loaded()
    await use('check')
    await result('warn')
    assert.match(await select('observed').textContent(), /0\.625/)
    await shot('side-effect')
    await use('extra')
    await result('failed')
    assert.match(await select('outcome').textContent(), /V3003.*Expected 0.5, got 0.625/)
    await shot('caught')
    await use('restore')
    await use('check')
    await result('passed')
    await use('open')
    await shot('import')
    const mine =
      '// <script>throw 1</script>\r\npub fn fee(n:int)->int = n*3\r\ntest "unit" {assert fee(1)==3}\r\n'
    const upload = buffer =>
      select('upload').setInputFiles({ name: 'fees.vey', mimeType: 'text/plain', buffer })
    await upload(Buffer.from([0xff]))
    await page.waitForFunction(() =>
      document.querySelector('#input-status').textContent.includes('UTF-8'),
    )
    await upload(Buffer.from(mine))
    await page.waitForFunction(() => document.querySelector('#filename').textContent === 'fees.vey')
    await select('goal').fill('Limit the fee to 15.')
    await use('find-functions')
    await page.locator('#suggestions button').first()[touch ? 'tap' : 'click']()
    assert.equal(await select('target').inputValue(), 'fee')
    await use('use')
    await page.locator('#input').waitFor({ state: 'hidden' })
    await loaded()
    assert.match(await select('unit').textContent(), /bytes/)
    await select('replacement').fill('= min(n*3,15)')
    await select('tests').fill('test "cap" {assert fee(20)==15}')
    await use('check')
    await result('passed')
    const own = await saved('save')
    assert.ok(own.startsWith(mine.replace('= n*3', '= min(n*3,15)')))
    await select('replacement').fill('= n+1')
    assert.equal(await select('save').isVisible(), false)
    await use('check')
    await result('failed')
    await use('small')
    assert.match(await select('summary').textContent(), /short lessons/)
    await page.locator('#study summary')[touch ? 'tap' : 'click']()
    assert.deepEqual(JSON.parse(await saved('report')), report)
    const exam = JSON.parse(read('bench/exam/report.json'))
    assert.equal(await page.locator('#exam-scores tbody tr').count(), exam.models.length)
    assert.match(await select('exam-link').textContent(), /\d+\/30/)
    await page.locator('#exam summary')[touch ? 'tap' : 'click']()
    assert.deepEqual(JSON.parse(await saved('exam-download')), exam)
    const paired = JSON.parse(read('bench/exam/paired/report.json'))
    for (const value of ['veyra', 'moonbit', 'zig', 'projects']) {
      await select('exam-track').selectOption(value)
      const edit = value === 'projects'
      const language = edit ? 'veyra' : value
      const source = edit ? exam : paired
      const order = source.models.toSorted(
        (a, b) => b.scores[language].feedback.solved - a.scores[language].feedback.solved,
      )
      const expected = order.flatMap(model =>
        source.conditions.map(condition => model.scores[language][condition].solved + '/30'),
      )
      assert.deepEqual(await page.locator('#exam-scores tbody td span').allTextContents(), expected)
      assert.match(await select('exam-title').textContent(), edit ? /edit/ : /expression/)
      assert.match(await select('exam-note').textContent(), edit ? /signature/ : /2,116/)
      assert.deepEqual(JSON.parse(await saved('exam-download')), source)
      if (value === 'moonbit')
        await page.locator('#exam').screenshot({ path: out + '/' + tag + '-expressions.png' })
      await clean()
    }
    await page.locator('#exam summary')[touch ? 'tap' : 'click']()
    await page.locator('#exam').screenshot({ path: out + '/' + tag + '-exam.png' })
    await clean()
    if (!short && width === 1440 && type === 'chromium') {
      for (const entry of rows) {
        await select('program').selectOption(entry.id)
        if (entry.failures.includes('V8013')) await use('retry:visible')
        await loaded()
        await use('check')
        if (entry.failures.includes('V3004')) await use('retry:visible')
        await result('passed')
        const savedSource = await saved('save')
        if (entry.id === 'bridge') {
          const dependency = read('packages/engine/physics/physics.vey', 'utf8') + '\n;\n'
          assert.ok(savedSource.startsWith(dependency))
          assert.equal(digest(savedSource.slice(dependency.length)), entry.hashes.answer)
        } else assert.equal(digest(savedSource), entry.hashes.answer, entry.id)
        engine.compile(savedSource, { tests: true, metadata: true, maxBytes: 64 << 20 })
        await clean()
      }
      console.log('Checked and recompiled all ' + rows.length + ' saved sources')
    }
    console.log(tag, 'keyboard/touch, old/new, position guard, exports and local import passed')
  } finally {
    await page.close()
  }
}
for (const type of [chromium, webkit]) {
  const browser = await type.launch({ headless: true })
  try {
    for (const w of short ? [320] : [1440, 320, 390, 568]) await inspect(browser, w)
  } finally {
    await browser.close()
  }
}
