// Compare the visible count, downloadable program and glTF triangle data.
import { chromium, webkit } from 'playwright-core'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import validator from 'gltf-validator'
import { load } from '../src/index.mjs'
const out = '.tmp/visual-review/sculpt'
mkdirSync(out, { recursive: true })
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    headless: true,
    ...(engine === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const [w, h, fallback] of [
      [1440, 900],
      [390, 844],
      [320, 568, true],
    ]) {
      const touch = w < 500
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: touch,
        hasTouch: touch,
        acceptDownloads: true,
      })
      const tag = engine.name() + '-' + w
      const errors = []
      p.setDefaultTimeout(9200)
      p.on('pageerror', e => errors.push(String(e.message)))
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(-460))
      })
      if (fallback)
        await p.addInitScript(() => {
          const f = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (name, ...args) {
            return name === 'webgl2' ? null : f.call(this, name, ...args)
          }
        })
      const el = id => p.locator('#arch-' + id)
      const click = button => (touch ? button.tap() : button.click())
      const tool = name => click(p.locator('[data-tool="' + name + '"]'))
      const count = async () => Number((await el('count').innerText()).replace(/\D/g, ''))
      const arch = p.locator('#arch')
      const download = async id => {
        const wait = p.waitForEvent('download')
        await click(el(id))
        const d = await wait
        return read(await d.path())
      }
      const shot = async label => {
        await p.evaluate(() => document.fonts.ready)
        await p.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
      }
      await p.goto(base + 'guide/volume.html')
      await p.waitForSelector('#sculpt[aria-busy="false"]')
      await shot('open')
      if (!(await el('load').isHidden())) console.error(await el('load').innerText())
      assert.equal(await count(), 7328)
      const kind = await arch.getAttribute('data-surface')
      if (fallback) assert.equal(kind, 'canvas')
      assert.deepEqual(errors, [])
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await p.locator('#sculpt').scrollIntoViewIfNeeded()
      await tool('carve')
      const hit = async (x, y) => {
        await arch.scrollIntoViewIfNeeded()
        const { width, height } = await arch.boundingBox()
        const options = { position: { x: width * x, y: height * y } }
        if (touch) await arch.tap(options)
        else await arch.click(options)
      }
      await hit(0.5, 0.31)
      const carved = await count()
      assert.notEqual(carved, 7328)
      const stats = (await el('chunks').innerText()).match(/\d+/g).map(Number)
      assert(stats[0] > 0 && stats[0] < stats[1])
      await shot('carve')
      await click(el('undo'))
      assert.equal(await count(), 7328)
      await tool('ball')
      await hit(0.5, 0.31)
      await tool('carve')
      await hit(0.4, 0.42)
      await el('radius').press('ArrowRight')
      assert.equal(await el('size').innerText(), '7.5')
      const result = [],
        geometry = new Set()
      for (const mode of [1, 0, 2]) {
        await el('style').selectOption(String(mode))
        const n = await count()
        const src = (await download('vey')).toString('utf8')
        assert.match(src, /Reef\.carve/)
        assert.equal(load(src).call('main'), n, src)
        const glb = await download('glb')
        const report = await validator.validateBytes(new Uint8Array(glb))
        assert.equal(report.issues.numErrors, 0)
        const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'))
        const actual = model.meshes
          .flatMap(m => m.primitives)
          .reduce(
            (sum, g) => sum + model.accessors[g.indices ?? g.attributes.POSITION].count / 3,
            0,
          )
        assert.equal(actual, n)
        geometry.add(
          glb.subarray(28 + glb.readUInt32LE(12), 156 + glb.readUInt32LE(12)).toString('hex'),
        )
        result.push(n)
      }
      // Blocks and smooth can use the same topology. Verify the geometry itself.
      assert.equal(geometry.size, 3)
      assert(result[0] < result[1])
      await click(el('reset'))
      await arch.press('ArrowLeft')
      await tool('carve')
      await arch.press('ArrowRight')
      await arch.press('Enter')
      assert.notEqual(await count(), 7328)
      await click(el('reset'))
      assert.equal(await count(), 7328)
      await el('radius').press('Home')
      assert.equal(await el('size').innerText(), '0')
      assert.equal(load((await download('vey')).toString()).call('main'), await count())
      assert.deepEqual(errors, [])
      console.log(tag, kind, carved, stats, result)
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
