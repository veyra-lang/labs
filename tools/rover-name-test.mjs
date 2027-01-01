// node tools/rover-name-test.mjs --from=site [--webkit] [--shots=directory]
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { firstDrive } from './rover-start.mjs'
import { preview } from './rover-preview.mjs'
const arg = name => process.argv.find(x => x.startsWith('--' + name + '='))?.slice(name.length + 3)
const apple = process.argv.includes('--webkit'),
  shots = arg('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  for (const mobile of [true, false]) {
    const sizes = mobile
      ? [
          [390, 844],
          [320, 568],
          [844, 390],
          [568, 320],
          [768, 1024],
        ]
      : [
          [1440, 900],
          [1728, 1001],
          [930, 928],
          [920, 525],
          [1350, 768],
        ]
    const p = await browser.newPage({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: { width: sizes[0][0], height: sizes[0][1] },
      deviceScaleFactor: 1,
    })
    p.setDefaultTimeout(18000)
    await p.goto(server.url)
    await firstDrive(p)
    const act = key =>
      p
        .locator('[data-act="' + key + '"]:visible')
        .first()
        .click()
    await p.evaluate(async () => {
      const { garage } = rally.pack
      rally.profile.settings.muted = true
      rally.profile.credits = 4500
      for (const k of ['courier', 'picnic', 'pip']) await garage.buy(k)
      await garage.drive('courier')
    })
    await act('garage')
    await act('rover')
    const title = p.locator('.rover-rename > span')
    await title.waitFor()
    await p.evaluate(() => document.fonts.ready)
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h })
      await p.waitForFunction(
        ([w, h]) => rally.pack.perf.view.w === w && rally.pack.perf.view.h === h,
        [w, h],
      )
      for (const [id, name] of [
        ['courier', 'Courier'],
        ['courier-2', 'Courier 02'],
        ['picnic', 'West Coast Rider 018'],
        ['pip', 'WWWWWWWWWWWWWWWWWWWW'],
      ]) {
        await p.evaluate(
          ({ id, name }) => {
            if (!rally.pack.garage.rename(id, name)) throw Error('Name rejected')
            rally.pack.acts['kind-pick'](id)
          },
          { id, name },
        )
        await p.waitForFunction(
          name => document.querySelector('.rover-rename>span')?.textContent === name,
          name,
        )
        const layout = await title.evaluate(n => {
          const r = n.getBoundingClientRect(),
            s = getComputedStyle(n)
          const pencil = n.nextElementSibling.getBoundingClientRect()
          return {
            w: r.width,
            h: r.height,
            font: parseFloat(s.fontSize),
            lines: r.height / parseFloat(s.lineHeight),
            free: pencil.left - r.right,
            overflow: n.scrollWidth - n.clientWidth,
            clip: s.overflow,
          }
        })
        assert.ok(
          layout.lines <= 2.06 &&
            layout.overflow <= 1 &&
            layout.free > 0 &&
            layout.clip === 'visible',
          JSON.stringify({ w, h, id, layout }),
        )
        if (shots && w === sizes[0][0])
          await p.screenshot({ path: shots + '/' + w + '-' + id + '.jpg', quality: 93 })
        // Render the same text, with the exact same font, on a fixed solid
        // background. Compare it byte-for-byte with unbounded ink.
        if (id.startsWith('courier')) {
          const leaf = p.locator('.rover-rack [data-key="' + id + '"] b')
          const label = await leaf.textContent()
          if (label !== name) await leaf.evaluate((n, text) => (n.textContent = text), name)
          for (const item of [title, leaf]) {
            const fixture = await item.evaluate(n => {
              if (n.scrollWidth > n.clientWidth + 1) return null
              const span = document.createElement('span'),
                s = getComputedStyle(n)
              for (const prop of [
                'font',
                'font-size',
                'font-weight',
                'font-style',
                'font-family',
                'line-height',
                'padding',
                'text-transform',
                'letter-spacing',
                'text-overflow',
                'overflow',
                'white-space',
                'text-wrap',
              ])
                span.style.setProperty(prop, s.getPropertyValue(prop))
              span.textContent = n.textContent
              const outer = document.createElement('div')
              outer.id = 'ink-reference'
              outer.style.cssText =
                'position:fixed;inset:0 auto auto 0;z-index:10000;display:block;background:#000;padding:12px;color:white;width:300px;height:130px;overflow:hidden;text-shadow:none;'
              span.style.cssText +=
                ';display:block;width:' +
                n.getBoundingClientRect().width +
                'px;box-sizing:border-box'
              outer.append(span)
              document.body.append(outer)
              return true
            })
            if (!fixture) continue
            const outer = p.locator('#ink-reference')
            const a = await outer.screenshot()
            await outer.locator('span').evaluate(n => (n.style.overflow = 'visible'))
            const b = await outer.screenshot()
            await outer.evaluate(n => n.remove())
            if (!a.equals(b) && shots) {
              const { writeFile } = await import('node:fs/promises')
              await writeFile(shots + '/edge-source.png', a)
              await writeFile(shots + '/edge-full.png', b)
            }
            assert.ok(
              a.equals(b),
              'Italic edge clipped on ' +
                w +
                ' ' +
                id +
                (item === title ? ' in title' : ' on rail'),
            )
          }
        }
      }
    }
    await p.close()
  }
  console.log('Both title edges, two-line names and italic rail ink passed.')
} finally {
  await browser?.close()
  await server.close()
}
