// node tools/rover-room-test.mjs --from=site [--webkit] [--shots=directory]
// The WAVs come from the lab's own post-limiter tap. No microphone, music
// or page capture. The test deliberately keeps the dry source settings fixed.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const root = arg('shots'),
  apple = process.argv.includes('--webkit')
if (root) await mkdir(root, { recursive: true })
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 260))
  })
  p.setDefaultTimeout(25000)
  await p.goto(server.url)
  await firstDrive(p)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.pack.profile.music = 0
  })
  const tap = s => p.locator(s).first().tap()
  const button = name => tap('[data-cmd="' + name + '"]')
  const select = (name, value) => p.locator('[data-param="' + name + '"]').selectOption(value)
  const shot = async name => root && p.screenshot({ path: root + '/' + name + '.jpg', quality: 94 })
  for (const k of ['settings', 'settings:audio']) await tap('[data-act="' + k + '"]')
  for (let n = 0; n < 15; n++) await tap('[data-diagnostics-entry]')
  await tap('[data-act=sound-lab]')
  await p.locator('[data-cmd=preset]').selectOption('crossing')
  await tap('[data-tab=space]')
  await button('listen')
  await p.waitForFunction(() =>
    document.querySelector('[data-show=room]')?.textContent.includes(' ms'),
  )
  const read = () => p.locator('[data-show=room]').textContent()
  const bus = await p.evaluate(() => rally.pack.sound.field())
  console.log('Game return', bus.kind)
  assert.equal(bus.kind, 'field')
  await select('place', 'tunnel')
  await button('copy')
  await tap('[data-slot="1"]')
  await select('place', 'garage')
  await tap('[data-slot="0"]')
  assert.equal(await p.locator('[data-param=place]').inputValue(), 'tunnel')
  await button('dry')
  await p.waitForFunction(() =>
    document.querySelector('[data-show=room]')?.textContent.includes('Direct only'),
  )
  await button('dry')
  await p.waitForFunction(() =>
    document.querySelector('[data-show=room]')?.textContent.includes('Tunnel'),
  )
  await shot('space')
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [768, 1024],
    [1180, 820],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    const issues = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.sl-room,.sl-room output,.sl-panel,.sl-panel button,.sl-panel input,.sl-panel select',
        ),
      ]
        .filter(
          n =>
            n.scrollWidth > n.clientWidth + 2 || n.getBoundingClientRect().right > innerWidth + 1,
        )
        .map(n => n.className || n.tagName),
    )
    assert.deepEqual(issues, [], width + 'px')
    await shot('space-' + width)
  }
  for (const site of ['open', 'street', 'gallery', 'tunnel', 'hangar', 'garage', 'tour']) {
    await select('place', site)
    await p.waitForTimeout(280)
    console.log(site, (await read()).replace('\n', ' '))
    assert.ok((await read()).includes(' ms'))
  }
  async function take(name) {
    await button('record')
    await p.waitForTimeout(840)
    await tap('[data-hit=knock]')
    await p.waitForFunction(
      () => document.querySelector('[data-cmd=record]')?.textContent === 'Save WAV',
    )
    const pending = p.waitForEvent('download')
    await button('record')
    const data = await readFile(await (await pending).path())
    assert.equal(data.toString('ascii', 0, 4), 'RIFF')
    assert.equal(data.readUInt16LE(22), 2)
    const rate = data.readUInt32LE(24)
    assert.equal(data.length, 44 + 16 * rate)
    let peak = 0,
      energy = 0,
      side = 0
    for (let i = 44; i < data.length; i += 4) {
      const x = data.readInt16LE(i) / 32768,
        y = data.readInt16LE(i + 2) / 32768
      peak = Math.max(peak, Math.abs(x), Math.abs(y))
      energy += x * x + y * y
      side += (x - y) ** 2
    }
    const rms = Math.sqrt(energy / (8 * rate))
    assert.ok(peak < 0.983 && rms > 0.0001)
    console.log(name, JSON.stringify({ rate, peak, rms, side: side / energy }))
    if (root) await writeFile(root + '/' + name + '.wav', data)
  }
  await p.locator('[data-cmd=preset]').selectOption('sprint')
  await select('motion', 'hold')
  await select('place', 'tunnel')
  await button('dry')
  await p.waitForTimeout(620)
  await take('direct')
  await button('dry')
  await p.waitForTimeout(620)
  await take('tunnel')
  await select('place', 'garage')
  await p.waitForTimeout(620)
  await take('garage')
  await button('exit')
  assert.deepEqual(errors, [])
  await p.close()
} finally {
  await browser?.close()
  await server.close()
}
