// Public Studio playback contract. Compare the bytes a visitor can export
// before and after a seek, including an explicit neutral branch.
import { chromium, webkit } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Stage, expandInputs, sampleScene } from '../packages/engine/index.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { courses } from '../web/studio/courses.mjs'
import { templates } from '../web/studio/games/project.mjs'

const args = process.argv.slice(2)
const local = args.find(arg => arg.startsWith('--files='))
const root = local
  ? pathToFileURL(resolve(local.slice(8))).href + '/'
  : args.find(arg => arg.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/studio-playback'
mkdirSync(out, { recursive: true })

function take(stage) {
  const game = stage ? new Stage(sampleScene('orchard')) : new Game(templates.sparks.create())
  try {
    const commands = stage ? expandInputs(courses.orchard) : templates.sparks.run()
    for (const word of commands) assert.ok(game.step(word))
    assert.ok(game.state.won)
    const result = game.replay()
    game.seek(commands.length - 1)
    assert.ok(game.step(0))
    return { result, neutral: game.replay() }
  } finally {
    game.dispose()
  }
}
async function check(browser, stage, width) {
  const mobile = width <= 568
  const tag = [
    browser.browserType().name(),
    local ? 'file' : 'http',
    width,
    stage ? 'scene' : 'board',
  ].join('-')
  const context = await browser.newContext({
    viewport: { width, height: width === 320 ? 568 : width === 568 ? 320 : 900 },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
  })
  const errors = []
  context.setDefaultTimeout(7500)
  const p = await context.newPage()
  p.on('pageerror', err => errors.push(err.message))
  const el = s => p.locator(s)
  const hit = s => (mobile ? el(s).tap() : el(s).click())
  const shoot = name => p.screenshot({ path: out + '/' + tag + '-' + name + '.png' })
  const tick = async () => +(await el('#seek').inputValue())
  const finish = stage ? '#finish' : '#result'
  const { result, neutral } = take(stage)
  const length = result.state.tick,
    earlier = length - 1
  const compact = { format: result.format, commands: result.commands, state: result.state }
  const upload = async data => {
    await hit('#projects')
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), hit('#load')])
    await chooser.setFiles({
      name: 'recording.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  }
  const exportRun = async () => {
    await hit(stage ? '#export' : '#publish')
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      hit(stage ? '#saveReplay' : '#saveRecording'),
    ])
    return JSON.parse(read(await download.path(), 'utf8'))
  }
  const controls = async () => {
    const bounds = await p.evaluate(() => {
      const wanted = [...document.querySelectorAll('#playbackBar button,#playbackState')].filter(
        el => el.getClientRects().length,
      )
      return wanted
        .filter(node => {
          const { left, right, top, bottom } = node.getBoundingClientRect()
          const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
          return (
            left < 0 ||
            top < 0 ||
            right > innerWidth + 0.1 ||
            bottom > innerHeight + 0.1 ||
            !node.contains(at)
          )
        })
        .map(node => node.id)
    })
    assert.deepEqual(bounds, [])
  }
  const back = async () => {
    await el('#seek').press('ArrowLeft')
    await el('#takeControl').waitFor()
    assert.equal(await tick(), earlier)
    assert.match(await el('#playbackState').textContent(), /Replay|Повтор/)
    await p.waitForTimeout(140)
    assert.equal(await tick(), earlier)
    await controls()
  }
  const single = () => hit(mobile ? '#singleTick' : stage ? '#one' : '#step')
  const ended = () => el(finish).waitFor({ timeout: 18000 })
  const matched = () =>
    el('#message')
      .filter({ hasText: /matches|совпало/ })
      .waitFor()
  try {
    await p.goto(
      root +
        'studio/' +
        (stage ? 'index.html#orchard' : 'play.html#sparks') +
        '/' +
        (width === 320 ? 'ru' : 'en'),
    )
    await el(stage ? '#canvas canvas' : '#workspace[data-ready=true]').waitFor()
    await p.evaluate(() => document.fonts.ready)
    await upload(compact)
    await ended()
    await matched()
    assert.deepEqual(await exportRun(), result)
    await back()
    await shoot('replay')
    await single()
    await ended()
    await matched()
    assert.deepEqual(await exportRun(), result)
    // The full retained interval stays reachable through single steps.
    await hit('#back')
    await el('#takeControl').waitFor()
    const previous = await tick()
    await single()
    await p.waitForFunction(t => +document.getElementById('seek').value === t, previous + 1)
    assert.equal(+(await el('#seek').getAttribute('max')), length)
    await hit('#play')
    await ended()
    await matched()
    assert.deepEqual(await exportRun(), result)
    // Selecting live input is reversible until the first divergent step.
    await back()
    await hit('#takeControl')
    await el('#playbackState')
      .filter({ hasText: /Your input|Твой ввод/ })
      .waitFor()
    await controls()
    await shoot('takeover')
    await hit('#takeControl')
    await el('#playbackState')
      .filter({ hasText: /Replay|Повтор/ })
      .waitFor()
    await hit('#takeControl')
    await single()
    await p.waitForFunction(t => +document.getElementById('seek').value === t, length)
    assert.deepEqual(await exportRun(), neutral)
    assert.notDeepEqual(neutral.commands, result.commands)
    if (!stage) {
      assert.equal(neutral.state.lit, 4)
      assert.equal(neutral.state.won, false)
    }
    await back()
    await single()
    assert.deepEqual(await exportRun(), neutral)
    // A changed expectation cannot disappear when seeking and resuming.
    await hit('#stop')
    const field = stage ? 'score' : 'lit'
    const different = { ...compact, state: { ...compact.state, [field]: 95 } }
    await upload(different)
    await ended()
    const mismatch = el('#message').filter({
      hasText: new RegExp(field + '.*95.*' + result.state[field]),
    })
    await mismatch.waitFor()
    await back()
    await single()
    await ended()
    await mismatch.waitFor()
    await shoot('mismatch')
    assert.deepEqual(errors, [])
    console.log(
      tag,
      'same state and commands after seek, step, resume, branch and mismatched recording',
    )
  } catch (error) {
    await shoot('error').catch(() => {})
    console.error(
      tag,
      errors,
      await el('#message,#playbackBar,#play')
        .allTextContents()
        .catch(() => []),
    )
    throw error
  } finally {
    await context.close()
  }
}

for (const engine of [chromium, webkit]) {
  if (
    args.some(s => s === '--chromium' || s === '--webkit') &&
    !args.includes('--' + engine.name())
  )
    continue
  const browser = await engine.launch({ headless: true })
  try {
    for (const stage of [true, false]) {
      for (const width of [1440, 320, 568]) {
        if (args.some(s => /^\d+$/.test(s)) && !args.includes('' + width)) continue
        await check(browser, stage, width)
      }
    }
  } finally {
    await browser.close()
  }
}
