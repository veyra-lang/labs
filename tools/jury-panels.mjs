// Exercise each explainer with a real mouse and a touch device. Long pages
// may scroll vertically. No heading or control may be clipped horizontally.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { catalog } from '../gallery/catalog.mjs'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const root = args.includes('--local') ? 'http://127.0.0.1:42179/' : 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const out =
  '.tmp/visual-review/games/' + (args.includes('--before') ? 'before' : 'after') + '/panels'
mkdirSync(out, { recursive: true })
const ids = args.filter(s => !s.startsWith('--'))
const routes = catalog.filter(m =>
  ids.length ? ids.includes(m.id) : m.game || args.includes('--all'),
)
assert(routes.length > 0)
const widths = args
  .find(s => s.startsWith('--widths='))
  ?.slice(9)
  .split(',')
  .map(Number) ?? [320, 1440]
const reports = JSON.parse(read('results/proof.json'))
const modes = args.includes('--legacy')
  ? ['legacy']
  : args.includes('--direct')
    ? ['direct']
    : ['direct', 'legacy']
const heights = { 320: 568, 390: 844, 568: 320, 844: 390, 1440: 900 }
try {
  for (const meta of routes)
    for (const routeMode of modes)
      for (const width of widths) {
        const mobile = width < 1000
        const page = await browser.newPage({
          viewport: { width, height: heights[width] },
          isMobile: mobile,
          hasTouch: mobile,
          locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
          deviceScaleFactor: 1,
        })
        const tag = engine.name() + '-' + meta.id + '-' + width + '-' + routeMode
        const errors = []
        page.setDefaultTimeout(7500)
        page.on('pageerror', error => errors.push(String(error)))
        await page.context().route(/^https?:/, request => {
          if (request.request().url().startsWith(root)) return request.continue()
          errors.push('External resource')
          return request.abort()
        })
        const loc = selector => page.locator(selector)
        const press = async selector => {
          const node = loc(selector)
          assert(
            await node.evaluate(n => {
              const r = n.getBoundingClientRect()
              return n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            }),
            selector + ' centre covered',
          )
          if (mobile) await node.tap()
          else await node.click()
        }
        async function check(selector) {
          const warnings = await page.locator(selector).evaluateAll(nodes =>
            nodes.flatMap(node => {
              const r = node.getBoundingClientRect()
              if (!r.width || !r.height) return []
              if (
                r.left < -1 ||
                r.right > innerWidth + 1 ||
                node.scrollWidth > node.clientWidth + 2 ||
                (node.scrollHeight > node.clientHeight + 3 && node.matches('button,a'))
              )
                return [
                  [
                    node.id || node.tagName,
                    Math.round(r.left),
                    Math.round(r.right),
                    node.clientWidth,
                    node.scrollWidth,
                    node.clientHeight,
                    node.scrollHeight,
                  ],
                ]
              return []
            }),
          )
          assert.deepEqual(warnings, [])
        }
        const shot = async label =>
          page.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
        const result = { id: meta.id, width, routeMode, errors }
        try {
          await page.goto(
            root + meta.url + 'index.html' + (routeMode === 'legacy' ? '?lang=zz' : ''),
          )
          if (meta.id === 'play') await loc('#loading').waitFor({ state: 'hidden', timeout: 18000 })
          else await loc('body[data-ready=true]').waitFor({ timeout: 18000 })
          await page.evaluate(() => document.fonts.ready)
          await page.waitForTimeout(300)
          assert.equal(await loc('html').getAttribute('lang'), 'en')
          if (meta.id === 'play') {
            await press('#code')
            await shot('flight')
            const study = async (expected, label) => {
              await press('[data-tab=study]')
              await loc('#appliedDistance').filter({ hasText: expected }).waitFor()
              await loc('#originalDistance')
                .filter({ hasText: /189[,.]75/ })
                .waitFor()
              await check(
                '.labTop, .labTop a, .tabs, .tabs button,#closeLab,#flightStudy,.trialResults, .trialResults div, .trialResults strong',
              )
              await shot(label)
            }
            await study(/189[,.]75/, 'study')
            await press('[data-tab=profile]')
            await loc('#snippet').selectOption('comet')
            await press('#run')
            await loc('#result.ok').waitFor()
            await study(/286[,.]29/, 'comet')
            assert.match(await loc('#trialNote').textContent(), /applied model flew farther/i)
            result.distance = await loc('#appliedDistance').innerText()
            await loc('#studyLimit').scrollIntoViewIfNeeded()
            await shot('limit')
            await press('[data-tab=profile]')
            await press('#undo')
            await study(/189[,.]75/, 'undo')
            await press('[data-tab=ai]')
            await shot('ai')
            await check('.tabs,#aiView,#aiView .aiScroll,#aiView .editorBase,#teach,#deploy')
            await press('#closeLab')
          } else {
            await press('#study')
            await loc('#drawer[open]').waitFor()
            await shot('study')
            const headings = await loc('#info h3').allTextContents()
            assert.equal(headings.length, 6)
            const content = await loc('#info').innerText()
            assert(!content.includes('{n}'))
            assert.deepEqual(
              headings,
              reports[meta.id].panel.map(([heading]) => heading),
            )
            assert.equal(headings[0], 'Why Veyra fits')
            assert.equal(headings.at(-1), 'Limits')
            assert.equal(await loc('#genre').textContent(), meta.genre)
            assert.equal(await loc('#language,#locale').count(), 0)
            await check(
              'header,#brand,#genre,#drawer,#drawer .top,#heading,#dismiss,#info,#info h3,#drawer .base,#drawer .base a,#drawer .base button',
            )
            result.headings = headings
            await loc('#info h3').nth(3).scrollIntoViewIfNeeded()
            await shot('trial')
            await loc('#info p').last().scrollIntoViewIfNeeded()
            await shot('limit')
            await press('#dismiss')
            await press('#code')
            await loc('#key-lines:visible').waitFor()
            await shot('excerpt')
            await check('#drawer,#code-switch,#essence,#key-lines,#show-lines,#copy-lines')
            await press('#show-file')
            await loc('#program:visible').waitFor()
            await shot('source')
            await check(
              '#drawer,#drawer .top,#heading,#dismiss,#drawer .base,#drawer .base a,#drawer .base button',
            )
            await press('#dismiss')
          }
        } catch (error) {
          errors.push(error.message.slice(0, 600))
          await shot('error').catch(() => {})
        }
        write(out + '/' + tag + '.json', JSON.stringify(result, null, 2))
        if (errors.length) {
          console.log(tag, errors)
          process.exitCode = 1
        }
        await page.close()
      }
} finally {
  await browser.close()
}
console.log(
  routes.length + ' projects × ' + modes.length + ' link styles × ' + widths.length + ' viewports',
)
