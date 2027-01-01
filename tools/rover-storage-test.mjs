// node tools/rover-storage-test.mjs --from=site [--webkit]
// Loopback only. Exercise the game's own saves, shop and one-time transfers.
// Never print Playwright errors, URLs, credentials, codes or browser traces.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
import { driveFinish } from './rover-drive-browser.mjs'
import { transferLink } from '../web/rover-pack/account-code.mjs'
import { BOOK, FLEET, LEGACY } from '../web/rover-pack/slots.mjs'

const site = process.argv.find(s => s.startsWith('--from='))?.slice(7)
const apple = process.argv.includes('--webkit')
const server = await preview({ site, lab: true })
let browser,
  step,
  errors = 0
const failures = []
const act = (p, a) => p.locator(`[data-act="${a}"]:visible`).first().tap()
const choose = (p, a) => p.locator(`[data-account="${a}"]:visible`).first().tap()
const home = p =>
  p.waitForFunction(
    () => window.rally?.screen === 'home' && rally.pack.net.state.features.transfers,
  )
async function page(context) {
  const p = await context.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror', () => errors++)
  await p.goto(server.url)
  return p
}
async function driver(name) {
  const p = await page(
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    }),
  )
  await firstDrive(p)
  await home(p)
  await p.evaluate(async name => {
    const { net, garage, save } = rally.pack
    await net.rename(name)
    rally.profile.name = name
    rally.profile.credits = garage.price * (garage.capacity + 2)
    garage.keep()
    save()
  }, name)
  return p
}
const earn = p =>
  p.evaluate(() => {
    const { garage, profile, save } = rally.pack
    if (!garage.rename(garage.current, 'Winter set')) throw Error('Rename failed')
    profile.xp += 120
    rally.profile.credits += 70
    garage.keep()
    save()
  })
const live = p =>
  p.evaluate(() => {
    const { garage, profile } = rally.pack
    return [
      garage.current,
      garage.name,
      garage.list.length,
      rally.profile.credits,
      profile.xp,
      garage.own.lines.turbine ?? 0,
    ]
  })
// Source tabs always start with the original slot. Inspect only game state.
const disk = p =>
  p.evaluate(
    ({ BOOK, FLEET, LEGACY }) => {
      const read = key => JSON.parse(localStorage.getItem(key))
      const { current, fleet } = read(FLEET)
      return [
        current,
        fleet[current].name,
        Object.keys(fleet).length,
        read(LEGACY).credits,
        read(BOOK).xp,
        fleet[current].lines.turbine ?? 0,
      ]
    },
    { BOOK, FLEET, LEGACY },
  )
const blockFleet = p =>
  p.evaluate(key => {
    const write = Storage.prototype.setItem
    window.rejectedWrites = 0
    Storage.prototype.setItem = function (k, value) {
      if (k === key) {
        window.rejectedWrites++
        throw new DOMException('Full', 'QuotaExceededError')
      }
      return write.call(this, k, value)
    }
  }, FLEET)
const addPicture = (p, name) =>
  p.evaluate(async name => {
    const image = document.createElement('canvas')
    image.width = image.height = 40
    const ctx = image.getContext('2d')
    ctx.fillStyle = name
    ctx.fillRect(1, 1, 38, 38)
    const item = await rally.pack.paint3d.store.add(image, { name })
    if (!item.kept) throw Error('Picture not stored')
    return item.key
  }, name)
const tray = p =>
  p.evaluate(async () => (await rally.pack.paint3d.store.all()).map(pic => pic.name).sort())
async function send(p, fromHome = true) {
  if (fromHome) await act(p, 'player')
  await act(p, 'keys')
  await choose(p, 'send')
  await p.waitForFunction(
    () =>
      document.querySelector('[data-account=show]') ||
      document.querySelector('[data-message]')?.textContent,
  )
  if (!(await p.locator('[data-account=show]').count())) return null
  await choose(p, 'show')
  const code = await p.locator('[data-reveal] input').inputValue()
  await choose(p, 'close')
  return transferLink(server.url, code.replaceAll('-', ''))
}

async function check(label, run) {
  step = 'prepare'
  try {
    const before = errors
    await run()
    step = 'no browser exceptions'
    assert.equal(errors, before)
    console.log('PASS', label)
  } catch {
    failures.push(label + ' / ' + step)
    console.error('FAIL', label, 'at', step)
  } finally {
    for (const c of browser.contexts()) await c.close()
  }
}
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  await check('Stale tab cannot revert a driver by sending progress', async () => {
    const stale = await driver('Nova')
    const current = await page(stale.context())
    await home(current)
    step = 'persist the new name, credits and XP'
    await earn(current)
    const fresh = await live(current)
    assert.deepEqual(await disk(current), fresh)
    step = 'send from the other tab'
    const link = await send(stale)
    step = 'preserve the newer save on disk'
    assert.deepEqual(await disk(current), fresh)
    if (link) {
      step = 'only a refreshed tab may send'
      assert.deepEqual(await live(stale), fresh)
    }
  })
  await check('Full garage storage cannot charge for a missing upgrade', async () => {
    const p = await driver('Echo')
    const before = await live(p)
    step = 'select a real shop item'
    await act(p, 'garage')
    await act(p, 'upgrades')
    await act(p, 'bench-pick:turbine:1')
    await blockFleet(p)
    step = 'try to buy while only the fleet write fails'
    await act(p, 'bench-do')
    assert.ok(await p.evaluate(() => window.rejectedWrites > 0))
    step = 'reject the purchase without charging the driver'
    assert.deepEqual(await live(p), before)
    step = 'retain the original balance and ownership after reloading'
    await p.reload()
    await home(p)
    assert.deepEqual(await live(p), before)
  })
  await check('Unsaved garage changes cannot be sent as a complete save', async () => {
    const p = await driver('Blaze')
    step = 'change the active rover with a failing garage store'
    await blockFleet(p)
    await p.evaluate(() => rally.pack.damaged({ hits: 1, lost: [] }))
    assert.ok(await p.evaluate(() => window.rejectedWrites > 0))
    step = 'show a storage error instead of a stale transfer'
    assert.ok(!(await send(p)))
  })
  await check('Two tabs can add and remove pictures without reverting the tray', async () => {
    const a = await driver('Ember')
    const original = await addPicture(a, 'green')
    const b = await page(a.context())
    await home(b)
    step = 'open both trays before making changes'
    assert.deepEqual(await tray(a), ['green'])
    assert.deepEqual(await tray(b), ['green'])
    step = 'merge simultaneous imports'
    await Promise.all([addPicture(b, 'red'), addPicture(a, 'blue')])
    assert.deepEqual(await tray(a), ['blue', 'green', 'red'])
    step = 'keep new pictures when the other tab deletes an older one'
    await Promise.all([
      b.evaluate(key => rally.pack.paint3d.store.drop(key), original),
      addPicture(a, 'gold'),
    ])
    await a.reload()
    await home(a)
    assert.deepEqual(await tray(a), ['blue', 'gold', 'red'])
    step = 'give the last slot to just one of two simultaneous imports'
    await a.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 8
      for (let i = 0; i < 36; i++) await rally.pack.paint3d.store.add(canvas, { name: 'Item ' + i })
    })
    const final = await Promise.allSettled([addPicture(a, 'pink'), addPicture(b, 'orange')])
    assert.equal(final.filter(x => x.status === 'fulfilled').length, 1)
    assert.ok(final.some(x => x.status === 'rejected' && x.reason.message.includes('tray is full')))
    assert.equal((await tray(b)).length, 40)
  })
  await check('A dense PNG keeps its alpha and fits the transfer budget', async () => {
    const p = await driver('Frost')
    step = 'import a noisy, partly transparent sticker'
    const result = await p.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 640
      const ctx = canvas.getContext('2d')
      const pixels = ctx.createImageData(640, 640)
      const words = new Uint32Array(pixels.data.buffer)
      let seed = 73
      for (let i = 0; i < words.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        words[i] = (seed >>> 8) | 0xff000000
      }
      ctx.putImageData(pixels, 0, 0)
      ctx.clearRect(0, 0, 64, 64)
      ctx.clearRect(300, 300, 40, 40)
      ctx.fillStyle = 'rgba(10, 40, 70, 0.5)'
      ctx.fillRect(300, 300, 40, 40)
      // WebKit falls back to PNG. Also exercise that branch on Chromium CI.
      const original = HTMLCanvasElement.prototype.toDataURL
      const store = rally.pack.paint3d.store
      let pic
      try {
        HTMLCanvasElement.prototype.toDataURL = function () {
          return original.call(this, 'image/png')
        }
        pic = await store.add(canvas, { sticker: true })
      } finally {
        HTMLCanvasElement.prototype.toDataURL = original
      }
      if (!pic.kept || !pic.src.startsWith('data:image/png;')) throw Error('PNG missing')
      ctx.clearRect(0, 0, 640, 640)
      ctx.drawImage(pic.image, 0, 0, 640, 640)
      const alpha = at => ctx.getImageData(at, at, 1, 1).data[3]
      const preview = document.createElement('canvas')
      const design = await store.keep(
        null,
        { items: [{ id: '#' + pic.key, side: 'left' }] },
        { [pic.key]: pic.image },
        preview.toDataURL('image/png'),
      )
      await rally.pack.paint3d.wear(design.id)
      await store.drop(pic.key)
      return { key: pic.key, bytes: pic.src.length, alpha: [alpha(10), alpha(320), alpha(600)] }
    })
    step = 'preserve clear, translucent and solid regions'
    assert.equal(result.alpha[0], 0)
    assert.ok(Math.abs(result.alpha[1] - 128) <= 1)
    assert.equal(result.alpha[2], 255)
    step = 'leave room for other progress with 40 pictures'
    assert.ok(result.bytes * 40 < 29 * 1024 * 1024)
    step = 'a saved wrap keeps its picture after removal from the tray'
    await p.reload()
    await home(p)
    assert.deepEqual(await tray(p), [])
    assert.ok(
      await p.evaluate(async key => {
        const art = await rally.pack.paint3d.load(rally.profile.selected)
        return art?.pics[key]?.naturalWidth > 0
      }, result.key),
    )
  })
  await check('Repeat Send includes recent progress and every rover', async () => {
    const p = await driver('Mira')
    step = 'fill all 40 garage slots with real purchases'
    await p.evaluate(async () => {
      const g = rally.pack.garage
      while (g.list.length < g.capacity)
        if (!(await g.buy('courier')).ok) throw Error('Purchase failed')
      if (!g.rename(g.list[18].id, 'Pit lane')) throw Error('Could not name a rover')
    })
    assert.equal((await live(p))[2], 40)
    step = 'issue a first link'
    assert.ok(await send(p))
    step = 'change progress and send again before the first link expires'
    // After the first Send, XP and credits are server-owned. A direct
    // edit of either is correctly ignored. Use actual steering and rename.
    const before = await live(p)
    assert.ok(
      await p.evaluate(() => {
        const g = rally.pack.garage
        return g.rename(g.current, 'Winter set')
      }),
    )
    await p.evaluate(() => rally.go('track:0'))
    await act(p, 'start')
    await p.waitForFunction(() => rally.screen === 'race')
    const result = await driveFinish(p)
    assert.ok(result.finished > 0 && result.earned > 0)
    await p.waitForFunction(() => rally.screen === 'award')
    await p.evaluate(() => rally.go('home'))
    await home(p)
    const fresh = await live(p)
    assert.equal(fresh[1], 'Winter set')
    assert.equal(fresh[3], before[3] + result.earned)
    assert.ok(fresh[4] > before[4])
    const link = await send(p)
    assert.ok(link)
    step = 'import the second link on a different device'
    const target = await driver('Rio')
    await target.goto(link)
    await choose(target, 'import')
    await target.waitForFunction(
      () => window.rally?.screen === 'home' && rally.pack.net.me?.name === 'Mira',
    )
    step = 'match the latest name, selected rover, fleet size, credits and XP'
    assert.deepEqual(await live(target), fresh)
    const fleet = tab => tab.evaluate(() => rally.pack.garage.list)
    assert.deepEqual(await fleet(target), await fleet(p))
    step = 'preserve the new driver and isolate pictures from the original driver'
    await addPicture(target, 'teal')
    await target.reload()
    await home(target)
    assert.deepEqual(await tray(target), ['teal'])
    assert.deepEqual(await fleet(target), await fleet(p))
    await act(target, 'player')
    await act(target, 'keys')
    await target.locator('[data-slot]').first().tap()
    await target.waitForFunction(
      () => window.rally?.screen === 'home' && rally.pack.net.me?.name === 'Rio',
    )
    assert.deepEqual(await tray(target), [])
  })
  if (failures.length) throw Error('Storage regressions: ' + failures.join(', '))
} finally {
  await browser?.close()
  await server.close()
}
