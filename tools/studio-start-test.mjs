import { chromium, webkit } from 'playwright-core'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { Stage } from '../packages/engine/runtime.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { courses } from '../web/studio/courses.mjs'
import assert from 'node:assert/strict'
const home = process.argv.find(s => s.startsWith('http')) || 'http://127.0.0.1:42173/'
const out = '.tmp/start'
mkdirSync(out, { recursive: true })
const bugs = [],
  axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const sizes = process.argv.slice(2).filter(s => /^[0-9]+$/.test(s))

// The playtest worker must consume the imported personal recording, leave
// it byte-for-byte unchanged and export a separately replayable variation.
async function inspectTiming(p, hit, stage, mobile, original, at, shot) {
  const check = async pinned => {
    await hit('#timing')
    const modal = p.locator('#timingStudy[open]')
    await modal.waitFor()
    const ready = async () => {
      await p.waitForFunction(
        () =>
          document.querySelector('#ptGrid button[aria-pressed=true]') &&
          !document.querySelector('#ptContent').inert &&
          !!document.querySelector('#ptTime').textContent,
      )
    }
    await ready()
    const title = await p.locator('#ptRecording').textContent()
    assert.match(title, pinned ? /Pinned run/ : /Current run/)
    assert(title.includes(String(at)))
    await p.locator('#ptSpacing').selectOption('1')
    await ready()
    if (mobile) await hit('#ptTable')
    const different = p.locator('#ptGrid button:enabled:not([data-original])').first()
    if (mobile) await different.tap()
    else await different.click()
    await ready()
    if (mobile) await hit('#ptShowFrames')
    await shot((stage ? 'orchard' : 'tidepost') + '-' + (pinned ? 'pinned' : 'own'))
    const [download] = await Promise.all([p.waitForEvent('download'), hit('#ptReplay')])
    const data = JSON.parse(read(await download.path(), 'utf8'))
    const copy = stage ? Stage.fromReplay(data) : Game.fromReplay(data)
    assert.equal(copy.loop.tick, at)
    assert.notDeepEqual(data.commands, original.commands)
    copy.dispose()
    await hit('#ptClose')
    await modal.waitFor({ state: 'detached' })
    assert.equal(Number(await p.inputValue('#seek')), at)
  }
  await check(false)
  if (!mobile) {
    if (stage) await hit('#tabs [data-pane=script]')
    await hit(stage ? '#pinTake' : '#pin')
    await check(true)
  }
  await hit(stage ? '#export' : '#publish')
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    hit(stage ? '#saveReplay' : '#saveRecording'),
  ])
  const same = JSON.parse(read(await file.path(), 'utf8'))
  assert.deepEqual(same, original)
}

async function linkedReplay(p, url, hit, mobile) {
  const suffix = mobile ? '/en' : ''
  // Disable the preference that normally pauses our test fixture. A link
  // has to pause itself, even with autoplay enabled.
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  const tick = async () => Number(await p.inputValue('#seek'))
  const visit = async (id, n) => {
    const address = url + '#' + id + suffix + '/tick/' + n
    await p.goto(address)
    await p.locator('[data-key=' + id + '][aria-pressed=true]').waitFor()
    await p.locator('.preview[data-running=false]').waitFor()
  }
  await visit('orchard', 123)
  assert.equal(await tick(), 123)
  assert.match(await p.locator('#state').innerText(), /Paused/)
  assert.match(await p.locator('#hint').innerText(), /123/)
  assert.match(p.url(), /\/tick\/123$/)
  await p.waitForTimeout(140)
  assert.equal(await tick(), 123)
  assert(await p.locator('#take').isHidden())
  // No click before pressing the movement key. Verify both the recorded
  // prefix and the exact first command of the new branch.
  await p.keyboard.down('ArrowLeft')
  await p.waitForFunction(() => +document.getElementById('seek').value > 134)
  await p.keyboard.up('ArrowLeft')
  await hit('#pause')
  const fork = await tick()
  await hit('#take')
  await p.waitForURL(/studio\/index\.html#/)
  await p.waitForFunction(n => Number(document.getElementById('seek')?.value) === n, fork)
  await hit('#export')
  const [file] = await Promise.all([p.waitForEvent('download'), hit('#saveReplay')])
  const stage = Stage.fromReplay(JSON.parse(read(await file.path())))
  try {
    const inputs = Array.from(stage.loop.commands())
    const original = courses.orchard.flatMap(([value, n]) => Array(n).fill(value))
    assert.deepEqual(inputs.slice(0, 123), original.slice(0, 123))
    assert.equal(inputs[123], 1)
    assert.equal(stage.loop.tick, fork)
  } finally {
    stage.dispose()
  }
  await visit('sparks', 0)
  assert.equal(await tick(), 0)
  await p.keyboard.press('Enter')
  await p.locator('.preview[data-live=true]').waitFor()
  await hit('#pause')
  await visit('tidepost', 7200)
  await p
    .locator('#state')
    .filter({ hasText: /Completed/ })
    .waitFor()
  assert.equal(await tick(), 7200)
  await p.reload()
  await p
    .locator('#state')
    .filter({ hasText: /Completed/ })
    .waitFor()
  assert.equal(await tick(), 7200)
  assert.match(p.url(), /#tidepost\/tick\/7200$/)
  await hit('#interact')
  await p.locator('#take').waitFor()
  assert.equal(await tick(), 7200)
  assert(await p.locator('#mission').isVisible())
  for (const n of [-1, 1.5, '1e2', 367, '', '99/extra']) {
    await visit('orchard', n)
    await p.locator('#status:visible').waitFor()
    assert.match(await p.locator('#status').innerText(), /0.+366/)
    assert.equal(await tick(), 0)
  }
  await visit('orchard', 1)
  await p.locator('#status').waitFor({ state: 'hidden' })
  assert.equal(await tick(), 1)
  await p.locator('#seek').press('ArrowRight')
  assert.equal(await tick(), 2)
  assert(await p.locator('#take').isHidden())
}

for (const browser of [chromium, webkit]) {
  const b = await browser.launch({
    headless: true,
    ...(browser === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [320, 568],
      [844, 390],
      [568, 320],
      [1120, 790],
    ]) {
      if (sizes.length && !sizes.includes(String(width))) continue
      const mobile = width < 900
      const label = browser.name() + width
      const p = await b.newPage({
        viewport: { width, height },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: true,
        reducedMotion: 'reduce',
      })
      p.on('pageerror', err => bugs.push([label, err.message]))
      p.on('console', m => {
        if (m.type() === 'error') console.log(m.text().slice(-300))
      })
      p.setDefaultTimeout(7500)
      const hit = selector => (mobile ? p.locator(selector).tap() : p.locator(selector).click())
      const shot = key =>
        p.screenshot({ path: out + '/' + label + '-' + key + '.png', fullPage: true })
      try {
        const url = home + 'studio/start.html'
        await p.goto(url + '#orchard' + (mobile ? '/en' : ''))
        await p.locator('#view canvas').waitFor()
        for (const selector of ['#recent', '#open', '#manual']) {
          const control = p.locator(selector)
          if (await control.isVisible()) {
            const box = await control.boundingBox()
            assert.ok(box && box.height >= 44, selector + ' should be easy to tap at ' + width)
          }
        }
        await p.evaluate(axe)
        const problems = await p.evaluate(async () =>
          (
            await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
          ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
        )
        if (problems.length) bugs.push([label, 'axe', problems])
        await shot('opening')
        assert.equal(await p.locator('.choice').count(), 6)
        for (const id of ['orchard', 'tidepost', 'prism', 'sparks', 'crossing', 'midnight']) {
          await hit('[data-key=' + id + ']')
          await p.locator('#seek').press('End')
          await p
            .locator('#state')
            .filter({ hasText: /Completed/ })
            .waitFor()
          assert.equal(await p.locator('#status').isVisible(), false)
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
          await p.locator('#seek').press('Home')
          await p.waitForFunction(() => document.getElementById('seek').value === '0')
          const mission = p.locator('#mission')
          assert.equal(
            await mission.isVisible(),
            false,
            id + ' replay should not cover the preview',
          )
          if (id === 'prism' || id === 'tidepost') await shot(id)
          await hit('#interact')
          await mission.waitFor()
          await p
            .locator('#progress')
            .filter({ hasText: /\d+\/\d+/ })
            .waitFor()
          const expected = {
            tidepost: [/Time left/, /Mail 0\/8/, /Hull/, /Boost 100%/],
            sparks: [/Light every stud/, /0\/5/],
            prism: [/Match colours/, /0\/3/, /Turns 0/],
          }[id] ?? [/Reach the gate/, /0\/3/]
          const progress = await mission.innerText()
          for (const word of expected) assert.match(progress, word)
          assert(
            await mission.evaluate(el => {
              const box = el.getBoundingClientRect()
              return (
                box.top >= -1 &&
                box.bottom <= innerHeight + 1 &&
                el.scrollWidth <= el.clientWidth + 1 &&
                [...el.children]
                  .filter(c => !c.hidden)
                  .every(c => {
                    const r = c.getBoundingClientRect()
                    return r.left >= box.left && r.right <= box.right && r.height < 24
                  })
              )
            }),
            id + ' counters wrap or are hidden',
          )
          if (id === 'tidepost') {
            await p.keyboard.press('Space')
            await p.waitForFunction(
              () => !document.getElementById('charge').textContent.endsWith('100%'),
            )
          }
          await hit('#pause')
          assert.ok(await mission.isVisible(), id + ' pause should keep the last values')
          await p.locator('#seek').press('Home')
          await p.waitForFunction(() => document.getElementById('seek').value === '0')
          if (id === 'tidepost') assert.match(await mission.innerText(), /100%/)
          await hit('#again')
          assert.equal(await mission.isVisible(), false, id + ' preview leaked the live score')
        }
        await hit('#recent')
        await p.locator('#projects[open]').waitFor()
        await hit('#close')
        assert.equal(await p.locator('#locale').count(), 0)
        assert.equal(await p.locator('html').getAttribute('lang'), 'en')
        for (const [id, type] of [
          ['orchard', 'stage'],
          ['tidepost', 'game'],
        ]) {
          await hit('[data-key=' + id + ']')
          await hit('#interact')
          if (mobile) {
            const selector = type === 'stage' ? '#touch .right' : '#pad .face-right'
            await p.locator(selector).waitFor()
            const box = await p.locator(selector).boundingBox()
            assert.ok(
              await p.locator(selector).evaluate(el => {
                const rect = el.getBoundingClientRect()
                return el.contains(
                  document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
                )
              }),
              'The control is covered ' + selector,
            )
            await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
            await p.mouse.down()
            await p.waitForTimeout(330)
            await p.mouse.up()
          } else {
            await p.keyboard.down('d')
            await p.waitForTimeout(330)
            await p.keyboard.up('d')
          }
          await hit('#pause')
          const at = Number(await p.inputValue('#seek'))
          assert.ok(at > 6)
          await shot(id + '-live')
          await hit('#take')
          await p.waitForURL(/studio\/(?:index|play)\.html#/)
          await p.waitForFunction(n => Number(document.getElementById('seek')?.value) === n, at)
          await hit(type === 'stage' ? '#export' : '#publish')
          const [d] = await Promise.all([
            p.waitForEvent('download'),
            hit(type === 'stage' ? '#saveReplay' : '#saveRecording'),
          ])
          const data = JSON.parse(read(await d.path(), 'utf8'))
          const game = type === 'stage' ? Stage.fromReplay(data) : Game.fromReplay(data)
          assert.equal(game.loop.tick, at)
          const recorded = Array.from(game.loop.commands())
          // The upper bits can hold the cursor while a key is pressed.
          assert.ok(
            recorded.filter(word => (word & 1023) === 2).length >= 4,
            'Missing held right action: ' + JSON.stringify(data.commands.slice(0, 5)),
          )
          game.dispose()
          if (process.argv.includes('--playtest') && [320, 1440].includes(width))
            await inspectTiming(p, hit, type === 'stage', mobile, data, at, shot)
          await hit(type === 'stage' ? '.brand' : '.wordmark')
          await p.waitForURL(/studio\/start.html/)
          await p.locator('#view canvas').waitFor()
          for (const selector of ['#recent', '#open', '#manual']) {
            const control = p.locator(selector)
            if (await control.isVisible()) {
              const box = await control.boundingBox()
              assert.ok(box && box.height >= 44, selector + ' should be easy to tap at ' + width)
            }
          }
        }
        if ([320, 1440].includes(width)) await linkedReplay(p, url, hit, mobile)
        console.log(
          label,
          'six solutions, keyboard and touch layouts, 2D and 3D replay handoffs passed',
        )
      } catch (error) {
        const details = await p
          .locator('#status,#message')
          .allTextContents()
          .catch(() => [])
        bugs.push([label, error.message.slice(0, 355), p.url(), details])
        await shot('issue').catch(() => {})
      } finally {
        await p.close()
      }
    }
  } finally {
    await b.close()
  }
}
console.log(JSON.stringify(bugs).slice(0, 3200))
if (bugs.length) process.exitCode = 1
