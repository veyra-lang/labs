// node tools/rover-accounts-test.mjs --from=site [--webkit]
// Real profiles on a temporary loopback server. Never log a code, take a
// screenshot or print a Playwright trace containing the temporary link.
import { firstDrive } from './rover-start.mjs'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { preview } from './rover-preview.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { transferLink } from '../web/rover-pack/account-code.mjs'

const site = process.argv.find(s => s.startsWith('--from='))?.slice(7)
const apple = process.argv.includes('--webkit')
const wait = p =>
  p.waitForFunction(
    () => window.rally?.screen === 'home' && rally.pack.net.state.features.transfers,
  )
const choose = (p, action) => p.locator(`[data-account="${action}"]:visible`).first().tap()
let server,
  browser,
  step = 'start',
  errors = 0

async function fresh() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(20000)
  p.on('pageerror', () => errors++)
  return p
}
async function profile(name, credits) {
  const p = await fresh()
  await p.goto(server.url)
  await firstDrive(p, name === 'Nova' ? 'pebble' : 'loaf')
  await wait(p)
  await p.evaluate(
    async ({ name, credits, sketch }) => {
      const { garage, net, paint3d, editor, profile } = rally.pack
      await net.rename(name)
      rally.profile.name = name
      rally.profile.credits = credits
      profile.xp = credits + 10
      if (name === 'Nova') {
        // Two chassis of the same type with independent paint and assembly.
        garage.own.lines.turbine = 2
        garage.own.build.turbine = 2
        rally.profile.kit.skin = 3
        garage.keep()
        rally.profile.credits += garage.price
        const second = await garage.buy('pebble')
        if (!second.ok || !garage.rename(second.id, 'Winter set')) throw Error('Second rover')
        if (garage.own.lines.turbine || !garage.half('turbine:1'))
          throw Error('Discount on a new independent build')
        garage.own.lines.turbine = 1
        garage.own.build.turbine = 1
        rally.profile.kit.skin = 5
        garage.keep()
      }
      if (name === 'Nova') {
        profile.jobs = { index: 2, count: 1, first: true, tracks: { 4: true } }
        profile.modules.boost = true
        profile.victories[8] = true
        editor.shelf.keep(editor.shelf.make(sketch))
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 480
        const ctx = canvas.getContext('2d')
        const data = ctx.createImageData(480, 480)
        for (let i = 0; i < data.data.length; i++)
          data.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256)
        ctx.putImageData(data, 0, 0)
        await paint3d.store.add(canvas)
        const art = await paint3d.store.keep(
          null,
          { bare: true, items: [] },
          {},
          canvas.toDataURL('image/webp'),
        )
        await paint3d.wear(art.id)
      }
      localStorage.setItem('unrelated-local-game', name)
      garage.keep()
      rally.pack.save()
    },
    { name, credits, sketch: begin(0) },
  )
  return p
}
async function accounts(p) {
  await p.locator('[data-act="player"]:visible').first().tap()
  await p.locator('[data-act="keys"]:visible').first().tap()
  await p.waitForSelector('.account-sheet')
}
async function codeFrom(p) {
  if (await p.locator('[data-account=cancel]').count()) await choose(p, 'cancel')
  await choose(p, 'send')
  await p.waitForSelector('[data-account=show]')
  assert.equal(await p.locator('[data-reveal] input').count(), 0)
  await choose(p, 'show')
  const code = await p.locator('[data-reveal] input').inputValue()
  assert.equal(code.length, 24)
  assert.equal(await p.locator('[data-reveal] figure svg').count(), 1)
  await choose(p, 'show')
  return code
}
const see = async p =>
  p.evaluate(async () => {
    const { net, garage, paint3d, editor, profile } = rally.pack
    return [
      net.me?.name,
      garage.kind,
      rally.profile.credits,
      profile.xp,
      editor.list().length,
      (await paint3d.list()).length,
      (await paint3d.store.all()).length,
      localStorage.getItem('unrelated-local-game'),
    ]
  })
const arrived = async (p, name) => {
  await p.waitForFunction(
    expected => window.rally?.screen === 'home' && rally.pack.net?.me?.name === expected,
    name,
  )
  assert.ok(await p.evaluate(() => !location.hash))
}
try {
  server = await preview({ site, lab: true })
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  step = 'seed two profiles'
  const source = await profile('Nova', 1730)
  const target = await profile('Echo', 340)
  const stale = await target.context().newPage()
  await stale.goto(server.url)
  await wait(stale)
  step = 'online deletion requires the correct driver tag and remains cancellable'
  await accounts(source)
  await source.locator('summary').filter({ hasText: 'Online data' }).tap()
  await choose(source, 'review-erase')
  const accept = source.locator('[data-account=erase]')
  assert.ok(await accept.isDisabled())
  const entry = source.locator('#acct-delete')
  await entry.fill('WRONG!')
  assert.ok(await accept.isDisabled())
  await entry.fill('#' + (await source.evaluate(() => rally.pack.net.me.tag)))
  assert.ok(await accept.isEnabled())
  await choose(source, 'back')
  assert.equal(await accept.count(), 0)
  await choose(source, 'close')
  await source.locator('[data-act="home"]:visible').first().tap()
  await wait(source)
  step = 'import by code'
  await accounts(source)
  const code = await codeFrom(source)
  await accounts(target)
  await choose(target, 'receive')
  await target.locator('#acct-code').fill(code)
  await target.locator('.account-sheet form button').tap()
  await choose(target, 'import')
  await arrived(target, 'Nova')
  const restored = ['Nova', 'pebble', 1730, 1740, 1, 1, 1, 'Echo']
  assert.deepEqual(await see(target), restored)
  const career = p =>
    p.evaluate(() => {
      const { jobs, modules, victories } = rally.pack.profile
      const g = rally.pack.garage
      if (
        g.list.length !== 2 ||
        g.list[1].name !== 'Winter set' ||
        g.current !== 'pebble-2' ||
        g.of('pebble').build.turbine !== 2 ||
        g.own.build.turbine !== 1 ||
        g.own.lines.turbine !== 1 ||
        g.of('pebble').skin !== 3 ||
        g.own.skin !== 5
      )
        throw Error('The two setups changed during transfer')
      return [jobs.index, jobs.count, jobs.first, jobs.tracks[4], modules.boost, victories[8]]
    })
  const progress = [2, 1, true, true, true, true]
  assert.deepEqual(await career(target), progress)
  step = 'old tab and driver switch'
  await stale.evaluate(() => {
    rally.profile.credits += 15
    rally.pack.garage.keep()
  })
  await stale.close()
  await target.reload()
  await wait(target)
  assert.deepEqual(await see(target), restored)
  await accounts(target)
  await target.locator('[data-slot]').first().tap()
  await arrived(target, 'Echo')
  assert.deepEqual(await see(target), ['Echo', 'loaf', 355, 350, 0, 0, 0, 'Echo'])
  step = 'reject a used code'
  const third = await fresh()
  await third.goto(transferLink(server.url, code.replaceAll('-', '')))
  await third.waitForFunction(() =>
    document.querySelector('[data-message]')?.textContent?.includes('expired'),
  )
  step = 'preserve the existing copy'
  const again = await codeFrom(source)
  const url = transferLink(server.url, again.replaceAll('-', ''))
  await target.goto(url)
  await choose(target, 'switch')
  await arrived(target, 'Nova')
  assert.deepEqual(await see(target), restored)
  await accounts(target)
  assert.equal(await target.locator('[data-slot]').count(), 1)
  step = 'import using a cold link'
  await third.goto('about:blank')
  await third.goto(url)
  await choose(third, 'import')
  await arrived(third, 'Nova')
  assert.deepEqual(await career(third), progress)
  assert.deepEqual(await see(third), [...restored.slice(0, -1), null])
  assert.deepEqual(await see(source), [...restored.slice(0, -1), 'Nova'])
  step = 'storage quota failure'
  const poor = await profile('Mint', 850)
  await poor.goto(transferLink(server.url, (await codeFrom(source)).replaceAll('-', '')))
  await poor.waitForSelector('[data-account=import]')
  await poor.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith('rover-rally-pack-2--')) throw new DOMException('Full', 'QuotaExceededError')
      return write.call(this, k, v)
    }
  })
  await choose(poor, 'import')
  await poor.waitForFunction(() => document.querySelector('[data-message]')?.textContent)
  await poor.reload()
  await arrived(poor, 'Mint')
  assert.deepEqual(await see(poor), ['Mint', 'loaf', 850, 860, 0, 0, 0, 'Mint'])
  step = 'add a legacy online driver on a device with progress'
  const legacy = await source.evaluate(async () => (await rally.pack.net.recovery()).code)
  await accounts(poor)
  await choose(poor, 'receive')
  await poor.locator('#acct-code').fill(legacy)
  await poor.locator('.account-sheet form button').tap()
  await poor.locator('[data-account=import]').waitFor()
  assert.match(await poor.locator('.acct-note').first().innerText(), /Online profile only/)
  await choose(poor, 'import')
  await arrived(poor, 'Nova')
  assert.deepEqual(
    await poor.evaluate(() => [
      rally.pack.garage.list.length,
      rally.profile.credits,
      rally.pack.profile.xp,
    ]),
    [9, 60, 0],
  )
  await accounts(poor)
  await poor.locator('[data-slot]').first().tap()
  await arrived(poor, 'Mint')
  assert.deepEqual(await see(poor), ['Mint', 'loaf', 850, 860, 0, 0, 0, 'Mint'])
  // A separate server keeps the refresh scenario independent of the
  // per-address transfer budget consumed by the rejection tests above.
  for (const c of browser.contexts()) await c.close()
  await server.close()
  server = await preview({ site, lab: true })
  {
    step = 'link two devices for repeat transfers'
    const source = await profile('Nova', 1730)
    const target = await profile('Echo', 340)
    await accounts(source)
    const initialCode = await codeFrom(source)
    await target.goto(transferLink(server.url, initialCode.replaceAll('-', '')))
    await choose(target, 'import')
    await arrived(target, 'Nova')
    step = 'a changed local balance or XP cannot replace a synced career'
    await source.evaluate(() => {
      rally.profile.credits += 77
      rally.pack.profile.xp += 99
      rally.pack.garage.keep()
    })
    const deviceCount = () => server.records.db.prepare('SELECT COUNT(*) AS n FROM keys').get().n
    const count = deviceCount()
    step = 'issue updated link'
    const freshCode = await codeFrom(source)
    await target.goto(transferLink(server.url, freshCode.replaceAll('-', '')))
    assert.deepEqual(await see(source), [...restored.slice(0, -1), 'Nova'])
    step = 'open comparison'
    await choose(target, 'compare')
    step = 'download the new copy for comparison'
    await target.locator('[data-account=update]').waitFor()
    assert.deepEqual(await see(target), restored)
    step = 'confirm replacement'
    await choose(target, 'update')
    await target.waitForFunction(
      () => !document.querySelector('.account-sheet') && window.rally?.profile?.credits === 1730,
    )
    await arrived(target, 'Nova')
    assert.deepEqual(await see(target), restored)
    assert.equal(deviceCount(), count)
    step = 'swap back to the local backup with the other account intact'
    await accounts(target)
    assert.equal(await target.locator('[data-slot]').count(), 1)
    await target.locator('summary').filter({ hasText: 'Previous local save' }).tap()
    await choose(target, 'swap')
    await target.waitForFunction(
      () => !document.querySelector('.account-sheet') && window.rally?.profile?.credits === 1730,
    )
    await arrived(target, 'Nova')
    assert.deepEqual(await see(target), restored)
    assert.equal(deviceCount(), count)
  }
  step = 'first name confirmed when a transfer reconnects the game'
  for (const c of browser.contexts()) await c.close()
  const first = await fresh()
  await first.goto(server.url)
  await first.waitForFunction(() => window.rally?.pack?.net?.state.features.transfers)
  await first.locator('#new-name').fill('Astro Fox')
  await first.evaluate(() => {
    rally.pack.net.disconnect()
    document
      .getElementById('new-name')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await first.locator('[data-act=kind-buy]').first().tap()
  await first.locator('.race-now').waitFor()
  await accounts(first)
  const shortcut = await codeFrom(first)
  const receiver = await fresh()
  await receiver.goto(transferLink(server.url, shortcut.replaceAll('-', '')))
  await receiver.locator('[data-account=import]').waitFor()
  assert.match(await receiver.locator('.acct-driver').first().innerText(), /Astro Fox/i)
  await choose(receiver, 'import')
  await arrived(receiver, 'Astro Fox')
  assert.deepEqual(
    await receiver.evaluate(() => [
      rally.profile.name,
      rally.profile.credits,
      rally.pack.garage.list.length,
    ]),
    ['Astro Fox', 60, 1],
  )
  assert.equal(errors, 0)
  console.log(
    'Account transfer, cold link, duplicate, quota rollback, tab isolation, older code, refresh, undo and offline name passed.',
  )
} catch {
  throw Error('Account check failed at ' + step + '. Private test links are omitted.')
} finally {
  await browser?.close()
  await server?.close()
}
