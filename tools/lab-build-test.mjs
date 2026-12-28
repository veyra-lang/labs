import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import assert from 'node:assert/strict'
const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const here = '.tmp/compilers'
const issues = []
const engine = createCompiler(read('compiler/veyrac.wasm'))
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
mkdirSync(here, { recursive: true })
for (const e of [chromium, webkit]) {
  const browser = await e.launch({ headless: true })
  try {
    for (const width of [1410, 390, 320]) {
      const mobile = width < 500,
        tag = e.name() + width
      const p = await browser.newPage({
        viewport: { width, height: mobile ? 840 : 945 },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: true,
      })
      p.setDefaultTimeout(7500)
      const errors = []
      p.on('pageerror', err => errors.push(err.message))
      const press = async dest => (mobile ? p.locator(dest).tap() : p.locator(dest).click())
      const report = async () => {
        await p.locator('#built-data').waitFor({ state: 'visible' })
        return p.locator('#build-state').textContent()
      }
      const get = async dest => {
        const [file] = await Promise.all([p.waitForEvent('download'), press(dest)])
        return read(await file.path())
      }
      const snap = name => p.screenshot({ path: here + '/' + tag + '-' + name + '.png' })
      try {
        await p.goto(root + 'lab/index.html#lift/build')
        assert.match(await report(), /Neither program/)
        const source = await p.inputValue('#editor')
        const options = { file: 'main.vey', maxBytes: 16 * 1024 * 1024, metadata: true }
        await p.evaluate(axe)
        const problems = await p.evaluate(async () =>
          (
            await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
          ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
        )
        if (problems.length) issues.push([tag, 'audit', problems])
        await press('#run-pair')
        await p
          .locator('#build-state')
          .filter({ hasText: /matched|stopped|difference/i })
          .waitFor()
        assert.match(await report(), /returned 1.*matched/)
        await snap('run')
        assert.ok(
          await p.evaluate(
            () =>
              document.querySelector('#compilers').scrollWidth <=
              document.querySelector('#compilers').clientWidth + 1,
          ),
        )
        for (const [i, part] of [
          ['1', engine.compile(source, { ...options, optimize: false, simd: false })],
          ['2', compile(source, options)],
        ]) {
          const row = '#built section:nth-child(' + i + ')'
          const bytes = await get(row + ' button')
          assert.equal(Buffer.compare(bytes, Buffer.from(part.bytes)), 0)
          assert.equal(instantiate(bytes).call('main'), 1)
          await press(row + ' summary')
          assert.ok(await p.locator(row + ' table').isVisible())
        }
        const c = await get('.c-out button')
        assert.equal(c.toString(), engine.emitC(source, options))
        const data = JSON.parse(await get('#built-data'))
        assert.equal(data.workspace, engine.workspaceBytes)
        for (const row of data.records) {
          assert.equal(row.samples.length, 10)
          assert.equal(
            row.bytes,
            row.sizes.reduce((n, x) => n + x.bytes, 0),
          )
          assert.equal(row.output, '1')
        }
        await press('#close-build')
        await p.fill('#editor', 'pub fn main() -> int = unresolved')
        await press('#compare-build')
        assert.match(await report(), /Some builds/)
        assert.equal(await p.locator('.build-error').count(), 2)
        await press('#close-build')
        await p.fill('#editor', 'pub fn main()->int{while true{} return 1}')
        await press('#compare-build')
        assert.match(await report(), /Neither program/)
        await press('#run-pair')
        await press('#stop-build')
        assert.equal(await p.locator('#build-state').textContent(), 'Cancelled.')
        await press('#close-build')
        assert.deepEqual(errors, [])
        console.log(tag, 'files, section sizes, results, errors and cancellation passed')
      } catch (error) {
        await snap('issue')
        issues.push([
          tag,
          error.message.slice(0, 360),
          await p.locator('#build-state').textContent(),
          errors.slice(0, 4),
        ])
      } finally {
        await p.close()
      }
    }
  } finally {
    await browser.close()
  }
}
console.log(JSON.stringify(issues))
if (issues.length) process.exitCode = 1
