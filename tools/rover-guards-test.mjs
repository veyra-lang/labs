// Local, disposable browser. Render the same tread shape in all nine body styles.
import { chromium, webkit } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import assert from 'node:assert/strict'
const opt = name => process.argv.find(v => v.startsWith('--' + name + '='))?.split('=')[1]
const apple = process.argv.includes('--webkit')
const server = await preview({ site: opt('from'), lab: true })
const shots = opt('shots')
if (shots) await mkdir(shots, { recursive: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({ viewport: { width: 1140, height: 740 } })
  const errors = []
  p.on('pageerror', e => {
    errors.push(e.name)
    console.log(e.message.slice(0, 100))
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.screen === 'home')
  await p.evaluate(
    async kinds => {
      rally.profile.credits = 24000
      rally.profile.settings.muted = true
      rally.profile.settings.reduced = true
      rally.pack.profile.seen.name = true
      const g = rally.pack.garage
      for (const kind of kinds)
        if (!g.of(kind) && !(await g.buy(kind)).ok) throw Error('Could not build ' + kind)
    },
    KINDS.map(k => k.id),
  )
  for (const tire of ['tracks', 'road'])
    for (const { id } of KINDS) {
      await p.evaluate(
        async ({ id, tire }) => {
          const g = rally.pack.garage
          const rover = g.of(id)
          Object.assign(rover.build, {
            tire,
            kit: 4,
            engine: 'v8',
            stage: 2,
            turbine: 2,
            tank: 2,
            wing: 1,
          })
          if (!(await g.drive(id))) throw Error('No drive')
          g.keep()
          rally.go('home')
          rally.go('player')
          rally.pack.acts['inspect-rover']()
        },
        { id, tire },
      )
      const scope = p.locator('.rover-scope canvas[data-drawn]')
      await scope.waitFor()
      await p.waitForTimeout(140)
      if (shots)
        await scope.screenshot({ path: shots + '/' + tire + '-' + id + '.jpg', quality: 90 })
      await p.keyboard.press('Escape')
      await p.locator('.rover-scope').waitFor({ state: 'detached' })
      assert.deepEqual(errors, [])
      console.log(tire, id)
    }
} finally {
  await browser?.close()
  await server.close()
}
