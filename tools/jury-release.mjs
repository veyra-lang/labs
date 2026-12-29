// Independent audit of the published pages. Work only through their visible
// controls. No capture hooks or private game state. Keep evidence local.
import { pathFor } from './lib/entry-links.mjs'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync as write, readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { catalog } from '../gallery/catalog.mjs'
import { entries as workshops, route } from '../web/workshop/entries.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) =>
  args.find(s => s.startsWith('--' + name + '='))?.split('=')[1] ?? fallback
const origin = args.includes('--local') ? 'http://127.0.0.1:42179/' : 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const out = resolve('.tmp/jury-studio/release')
mkdirSync(out, { recursive: true })
const widths = new Map([
  [320, 568],
  [390, 844],
  [568, 320],
  [844, 390],
  [1440, 900],
])
const requested = option('widths', '320,1440').split(',').map(Number)
const list = option('only', '').split(',').filter(Boolean)
const projects = catalog.map(m => [m.id, m.url + 'index.html'])
const more = [
  ['lab', 'lab/index.html'],
  ['rpc', 'rpc/index.html'],
  ['meet', 'meet/index.html'],
  ['network', 'network/index.html'],
  ['studio', 'studio/start.html#orchard/'],
  ['stage', 'studio/index.html#orchard/'],
  ['game', 'studio/play.html#tidepost/'],
  ['workshop', 'workshop/index.html'],
]
const demos = args.includes('--workshop')
  ? workshops.map(([id]) => ['work-' + id, 'workshop/' + route(id)])
  : projects.concat(more)
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const axe = args.includes('--axe') ? read('node_modules/axe-core/axe.min.js', 'utf8') : ''
async function inspect(id, url, width) {
  const mobile = width < 1000
  const height = widths.get(width)
  const routeMode = mobile ? 'legacy' : 'direct'
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
    permissions: [],
    locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(7500)
  const tag = engine.name() + '-' + width + '-' + id
  const evidence = {
    id,
    url,
    width,
    height,
    engine: engine.name(),
    touch: mobile,
    errors: [],
    blocked: [],
  }
  const save = () => write(out + '/' + tag + '.json', JSON.stringify(evidence, null, 2))
  page.on('pageerror', error => evidence.errors.push(error.message.slice(0, 200)))
  page.on('console', message => {
    if (message.type() === 'error') evidence.errors.push(message.text().slice(0, 220))
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(origin)) return request.continue()
    evidence.blocked.push(new URL(request.request().url()).hostname)
    return request.abort()
  })
  const el = id => page.locator(id)
  try {
    const location = origin + pathFor(url, routeMode)
    const response = await page.goto(location)
    evidence.status = response?.status()
    if (url.startsWith('d/')) await el('body[data-ready=true]').waitFor({ timeout: 14000 })
    if (id === 'play') await el('#loading').waitFor({ state: 'hidden', timeout: 16000 })
    if (id === 'studio') await el('#view canvas').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(295)
    const data = await page.evaluate(() => {
      const labels = n =>
        (
          n.getAttribute('aria-label') ||
          n.title ||
          n.innerText ||
          n.placeholder ||
          n.labels?.[0]?.innerText ||
          ''
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 120)
      const selectors = 'button,a,input,select,textarea,[role=button],[role=link]'
      const controls = []
      const issues = []
      for (const [i, n] of [...document.querySelectorAll(selectors)].entries()) {
        const r = n.getBoundingClientRect(),
          style = getComputedStyle(n)
        if (
          !r.width ||
          !r.height ||
          style.visibility === 'hidden' ||
          style.display === 'none' ||
          n.closest('[inert]')
        )
          continue
        const x = r.x + r.width / 2,
          y = r.y + r.height / 2
        const visible = x >= 0 && x < innerWidth && y >= 0 && y < innerHeight
        const label = labels(n),
          id = n.id || n.getAttribute('data-key') || n.className || i
        const hit = visible && n.contains(document.elementFromPoint(x, y))
        const record = {
          id: String(id).slice(0, 80),
          tag: n.tagName,
          caption: label,
          pos: [r.x, r.y, r.width, r.height].map(Math.round),
          enabled: !n.disabled,
          hit,
        }
        controls.push(record)
        if (
          n.disabled ||
          n.getAttribute('aria-hidden') === 'true' ||
          style.pointerEvents === 'none'
        )
          continue
        if (!label && n.tagName !== 'INPUT') issues.push(['label', id])
        if (visible && !hit && style.opacity !== '0') issues.push(['covered', id])
        if ((r.x < -1 || r.right > innerWidth + 1) && visible) issues.push(['clipped', id])
        if (visible && Math.min(r.width, r.height) < 23 && n.tagName === 'BUTTON')
          issues.push(['small', id])
        if (n.tagName === 'BUTTON' && visible && hit && style.cursor === 'default')
          issues.push(['cursor', id])
      }
      return {
        title: document.title,
        text: document.body.innerText.slice(0, 1800),
        controls,
        issues,
        overflow: document.documentElement.scrollWidth - innerWidth,
        canvases: [...document.querySelectorAll('canvas')]
          .filter(n => n.clientWidth && n.clientHeight)
          .map(n => [n.id, n.clientWidth, n.clientHeight]),
      }
    })
    Object.assign(evidence, data)
    if (axe) {
      await page.evaluate(axe)
      evidence.axe = await page.evaluate(async () =>
        (
          await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
        ).violations.map(v => ({ id: v.id, targets: v.nodes.slice(0, 6).map(n => n.target) })),
      )
    }
    await page.screenshot({ path: out + '/' + tag + '.png' })
  } catch (error) {
    evidence.errors.push(error.message.slice(0, 500))
    await page.screenshot({ path: out + '/' + tag + '-error.png' }).catch(() => {})
  } finally {
    save()
    await page.close()
  }
  console.log(
    tag,
    evidence.status,
    evidence.controls?.length,
    evidence.issues?.length,
    evidence.errors.length,
  )
}
try {
  for (const [id, url] of demos) {
    if (list.length && !list.includes(id)) continue
    for (const width of requested) await inspect(id, url, width)
  }
} finally {
  await browser.close()
}
