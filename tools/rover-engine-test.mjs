// node tools/rover-engine-test.mjs --from=site [--desktop] [--webkit] [--audio] [--shots=directory]
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { ENGINES } from '../web/rover-pack/upgrades.mjs'
const arg = key => process.argv.find(x => x.startsWith('--' + key + '='))?.slice(key.length + 3)
const apple = process.argv.includes('--webkit'),
  desktop = process.argv.includes('--desktop')
const shots = arg('shots')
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
  const viewport = desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 }
  const p = await browser.newPage({
    viewport,
    hasTouch: !desktop,
    isMobile: !desktop,
    deviceScaleFactor: 1,
  })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 260))
  })
  p.setDefaultTimeout(19000)
  const tap = s => p.locator(s).first()[desktop ? 'click' : 'tap']()
  const act = name => tap('[data-act="' + name + '"]:visible')
  const btn = name => tap('.sound-lab [data-cmd="' + name + '"]')
  const shot = async name => {
    if (shots) await p.screenshot({ path: shots + '/' + name + '.jpg', quality: 93 })
  }
  await p.goto(server.url)
  await firstDrive(p)
  await p.evaluate(() => {
    rally.profile.credits = 40000
    rally.profile.settings.muted = true
    rally.pack.profile.music = 0
    rally.profile.settings.reduced = true
  })
  await act('garage')
  await act('upgrades')
  await act('bench:engine')
  const engines = ['v6', 'v10', 'v12']
  let credits = 40000
  for (const engine of engines) {
    await act('bench-line:' + engine)
    await p.waitForFunction(engine => rally.stage.model.kit.build.engine === engine, engine)
    await p.waitForTimeout(230)
    await shot(engine + '-0')
    const spec = ENGINES.find(e => e.id === engine)
    for (let k = 0; k < 4; k++) {
      await act('bench-pick:engine:' + engine + ':' + k)
      assert.equal(
        await p.locator('.bench-info .title').textContent(),
        spec.name + (k ? ' +' + k : ' · Stock'),
      )
      const here = await p.evaluate(() => [
        rally.pack.garage.own.build.engine,
        rally.pack.garage.own.build.stage,
      ])
      if (here[0] !== engine || here[1] !== k) await act('bench-do')
      await p.waitForFunction(
        ([engine, k]) =>
          rally.pack.garage.own.build.engine === engine && rally.pack.garage.own.build.stage === k,
        [engine, k],
      )
      credits -= spec.steps[k].price
      assert.equal(await p.evaluate(() => rally.profile.credits), credits)
      await p.waitForTimeout(135)
      if (k > 0) await shot(engine + '-' + k)
    }
    const model = await p.evaluate(() => [
      rally.stage.model.kit.build.engine,
      rally.stage.model.kit.pipes.length,
      document.querySelectorAll('.gear .part-picture').length,
    ])
    console.log(engine, model, credits)
    assert.deepEqual(model, [engine, spec.steps[3].pipes ?? spec.pipes, 4])
  }
  for (const [width, height] of desktop
    ? [
        [1024, 760],
        [1440, 900],
      ]
    : [
        [320, 568],
        [568, 320],
        [844, 390],
        [768, 1024],
        [390, 844],
      ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(190)
    await act('bench-line:v10')
    await p.waitForTimeout(135)
    await shot('garage-' + width)
    const info = await p.evaluate(() => {
      const line = document.querySelector('.bench-lines'),
        steps = document.querySelector('.bench-steps'),
        current = line.querySelector('[data-line=v10]')
      const rect = steps.querySelector('[aria-pressed=true]').getBoundingClientRect()
      const rail = steps.getBoundingClientRect()
      return {
        visible: rect.left >= rail.left - 0.5 && rect.right <= rail.right + 0.5,
        x: window.scrollX + document.body.scrollLeft,
        y: document.body.scrollTop,
        edge: [line.getBoundingClientRect().bottom, steps.getBoundingClientRect().top],
        w: current.offsetWidth,
        h: current.offsetHeight,
      }
    })
    console.log('garage', width, info)
    assert.equal(info.x, 0)
    assert.equal(info.visible, true)
    assert.ok(info.edge[0] <= info.edge[1] + 1)
  }
  await p.evaluate(() => rally.go('settings'))
  await act('settings:audio')
  if (await p.locator('[data-diagnostics-entry]').count())
    for (let n = 0; n < 15; n++) await tap('[data-diagnostics-entry]')
  await act('sound-lab')
  await p.locator('dialog.sound-lab').waitFor()
  const selected = () => p.locator('.sl-engine [aria-pressed=true]').getAttribute('data-value')
  const choose = e => tap('.sl-engine [data-value="' + e + '"]')
  const tune = p.locator('.sound-lab select[data-param=stage]')
  for (const engine of ENGINES) {
    await choose(engine.id)
    assert.deepEqual(
      await tune.locator('option').allTextContents(),
      [' · Stock', ' +1', ' +2', ' +3'].map(suffix => engine.name + suffix),
    )
  }
  await choose('electric')
  await tune.selectOption('0')
  assert.equal(await p.locator('[data-show=engine]').textContent(), 'Electric · Stock')
  await shot('lab-stock')
  await tune.selectOption('1')
  assert.equal(await p.locator('[data-show=engine]').textContent(), 'Electric +1')
  await choose('v12')
  await btn('copy')
  await shot('undo')
  await tap('[data-slot="1"]')
  assert.equal(await selected(), 'v12')
  await btn('undo')
  assert.equal(await selected(), 'electric')
  await tap('[data-slot="0"]')
  await btn('reset')
  assert.equal(await selected(), 'v8')
  await btn('undo')
  assert.equal(await selected(), 'v12')
  await btn('copy')
  await tap('[data-slot="1"]')
  await choose('v6')
  assert.ok(await p.locator('.sl-undo').isHidden())
  await btn('reset')
  await p.waitForTimeout(5100)
  assert.ok(await p.locator('.sl-undo').isHidden())
  assert.equal(await selected(), 'electric')
  await tap('[data-slot="0"]')
  if (process.argv.includes('--audio')) {
    await btn('listen')
    await p.waitForFunction(() =>
      document.querySelector('[data-show=level]')?.textContent.endsWith('dB'),
    )
    await p.locator('[data-param=motion]').selectOption('hold')
    for (const engine of ['v6', 'v8', 'v10', 'v12']) {
      await choose(engine)
      await p.locator('[data-param=stage]').selectOption('3')
      await p.waitForTimeout(460)
      await shot('lab-' + engine)
      await btn('record')
      await p.waitForTimeout(1410)
      await tap('[data-hit=lift]')
      await p.waitForFunction(
        () => document.querySelector('[data-cmd=record]').textContent === 'Save WAV',
      )
      const wait = p.waitForEvent('download')
      await btn('record')
      const wav = await readFile(await (await wait).path())
      let peak = 0,
        e = 0
      for (let i = 44; i < wav.length; i += 2) {
        const sample = wav.readInt16LE(i) / 32768
        peak = Math.max(peak, Math.abs(sample))
        e += sample * sample
      }
      const rms = Math.sqrt((e * 2) / (wav.length - 44))
      console.log(engine, 'WAV', peak, rms)
      assert.ok(peak < 0.984 && rms > 0.003)
      if (shots) await writeFile(shots + '/' + engine + '.wav', wav)
    }
  }
  await shot('lab')
  await btn('exit')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
