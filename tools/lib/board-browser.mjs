// Feed a compact recording saved by the Mac player to Studio, then compare
// the full recording exported by the browser including every input word.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { join } from 'node:path'
import { readFileSync as read } from 'node:fs'

async function verify(engine, base, folder, names, mobile) {
  const browser = await engine.launch({ headless: true })
  const tag = engine.name() + (mobile ? ' touch' : ' mouse')
  try {
    for (const name of names) {
      const ctx = await browser.newContext({
        hasTouch: mobile,
        isMobile: mobile,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        acceptDownloads: true,
      })
      const failures = []
      const p = await ctx.newPage()
      p.on('pageerror', err => failures.push(err.message))
      p.setDefaultTimeout(7500)
      const input = JSON.parse(read(join(folder, name + '-take.json')))
      const hit = id => (mobile ? p.locator('#' + id).tap() : p.locator('#' + id).click())
      await p.goto(base + 'studio/play.html#' + name + '/' + (mobile ? 'ru' : 'en'))
      await p.locator('#workspace[data-ready=true]').waitFor()
      // WebKit's synthetic offline switch also prevents File.text() on a local
      // file selection. Refuse all actual network requests and count attempts.
      const requests = []
      await ctx.route(/^https?:/, route => {
        requests.push(route.request().url())
        return route.abort()
      })
      await hit('projects')
      const [picker] = await Promise.all([p.waitForEvent('filechooser'), hit('load')])
      await picker.setFiles({
        name: 'recording.json',
        mimeType: 'application/json',
        buffer: read(join(folder, name + '-check.json')),
      })
      await p.bringToFront()
      await p
        .locator('#result')
        .waitFor({ timeout: 20000 + Math.ceil((input.state.tick / input.project.hz) * 1600) })
        .catch(async err => {
          console.log(
            tag,
            name,
            failures,
            await p.locator('#message,#menuError,#diagnostic,#outcome').allTextContents(),
            await p.inputValue('#seek'),
          )
          await p.screenshot({ path: join(folder, engine.name() + '-' + name + '-issue.png') })
          throw err
        })
      assert.match(await p.textContent('#outcome'), /You won|Победа/)
      assert.match(await p.textContent('#message'), /recorded state matches|Состояние совпало/)
      await hit('publish')
      const [file] = await Promise.all([p.waitForEvent('download'), hit('saveRecording')])
      assert.deepEqual(JSON.parse(read(await file.path())), input)
      assert.deepEqual(failures, [])
      assert.deepEqual(requests, [])
      console.log(
        tag,
        name,
        input.state.tick,
        'ticks from the native view. All input, logic and observations match.',
      )
      await ctx.close()
    }
  } finally {
    await browser.close()
  }
}
export async function desktopBrowser(base, folder, names) {
  for (const mobile of [false, true])
    await Promise.all([chromium, webkit].map(b => verify(b, base, folder, names, mobile)))
}
