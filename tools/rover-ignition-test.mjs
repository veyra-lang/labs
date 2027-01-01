// Real scene with the game's motor bus only. No microphone, music or system capture.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { engineOf } from '../web/rover-pack/sound/engines.mjs'
const idle = engine => engineOf({ engine, stage: 2 }).idle
import { waveFile } from '../web/rover-pack/sound/bench.mjs'
const arg = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const root = arg('shots'),
  apple = process.argv.includes('--webkit')
const server = await preview({ site: arg('from'), lab: true })
let browser
try {
  if (root) await mkdir(root, { recursive: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: apple ? 390 : 1280, height: apple ? 844 : 800 },
    hasTouch: apple,
    isMobile: apple,
  })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220))
  })
  p.setDefaultTimeout(16000)
  const act = name =>
    p
      .locator('[data-act="' + name + '"]:visible')
      .first()
      [apple ? 'tap' : 'click']()
  const status = () => p.evaluate(() => rally.pack.sound.display.status())
  const find = engine =>
    p.waitForFunction(id => rally.pack.sound.display.status().engine === id, engine)
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.sound.rack.ready)
  assert.equal((await status()).started, 0)
  await p.evaluate(async () => {
    const { garage: g, profile } = rally.pack
    profile.music = 0
    Object.assign(rally.profile.settings, { effects: 0, motors: 0.78, muted: false })
    rally.profile.credits = 5000
    for (const id of ['picnic', 'rookie']) if (!(await g.buy(id)).ok) throw Error('garage')
    for (const [id, engine] of [
      ['courier', 'v8'],
      ['picnic', 'diesel'],
    ]) {
      const r = g.of(id)
      r.build.engine = engine
      r.build.stage = 2
      r.engines = { ...r.engines, [engine]: 2 }
    }
    await g.drive('courier')
  })
  async function capture() {
    await p.evaluate(() => {
      const audio = rally.pack.sound,
        context = audio.rack.context
      const input = audio.master(context)
      const tape = new AudioWorkletNode(context, 'rover-take', {
        channelCount: 2,
        channelCountMode: 'explicit',
        processorOptions: { frames: Math.round(context.sampleRate * 7) },
      })
      const silent = context.createGain()
      silent.gain.value = 0
      window.clip = null
      tape.port.onmessage = ({ data }) => {
        input.disconnect(tape)
        tape.disconnect()
        silent.disconnect()
        const raw = new Uint8Array(data.left.byteLength * 2)
        raw.set(new Uint8Array(data.left.buffer))
        raw.set(new Uint8Array(data.right.buffer), data.left.byteLength)
        let body = ''
        for (let i = 0; i < raw.length; i += 8192)
          body += String.fromCharCode(...raw.subarray(i, i + 8192))
        window.clip = [btoa(body), context.sampleRate]
      }
      input.connect(tape).connect(silent).connect(context.destination)
    })
  }
  async function save(name) {
    await p.waitForFunction(() => window.clip !== null)
    const [encoded, rate] = await p.evaluate(() => window.clip)
    const raw = Buffer.from(encoded, 'base64'),
      data = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 8),
      right = new Float32Array(raw.buffer, raw.byteOffset + raw.length / 2, raw.length / 8)
    const energy = (a, b) => {
      let sum = 0,
        peak = 0,
        n = 0
      for (let i = Math.round(a * rate); i < Math.min(data.length, Math.round(b * rate)); i++) {
        n++
        sum += data[i] * data[i]
        peak = Math.max(peak, Math.abs(data[i]))
      }
      return [Math.round(10 * Math.log10(sum / n)), Math.round(20 * Math.log10(peak))]
    }
    const stats = [energy(0.16, 0.5), energy(0.6, 1.85), energy(5, 6.9)]
    console.log(name, 'RMS/peak dBFS crank, rev, idle', stats, await status())
    assert.ok(stats[2][0] > -64 && stats[1][0] > stats[2][0] + 4)
    assert.equal((await status()).recorded, true)
    assert.ok(data.every(x => Number.isFinite(x) && Math.abs(x) < 1))
    let difference = 0,
      dry = 0
    for (let i = 0; i < data.length; i++) {
      difference += (data[i] - right[i]) ** 2
      dry += data[i] ** 2
    }
    assert.ok(difference / dry > 0.001, 'stereo reflections missing')
    if (root) await writeFile(root + '/' + name + '.wav', Buffer.from(waveFile(data, right, rate)))
  }
  await capture()
  await p.evaluate(() => rally.go('home'))
  await find('v8')
  assert.equal((await status()).started, 1)
  await p.waitForFunction(() => rally.pack.sound.display.status().rpm > 2100)
  await p.evaluate(() => rally.go('home'))
  await act('garage')
  await act('rover')
  await save('V8')
  assert.equal((await status()).started, 1)
  assert.equal((await status()).rpm, idle('v8'))
  await capture()
  await act('kind-pick:picnic')
  await find('diesel')
  await save('Diesel')
  assert.equal((await status()).started, 2)
  assert.equal((await status()).rpm, idle('diesel'))
  await act('kind-pick:rookie')
  await find(null)
  await p.evaluate(() => {
    for (const id of ['picnic', 'courier', 'picnic', 'courier'])
      document.querySelector('[data-act="kind-pick:' + id + '"]').click()
  })
  await find('v8')
  assert.equal((await status()).started, 3)
  await p.evaluate(() => rally.go('home'))
  await p.evaluate(() => rally.go('settings'))
  await find(null)
  assert.equal(await p.evaluate(() => rally.pack.sound.rack.count()), 0)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.go('home')
  })
  await p.waitForTimeout(350)
  assert.equal((await status()).started, 3)
  await p.evaluate(() => {
    rally.profile.settings.muted = false
    rally.go('home')
  })
  await find('v8')
  assert.equal((await status()).warm, true)
  assert.equal((await status()).rpm, idle('v8'))
  assert.deepEqual(errors, [])
  console.log('Passed. One voice, no retrigger on redraw, no hidden or electric engine.')
} finally {
  await browser?.close()
  await server.close()
}
