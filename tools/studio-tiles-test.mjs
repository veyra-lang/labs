// Start on the project chooser, draw an actual crossing, reload the map,
// then play through Studio without calling any private editor API.
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { strict as assert } from 'node:assert'
import { TileMap } from '../packages/engine/tiles/index.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { load } from '../src/index.mjs'
const base = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/visual-review/tiles'
mkdirSync(out, { recursive: true })
const checks = process.argv.includes('--short')
  ? [
      [1280, 790],
      [320, 568],
    ]
  : [
      [1440, 900],
      [1024, 768],
      [844, 390],
      [390, 844],
      [320, 568],
    ]
for (const driver of [chromium, webkit]) {
  const browser = await driver.launch({ headless: true })
  try {
    for (const [width, height] of checks) {
      const legacy = width < 390 || width === 844,
        touch = width < 850
      const tag = driver.name() + '-' + width + (legacy ? '-legacy' : '-direct')
      const p = await browser.newPage({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
        deviceScaleFactor: 1,
      })
      p.setDefaultTimeout(10500)
      const errors = []
      p.on('pageerror', err => errors.push(err.message))
      const id = n => p.locator('#tile-' + n)
      const click = async target => (touch ? target.tap() : target.click())
      const get = async name => {
        const [file] = await Promise.all([p.waitForEvent('download'), click(id(name))])
        return read(await file.path(), 'utf8')
      }
      const waitPass = async value =>
        p.waitForFunction(
          ok => document.getElementById('tile-pass')?.className === (ok ? 'ok' : 'warn'),
          value,
        )
      async function checkLayout() {
        assert.equal(await id('window').evaluate(el => el.scrollWidth > el.clientWidth + 1), false)
        assert.equal(
          await id('window').evaluate(el =>
            [...el.querySelectorAll('button')]
              .filter(n => n.offsetWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.textContent)
              .join(','),
          ),
          '',
        )
      }
      try {
        await p.goto(base + 'studio/start.html#orchard' + (legacy ? '/en' : ''))
        await click(p.locator('#make-map'))
        await waitPass(true)
        await id('preview').locator('canvas').waitFor()
        await checkLayout()
        await p.screenshot({ path: out + '/' + tag + '-ready.png' })
        assert((await id('result').innerText()).includes('3/3'))
        if (await id('check').isVisible()) {
          await click(id('check'))
          await p.screenshot({ path: out + '/' + tag + '-trial.png' })
        }
        for (const preset of ['night', 'climb']) {
          await id('template').selectOption(preset)
          await waitPass(true)
          assert((await id('metrics').innerText()).includes(preset === 'night' ? '208' : '625'))
        }
        await id('template').selectOption('blank')
        await waitPass(false)
        assert(await id('play').isDisabled())
        assert(await id('tape').isDisabled())
        if (await id('check').isVisible()) await click(id('check'))
        await p.screenshot({ path: out + '/' + tag + '-gap.png' })
        await id('grid').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        const b = await id('grid').boundingBox()
        const x = i => b.x + (b.width * (i + 0.5)) / 24
        const z = j => b.y + (b.height * (j + 0.5)) / 16
        if (touch) for (let i = 6; i < 18; i++) await p.touchscreen.tap(x(i), z(8))
        else {
          await p.mouse.move(x(5), z(8))
          await p.mouse.down()
          await p.mouse.move(x(18), z(8), { steps: 6 })
          await p.mouse.up()
        }
        await waitPass(true)
        await id('grid').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        if (!touch) {
          await click(id('undo'))
          await waitPass(false)
          await click(id('redo'))
          await waitPass(true)
        }
        await id('zoom').selectOption('3')
        assert(await id('pan').isEnabled())
        await click(id('pan'))
        assert.equal(await id('pan').getAttribute('aria-pressed'), 'true')
        await id('zoom').selectOption('1')
        assert(await id('pan').isDisabled())
        await checkLayout()
        const json = await get('export'),
          data = JSON.parse(json)
        const map = new TileMap(data)
        assert.equal(map.summary().land, 36)
        const expected = map.verify()
        assert.equal(expected.steps, 602)
        const src = await get('source')
        assert.equal(src, map.program())
        // The drag recolours the first sand cell at x=18. Touch stops at x=17.
        assert.equal(map.summary().slabs.length, touch ? 3 : 5)
        assert.equal(load(src).call('main'), map.summary().slabs.length)
        const tape = JSON.parse(await get('tape'))
        assert.deepEqual(tape, expected.replay)
        const scene = Stage.fromReplay(tape)
        assert(scene.won)
        scene.dispose()
        await id('template').selectOption('night')
        await waitPass(true)
        await id('file').setInputFiles({
          name: 'chart.tiles.json',
          mimeType: 'application/json',
          buffer: Buffer.from(json),
        })
        await p.waitForFunction(
          () => document.getElementById('tile-name')?.value === 'New crossing',
        )
        await waitPass(true)
        await id('file').setInputFiles({
          name: 'bad.json',
          mimeType: 'application/json',
          buffer: Buffer.from('{"name":0}'),
        })
        await p.waitForFunction(() =>
          document.getElementById('tile-saved').classList.contains('tile-error'),
        )
        assert.equal(await get('export'), json)
        await click(id('play'))
        await p.locator('#finish').waitFor({ timeout: 38000 })
        assert.equal(await p.locator('#projectName').innerText(), map.name)
        await p.screenshot({ path: out + '/' + tag + '-finish.png' })
        assert.deepEqual(errors, [])
        console.log(
          tag,
          expected.steps,
          'verified inputs, three files, invalid import and player finish',
        )
      } catch (e) {
        console.error(tag, errors, (await p.locator('body').innerText()).slice(-490))
        await p.screenshot({ path: out + '/' + tag + '-issue.png' })
        throw e
      } finally {
        await p.close()
      }
    }
  } finally {
    await browser.close()
  }
}
