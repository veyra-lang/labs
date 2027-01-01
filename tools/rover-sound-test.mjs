// node tools/rover-sound-test.mjs --from=site [--webkit] [--shots=dir]
// A real AudioWorklet on a loopback build. No microphone or live server.
import { firstDrive } from './rover-start.mjs'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { decodePreset } from '../web/rover-pack/sound/presets.mjs'

const arg = name => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const site = arg('from') ?? process.env.VEYRA_SITE
const shots = arg('shots')
const apple = process.argv.includes('--webkit')
const errors = []
let browser, server
async function open() {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(30000)
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 260))
  })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.screen === 'home')
  return p
}
const shot = async (p, name) => {
  if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 91 })
}
function wave(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt16LE(22), 2)
  const rate = bytes.readUInt32LE(24)
  assert.equal(bytes.byteLength, 44 + rate * 4 * 4)
  let peak = 0
  const energy = [
    [0, 0],
    [0, 0],
  ]
  for (let i = 44; i < bytes.length; i += 4) {
    const side = i < 44 + rate * 8 ? 0 : 1
    const left = bytes.readInt16LE(i),
      right = bytes.readInt16LE(i + 2)
    peak = Math.max(peak, Math.abs(left), Math.abs(right))
    energy[side][0] += left * left
    energy[side][1] += right * right
  }
  assert.ok(peak > 200 && peak < 32767, 'finite non-clipped signal')
  const balance = energy.map(([left, right]) => left / right)
  assert.ok(balance[0] > 1.1 && balance[1] < 0.91, 'a real left-to-right pass')
  console.log(
    'Recorded',
    rate,
    'Hz. Stereo power ratios',
    balance.map(b => b.toFixed(2)).join(' / '),
  )
}
async function lab() {
  const p = await open()
  await p.evaluate(() => (rally.profile.settings.muted = true))
  const tap = s => p.locator(s).first().tap()
  const action = s => tap(`[data-act="${s}"]`)
  const button = s => tap(`.sound-lab [data-cmd="${s}"]`)
  await action('settings')
  await action('settings:audio')
  for (let n = 0; n < 15; n++) await tap('[data-diagnostics-entry]')
  await action('sound-lab')
  await p.locator('dialog.sound-lab').waitFor()
  await button('listen')
  await p.waitForFunction(() => {
    const el = document.querySelector('[data-show=level]')
    return el?.textContent.endsWith('dB')
  })
  await shot(p, 'run')
  await p.locator('[data-cmd=preset]').selectOption('rally')
  await button('record')
  await p.waitForFunction(
    () => document.querySelector('[data-cmd=record]')?.textContent === 'Save WAV',
  )
  const download = async action => {
    const pending = p.waitForEvent('download')
    await button(action)
    return readFile(await (await pending).path())
  }
  wave(await download('record'))
  const voice = await download('export')
  assert.equal(decodePreset(voice.toString()).engine, 'petrol')
  await tap('[data-slot="1"]')
  const file = p.locator('.sound-lab [type=file]')
  await file.setInputFiles({ name: 'rover.json', mimeType: 'application/json', buffer: voice })
  await p.waitForFunction(
    () => document.querySelector('.sl-notice')?.textContent === 'Imported to B',
  )
  await file.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('[]'),
  })
  await p.waitForFunction(() =>
    document.querySelector('.sl-notice')?.textContent.includes('Choose a Rover Rally'),
  )
  assert.equal(await p.locator('[data-cmd=preset]').inputValue(), 'rally')
  await tap('[data-tab=space]')
  await p.locator('.sl-display canvas').focus()
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('[data-param=angle]').inputValue(), '5')
  assert.equal(await p.locator('[data-param=motion]').inputValue(), 'hold')
  await button('copy')
  await tap('[data-slot="0"]')
  assert.equal(await p.locator('[data-param=angle]').inputValue(), '5')
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1180, 820],
  ]) {
    await p.setViewportSize({ width, height })
    for (const tab of ['engine', 'road', 'space', 'mix']) {
      await tap(`.sound-lab [data-tab="${tab}"]`)
      const issues = await p.evaluate(() => {
        const panel = document.querySelector('.sound-lab')
        const list = [
          ...panel.querySelectorAll('button,select,input:not([hidden]),.sl-panel,.sl-display'),
        ]
        return list
          .filter(el => {
            const r = el.getBoundingClientRect()
            return (
              r.width &&
              (r.x < -0.6 ||
                r.right > innerWidth + 0.6 ||
                el.scrollWidth > el.clientWidth + 3 ||
                (!el.closest('.sl-panel') && (r.y < -0.6 || r.bottom > innerHeight + 0.6)) ||
                (el.matches('button,select') && (r.width < 42 || r.height < 42)))
            )
          })
          .map(el => el.dataset.cmd ?? el.dataset.param ?? el.className)
      })
      assert.deepEqual(issues, [], tab + ' ' + width + '×' + height + ' ' + issues)
      if (tab === 'road') await shot(p, 'road-' + width)
    }
  }
  await button('apply')
  await button('exit')
  assert.equal(await p.locator('dialog.sound-lab').count(), 0)
  await p.close()
}

async function grid() {
  const p = await open()
  await p.evaluate(() => {
    Object.assign(rally.profile.settings, {
      muted: false,
      quality: 0,
      assist: 2,
      motors: 0.8,
      road: 0.8,
    })
    rally.pack.profile.music = 0
    rally.pack.profile.touch.saver = true
  })
  await p.locator('[data-act=race-setup]').tap()
  await p.evaluate(() => {
    Object.assign(rally.profile.kit.build, { engine: 'diesel', stage: 3, turbine: 3 })
    rally.hold = true
    rally.pack.plans.bots = () => ({
      mode: 'bots',
      track: 65,
      count: 31,
      laps: 1,
      skill: 1,
      seed: 173,
      turbo: true,
      items: { cells: true, nuts: true },
      note: '',
    })
  })
  await p.evaluate(() => rally.start('bots'))
  await p.waitForFunction(() => rally.screen === 'race' && rally.pack.sound.rack.ready)
  const grid = await p.evaluate(async () => {
    const { pack, race } = rally
    const context = pack.sound.rack.context
    const meter = context.createAnalyser()
    pack.sound.game(context).connect(meter)
    const data = new Float32Array(1024)
    let peak = 0,
      voices = 0
    race.countdown = 0.2
    rally.bot = (_, encode) => encode({ throttle: 0.87, steer: 0.02 })
    for (let j = 0; j < 36; j++) {
      rally.frame(0.067)
      await new Promise(resolve => setTimeout(resolve, 14))
      meter.getFloatTimeDomainData(data)
      peak = Math.max(peak, ...data.map(Math.abs))
      voices = Math.max(voices, pack.sound.rack.count())
    }
    return { peak, voices, cars: race.players.length, head: pack.sound.tach(0).engine }
  })
  assert.equal(grid.cars, 31)
  assert.equal(grid.head, 'diesel')
  assert.ok(grid.peak > 0.001 && grid.peak < 1 && grid.voices > 0 && grid.voices <= 3)
  await p.locator('[data-act=pause]').tap()
  await p.waitForFunction(() => rally.pack.sound.rack.count() === 0)
  console.log('Saver grid', grid)
  await p.close()
}

try {
  if (shots) await mkdir(shots, { recursive: true })
  server = await preview({ site, lab: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(apple
      ? {}
      : process.platform === 'darwin'
        ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
        : { args: ['--enable-unsafe-swiftshader'] }),
  })
  await lab()
  await grid()
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server?.close()
}
