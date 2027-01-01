// node tools/rover-editor-replay-test.mjs --from=site [--webkit] [--shots=folder]
// A published route on the local test server, viewed from the Workshop by
// its own driver. Real verification with neither private inputs nor fake laps.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { webkit, chromium } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { lap } from '../tests/rover-online-kit.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { defaults, buildRoute } from '../web/rover-pack/editor-route.mjs'
import { readRoutes } from '../web/rover-pack/editor-import.mjs'

const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const apple = process.argv.includes('--webkit')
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
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  const errors = []
  p.setDefaultTimeout(10000)
  p.on('pageerror', e => {
    errors.push(e.message)
    console.error(e.message.slice(0, 180), e.stack?.slice(0, 180))
  })
  const hit = name =>
    p
      .locator('[data-act="' + name + '"]:visible')
      .first()
      .tap()
  const wait = name => p.waitForFunction(s => window.rally?.screen === s, name)
  const shot = async name => {
    if (shots)
      await p.screenshot({
        path: shots + '/' + name + '-' + p.viewportSize().width + '.jpg',
        quality: 90,
      })
  }
  const offline = server.records.create(Buffer.alloc(32, 55), 'Nova', 1)
  const prior = lap({ track: 0 })
  server.records.record({
    ...prior,
    player: offline.id,
    kind: 'lap',
    inputs: putDrive(prior.inputs),
  })
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await p.evaluate(
      () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  }
  const desk = key =>
    p
      .locator('[data-desk="' + key + '"]')
      .first()
      .click()
  const points = [
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1280, 760],
  ]
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => rally.pack.net.state.features.circuits)
  await p.evaluate(() => {
    rally.profile.settings.muted = true
    rally.profile.settings.quality = 0
  })
  const [choice] = readRoutes('x,z,height,width\n0,0,0,4.6\n70,0,0,7\n70,40,0,6\n0,40,0,4.6')
  choice.name = 'Studio test lap'
  const road = buildRoute(choice, defaults(choice))
  const plan = { ...road.proof.plan, code: encode(road.sketch) }
  const run = lap({ track: plan.id, plan, loadout: { kind: 'courier' } })
  const payload = { ...run, inputs: Array.from(run.inputs) }
  const id = await p.evaluate(
    async ({ plan, run }) => {
      const answer = await rally.pack.net.publish({
        plan,
        run: { ...run, inputs: Uint32Array.from(run.inputs) },
      })
      if (!answer.ok) throw Error('Publication rejected ' + answer.why)
      return answer.id
    },
    { plan, run: payload },
  )
  assert.ok(id >= 1000)
  const vote = await p.evaluate(
    async id => [(await rally.pack.net.like(id)).why, (await rally.pack.net.flag(id)).why],
    id,
  )
  assert.deepEqual(vote, ['self', 'self'])
  const owner = await p.evaluate(() => rally.pack.net.me.tag)
  const ownerId = server.records.byTag(owner).id
  // Enough own results to require a second page. Two genuine lap times
  // and several shapes keep clipping and wrap regressions visible.
  const names = [
    'Swallow',
    'Gate Six',
    'Pier Drive',
    'Grove',
    'Marina',
    'Crosswind',
    'Turn 7',
    'Cutback',
    'Cherry Loop',
    'Slate',
    'Apex Field',
    'Harbour Hills',
  ]
  for (let i = 0; i < names.length; i++) {
    const sketch = begin(i % 4)
    const built = planOf(sketch)
    const entry = server.records.publish({
      plan: { ...built, code: encode(sketch) },
      player: ownerId,
      name: names[i],
      region: built.region,
      length: road.line.length,
    })
    const signed = lap({ track: built.id, plan: built })
    server.records.record({
      ...signed,
      player: ownerId,
      kind: 'lap',
      track: entry,
      inputs: putDrive(signed.inputs),
    })
  }
  const otherId = server.records.publish({
    player: offline.id,
    name: 'Another road',
    plan,
    region: 0,
    length: road.line.length,
  })
  server.records.record({
    ...run,
    player: offline.id,
    kind: 'lap',
    track: otherId,
    inputs: putDrive(run.inputs),
  })
  for (let i = 0; i < 24; i++) {
    const other = server.records.create(
      Buffer.alloc(32, 61 + i),
      i ? 'Pilot ' + i : 'River Bramble',
      i % 8,
    )
    const otherLap = lap({
      track: plan.id,
      plan,
      loadout: { kind: 'courier' },
      hold: 0.91 - i * 0.012,
    })
    server.records.record({
      ...otherLap,
      player: other.id,
      kind: 'lap',
      track: id,
      inputs: putDrive(otherLap.inputs),
    })
  }
  const world = async key => {
    await p.evaluate(id => rally.go('world:' + id), key)
    await wait('built')
    await p.locator('#built-board .posted-driver').first().waitFor()
  }
  console.log('Published courses, ownership and row profiles')
  await world(otherId)
  assert.equal(await p.locator('[data-act=built-like],[data-act=built-flag]').count(), 2)
  await shot('guest')
  await p.evaluate(() => rally.go('home'))
  await wait('home')
  await world(id)
  const profileName = async n => {
    const row = p.locator('#built-board .posted-driver').nth(n)
    const name = await row.getAttribute('data-name')
    await row.tap()
    assert.equal(await p.locator('.card-box [data-driver-name]').textContent(), name)
    assert.equal(await p.locator('.card-box [data-act=chase-rival]').count(), 0)
    await hit('card-close')
  }
  await profileName(0)
  await p.evaluate(() => rally.go('track:0'))
  await wait('circuit')
  await p.locator('#board [data-act="rival:0"]').waitFor()
  await world(id)
  assert.equal(await p.locator('[data-act=built-like],[data-act=built-flag]').count(), 0)
  await profileName(0)
  await profileName(1)
  await hit('posted-load')
  await p.waitForFunction(() => document.querySelectorAll('#built-board .posted-row').length === 25)
  await p.locator('#built-board').evaluate(node => (node.scrollTop = 0))
  const check = async () => {
    const state = await p.evaluate(() => {
      const root = document.querySelector('.built-info')
      const rows = document.querySelector('#built-board')
      const first = rows.querySelector('li')
      const visible = el => {
        const r = el.getBoundingClientRect()
        return (
          r.x >= -0.5 &&
          r.right <= innerWidth + 0.5 &&
          r.top >= 0 &&
          r.bottom <= innerHeight + 0.5 &&
          el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
      }
      return {
        scroll: [
          root.scrollWidth - root.clientWidth,
          root.scrollHeight - root.clientHeight,
          rows.scrollWidth - rows.clientWidth,
        ],
        clipped:
          first.querySelector('strong').scrollWidth - first.querySelector('strong').clientWidth,
        targets: [
          ...first.querySelectorAll('button'),
          ...document.querySelectorAll('.built-page .footer button'),
        ].every(visible),
        list: rows.scrollHeight > rows.clientHeight,
        gap: Math.round(
          document.querySelector('.built-page .footer').getBoundingClientRect().top -
            root.getBoundingClientRect().bottom,
        ),
      }
    })
    console.log(p.viewportSize().width, state)
    assert.ok(state.scroll.every(v => v <= 1))
    assert.ok(state.clipped <= 1)
    assert.ok(state.targets && state.list && state.gap >= 0)
  }
  for (const [w, h] of points) {
    await size(w, h)
    await shot('board')
    await check()
    await hit('posted-medals')
    await shot('medals')
    await hit('posted-medals')
  }
  await size(390, 844)
  const play = p.locator('#built-board .posted-row.mine .rv-watch').first()
  await play.waitFor()
  await shot('table')
  const profile = () =>
    p.evaluate(() => [rally.profile.credits, rally.pack.profile.xp, rally.pack.profile.stats.races])
  const before = await profile()
  await play.tap()
  await wait('replay')
  const evidence = await p.evaluate(() => {
    rally.seek(120 * 9)
    return {
      name: rally.race.track.name,
      watch: rally.race.watch,
      t: rally.race.to / 120,
      id: rally.race.track.id,
    }
  })
  assert.equal(evidence.name, plan.name)
  assert.equal(evidence.id, plan.id)
  assert.equal(evidence.t, run.time)
  assert.equal(evidence.watch, true)
  await shot('watch')
  await hit('standings')
  await wait('built')
  await play.waitFor()
  assert.equal(await p.locator('.built-info .title').textContent(), plan.name)
  assert.deepEqual(await profile(), before)
  console.log('Find only my own publications, then open a new, editable copy')
  await hit('workshop')
  await wait('workshop')
  await hit('shelf-tab:mine')
  await hit('shelf-tab:published')
  await p.locator('[data-act=shelf-more]').waitFor()
  await hit('shelf-more')
  await p.waitForFunction(
    () => document.querySelectorAll('.cm-main[data-act^="world:"]').length === 13,
  )
  assert.equal(await p.locator('[data-act="world:' + otherId + '"]').count(), 0)
  for (const [w, h] of points.slice(0, 3)) {
    await size(w, h)
    await p.locator('.shelf-list').evaluate(node => (node.scrollTop = 0))
    await shot('mine')
  }
  await hit('world:' + id)
  await wait('built')
  await hit('built-edit')
  await wait('editor')
  const next = await p.evaluate(() => {
    const d = rally.pack.editor.desk.state
    return [d.record.mine, d.record.server, d.record.sketch.by, d.name]
  })
  assert.deepEqual(next, [true, 0, '', plan.name + ' 2'])
  await desk('keep')
  await p.evaluate(t => {
    const q = rally.pack.editor,
      d = q.desk.state
    q.shelf.finish(d.record, d.proof.track.id, t)
  }, run.time)
  const drive = async () => {
    await desk('drive')
    await wait('race')
    return p.evaluate(() => {
      const { track, plan } = rally.race
      return [track.id, track.theme, track.region, track.sky, plan.weather?.main ?? null]
    })
  }
  const edit = async () => {
    await hit('desk')
    await wait('editor')
  }
  const set = (field, value) => desk(field + ':' + value)
  console.log('Environment changes rebuild the scene and respect the original record')
  const a = await drive()
  await shot('harbour')
  await edit()
  await set('tool', 'place')
  await set('place', 10)
  await set('time', 2)
  const b = await drive()
  console.log('changed daylight', a, b)
  await shot('night')
  assert.equal(a[0], b[0])
  assert.deepEqual(b.slice(1), ['lights', 3, 'night', null])
  await edit()
  await set('sky', 1)
  await p.locator('.desk-tip').filter({ hasText: 'Best in Clear' }).waitFor()
  const wet = await drive()
  assert.notEqual(wet[0], a[0])
  assert.deepEqual(wet.slice(1), ['lights', 3, 'night', 'rain'])
  await shot('rain')
  await edit()
  await set('sky', 0)
  assert.equal(
    await p.evaluate(() => {
      const q = rally.pack.editor
      return q.shelf.best(q.desk.state.record, q.desk.state.proof.track.id)
    }),
    run.time,
  )
  await desk('keep')
  assert.equal(
    await p.evaluate(() => {
      const q = rally.pack.editor
      return q.shelf.best(q.desk.state.record)
    }),
    run.time,
  )
  const direct = new URL(server.url)
  direct.searchParams.set('view', 'posted')
  direct.hash = 'world=' + id
  await p.goto(direct.href)
  await wait('built')
  await p.locator('#built-board .posted-row').first().waitFor()
  assert.equal(await p.locator('[data-act=built-like],[data-act=built-flag]').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Published circuit, playback and return to the original record passed.')
} finally {
  await browser?.close()
  await server.close()
}
