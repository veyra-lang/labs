// Read real layout boxes at the smallest supported phone width and a wide
// desktop. Save unmodified captures for manual design review. The game,
// workshop, network and Studio suites cover their own full-screen clients.
import { chromium, webkit } from 'playwright-core'
import { readdirSync as ls, mkdirSync, writeFileSync as write, readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
const args = process.argv.slice(2)
const option = k => args.find(a => a.startsWith('--' + k + '='))?.split('=')[1]
const base = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const engine = args.includes('--webkit') ? webkit : chromium
const pass = option('pass') ?? 'review'
if (!/^[a-z0-9-]+$/.test(pass)) throw Error('Use a name for the audit run.')
const out = join('.tmp/visual-review/site', pass, engine.name())
const root = [
  'index.html',
  'install/index.html',
  'lab/index.html',
  'mark/index.html',
  'tour/index.html',
  'ideas/index.html',
  'scratch/index.html',
  'cookbook/index.html',
  'ledger/index.html',
  'ten/index.html',
]
const pages = [
  ...root,
  ...['benchmarks', 'guide', 'case'].flatMap(dir =>
    ls('docs/' + dir)
      .sort()
      .filter(k => k.endsWith('.html'))
      .map(k => dir + '/' + k),
  ),
]
const selected = pages.filter(name => !option('filter') || new RegExp(option('filter')).test(name))
const browser = await engine.launch({ headless: true })
const reports = []
mkdirSync(out, { recursive: true })
const sizes =
  option('sizes')?.split(',').map(Number) ?? (engine === webkit ? [390, 1024] : [1440, 320])
const label = path => path.replaceAll('/', '-').replace('.html', '')
const review = () => {
  const items = [],
    rect = el => el.getBoundingClientRect()
  const add = (code, el, info = '') =>
    items.push([
      code,
      el.id || el.className?.baseVal || String(el.className || el.tagName).slice(0, 50),
      el.innerText?.trim().slice(0, 50) ?? '',
      info,
    ])
  if (document.body.scrollWidth > innerWidth + 1)
    add('viewport', document.body, document.body.scrollWidth)
  for (const el of document.querySelectorAll(
    'h1,h2,h3,button,summary,label,.btn,[role=tab],nav a',
  )) {
    const r = rect(el)
    if (!r.width || !r.height || el.closest('[hidden],dialog:not([open])')) continue
    // Chromium can retain layout boxes for hidden descendants of a closed
    // details element. Its summary is the only operable child in that state.
    const collapsed = el.closest('details:not([open])')
    if (collapsed && !collapsed.querySelector(':scope > summary')?.contains(el)) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') continue
    if (
      el.clientWidth > 0 &&
      ((style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 2) ||
        (style.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 3))
    )
      add('clip', el, [el.clientWidth, el.clientHeight, el.scrollWidth, el.scrollHeight])
    if (el.matches('button,[role=tab],summary,.btn') && Math.min(r.width, r.height) < 24)
      add('small', el, [Math.round(r.width), Math.round(r.height)])
    if (el.matches('h1,h2,h3') && (r.left < -1 || r.right > innerWidth + 1))
      add('heading', el, [r.left, r.right])
    if (
      el.tagName === 'BUTTON' &&
      !el.ariaLabel &&
      !el.innerText?.trim() &&
      !el.textContent?.trim() &&
      !el.getAttribute('aria-labelledby') &&
      !el.title
    )
      add('unnamed', el, el.outerHTML.slice(0, 180))
  }
  for (const el of document.images) {
    if (el.complete && !el.naturalWidth && rect(el).width) add('image', el)
  }
  return {
    title: document.title,
    h1: document.querySelector('h1')?.innerText,
    height: document.documentElement.scrollHeight,
    items,
  }
}
try {
  for (const size of sizes) {
    const page = await browser.newPage({
      viewport: {
        width: size,
        height: size === 320 ? 568 : size === 390 ? 844 : size === 1024 ? 768 : 900,
      },
      isMobile: size < 500,
      hasTouch: size < 500,
      reducedMotion: 'reduce',
    })
    const issues = []
    page.on('pageerror', msg => issues.push(msg.message.slice(0, 160)))
    page.setDefaultTimeout(13000)
    for (const path of selected) {
      issues.length = 0
      const tag = size + '-' + label(path)
      try {
        await page.goto(base + path, { waitUntil: 'load' })
        await page.evaluate(async () => {
          await document.fonts.ready
          await Promise.all(
            [...document.images]
              .filter(el => el.getBoundingClientRect().top < innerHeight)
              .map(el => el.decode().catch(() => {})),
          )
        })
        const meta = await page.evaluate(review)
        const shot = async name =>
          page.screenshot({ path: join(out, tag + name + '.png'), animations: 'disabled' })
        if (!args.includes('--geometry')) {
          await shot('')
          if (path === 'index.html' || path === 'guide/index.html' || path === 'guide/tiles.html') {
            const menu = page.locator('#mobile-nav')
            if (await menu.isVisible()) {
              await menu.click()
              await shot('-menu')
              await page.keyboard.press('Escape')
              assert.equal(await menu.getAttribute('aria-expanded'), 'false')
            }
          }
          if (path.startsWith('guide/') || path.startsWith('case/')) {
            const example = page.locator('.snippet:visible').first()
            if (await example.count()) {
              await example.evaluate(el => el.scrollIntoView({ block: 'start' }))
              await shot('-code')
            }
          }
        }
        meta.errors = issues.slice()
        reports.push({ path, tag, size, ...meta })
        console.log(tag, meta.items.length, issues.length)
      } catch (e) {
        reports.push({ path, tag, size, errors: [e.message.slice(0, 250)], items: [] })
        console.error(tag, 'ERROR', e.message.slice(0, 145))
      }
    }
    await page.close()
    write(join(out, 'report.json'), JSON.stringify(reports, null, 2))
  }
} finally {
  await browser.close()
}
const critical = reports.filter(
  t => t.errors.length || t.items.some(([code]) => ['viewport', 'heading', 'image'].includes(code)),
)
console.log(reports.length, 'checked,', critical.length, 'require attention')
if (!args.includes('--capture'))
  assert.deepEqual(
    critical.map(m => m.tag),
    [],
  )
