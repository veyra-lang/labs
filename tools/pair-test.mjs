import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const root = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const issues = []
mkdirSync('.tmp/agents', { recursive: true })
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true })
  try {
    for (const width of [1440, 390, 320]) {
      const mobile = width < 600,
        tag = engine.name() + width
      const page = await browser.newPage({
        viewport: { width, height: mobile ? 800 : 980 },
        isMobile: mobile,
        hasTouch: mobile,
      })
      page.setDefaultTimeout(7500)
      page.on('pageerror', err => issues.push(err.message))
      const click = async selector => {
        const node = page.locator(selector)
        return mobile ? node.tap() : node.click()
      }
      await page.route('**/*', r => {
        const url = r.request().url()
        if (url.startsWith(root) || url.startsWith('blob:') || url.startsWith('data:'))
          return r.continue()
        issues.push(url.split('?')[0])
        return r.abort()
      })
      await page.goto(root + 'lab/index.html#hello')
      const original = await page.inputValue('#editor')
      await click('#pair')
      await page.locator('#copy-prompt:enabled').waitFor()
      await page.fill('#goal', 'Check a changed default argument.')
      await click('#prepare')
      await page.locator('#copy-prompt:enabled').waitFor()
      const task = await page.inputValue('#task-text')
      assert.ok(task.includes('Check a changed default argument.'))
      assert.ok(task.includes(original))
      await page.fill('#proposal', original.replace('sqr(i)', 'i').replace('== 385', '== 55'))
      await click('#verify')
      await page.locator('#case-report pre').waitFor()
      assert.match(await page.locator('#case-report pre').textContent(), /385/)
      assert.ok(await page.locator('#use-answer').isDisabled())
      assert.equal(await page.inputValue('#editor'), original)
      await page.screenshot({ path: '.tmp/agents/' + tag + '-blocked.png' })
      await page.evaluate(axe)
      const errors = await page.evaluate(async () =>
        (
          await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
        ).violations.map(v => [v.id, v.nodes.slice(0, 2).map(n => n.target)]),
      )
      if (errors.length) {
        issues.push(errors)
        console.log(tag, errors)
      }
      const improved = original.replace('sqr(i)', 'i * i')
      await page.fill('#proposal', '```veyra\n' + improved.trimEnd() + '\n```')
      await click('#verify')
      await page.locator('#use-answer:enabled').waitFor()
      await click('#change-count')
      assert.match(await page.locator('#changes .insert').first().textContent(), /i \* i/)
      assert.match(await page.locator('#changes .remove').first().textContent(), /sqr\(i\)/)
      await click('#use-answer')
      assert.equal((await page.inputValue('#editor')).trim(), improved.trim())
      await click('#test')
      await page.locator('#status').filter({ hasText: 'tests passed' }).waitFor()
      await click('#undo-proposal')
      assert.equal(await page.inputValue('#editor'), original)
      await click('#pair')
      await page.locator('#copy-prompt:enabled').waitFor()
      await page.fill('#proposal', original.split('test "default"')[0].trimEnd())
      await click('#verify')
      await page.locator('#use-answer:enabled').waitFor()
      assert.match(await page.locator('#case-report').textContent(), /Restored 1 original test/)
      assert.match(await page.inputValue('#proposal'), /test "default"/)
      await page.fill('#goal', 'Check a different change.')
      assert.ok(await page.locator('#use-answer').isDisabled())
      await click('#verify')
      await page.locator('#use-answer:enabled').waitFor()
      await click('#use-answer')
      await click('#test')
      await page.locator('#status').filter({ hasText: 'tests passed' }).waitFor()
      await click('#undo-proposal')
      const fixed = 'pub fn main() -> int = 42\n'
      for (const [broken, count] of [
        ['pub fn main()->int=missing\ntest "answer" { assert main()==42 }', 1],
        ['pub fn main(', 0],
      ]) {
        await page.fill('#editor', broken)
        await click('#pair')
        await page.locator('#copy-prompt:enabled').waitFor()
        await page.fill('#proposal', fixed)
        await click('#verify')
        await page.locator('#repair:visible').waitFor()
        assert.ok(await page.locator('#use-answer').isDisabled())
        await click('#repair')
        await page.locator('#use-answer:enabled').waitFor()
        const notice = await page.locator('#case-report').textContent()
        assert.match(notice, count ? /Existing tests · 1 of 1 passed/ : /Only the proposal/)
        assert.match(notice, /public interface/)
        await click('#use-answer')
        const edited = await page.inputValue('#editor')
        assert.ok(edited.startsWith(fixed.trimEnd()))
        assert.equal(edited.includes('assert main()==42'), count === 1)
        await click('#undo-proposal')
        assert.equal(await page.inputValue('#editor'), broken)
      }
      for (const [path, id] of [
        ['builder', '#editor'],
        ['benchmarks/compile.html', '#source'],
      ]) {
        await page.goto(root + (path === 'builder' ? 'builder/index.html' : path))
        await page.locator(id).waitFor()
        await page.locator(id).focus()
        const source = await page.inputValue(id)
        assert.equal((await page.locator('#syntax').textContent()).trim(), source.trim())
        await page
          .locator(id)
          .evaluate(el => el.setSelectionRange(el.value.indexOf('fn '), el.value.indexOf('fn ')))
        await page.keyboard.press('F1')
        await page.locator('#term-help').waitFor()
        assert.ok((await page.locator('#term-help').textContent()).includes('Under the hood'))
      }
      console.log(
        tag,
        'assertions preserved, two repairs and a proposal undone, both keyword overlays checked',
      )
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
assert.deepEqual(issues, [])
