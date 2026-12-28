// Take stills from the actual game renderer. "play" uses the shipping UI.
// "arena" and "hero" are the title camera with the controls layer omitted.
import { chromium } from 'playwright-core'
import { buildArcade } from '../web/arcade/build.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const work = resolve('.tmp/arcade28/press')
const out = join(work, 'stills')
mkdirSync(out, { recursive: true })
const maps = process.argv.slice(2).map(Number)
const selected = maps.length ? maps : [0, 1, 2, 3, 4, 5]
await buildArcade(work, { inspect: true })
const local = pathToFileURL(join(work, 'arcade', 'index.html')).href
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'darwin' ? { channel: 'chromium', args: ['--use-angle=metal'] } : {}),
})
const details = []
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  })
  page.on('pageerror', err => console.error(err.message))
  for (const id of selected) {
    const skin = [0, 1, 2, 4, 0, 1][id],
      gun = [0, 4, 2, 1, 3, 5][id]
    await page.goto(local + '?map=' + id + '&mode=0&skin=' + skin + '&gun=' + gun + '&lang=en')
    await page.waitForFunction(() => window.riot?.c.phase === 'menu')
    await page.evaluate(() => riot.view.style(3))
    await page.waitForTimeout(540)
    await page.screenshot({ path: join(out, 'menu-' + id + '.png') })
    for (const kind of ['arena', 'hero']) {
      const data = await page.evaluate(
        ([clear, skin, gun]) => {
          riot.view.draw(2150, { clear, skin, gun, reduced: true, spin: 0 })
          return riot.canvas.toDataURL().split(',')[1]
        },
        [kind === 'arena', skin, gun],
      )
      writeFileSync(join(out, kind + '-' + id + '.png'), Buffer.from(data, 'base64'))
    }
    await page.locator('[data-act="play"]').click()
    await page.waitForFunction(() => riot.c.phase === 'play' && riot.vm.s.clock > 8)
    await page.keyboard.down('KeyW')
    for (let n = 0; n < 3; n++) {
      if (n === 1) {
        await page.keyboard.press('Space')
        await page.keyboard.down('KeyZ')
      }
      await page.waitForTimeout([380, 620, 930][n])
      const record = await page.evaluate(() => ({
        map: riot.vm.s.area,
        mode: riot.vm.s.mode,
        tick: riot.vm.s.clock,
        shots: riot.vm.a.player.shots[0],
        x: riot.vm.a.player.x[0],
        y: riot.vm.a.player.y[0],
        z: riot.vm.a.player.z[0],
        size: riot.view.dimensions,
      }))
      const name = 'play-' + id + '-' + n + '.png'
      await page.screenshot({ path: join(out, name) })
      details.push({ name, ...record })
    }
    await page.keyboard.up('KeyW')
    await page.keyboard.up('KeyZ')
    console.log('Captured map', id)
  }
  writeFileSync(join(work, 'stills.json'), JSON.stringify(details, null, 2))
} finally {
  await browser.close()
}
