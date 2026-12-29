// Verify Lantern Circuit using the public UI and actual downloaded records.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import {
  verifyMatch,
  readMatch,
  Rollback,
  compareMatches,
} from '../packages/engine/rollback/index.mjs'

const args = process.argv.slice(2)
const root = args.find(k => k.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.equal(new URL(root).hostname, '127.0.0.1')
const engine = args.includes('--webkit') ? webkit : chromium
const out = resolve('.tmp/studio-rollback')
mkdirSync(out, { recursive: true })
const source = read('web/studio/rollback/lantern.vey', 'utf8')
const sizes = { 320: 568, 390: 844, 568: 320, 844: 390, 1024: 768, 1440: 900 }
const widths = args.filter(k => Object.hasOwn(sizes, k)).map(Number)
const variants = ['legacy', 'direct']
const browser = await engine.launch({ headless: true })
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const results = []
async function check(width, variant) {
  const tag =
    engine.name() +
    '-' +
    width +
    '-' +
    variant +
    (args.includes('--rebuilt') ? '-rebuilt' : args.includes('--preview') ? '-preview' : '')
  const path = label => out + '/' + tag + '-' + label
  const mobile = width <= 900
  const page = await browser.newPage({
    viewport: { width, height: sizes[width] },
    acceptDownloads: true,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
    locale: variant === 'legacy' ? 'en-GB' : 'en-US',
    reducedMotion: 'reduce',
  })
  const record = { tag, checks: [], errors: [], images: [] }
  const fail = e => record.errors.push(String(e?.message ?? e).slice(0, 600))
  page.on('pageerror', fail)
  page.on('console', message => {
    if (message.type() === 'error') fail(message.text())
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(root)) return request.continue()
    fail('Unexpected external request')
    return request.abort()
  })
  await page.addInitScript(() => {
    window.openedTransports = 0
    for (const key of ['BroadcastChannel', 'RTCPeerConnection']) {
      if (!window[key]) continue
      const base = window[key]
      window[key] = class extends base {
        constructor(...args) {
          window.openedTransports++
          super(...args)
        }
      }
    }
  })
  page.setDefaultTimeout(7500)
  const el = key => page.locator(key)
  const hit = key => (mobile ? el(key).tap() : el(key).click())
  const text = key => el(key).innerText()
  const pause = ms => page.waitForTimeout(ms)
  const shot = async label => {
    await pause(80)
    await page.screenshot({ path: path(label + '.png') })
    record.images.push(label)
  }
  const audit = async label => {
    await shot(label)
    const clips = await page.evaluate(() => {
      const bad = []
      for (const node of document.querySelectorAll(
        'body,header,main,main>section,button,.player,label,select,.row,dialog[open],.stack,.study',
      )) {
        const box = node.getBoundingClientRect()
        if (!box.width || !box.height) continue
        if (
          box.left < -0.5 ||
          box.right > innerWidth + 0.5 ||
          node.scrollWidth > node.clientWidth + 2
        )
          bad.push([
            node.id || node.className || node.tagName,
            box.x,
            box.right,
            node.clientWidth,
            node.scrollWidth,
          ])
      }
      return bad
    })
    if (clips.length) fail(label + ' cropped ' + JSON.stringify(clips))
    if (args.includes('--audit')) {
      if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axe)
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
        ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
      )
      if (issues.length) fail(label + ' ' + JSON.stringify(issues))
    }
  }
  const close = () => hit('dialog[open] [data-close]')
  const get = async control => {
    const [download] = await Promise.all([page.waitForEvent('download'), hit(control)])
    return read(await download.path())
  }
  const open = async bytes => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), hit('#openMatch')])
    await picker.setFiles({ name: 'take.json', mimeType: 'application/json', buffer: bytes })
  }
  const tick = value =>
    page.waitForFunction(
      t => Number(document.getElementById('confirmed').textContent.split('/')[1]) >= t,
      value,
      { timeout: 35000 },
    )
  try {
    const editedFile = args.includes('--rebuilt')
      ? 'rebuilt-edited.html'
      : args.includes('--preview')
        ? 'preview-edited.html'
        : null
    await page.goto(
      (editedFile ? pathToFileURL(resolve(out, editedFile)).href : root + 'studio/rollback.html') +
        (variant === 'legacy' ? '#en' : ''),
    )
    if (editedFile) {
      await hit('#files')
      const src = await get('#saveSource')
      assert.equal(src.toString(), source.replace('sprint = 42', 'sprint = 50'))
      await close()
      await hit('#start')
      await tick(18)
      await hit('#dash')
      await tick(60)
      await hit('#files')
      const recorded = await get('#saveMatch')
      verifyMatch(src.toString(), recorded.toString())
      await close()
      await shot('rebuilt')
      record.checks.push(
        'started the rebuilt player with the changed sprint speed and verified its own recording',
      )
      return
    }
    await el('body[data-mode=idle]').waitFor()
    assert.equal(await el('html').getAttribute('lang'), 'en')
    assert(await el('#studio').isVisible())
    assert((await el('#studio').getAttribute('href')).endsWith('#orchard'))
    await audit('home')
    await hit('#lesson')
    await audit('correction')
    assert.match(await text('#lessonScore'), /^0\s*·\s*1$/)
    assert.match(await text('#lessonProof'), /17/)
    await hit('#predicted')
    assert.match(await text('#lessonScore'), /^1\s*·\s*0$/)
    await hit('#corrected')
    await hit('#counter')
    assert.match(await text('#lessonScore'), /^1\s*·\s*0$/)
    await el('#responseAt').press('End')
    assert.match(await text('#lessonScore'), /^0\s*·\s*1$/)
    await audit('counter')
    const example = await get('#lessonSave')
    const proof = verifyMatch(source, example.toString())
    assert.equal(proof.tick, 24)
    assert.equal(proof.values.interception, 16)
    await close()
    record.checks.push('verified the 17-tick correction, counter-dash and downloaded proof')
    await el('#count').selectOption('4')
    await hit('#start')
    await tick(28)
    await audit('race')
    if (mobile) {
      await hit('#switch')
      await hit('#dash')
    } else {
      await page.keyboard.press('Space')
      await page.keyboard.press('Shift')
    }
    await tick(65)
    await hit('#pause')
    await audit('pause')
    await hit('#lesson')
    await hit('#realMove')
    await audit('personal')
    await hit('#predicted')
    const originalProof = await text('#lessonProof')
    await hit('#corrected')
    assert.notEqual(await text('#lessonProof'), originalProof)
    await close()
    record.checks.push('inspected a real correction from this round before and after rewind')
    const stopped = await text('#confirmed')
    await pause(155)
    assert.equal(await text('#confirmed'), stopped)
    await hit('#files')
    await audit('files')
    const saved = await get('#saveMatch')
    const take = readMatch(saved.toString())
    assert.equal(take.players, 4)
    const inputs = take.commands.map(([word]) => word & 255)
    assert(inputs.some(m => m & 1) && inputs.some(m => m & 2))
    verifyMatch(source, take)
    assert.equal(await page.evaluate(() => window.openedTransports), 0)
    record.checks.push('four local moths, both controls, paused clock and no opened transports')
    if (args.includes('--quick')) return
    const html = await get('#standalone')
    const bundle = await get('#package')
    const files = unzipSync(bundle)
    const downloaded = await get('#saveSource')
    assert.equal(downloaded.toString(), source)
    assert.equal(strFromU8(files['lantern.vey']), source)
    assert.deepEqual(Buffer.from(files['index.html']), html)
    assert.deepEqual(readMatch(strFromU8(files['recording.json'])), take)
    assert(files['engine/rollback/index.mjs'])
    for (const name of [
      'lantern.vey',
      'engine/rollback/index.mjs',
      'web/app.mjs',
      'web/arena.mjs',
      'web/lab.mjs',
      'web/signal.mjs',
      'web/room.mjs',
      'web/lobby.mjs',
      'web/study.mjs',
      'web/rtc.mjs',
      'build.mjs',
      'package.json',
      'vendor/platform.mjs',
      'vendor/veyra/src/index.mjs',
    ])
      assert(files[name]?.length, name)
    write(path('game.html'), html)
    write(path('project.zip'), bundle)
    assert(!html.toString().includes('data-mode="paused"'))
    assert(!html.toString().includes('<script src='))
    assert.match(html.toString(), /Content-Security-Policy/)
    record.checks.push('downloaded the rules, clean HTML, source archive and a matching recording')
    const damaged = structuredClone(take)
    damaged.checks.at(-1)[1] ^= 1
    await open(Buffer.from(JSON.stringify(damaged)))
    await el('#fileError').waitFor()
    await shot('rejected')
    await close()
    await hit('#files')
    await open(saved)
    await el('#review[open]').waitFor()
    await audit('review')
    const others = Array.from(
      { length: take.players },
      (_, seat) => new Rollback(source, { ...take, seat }),
    )
    try {
      for (let i = 0; i < take.tick; i++) {
        const packets = others.map(p => p.step(0).packet)
        for (const to of others)
          for (const from of others) if (from !== to) to.receive(packets[from.seat], from.seat)
      }
      const empty = others[0].recording()
      const comparison = compareMatches(source, take, empty)
      assert(comparison.first)
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), hit('#compareTape')])
      await chooser.setFiles({
        name: 'other.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(empty)),
      })
      await el('#comparison').waitFor()
      assert.equal(+(await el('#cursor').inputValue()), comparison.first.tick)
      await audit('compare')
      record.checks.push('found the first different command in another verified recording')
    } finally {
      for (const other of others) other.dispose()
    }
    await el('#cursor').press('Home')
    assert.equal(await el('#cursor').inputValue(), '0')
    await hit('#single')
    assert.equal(await el('#cursor').inputValue(), '1')
    await hit('#raceFromHere')
    await el('body[data-mode=running]').waitFor()
    await tick(8)
    await hit('#reset')
    await hit('#source')
    await el('#sourceCode').fill('fn bad() {')
    await hit('#applySource')
    await el('#sourceError').waitFor()
    await audit('source-error')
    await hit('#restoreSource')
    assert.equal(await el('#sourceCode').inputValue(), source)
    const edited = source.replace('sprint = 42', 'sprint = 50')
    assert.notEqual(edited, source)
    await el('#sourceCode').fill(edited)
    await hit('#applySource')
    await tick(40)
    await hit('#files')
    assert.equal((await get('#saveSource')).toString(), edited)
    const alternative = await get('#saveMatch')
    verifyMatch(edited, alternative.toString())
    assert.throws(() => verifyMatch(source, alternative.toString()), { code: 'game' })
    await close()
    record.checks.push(
      'detected a changed checksum, scrubbed a replay, branched and applied edited rules',
    )
    await page.goto(pathToFileURL(path('game.html')).href + (variant === 'legacy' ? '#en' : ''))
    await el('body[data-mode=idle]').waitFor()
    assert.match(await el('#studio').getAttribute('href'), /^https:/)
    assert.equal(await el('link[rel="manifest"], link[rel="apple-touch-icon"]').count(), 0)
    assert.equal(await el('#assistant,#prompt,#ask').count(), 0)
    await audit('offline')
    await el('#delay').press('End')
    await hit('#start')
    await tick(36)
    await page.waitForFunction(() => document.getElementById('status').classList.contains('warn'))
    const [confirmed, head] = (await text('#confirmed')).split('/').map(Number)
    assert(head - confirmed <= 36)
    assert(Number((await text('#rewind')).split(' ')[0]) <= 36)
    await audit('waiting')
    await el('#delay').press('Home')
    await hit('#loss')
    await tick(70)
    if (args.includes('--full')) {
      await el('#loss').uncheck()
      await el('#delay').press('Home')
      await hit('#reset')
      await el('#count').selectOption('2')
      await hit('#start')
      for (let i = 0; i < 14; i++) {
        await tick(i * 90 + 1)
        if (mobile) await hit('#dash')
        else await page.keyboard.press('Shift')
      }
      await el('body[data-mode=finished]').waitFor({ timeout: 24000 })
      await audit('finish')
      await hit('#watch')
      await hit('#playback')
      await pause(500)
      await hit('#playback')
      const at = +(await el('#cursor').inputValue())
      assert(at > 0 && at < 1200)
      await el('#cursor').press('End')
      const final = await get('#saveReview')
      const state = verifyMatch(source, final.toString())
      assert.equal(state.tick, 1200)
      assert(state.values.winner & 1)
      write(path('win.json'), final)
      record.checks.push(
        'won the offline race using live dash controls and verified the downloaded final state',
      )
    }
    assert.equal(await page.evaluate(() => window.openedTransports), 0)
    record.checks.push(
      'offline operation, bounded prediction hold and recovery with no network transports',
    )
  } catch (error) {
    fail(error)
    await shot('error').catch(() => {})
  } finally {
    await page.close()
    write(out + '/' + tag + '.json', JSON.stringify(record, null, 2))
    console.log(tag, record.checks.length, record.errors)
    results.push(record)
  }
}
try {
  for (const width of widths.length ? widths : [320, 1440])
    for (const variant of variants) await check(width, variant)
} finally {
  await browser.close()
}
if (results.some(r => r.errors.length)) process.exitCode = 1
