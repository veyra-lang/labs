import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { load, compile } from '../src/index.mjs'
import { sampleScene, sceneSources, Stage } from '../packages/engine/index.mjs'
import { trackSource } from '../packages/engine/motion.mjs'
const args = process.argv.slice(2)
const base = args.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const dir = '.tmp/motion'
const issues = []
mkdirSync(dir, { recursive: true })
for (const e of [chromium, webkit]) {
  const browser = await e.launch({
    headless: true,
    ...(e === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const width of [1440, 900, 390, 320]) {
      if (args.includes('--first') && width !== 1440) continue
      const mobile = width < 500
      const page = await browser.newPage({
        viewport: { width, height: mobile ? 840 : 945 },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: true,
      })
      const name = e.name() + width
      page.setDefaultTimeout(7500)
      page.on('pageerror', err => {
        console.log(err.message)
        issues.push([name, err.message])
      })
      const press = async s => (mobile ? page.locator(s).tap() : page.locator(s).click())
      const wait = () =>
        page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
      const get = async id => {
        const [download] = await Promise.all([page.waitForEvent('download'), press('#' + id)])
        return read(await download.path())
      }
      const snapshot = async id => page.screenshot({ path: dir + '/' + name + '-' + id + '.png' })
      const out = async id => {
        await press('#export')
        return get(id)
      }
      try {
        if (width === 320)
          await page.addInitScript(() => {
            const get = HTMLCanvasElement.prototype.getContext
            HTMLCanvasElement.prototype.getContext = function (t, ...a) {
              return t === 'webgl2' ? null : get.call(this, t, ...a)
            }
          })
        await page.goto(base + 'studio/index.html#orchard/' + (width === 320 ? 'ru' : 'en'))
        await page.locator('#canvas canvas').waitFor()
        await wait()
        await page.evaluate(axe)
        await press('#animate')
        await page.locator('#pathPreview canvas').waitFor()
        await wait()
        await snapshot('lift')
        assert.equal(await page.inputValue('#pathTarget'), 'quay')
        assert.equal(await page.inputValue('#pathY'), '2')
        assert.equal(await page.inputValue('#pathSeek'), '156')
        const audit = await page.evaluate(async () =>
          (
            await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
          ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
        )
        if (audit.length) issues.push([name, 'accessibility', audit])
        const overflow = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              '#animation,.path-editor,.path-form,.path-bottom,.path-inner,#viewportTools',
            ),
          ]
            .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
            .map(el => [el.id || el.className, el.clientWidth, el.scrollWidth]),
        )
        if (overflow.length) issues.push([name, 'layout', overflow])
        await press('#pathPlay')
        await page.waitForFunction(() => +document.getElementById('pathSeek').value !== 156)
        await press('#pathPlay')
        await press('#pathArc')
        await wait()
        await snapshot('arc')
        const chart = await page.locator('#pathChart').boundingBox()
        if (!mobile) {
          const x = chart.x + 50 + ((chart.width - 66) * 90) / 196
          const y = chart.y + 13 + ((chart.height - 36) * (4 - 2.4)) / 5
          await page.mouse.move(x, y)
          await page.mouse.down()
          await page.mouse.move(x + 18, y + 28, { steps: 5 })
          await page.mouse.up()
          await wait()
          assert.notEqual(await page.inputValue('#pathY'), '2.4')
          await press('#pathUndo')
          assert.equal(await page.inputValue('#pathY'), '2.4')
          await wait()
          // Locate the highlighted key in the raster overlay, as a player
          // would. Drag in the scene, then undo the edit in the chart.
          const point = await page.locator('#pathTrail').evaluate(el => {
            const { width: w, height: h } = el
            const box = el.getBoundingClientRect()
            const bytes = el.getContext('2d').getImageData(0, 0, w, h).data
            let x = 0,
              y = 0,
              n = 0
            for (let i = 0; i < bytes.length; i += 4)
              if (
                bytes[i] === 255 &&
                bytes[i + 1] === 135 &&
                bytes[i + 2] === 82 &&
                bytes[i + 3] === 255
              ) {
                x += (i / 4) % w
                y += Math.floor(i / 4 / w)
                n++
              }
            return [box.x + ((x / n) * box.width) / w, box.y + ((y / n) * box.height) / h]
          })
          assert.ok(point.every(Number.isFinite))
          await page.mouse.move(...point)
          await page.mouse.down()
          await page.mouse.move(point[0], point[1] + 24, { steps: 4 })
          await page.mouse.up()
          assert.ok(Number(await page.inputValue('#pathY')) < 2.4)
          await press('#pathUndo')
          assert.equal(await page.inputValue('#pathY'), '2.4')
        } else {
          await page.touchscreen.tap(chart.x + chart.width * 0.25, chart.y + chart.height * 0.5)
          await wait()
          assert.notEqual(await page.inputValue('#pathSeek'), '90')
        }
        await press('#pathAdd')
        assert.equal(await page.locator('#pathWhich option').count(), 4)
        await press('#pathRemove')
        assert.equal(await page.locator('#pathWhich option').count(), 3)
        await press('#pathCancel')
        assert.deepEqual(JSON.parse(await out('saveScene')), sampleScene('orchard'))
        await press('#animate')
        await press('#pathFerry')
        await page.fill('#pathX', '3.25')
        await page.locator('#pathX').blur()
        await page.locator('#pathEase').selectOption('smooth')
        await press('#pathCode')
        const path = (await get('pathSave')).toString()
        assert.equal((await page.locator('#pathText').textContent()).trim(), path.trim())
        assert.equal(load(path).call('Motion_x_at', 2.3), 3.25)
        await snapshot('code')
        await press('#pathBack')
        await press('#pathApply')
        await page.locator('#animation').waitFor({ state: 'hidden' })
        const data = await out('saveScene'),
          scene = JSON.parse(data)
        const target = scene.nodes.find(n => n.id === 'quay')
        assert.equal(target.track.keys[2].x, 3.25)
        assert.equal(trackSource(target.track), path.trim())
        const archive = unzipSync(await out('zip'))
        assert.ok(archive['engine/motion.mjs'])
        assert.deepEqual(JSON.parse(strFromU8(archive['scene.json'])), scene)
        assert.deepEqual(
          Buffer.from(archive['game.wasm']),
          Buffer.from(
            compile(sceneSources(scene), { maxBytes: 1048576, fuel: 300000, simd: false }).bytes,
          ),
        )
        const html = (await out('saveGame')).toString()
        assert.equal(html, strFromU8(archive['index.html']))
        const embedded = JSON.parse(html.match(/id="data">([^<]+)<\/script>/)[1])
        assert.deepEqual(embedded.scene, scene)
        const game = new Stage(scene)
        for (let i = 0; i < 276; i++) game.step(0)
        const slot = game.objects.findIndex(n => n.id === 'quay')
        assert.equal(game.vm.arrays['item.x'][slot], 4.5)
        game.dispose()
        const chosen = page.waitForEvent('filechooser')
        await press('#projects')
        await press('#load')
        await (
          await chosen
        ).setFiles({ name: 'path.json', mimeType: 'application/json', buffer: data })
        await page.locator('#modal').waitFor({ state: 'hidden' })
        await press('#animate')
        await page.locator('#pathPreview canvas').waitFor()
        assert.equal(await page.inputValue('#pathTarget'), 'quay')
        assert.equal(await page.inputValue('#pathX'), '3.25')
        await press('#pathClear')
        assert.deepEqual(JSON.parse(await out('saveScene')), sampleScene('orchard'))
        console.log(name, 'passed')
      } catch (err) {
        console.log(name, String(err).slice(0, 420))
        await snapshot('fail')
        issues.push([name, err.message.slice(0, 240)])
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
}
console.log(JSON.stringify(issues))
if (issues.length) process.exitCode = 1
