// Compare the scanner's accepted documents with the actual browser
// parsers. Never navigate a generated page or load any URLs from it.
import { chromium, webkit, firefox } from 'playwright-core'
import { markupCheck } from '../bench/builder/markup-check.mjs'
import assert from 'node:assert/strict'
const jobs = []
console.log(
  markupCheck(process.argv.includes('--quick') ? 2000 : 32000, (source, rows) => {
    jobs.push([source, rows.map(([name, , attrs]) => [name, attrs.map(([a, v]) => [a, v])])])
  }),
)
for (const type of [chromium, webkit, firefox]) {
  const browser = await type.launch({ headless: true })
  const ctx = await browser.newContext({ offline: true })
  await ctx.route('**/*', r => r.abort())
  const p = await ctx.newPage()
  let passed = 0
  try {
    for (let i = 0; i < jobs.length; i += 100) {
      const samples = jobs.slice(i, i + 100)
      const result = await p.evaluate(cases => {
        const parser = new DOMParser()
        for (const [text, expected] of cases) {
          const doc = parser.parseFromString(text, 'text/html')
          const actual = Array.from(doc.querySelectorAll('*'), n => [
            n.localName,
            Array.from(n.attributes, a => [a.name, a.value]),
          ])
          if (JSON.stringify(actual) !== JSON.stringify(expected)) return { text, actual, expected }
        }
        return true
      }, samples)
      assert.equal(result, true)
      passed += samples.length
    }
    console.log(type.name(), browser.version(), passed)
  } finally {
    await ctx.close()
    await browser.close()
  }
}
