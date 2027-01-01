// Exercise the local production HTML + lab hooks with no third-party origins.
import { chromium, webkit } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { preview } from './rover-preview.mjs'
import { firstDrive } from './rover-start.mjs'
const opt = k => process.argv.find(x => x.startsWith('--' + k + '='))?.slice(k.length + 3)
const apple = process.argv.includes('--webkit')
const shots = opt('shots')
if (shots) await mkdir(shots, { recursive: true })
const server = await preview({ site: opt('from'), lab: true })
let browser
try {
  browser = await (apple ? webkit : chromium).launch({
    headless: true,
    ...(!apple && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal'] }
      : {}),
  })
  const p = await browser.newPage({
    locale: 'es-MX',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = [],
    requests = []
  let testingFailure = false
  p.on('pageerror', e => {
    errors.push(e.message)
    console.log('error', e.stack?.slice(0, 500))
  })
  p.on('console', e => {
    if (e.type() === 'error' && !(testingFailure && e.text().includes('503')))
      console.log('console', e.text().slice(0, 165))
  })
  p.on('request', r => {
    if (r.url().includes('/pack/i18n-')) requests.push(new URL(r.url()).pathname.split('/').at(-1))
  })
  await p.route(/^https?:/, route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  )
  p.setDefaultTimeout(12000)
  const tap = n =>
    p
      .locator('[data-act="' + n + '"]:visible')
      .first()
      .tap()
  const shot = async k => {
    await p.waitForTimeout(150)
    if (shots) await p.screenshot({ path: shots + '/' + k + '.jpg', quality: 92 })
  }
  const screen = name =>
    p.evaluate(s => {
      rally.go(s)
    }, name)
  const state = async code => {
    await p.waitForFunction(code => document.documentElement.lang === code, code)
    return p.evaluate(() => ({ ...rally.pack.language.state }))
  }
  const pick = async code => {
    assert.equal(await p.evaluate(code => rally.pack.language.setLanguage(code), code), true)
    if (code !== 'auto') await state(code)
  }
  await p.addInitScript(() => {
    window.langEvents = []
    window.addEventListener('rover-language', event => window.langEvents.push({ ...event.detail }))
  })
  await p.goto(server.url)
  await firstDrive(p)
  assert.deepEqual(await state('es'), { language: 'es', preferred: 'auto', source: 'browser' })
  await shot('es-home')
  assert.deepEqual(requests, ['i18n-es.json'])
  await tap('settings')
  await shot('es-settings')
  const picker = p.locator('[data-language]')
  const codes = await picker.locator('option').evaluateAll(list => list.map(n => n.value))
  assert.deepEqual(codes, [
    'auto',
    'en',
    'es',
    'pt-BR',
    'de',
    'fr',
    'it',
    'tr',
    'zh-Hans',
    'ja',
    'fa',
    'kk',
    'ru',
  ])
  await p.evaluate(() => {
    const root = document.querySelector('#ui')
    const el = document.createElement('section')
    el.id = 'locale-fixture'
    el.hidden = true
    // Deliberately name the driver, map, rover and chat after common controls.
    el.innerHTML =
      '<span data-driver-name>Back</span><div class="cm-card"><p>Garage</p></div><div class="cm-info"><b>Race</b></div><div class="room-chat"><ol><li><div><b>Ready</b><p>Settings</p></div></li></ol></div><b class="rover-rename"><span>Continue</span></b><span translate="no">Home</span><button aria-label="Open Garage" title="Race">Back</button><input value="Race" placeholder="Room code">'
    root.append(el)
    window.localeClicks = 0
    el.querySelector('button').onclick = () => window.localeClicks++
    window.localeButton = el.querySelector('button')
    window.localeInput = el.querySelector('input')
  })
  await picker.selectOption('de')
  assert.equal((await state('de')).source, 'manual')
  await p.evaluate(() => {
    globalThis.RoverTelegram = { language: 'ja-JP' }
  })
  await p.evaluate(() => rally.pack.language.refreshLanguage())
  assert.equal((await state('de')).source, 'manual')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await shot('de-' + width)
    assert.ok(await picker.isVisible())
    const box = await picker.boundingBox()
    assert.ok(
      box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
    )
  }
  await picker.selectOption('auto')
  assert.equal((await state('ja')).source, 'telegram')
  await picker.selectOption('ru')
  assert.deepEqual(await state('ru'), { language: 'ru', preferred: 'ru', source: 'manual' })
  const check = await p.evaluate(() => {
    const el = document.querySelector('#locale-fixture'),
      button = el.querySelector('button')
    button.click()
    return {
      names: [
        ...el.querySelectorAll(
          '[data-driver-name],p,b:not(.rover-rename),.rover-rename span,[translate=no]',
        ),
      ].map(n => n.textContent),
      action: button.textContent,
      tip: button.getAttribute('aria-label'),
      typed: el.querySelector('input').value,
      click: window.localeClicks,
      same: button === window.localeButton && el.querySelector('input') === window.localeInput,
    }
  })
  assert.deepEqual(check, {
    names: ['Back', 'Garage', 'Race', 'Ready', 'Settings', 'Continue', 'Home'],
    action: 'Назад',
    tip: 'Открыть Garage',
    typed: 'Race',
    click: 1,
    same: true,
  })
  await pick('en')
  assert.equal(await p.locator('#locale-fixture button').textContent(), 'Back')
  assert.equal(await p.locator('#locale-fixture button').getAttribute('aria-label'), 'Open Garage')
  await p.evaluate(() => document.querySelector('#locale-fixture').remove())
  // Failure must leave the previous language and preference untouched.
  testingFailure = true
  await p.route('**/i18n-tr.json*', r => r.fulfill({ status: 503, body: 'unavailable' }), {
    times: 1,
  })
  assert.equal(await p.evaluate(() => rally.pack.language.setLanguage('tr')), false)
  testingFailure = false
  assert.equal((await state('en')).preferred, 'en')
  assert.equal(await p.evaluate(() => rally.pack.language.setLanguage('../../en')), false)
  const rapid = await p.evaluate(() =>
    Promise.all(['fr', 'de', 'es'].map(x => rally.pack.language.setLanguage(x))),
  )
  assert.equal(rapid.at(-1), true)
  assert.equal((await state('es')).preferred, 'es')
  assert.equal(await p.evaluate(() => localStorage.getItem('rover-rally-language')), 'es')
  for (const code of codes.slice(1)) {
    await pick(code)
    assert.equal(
      await p.evaluate(() => document.documentElement.dir),
      code === 'fa' ? 'rtl' : 'ltr',
    )
    await screen('home')
    await p.waitForFunction(
      () =>
        document.querySelector('.race-now b')?.textContent === rally.pack.language.t('Solo race'),
    )
    await p.evaluate(
      () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    )
    assert.equal(
      await p
        .locator('.race-now b')
        .evaluate(
          n => n.scrollWidth <= n.clientWidth + 3 || document.documentElement.lang === 'en',
        ),
      true,
      code,
    )
    await shot(code + '-home')
    for (const section of [
      'online',
      'garage',
      'tables',
      'workshop',
      'race-setup',
      'settings:graphics',
    ]) {
      await screen('home')
      await screen(section)
      await p.waitForTimeout(35)
      if (['ru', 'fa', 'kk', 'ja'].includes(code))
        await shot(code + '-' + section.replace(':', '-'))
    }
  }
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await screen('home')
    await shot('ru-home-' + width)
    await tap('settings')
    await shot('ru-settings-' + width)
    assert.ok(await picker.isVisible())
  }
  await p.setViewportSize({ width: 390, height: 844 })
  if (process.argv.includes('--offline')) {
    await tap('settings:device')
    await p.locator('[data-act=save-copy]:enabled').waitFor()
    await tap('save-copy')
    await p.waitForFunction(
      () =>
        !document.querySelector('[data-act=remove-copy]')?.hidden &&
        !!navigator.serviceWorker.controller,
      null,
      { timeout: 30000 },
    )
    const files = await p.evaluate(async () => {
      const base = new URL('./', location.href).href
      const book = await caches.open('rover-rally:' + base)
      const entry = await (await book.match(base + 'offline.json')).json()
      const cache = await caches.open(entry.cache)
      return (await cache.keys()).filter(req => req.url.includes('/pack/i18n-')).length
    })
    assert.equal(files, 11)
    await p.unrouteAll({ behavior: 'wait' })
    await p.context().setOffline(true)
    await p.reload()
    await state('ru')
    await p.locator('.race-now').waitFor()
    await pick('fr')
    await shot('fr-offline')
    await pick('ru')
    await p.context().setOffline(false)
  }
  await p.reload()
  await p.locator('.race-now').waitFor()
  assert.equal((await state('ru')).source, 'manual')
  await tap('wallet')
  await shot('ru-wallet')
  assert.ok(!(await p.locator('#ui').innerText()).includes(' to go'))
  await screen('home')
  await tap('race-now')
  await p.waitForFunction(
    () => rally.screen === 'race' && document.querySelector('#lap')?.textContent?.includes('Круг'),
    null,
    { timeout: 30000 },
  )
  await shot('ru-race')
  assert.ok(await p.evaluate(() => rally.race.players.length > 1))
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      browser: apple ? 'webkit' : 'chromium',
      codes,
      requests: requests.length,
      fixture: check,
      race: await p.locator('#lap').textContent(),
    }),
  )
} finally {
  await browser?.close()
  await server.close()
}
