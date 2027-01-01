// node tools/rover-roster-test.mjs --from=site [--webkit] [--shots=dir]
// Seed only the temporary database owned by the loopback preview.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { KINDS } from '../web/rover-pack/kinds.mjs'
import { full, plain } from '../web/rover-pack/upgrades.mjs'
import { today } from '../web/rover-pack/calendar.mjs'
import { pack } from '../web/rover-pack/paint/art.mjs'

const option = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3)
const shots = option('shots')
const apple = process.argv.includes('--webkit')
const key = i => String(i + 1).padStart(40, 'r')
const fixture = i => ({
  kind: KINDS[i % KINDS.length].id,
  skin: i % 8,
  build:
    i % 3 === 2
      ? plain()
      : {
          ...full(i % 2 ? 'mud' : 'ice', ['v8', 'diesel', 'petrol', 'electric'][i % 4]),
          stage: i % 4,
        },
  flag: { shape: 'heart', ink: 'aqua', beat: 'steady' },
})
const sticker = pack({
  items: [
    { id: 'star', side: 'left', x: 0.28, y: 0.47, size: 0.7 },
    { id: 'bolt', side: 'front', x: 0.57, y: 0.56, size: 0.56 },
    { id: 'cat', side: 'lid', x: 0.57, y: 0.56, size: 0.31 },
  ],
})
function seed(s) {
  const names = [
    'Nova',
    'Flashpoint',
    'Green alpine',
    'Rook',
    'Basil',
    'Old Timer',
    'Newcomer',
    'Haze',
    'Sasha',
    'Aster',
  ]
  const people = Array.from({ length: 200 }, (_, i) =>
    s.create(hashOf(key(i)), names[i] ?? 'Driver ' + (i + 1), i % 8),
  )
  for (let i = 0; i < people.length; i++) {
    const id = people[i].id
    s.db
      .prepare('UPDATE players SET rated=18,rating=?,races=22,wins=6 WHERE id=?')
      .run(1750 - i * 3, id)
    if (i === 5) s.display(id, fixture(i), sticker)
    else if (i !== 6) s.showcase(id, fixture(i), i % 2 ? '' : sticker, 'model' + i)
    if (i !== 39 && i < 100) s.follow(people[39].id, id, true)
    if ((i < 100 && i !== 39) || i === 107) s.follow(id, people[39].id, true)
    if (i < 71) {
      const base = {
        player: id,
        kind: 'lap',
        track: i,
        laps: 1,
        time: 23.112 + i / 20,
        loadout: fixture(i + 2),
        inputs: new Uint8Array([0]),
      }
      s.record(base)
      if (i > 0 && i < 12) s.record({ ...base, track: 0 })
      s.record({ ...base, track: today(), kind: 'daily', real: 0 })
    }
  }
  return people
}
if (shots) await mkdir(shots, { recursive: true })
const service = await preview({ site: option('from'), lab: true })
let browser
try {
  const people = seed(service.records)
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const errors = []
  const open = async n => {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    p.setDefaultTimeout(14000)
    p.on('pageerror', e => {
      errors.push(e.message)
      console.log('page', e.stack?.slice(0, 450))
    })
    p.on('console', e => {
      if (e.type() === 'error') console.log('err', e.text().slice(0, 300))
    })
    await p.addInitScript(secret => localStorage.setItem('rover-rally-key', secret), key(n))
    await p.goto(service.url)
    await firstDrive(p)
    await p.waitForFunction(() => rally.pack.net.state.link === 'on' && rally.pack.net.me)
    await p.evaluate(() => {
      rally.profile.settings.muted = true
      rally.pack.profile.seen.name = true
      const net = rally.pack.net
      window.requests = []
      for (const k of ['roster', 'player', 'publicWrap', 'avatars']) {
        const old = net[k]
        net[k] = async (...args) => {
          const req = [k, Array.isArray(args[0]) ? args[0].length : 1]
          requests.push(req)
          const got = await old(...args)
          if (k === 'roster') req.push(JSON.stringify(got).length)
          return got
        }
      }
    })
    assert.equal(await p.evaluate(() => rally.pack.net.me.tag), people[n].tag)
    return p
  }
  const p = await open(39)
  const tap = act =>
    p
      .locator('[data-act="' + act + '"]:visible')
      .first()
      .tap()
  const shot = async tag => {
    if (shots) await p.screenshot({ path: shots + '/' + tag + '.jpg', quality: 93 })
  }
  const tab = async name => {
    await tap('table:' + name)
    await p.locator('.rankings[data-tab=' + name + '] #table:not([aria-busy]) .rk-stage').waitFor()
  }
  const photos = async (min = 2) =>
    p.waitForFunction(
      min => document.querySelectorAll('.grid-driver[data-rendered]').length >= min,
      min,
    )
  const sizes = [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]
  const layoutErrors = []
  const pages = async name => {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(width === 390 ? 450 : 240)
      await shot(name + '-' + width)
      const issues = await p.evaluate(() => {
        const out = []
        for (const el of document.querySelectorAll(
          '.rankings :is(button,select,input), .grid-driver,.grid-tune,.grid-lap,.grid-time,.rk-metric,.rk-score,.lap-top>button',
        )) {
          const r = el.getBoundingClientRect()
          if (!r.width || r.bottom < 0 || r.top > innerHeight) continue
          if (
            r.x < -0.5 ||
            r.right > innerWidth + 0.5 ||
            (el.matches('button,select,input') && (r.width < 43.8 || r.height < 43.8)) ||
            el.scrollWidth > el.clientWidth + 3
          )
            out.push([
              el.className,
              el.textContent.trim().slice(0, 20),
              el.scrollWidth - el.clientWidth,
              Math.round(r.width),
              Math.round(r.height),
            ])
        }
        const top = document.querySelector('.lap-top .grid-lap')?.getBoundingClientRect()
        const nav = document.querySelector('.course-page .table .tabs')?.getBoundingClientRect()
        if (
          top &&
          nav &&
          top.right > nav.left &&
          nav.right > top.left &&
          top.bottom > nav.top + 0.5
        )
          out.push('overlap')
        return out
      })
      if (issues.length) {
        console.log('issue', name, width, JSON.stringify(issues).slice(0, 320))
        layoutErrors.push([name, width, ...issues])
      }
    }
    await p.setViewportSize({ width: 390, height: 844 })
  }
  await tap('tables')
  await p.locator('.rk-champion').waitFor()
  await p.waitForTimeout(1500)
  console.log(
    'first',
    await p.evaluate(() => ({
      shots: document.querySelectorAll('.grid-driver[data-rendered]').length,
      requests,
      stage: rally.stage.current,
      lead: document.querySelector('.rk-champion')?.innerText,
      scene: rally.stage.model?.root?.parent?.isScene,
      roster: rally.pack.net.state.features.roster,
    })),
  )
  await shot('start')
  await photos(4)
  const lead = '.rk-champion .grid-model > img'
  const memory = () =>
    p.evaluate(() => ({
      ...rally.stage.renderer.info.memory,
      target: !!rally.stage.renderer.getRenderTarget(),
      model: rally.stage.model.root.uuid,
    }))
  const before = await memory()
  assert.equal(await p.locator('.rk-champion .grid-tune').textContent(), 'Courier')
  assert.equal(await p.locator('[data-rank="6"] .grid-tune').textContent(), 'Last online · Pip')
  assert.equal(await p.locator('[data-rank="7"] .grid-tune').textContent(), 'No rover shared')
  assert.equal(await p.locator('[data-rank="7"] .grid-model>img[src]').count(), 0)
  assert.ok(
    await p.evaluate(() =>
      requests.every(
        ([k, n, bytes]) => k === 'avatars' || (k === 'roster' && n <= 8 && bytes < 18000),
      ),
    ),
  )
  if (!process.argv.includes('--layout')) {
    const pageNumbers = [0]
    for (let off = 20; off < 200; off += 20) {
      await tap('table-page:' + off)
      await p.locator('[data-rank="' + (off + 1) + '"]').waitFor()
      await photos(2)
      pageNumbers.push(off)
      const rows = await p
        .locator('.rk-list li')
        .evaluateAll(list => list.map(n => Number(n.dataset.rank)))
      assert.deepEqual(
        rows,
        Array.from({ length: 20 }, (_, i) => off + i + 1),
      )
    }
    await p.locator('.rk-list [data-rank="200"]').scrollIntoViewIfNeeded()
    await p.locator('.rk-list [data-rank="200"] [data-rendered]').waitFor()
    await shot('last-page')
    await tap('table-near:near')
    await p.locator('[data-rank="40"].is-me').waitFor()
    await tap('table-near:all')
    await photos(4)
    const reads = await p.evaluate(() => requests.filter(r => r[0] === 'roster'))
    console.log(
      'pages',
      pageNumbers,
      'packets',
      reads.length,
      'tags',
      reads.reduce((n, r) => n + r[1], 0),
    )
    assert.ok(reads.length < 45)
    assert.ok(await p.evaluate(() => !requests.some(r => r[0] === 'player')))
    await p.waitForTimeout(2100)
    const paged = await memory()
    console.log('GPU after navigation', before, paged)
    assert.equal(paged.target, false)
    assert.equal(paged.model, before.model)
    assert.ok(paged.geometries <= before.geometries + 1 && paged.textures <= before.textures + 1)
    await tap('card:' + people[1].tag)
    await p.locator('.card-box .driver-file').waitFor()
    await tap('pilot-tab:rover')
    await p.locator('.card-box .show-part').first().waitFor()
    await shot('driver')
    assert.ok((await p.locator('.card-box').innerText()).toLowerCase().includes('rookie'))
    await tap('card-close')
    // Explicitly opt in two mutually followed drivers. Their previews must
    // both receive immediate withdrawal, including behind another driver's card.
    const paint = async (owner, color) => {
      await owner.waitForFunction(() => !rally.pack.sync?.pending)
      await owner.evaluate(async color => {
        const c = document.createElement('canvas')
        c.width = 180
        c.height = 150
        const g = c.getContext('2d')
        g.fillStyle = color
        g.fillRect(0, 0, c.width, c.height)
        const p = rally.pack
        const pic = await p.paint3d.store.add(c, { name: 'private-pattern' })
        const items = [
          { id: 'star', side: 'left', x: 0.22, y: 0.45, size: 0.42 },
          { id: '#' + pic.key, side: 'left', x: 0.66, y: 0.47, size: 0.85 },
          { id: '#' + pic.key, side: 'front', x: 0.5, y: 0.5, size: 0.81 },
        ]
        const art = await p.paint3d.store.keep(null, { v: 1, items }, { [pic.key]: pic.image }, '')
        await p.paint3d.wear(art.id)
        p.garage.keep()
      }, color)
      await owner.waitForFunction(() => !rally.pack.sync?.pending)
      await owner.evaluate(() => rally.pack.showcase.send('update'))
    }
    const second = await open(1)
    await paint(second, '#00cacd')
    const secondStamp = await second.evaluate(
      async () => (await rally.pack.showcase.send('publish')).wrap,
    )
    assert.ok(secondStamp)
    await second.close()
    const owner = await open(0)
    await paint(owner, '#ff0088')
    const publish = () => owner.evaluate(() => rally.pack.showcase.send('publish'))
    const clear = () => owner.evaluate(() => rally.pack.showcase.send('clear'))
    const refresh = async () => {
      const was = await p.evaluate(() => requests.filter(x => x[0] === 'roster').length)
      await tap('table-refresh')
      await p.waitForFunction(n => requests.filter(x => x[0] === 'roster').length > n, was)
      await p.locator('.rk-champion [data-rendered]').waitFor()
    }
    await refresh()
    const query = () => p.evaluate(tag => rally.pack.net.roster([tag]), people[0].tag)
    const plain = await query()
    assert.ok(
      !plain[0].wrap && plain[0].stickers && !JSON.stringify(plain).includes('private-pattern'),
    )
    const publicImage = await p.locator(lead).getAttribute('src')
    const { wrap } = await publish()
    assert.ok(wrap)
    assert.equal((await query())[0].wrap, wrap)
    await refresh()
    const changed = diff =>
      p.waitForFunction(
        ([src, diff]) => {
          const img = document.querySelector('.rk-champion .grid-model > img')
          return img?.complete && img.naturalWidth > 10 && (img.src !== src) === diff
        },
        [publicImage, diff],
      )
    await changed(true)
    await shot('published')
    await p.waitForFunction(() => requests.filter(row => row[0] === 'publicWrap').length >= 3)
    await tap('card:' + people[1].tag)
    await p.locator('.card-box [data-profile-portrait] img').waitFor()
    const withProfile = await memory()
    await clear()
    await changed(false)
    await tap('card-close')
    await shot('revoked')
    assert.ok(!(await query())[0].wrap)
    assert.ok((await publish()).wrap)
    await refresh()
    await changed(true)
    await owner.evaluate(tag => rally.pack.net.follow(tag, false), people[39].tag)
    await changed(false)
    assert.ok(!(await query())[0].wrap)
    await owner.close()
    await p.waitForTimeout(1900)
    const end = await memory()
    console.log('GPU after profile and revocation', withProfile, end)
    assert.equal(end.target, false)
    assert.ok(
      end.geometries <= withProfile.geometries + 1 && end.textures <= withProfile.textures + 1,
    )
    assert.equal(end.model, withProfile.model)
    console.log('owner opt-in and mutual revocation passed')
  }
  if (!process.argv.includes('--privacy')) {
    await pages('ranked')
    await tab('today')
    await photos()
    await pages('daily')
    await tab('friends')
    await photos()
    await pages('friends')
    const start = p.locator('.rk-friends .grid-driver').first()
    const end = p.locator('.rk-friends .grid-driver').last()
    const art = row => row.locator('.grid-model>img[src]')
    await art(start).waitFor()
    const poster = await art(start).getAttribute('src')
    await end.scrollIntoViewIfNeeded()
    await art(end).waitFor()
    await art(start).waitFor({ state: 'detached' })
    const allocated = await p.locator('.rk-friends .grid-model>img[src]').count()
    assert.ok(allocated < 15 && allocated > 0)
    await start.scrollIntoViewIfNeeded()
    await art(start).waitFor()
    await art(end).waitFor({ state: 'detached' })
    assert.equal(await art(start).getAttribute('src'), poster)
    console.log(
      'posters',
      allocated,
      'for',
      await p.locator('.rk-friends .grid-driver').count(),
      'friends',
    )
    await tab('circuits')
    await photos()
    await pages('tracks')
    await tap('table-track:0')
    await p.locator('.grid-time').first().waitFor()
    await photos()
    await pages('lap')
    assert.deepEqual(layoutErrors, [])
  }
  console.log('complete', await p.evaluate(() => requests.length))
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await service.close()
}
