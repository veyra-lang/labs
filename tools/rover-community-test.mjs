// Local-only Workshop integration. No external network or driver data.
import { fileURLToPath } from 'node:url'
import { build as bundle } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { lap } from '../tests/rover-online-kit.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'
import { communityQuote } from '../web/rover-pack/earnings.mjs'
import ru from '../web/rover-pack/i18n/messages/ru.mjs'
const opt = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const payoutOnly = process.argv.includes('--payout-only')
const shots = opt('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: opt('from'), lab: true })
const s = server.records
let browser
const people = [
  'Aster',
  'Nova',
  'Grey Wolf',
  'Moxie',
  'Rocket Runner',
  'Beacon',
  'Cleo Star',
  'Rivers',
].map((name, i) => s.create(hashOf('local-demo-' + i), name, i))
function seed() {
  const names = [
    'Night ferry',
    'Twist & shout',
    'Sky jump',
    'Clay course',
    'Drift valley',
    'North mountain crossover',
    'Broken glass',
    'Twilight',
  ]
  const all = []
  for (let i = 0; i < 20; i++) {
    const sketch = {
      ...begin(i % 4),
      name: names[i % names.length],
      place: i % 15,
      time: i % 4,
      sky: i % 6,
    }
    const plan = { ...planOf(sketch), code: encode(sketch) }
    const owner = people[i % people.length]
    const id = s.publish({
      player: owner.id,
      name: plan.name,
      plan,
      length: plan.line.length / 2,
      region: plan.region,
      theme: plan.theme,
      description: i % 2 ? 'Watch the crest just before the last turn.' : '',
    })
    if (i !== 17)
      for (let j = 0; j <= i % 6; j++) {
        const p = people[(i + j) % people.length]
        s.record({
          player: p.id,
          track: id,
          kind: 'lap',
          laps: 1,
          time: 18 + i * 1.26 - j * 0.126,
          loadout: { kind: 'pip' },
          inputs: new Uint8Array([1, 2, 3]),
        })
        if (j && j % 3) s.mark(id, 'like', p.id, true)
      }
    all.push(id)
  }
  const sketch = { ...begin(0), name: 'Harbour hop' }
  const plan = { ...planOf(sketch), code: encode(sketch) }
  const id = s.publish({
    player: people[0].id,
    name: plan.name,
    plan,
    length: plan.line.length / 2,
    region: 0,
    theme: plan.theme,
    description: 'A jump at the docks. Keep left past the water and brake late.',
  })
  const record = lap({ track: id, plan, loadout: { kind: 'courier' } })
  s.record({ ...record, player: people[0].id, kind: 'lap', inputs: putDrive(record.inputs) })
  return { id, plan, record }
}
const widths = [
  [390, 844],
  [320, 568],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1440, 900],
]
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  p.on('pageerror', e => {
    console.log('error', e.stack?.slice(0, 470))
    errors.push(e.message)
  })
  p.on('console', m => {
    if (m.type() === 'error') console.log('err', m.text().slice(0, 180))
  })
  p.setDefaultTimeout(30000)
  const tap = n =>
    p
      .locator('[data-act="' + n + '"]:visible')
      .first()
      .tap()
  const hit = n =>
    p
      .locator('[data-desk="' + n + '"]:visible')
      .first()
      .tap()
  const shot = async k => {
    if (shots) await p.screenshot({ path: shots + '/' + k + '.jpg', quality: 91 })
  }
  const state = screen => p.waitForFunction(id => rally.screen === id, screen)
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await p.waitForTimeout(160)
  }
  async function sample(k) {
    if (payoutOnly) return
    for (const [w, h] of widths) {
      await size(w, h)
      await shot(k + '-' + w)
      const issues = await p.evaluate(() => {
        const out = []
        for (const n of document.querySelectorAll(
          '.cm-bar,.cm-sort,.cm-nav,.cm-browser button,.cm-sheet button,.cm-head,.cm-info,.cm-times,.cm-blank,.cm-goals button,.posted .top,.posted-tools,.posted-driver,.cm-target,.cm-map-tools button,.posted .footer button,.share-info,.community-entry,.share-keys button',
        )) {
          const r = n.getBoundingClientRect()
          if (!r.width || r.top >= innerHeight || r.bottom <= 0) continue
          if (
            r.left < -0.5 ||
            r.right > innerWidth + 0.5 ||
            (!n.matches('.tab,.action') && n.scrollWidth > n.clientWidth + 3) ||
            (n.matches('button') && (r.width < 37.9 || r.height < 37.9))
          )
            out.push([
              n.className,
              n.dataset.act ?? '',
              Math.round(r.width),
              Math.round(r.height),
              n.scrollWidth - n.clientWidth,
            ])
        }
        return out
      })
      if (issues.length) console.log(k, w, JSON.stringify(issues).slice(0, 380))
    }
    await size(390, 844)
  }
  // Drop exactly one successful server reply after the real verifier and
  // SQLite transaction have finished. Keep the socket and the retry queue
  // intact, and leave unrelated frames untouched.
  const dropped = process.argv.includes('--drop-receipt')
  let missed = 0
  if (dropped)
    await p.routeWebSocket(/^ws:\/\/127\.0\.0\.1:/, socket => {
      const relay = socket.connectToServer()
      relay.onMessage(data => {
        if (
          !missed &&
          typeof data === 'string' &&
          data.includes('"mapReward"') &&
          data.includes('"mapFinish"')
        ) {
          missed++
          return
        }
        socket.send(data)
      })
    })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.features.community)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.profile.settings.reduced = true
    const n = rally.pack.net
    window.calls = []
    const get = n.community
    n.community = async q => {
      const result = await get(q)
      calls.push([q.action, JSON.stringify(result).length])
      return result
    }
  })
  await sample('home')
  await tap('workshop')
  await state('workshop')
  await p.locator('.cm-blank').waitFor()
  await shot('empty')
  const { id } = seed()
  await tap('shelf-tab:rated')
  await p.locator('.cm-card').first().waitFor()
  await tap('shelf-tab:new')
  await p.locator('[data-map-card="' + id + '"]').waitFor()
  assert.equal(await p.locator('.cm-card').count(), 12)
  assert.ok(
    await p.evaluate(() => calls.every(([name, bytes]) => name === 'catalog' && bytes < 14000)),
  )
  await sample('gallery')
  await tap('shelf-more')
  await p.waitForFunction(() => document.querySelectorAll('.cm-card').length === 21)
  await tap('map-filters')
  await p.locator('input[name=find]').fill('Harbour')
  await shot('filter')
  await p.locator('button[type=submit]').first().tap()
  await p.waitForFunction(() => document.querySelectorAll('.cm-card').length === 1)
  await tap('map-star:' + id)
  await p.locator('[data-act="map-star:' + id + '"][aria-pressed=true]').waitFor()
  await tap('shelf-tab:saved')
  await p.locator('.cm-card').first().waitFor()
  await shot('saved')
  if (payoutOnly || !process.argv.includes('--quick')) {
    assert.equal(await p.evaluate(() => rally.pack.language.setLanguage('ru')), true)
    const tag = await p.evaluate(() => rally.pack.net.me.tag)
    const driverId = s.byTag(tag).id
    const initial = s.circuit(id)
    if (dropped) {
      assert.ok(!s.progress.head(driverId))
      assert.equal(await p.evaluate(() => rally.pack.sync.linked), false)
    }
    const board = () =>
      s.board({ track: id, kind: 'lap', span: 'all', player: driverId, limit: 20, offset: 0 })
    const ledger = () =>
      p.evaluate(
        id => ({
          credits: rally.profile.credits,
          xp: rally.pack.profile.xp,
          entries: (rally.pack.profile.history ?? []).filter(
            r => r.mode === 'map' && r.track === id,
          ),
          proofs: window.proofs.length,
        }),
        id,
      )
    const checkRecord = async r => {
      assert.equal(await p.locator('.built-name h1').textContent(), initial.name)
      const row = p.locator('#built-board .posted-row.mine')
      await row.waitFor()
      assert.equal(await row.count(), 1)
      assert.equal(await row.locator('.posted-driver > b').textContent(), String(r.place))
      const posted = await row
        .locator('.posted-driver time')
        .evaluate(n => n.firstChild.textContent)
      assert.equal(posted, (r.time / 1000).toFixed(3))
      assert.equal(await row.locator('[data-grid-driver]').getAttribute('data-grid-driver'), tag)
      const me = board().me
      assert.equal(me.rank, r.place)
      assert.equal(Math.round(me.time * 1000), r.time)
      return me
    }
    assert.equal(board().me, null)
    // The local preview still serializes the full lap through its real
    // command queue, the WebSocket connection and the server verifier.
    const earnings = async (before, info) => {
      const row = await p.evaluate(() => rally.race.reward?.receipt ?? null)
      assert.ok(row, 'a validated community lap needs a receipt')
      assert.equal(row.track, id)
      assert.equal(row.mode, 'map')
      assert.equal(row.time, Math.round(info.time * 1000))
      const old = before.entries[0]?.time
      const expected = communityQuote({
        time: info.time,
        before: old ? old / 1000 : null,
        length: initial.length,
      })
      assert.ok(expected.credits > 0 && expected.xp > 0)
      assert.equal(row.credits, expected.credits)
      assert.equal(row.gained, expected.xp)
      assert.equal(row.balance, before.credits + row.credits)
      assert.equal(row.total, before.xp + row.gained)
      assert.equal(row.payout.find(x => x.name === 'Personal best')?.credits ?? 0, expected.bonus)
      const paid = await ledger()
      assert.equal(paid.proofs, before.proofs + 1)
      assert.equal(paid.entries.length, before.entries.length + 1)
      assert.equal(paid.credits, row.balance)
      assert.equal(paid.xp, row.total)
      assert.deepEqual(paid.entries[0], row)
      const r = board().me
      assert.equal(r.rank, row.place)
      assert.equal(Math.round(r.time * 1000), row.time)
      const runs = s.circuit(id).drives
      assert.equal(runs, initial.drives + paid.proofs)
      const amount = p.locator('[data-map-pay] .race-pay')
      await amount.waitFor()
      assert.equal(await amount.count(), 1)
      assert.ok((await amount.getAttribute('aria-label')).startsWith(ru['Race earnings']))
      assert.equal(await p.locator('.built-lap .kicker').textContent(), initial.name)
      assert.equal(await p.locator('.built-lap .lap-time').textContent(), r.time.toFixed(3))
      assert.equal(
        await p.locator('#built-place').textContent(),
        ru['Place {n}'].replace('{n}', String(row.place)),
      )
      const displays = async (parent, selector, value) => {
        const shown = await parent.locator(selector).textContent()
        assert.equal(shown.replace(/[\s,]+/g, ''), String(value))
      }
      await displays(amount, '.pay-cash>b', '+' + row.credits)
      await displays(amount, '.pay-xp>b', '+' + row.gained + 'XP')
      await displays(amount, '[data-pay-bank]', row.balance)
      await displays(amount, '[data-pay-xp]', row.total)
      await shot('ru-award-' + paid.proofs)
      await amount.tap()
      const sheet = p.locator('.wallet-sheet[open]')
      await sheet.waitFor()
      assert.equal(await sheet.locator('h2').textContent(), ru['Race earnings'])
      assert.ok((await sheet.locator('.pay-title').first().textContent()).includes('#' + id))
      assert.ok((await sheet.locator('.pay-list').textContent()).includes(ru['Community lap']))
      await displays(sheet, '.pay-sum b:first-of-type', '+' + row.credits)
      await displays(sheet, '.pay-sum b:last-of-type', '+' + row.gained + 'XP')
      assert.equal(await sheet.locator('.pay-sum').count(), 1)
      assert.equal(
        (await sheet.locator('[data-bank-balance] b').textContent()).replace(/[\s,]+/g, ''),
        before.credits + '→' + row.balance,
      )
      await shot('ru-wallet-' + paid.proofs)
      await sheet.locator('footer button').first().tap()
      await sheet.waitFor({ state: 'hidden' })
      // Retry only after the previous request settled. Coalescing an
      // in-flight promise would not exercise durable proof deduplication.
      const repeated = await p.evaluate(async () => {
        const net = rally.pack.net
        const lap = window.mapLap
        const out = await net.submit(lap)
        return {
          ok: out.ok,
          best: out.best,
          rank: out.rank,
          finish: !!out.mapFinish,
          credit: !!out.mapReward,
        }
      })
      assert.deepEqual(repeated, {
        ok: true,
        best: false,
        rank: r.rank,
        finish: false,
        credit: false,
      })
      assert.deepEqual(await ledger(), paid)
      assert.equal(s.circuit(id).drives, runs)
      assert.equal(board().me.ghost, r.ghost)
      assert.equal(await amount.count(), 1)
      console.log(
        'paid once',
        JSON.stringify({
          map: id,
          rank: r.rank,
          time: r.time,
          coins: row.credits,
          xp: row.gained,
          bonus: expected.bonus,
        }),
      )
      return row
    }
    const src = await bundle({
      entryPoints: [fileURLToPath(new URL('../web/rover-pack/course/pilot.mjs', import.meta.url))],
      bundle: true,
      format: 'iife',
      globalName: 'Driver',
      write: false,
    })
    const pilot = await p.evaluateHandle(
      '(()=>{' + src.outputFiles[0].text + ';return Driver.pilots})()',
    )
    const drive = async seconds => {
      await state('race')
      const info = await p.evaluate(
        ({ pilot, seconds }) => {
          const r = rally.race
          const control = pilot(r.track, r.local.actual, { skill: 2 })
          const old = r.chase?.name
          rally.bot = (s, encode) => encode(s.tick < seconds * 120 ? { brake: 1 } : control(0))
          r.countdown = 0
          let frames = 0
          while (frames++ < 3000 && !r.local.drive(0.1, () => ({}))) {}
          rally.frame(0.02)
          rally.bot = false
          return { old, mode: r.mode, time: r.run?.finished }
        },
        { pilot, seconds },
      )
      console.log('drive', info)
      assert.equal(info.mode, 'build')
      assert.ok(info.time > 0)
      await state('award')
      await p.waitForFunction(id => {
        const r = rally.race.reward?.receipt
        return (
          r?.track === id &&
          document.getElementById('built-place')?.textContent ===
            rally.pack.language.t('Place {n}', { n: r.place }) &&
          document.querySelector('[data-map-pay] .race-pay:not(.counting)') &&
          (rally.pack.profile.history ?? []).some(
            row => row.mode === 'map' && row.track === id && row.time === r.time,
          )
        )
      }, id)
      return info
    }
    await p.evaluate(() => {
      window.proofs = []
      const net = rally.pack.net,
        submit = net.submit
      net.submit = lap => {
        if (lap.track > 999) window.mapLap = { ...lap, inputs: lap.inputs.slice() }
        return submit(lap)
      }
      const prev = rally.pack.onMapFinish
      rally.pack.onMapFinish = (answer, race) => {
        window.proofs.push([answer.mapFinish.proof, !!race])
        return prev?.(answer, race)
      }
    })
    const start = await ledger()
    assert.deepEqual(start.entries, [])
    await tap('map-play:' + id)
    const first = await drive(18)
    assert.ok(!first.old)
    const firstRow = await earnings(start, first)
    if (dropped) assert.equal(missed, 1)
    await shot('verified')
    await tap('leave')
    await state('built')
    await p.locator('[data-act="built-goal:next"][aria-pressed=true]').waitFor()
    await checkRecord(firstRow)
    const again = await ledger()
    await tap('built-like')
    await p.locator('.like.on').waitFor()
    await shot('next')
    await tap('built-share')
    await p.locator('.cm-sheet input[type=checkbox]').check()
    const target = new URL(await p.locator('.cm-sheet [readonly]').inputValue())
    assert.equal(
      target.searchParams.get('challenge'),
      await p.evaluate(() => rally.pack.net.me.tag),
    )
    await shot('challenge')
    await p.locator('.cm-sheet [data-dismiss]').tap()
    await tap('built-drive')
    const second = await drive(0)
    assert.equal(second.old, 'Aster')
    assert.ok(second.time < first.time)
    const secondRow = await earnings(again, second)
    await tap('leave')
    await state('built')
    await checkRecord(secondRow)
    const proof = await p.evaluate(() => window.proofs)
    console.log('valid receipts', proof.length)
    assert.equal(proof.length, 2)
    assert.ok(proof[0][1] && proof[1][1] && proof[0][0] !== proof[1][0])
    await pilot.dispose()
    const end = await ledger()
    await tap('workshop')
    await state('workshop')
    const targetCard = p.locator('[data-map-card="' + id + '"]')
    await targetCard.waitFor()
    assert.equal(await targetCard.locator('.cm-info b').textContent(), initial.name)
    assert.equal(
      await targetCard.locator('.cm-personal b').textContent(),
      (secondRow.time / 1000).toFixed(3),
    )
    await shot('ru-return-list')
    await tap('world:' + id)
    await state('built')
    await checkRecord(secondRow)
    await shot('ru-return-place')
    await tap('workshop')
    await state('workshop')
    await tap('home')
    await state('home')
    await tap('wallet')
    const history = p.locator('.wallet-sheet .pay-history')
    await history.locator('summary').tap()
    const entries = history.locator('[data-past]').filter({ hasText: '#' + id })
    assert.equal(await entries.count(), 2)
    await entries.first().tap()
    await p.locator('.wallet-sheet .pay-sum').waitFor()
    assert.ok(
      (await p.locator('.wallet-sheet .pay-title').first().textContent()).includes('#' + id),
    )
    await shot('ru-history')
    await p.locator('.wallet-sheet footer button').first().tap()
    if (await p.locator('.wallet-sheet[open]').count())
      await p.locator('.wallet-sheet footer button').first().tap()
    assert.deepEqual(await ledger(), end)
    await tap('workshop')
    await state('workshop')
  }
  await tap('world:' + id)
  await state('built')
  await p.locator('.posted-driver').first().waitFor()
  await sample('details')
  await tap('built-about')
  await shot('about')
  await p.locator('.cm-sheet [data-dismiss]').tap()
  await tap('built-share')
  await shot('links')
  const url = await p.locator('.cm-sheet [readonly]').inputValue()
  assert.equal(new URL(url).search, '?map=' + id)
  await p.locator('.cm-sheet [data-dismiss]').tap()
  await tap('workshop')
  await state('workshop')
  await tap('shelf-tab:mine')
  await shot('mine')
  await tap('build')
  await state('editor')
  await hit('share')
  await state('share')
  await sample('publish')
  await p.locator('#cm-note').fill('Rain in May. Try the left lane.')
  await tap('share-publish')
  await p.locator('[data-act=share-undo]').waitFor()
  await shot('posted')
  const href = await p.locator('#share-link').textContent()
  const published = Number(new URL(href).searchParams.get('map'))
  assert.ok(published > id)
  assert.equal(s.circuit(published).drives, 0)
  assert.equal(s.circuit(published).best, null)
  await tap('world:' + published)
  await state('built')
  await shot('first-record')
  console.log(
    'catalog, detail, links, empty board and bot publication passed',
    await p.evaluate(() => calls),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
