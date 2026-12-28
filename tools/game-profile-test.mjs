// Check visible timings and the frame selected in the silent video. Includes
// custom local files, rejected input and a byte-for-byte export check.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { combine } from '../web/benchmarks/profile.mjs'
const data = JSON.parse(read('results/game-frames.json'))
const dir = '.tmp/frames/'
mkdirSync(dir, { recursive: true })
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const url = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  try {
    for (const width of [1440, 390, 320]) {
      const touch = width < 600,
        tag = driver.name() + '-' + width
      const ctx = await browser.newContext({
        hasTouch: touch,
        isMobile: touch,
        viewport: { width, height: touch ? (width === 320 ? 568 : 844) : 925 },
      })
      const issues = []
      async function openGame() {
        const p = await ctx.newPage()
        p.on('pageerror', err => issues.push(err.message))
        p.on('request', req => {
          if (
            !req.url().startsWith(url) &&
            !req.url().startsWith('blob:') &&
            !req.url().startsWith('data:')
          )
            issues.push('External request')
        })
        p.setDefaultTimeout(10800)
        await p.goto(url + 'benchmarks/frames.html')
        await p.evaluate(() => document.fonts.ready)
        return p
      }
      let p = await openGame()
      const id = name => p.locator('#' + name)
      const click = async selector => {
        const el = p.locator(selector)
        return touch ? el.tap() : el.click()
      }
      const download = async key => {
        const [file] = await Promise.all([p.waitForEvent('download'), click('#' + key)])
        return read(await file.path(), 'utf8')
      }
      const ready = async () => {
        await p.waitForFunction(() => {
          const film = document.getElementById('film'),
            slider = document.getElementById('seek')
          return (
            film.readyState >= 2 &&
            !film.seeking &&
            Math.floor(film.currentTime * 30) === Number(slider.value)
          )
        })
      }
      const sync = async expected => {
        await ready()
        const chosen = Number(await id('seek').inputValue())
        assert.equal(chosen, expected)
        assert.equal(Number(await id('video-seek').inputValue()), chosen)
        assert.equal(await id('film').evaluate(f => f.muted), true)
        const drawn = await id('film').evaluate(f => {
          const c = document.createElement('canvas')
          c.width = 64
          c.height = 36
          const g = c.getContext('2d')
          g.drawImage(f, 0, 0, 64, 36)
          return new Set(new Uint32Array(g.getImageData(0, 0, 64, 36).data.buffer)).size
        })
        assert(drawn > 20, 'Empty movie frame')
        assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
      }

      try {
        await sync(41)
        await p.screenshot({ path: dir + tag + '.png', fullPage: true })
        if (driver === chromium) {
          await p.evaluate(axe)
          const audit = await p.evaluate(async () =>
            (
              await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
            ).violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
          )
          assert.deepEqual(audit, [])
        }
        let count = 0
        // Exercise two games per visit, including switching the selected
        // series. Keep the local-file test independent of the public samples.
        for (const [i, game] of data.games.entries()) {
          if (i && i % 2 === 0) {
            await p.close()
            p = await openGame()
          }
          await click('[data-game="' + game.id + '"]')
          const report = combine(game.runs)
          const starting = game.id === 'orchard' ? 41 : Math.floor(report.samples.length / 2)
          await sync(starting)
          assert.equal(await id('paint-cost').isVisible(), report.renderer === 'Quartz')
          if (report.renderer === 'Quartz') {
            assert.equal(await id('paint-rows').locator('i').count(), 2)
            assert(
              (await id('cache-summary').textContent()).includes(
                'tick ' + report.samples[starting].tick + ',',
              ),
            )
          }
          assert.deepEqual(JSON.parse(await download('save-profile')), report)
          if (game.id === 'orchard') {
            await click('#roll')
            await p.waitForFunction(
              n => Number(document.getElementById('seek').value) > n,
              starting,
            )
            await click('#roll')
            assert(await id('film').evaluate(f => f.paused))
          }
          await click('[data-channel="logicMs"]')
          await id('choose-run').selectOption('2')
          const costs = game.runs[2].samples.map(a => a.logicMs / a.steps)
          const peak = costs.indexOf(Math.max(...costs))
          await click('#slowest')
          await sync(peak)
          assert.equal(
            await id('open-game').getAttribute('href'),
            '../studio/start.html#' + game.id + '/en/tick/' + report.samples[peak].tick,
          )
          await click('#review-tick')
          await sync(peak)
          assert(await id('video-seek').evaluate(el => document.activeElement === el))
          if (report.storage) {
            await click('#memory-note summary')
            const values = (await id('frame-storage').locator('dd').allTextContents()).map(s =>
              Number(s.replace(/[^0-9]/g, '')),
            )
            assert.deepEqual(values, [
              report.storage.simulation,
              report.storage.board,
              ...(report.renderer === 'Metal' && !report.storage.drawingCache
                ? []
                : [report.storage.drawingCache]),
            ])
            await click('#memory-note summary')
          }
          assert.equal(await id('grid').locator('tr').count(), costs.length)
          assert.match(
            await id('caption').textContent(),
            new RegExp('tick ' + report.samples[peak].tick + '\\b'),
          )
          assert.deepEqual(JSON.parse(await download('save-profile')), game.runs[2])
          const csv = (await download('save-curve')).trim().split('\n').slice(1)
          assert.equal(csv.length, costs.length)
          for (const [i, row] of csv.entries()) {
            const r = game.runs[2].samples[i]
            assert.deepEqual(row.split(',').map(Number), [
              r.tick,
              r.steps,
              r.logicMs,
              r.frameDataMs,
              r.drawMs,
              r.shapes,
              r.nodes,
              r.events,
            ])
          }
          count += csv.length
        }
        assert.equal(count, 880)
        const file = data.games[1].runs[3],
          source = JSON.stringify(file)
        const network = []
        await ctx.route(/^https?:/, route => {
          network.push(route.request().url())
          return route.abort()
        })
        async function open(json) {
          const [sel] = await Promise.all([p.waitForEvent('filechooser'), click('#open-profile')])
          await sel.setFiles({
            name: 'profile.json',
            mimeType: 'application/json',
            buffer: Buffer.from(json),
          })
        }
        await open(source)
        await id('no-film').filter({ hasText: 'Your recording' }).waitFor()
        assert.deepEqual(JSON.parse(await download('save-profile')), file)
        const invalid = JSON.parse(source)
        invalid.samples[0].tick = 666
        await open(JSON.stringify(invalid))
        await id('file-error').waitFor()
        assert.match(await id('file-error').textContent(), /Recorded steps/)
        assert.deepEqual(JSON.parse(await download('save-profile')), file)
        const shots = process.argv.find(s => s.startsWith('--capture='))?.slice(10)
        if (shots) {
          const snap = JSON.parse(read(shots + '/run.json'))
          const list = snap.samples.map(r => shots + '/' + String(r.tick).padStart(6, '0') + '.png')
          const openFiles = async files => {
            const [sel] = await Promise.all([p.waitForEvent('filechooser'), click('#open-profile')])
            await sel.setFiles([shots + '/run.json', ...files])
          }
          await openFiles(list)
          await id('pictured').waitFor()
          assert.equal(await id('paint-cost').isVisible(), false)
          for (const [name, number] of [
            ['Home', 0],
            ['End', list.length - 1],
            ['ArrowLeft', list.length - 2],
          ]) {
            await id('video-seek').press(name)
            await p.waitForFunction(t => {
              const el = document.getElementById('pictured')
              return !el.hidden && el.alt.endsWith(' ' + t) && el.naturalWidth > 0
            }, snap.samples[number].tick)
            assert.equal(await id('pictured').evaluate(el => el.naturalHeight), snap.height)
            assert.equal(Number(await id('seek').inputValue()), number)
          }
          assert.deepEqual(JSON.parse(await download('save-profile')), snap)
          snap.images[0] = 'd'.repeat(64)
          const [sel] = await Promise.all([p.waitForEvent('filechooser'), click('#open-profile')])
          await sel.setFiles([
            {
              name: 'run.json',
              mimeType: 'application/json',
              buffer: Buffer.from(JSON.stringify(snap)),
            },
            { name: list[0].split('/').at(-1), mimeType: 'image/png', buffer: read(list[0]) },
          ])
          await id('no-film').filter({ hasText: 'Open run.json together' }).waitFor()
          await id('video-seek').press('Home')
          await id('no-film').filter({ hasText: 'does not match' }).waitFor()
          assert(await id('pictured').isHidden())
        }
        assert.deepEqual(network, [])
        assert.deepEqual(issues, [])
        console.log(
          tag,
          count,
          'rows, all games, both exports, local files',
          shots ? 'with checked PNGs' : '',
        )
      } catch (e) {
        console.error(
          tag,
          await id('film').evaluate(v => ({
            status: v.readyState,
            time: v.currentTime,
            src: v.currentSrc,
            error: v.error?.message,
          })),
          issues,
        )
        await p.screenshot({ path: dir + tag + '-issue.png' })
        throw e
      } finally {
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
  }
}
