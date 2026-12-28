// Optional visual evidence from the same mouse/touch scenarios that check
// the exports. Keep screenshots outside the published site and npm packages.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'

const folder = process.argv.find(s => s.startsWith('--visual='))?.slice(9)
if (folder && !/^[a-z0-9-]+$/.test(folder)) throw Error('Use --visual=before or --visual=after')
export function viewport(engine, fallback) {
  if (!folder || engine.name() === 'firefox') return fallback
  return engine.name() === 'webkit' ? { width: 320, height: 568 } : { width: 1440, height: 900 }
}

export function review(page, engine, id) {
  if (!folder || engine.name() === 'firefox') return async () => {}
  const dir = resolve('.tmp/visual-review/workshop', folder)
  mkdirSync(dir, { recursive: true })
  const size = viewport(engine)
  return async (label, selector = '', full = false) => {
    await page.setViewportSize(size)
    await page.evaluate(async selector => {
      await document.fonts.ready
      if (selector)
        document.querySelector(selector).scrollIntoView({ block: 'start', behavior: 'instant' })
      else scrollTo({ top: 0, behavior: 'instant' })
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    }, selector)
    const prefix = join(dir, id + '-' + size.width + '-' + label)
    const info = await page.evaluate(selector => {
      const root = selector ? document.querySelector(selector) : document.body
      const clipped = [],
        small = []
      for (const node of root.querySelectorAll(
        'button,a,input,select,textarea,summary,strong,h1,h2,h3,label,output,[role=alert],p',
      )) {
        const box = node.getBoundingClientRect()
        if (!box.width || !box.height) continue
        const title =
          node.getAttribute('aria-label') || node.innerText || node.getAttribute('type') || node.id
        const sample = [
          node.tagName,
          title.slice(0, 55),
          Math.round(box.width),
          Math.round(box.height),
        ]
        if (node.matches('button,summary,input,select') && (box.width < 24 || box.height < 24))
          small.push(sample)
        if (
          (box.left < -1 ||
            box.right > innerWidth + 1 ||
            (node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0)) &&
          !node.closest('pre,table,[role=region]')
        )
          clipped.push(sample)
      }
      return {
        page: location.pathname,
        viewport: [innerWidth, innerHeight],
        width: document.documentElement.scrollWidth,
        clipped,
        small,
      }
    }, selector)
    if (info.width > size.width + 1)
      throw Error(id + ' exceeds the viewport at ' + size.width + ' px during ' + label)
    writeFileSync(prefix + '.json', JSON.stringify(info, null, 2) + '\n')
    await page.screenshot({ path: prefix + '.png', animations: 'disabled' })
    if (selector && full)
      await page
        .locator(selector)
        .screenshot({ path: prefix + '-whole.png', animations: 'disabled' })
  }
}
