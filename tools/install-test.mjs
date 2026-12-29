import { chromium, webkit } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { installationInfo } from './npm/choices.mjs'
import { plan } from '../web/site/selection.mjs'
const info = installationInfo()
if (process.argv.includes('--registry') && !info.registry)
  throw Error('Run the verified registry test only after the release is available and checked.')
const url = process.argv.find(s => s.startsWith('http'))
const server = url
  ? null
  : spawn(process.execPath, ['tools/serve.mjs', '0'], { stdio: ['ignore', 'pipe', 'inherit'] })
try {
  const root =
    url ??
    String((await once(server.stdout, 'data', { signal: AbortSignal.timeout(6000) }))[0]).trim()
  await inspect(root)
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
}
async function inspect(root) {
  mkdirSync('.tmp/install', { recursive: true })
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true })
    try {
      const plain = await browser.newPage({ javaScriptEnabled: false })
      await plain.goto(root + 'install/index.html')
      assert.equal(await plain.textContent('#command'), plan(info, ['veyra']).command)
      assert.match(await plain.textContent('noscript'), /compiler only/)
      assert.equal(await plain.locator('#native-pending').count(), info.nativeRegistry ? 0 : 1)
      assert.equal(await plain.locator('#native [data-copy]').count(), info.nativeRegistry ? 6 : 0)
      assert.equal(await plain.locator('#native a[href$="/tag/v' + info.kit + '"]').count(), 1)
      assert.doesNotMatch(await plain.content(), /\.tgz\b|packages\.zip|Install from a local kit/)
      await plain.close()
      for (const width of [1440, 390, 320]) {
        const mobile = width < 500
        const page = await browser.newPage({
          viewport: { width, height: mobile ? 840 : 945 },
          hasTouch: mobile,
        })
        const press = async selector =>
          mobile ? page.locator(selector).tap() : page.locator(selector).click()
        const errors = []
        page.on('pageerror', err => errors.push(err.message))
        await page.route('**/*', request => {
          const target = new URL(request.request().url())
          if (
            target.origin === new URL(root).origin ||
            ['data:', 'blob:'].includes(target.protocol)
          )
            return request.continue()
          errors.push('Unexpected request outside the site')
          return request.abort()
        })
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'clipboard', {
            value: {
              writeText: async text => {
                window.copiedText = text
              },
            },
          }),
        )
        await page.goto(root + 'install/index.html#studio')
        await page.locator('[data-next=studio]').waitFor()
        const check = async (keys, options) => {
          const value = plan(info, keys, options)
          assert.equal(await page.locator('#command').textContent(), value.command)
          assert.equal(await page.locator('#json').textContent(), value.fragment)
          assert.equal(await page.locator('#result').isVisible(), !!keys.length)
          assert.equal(await page.locator('input:indeterminate').count(), value.added.length)
          assert.doesNotMatch(value.command + value.fragment, /\.tgz\b|https?:|file:/)
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        }
        await check(['studio'])
        if (mobile) {
          const title = await page.locator('#studio strong').boundingBox()
          const nav = await page.locator('#choose .package-head').boundingBox()
          assert.ok(
            title.y >= nav.y + nav.height,
            'The preset is hidden behind the sticky controls',
          )
        }
        assert.equal(await page.locator('#registry').count(), 0)
        assert.equal(
          (await page.textContent('.registry-note')).includes('awaiting publication'),
          !info.registry,
        )
        await page.screenshot({ path: '.tmp/install/' + engine.name() + width + '.png' })
        await check(['studio'])
        await press('#dev')
        assert.equal(await page.locator('#peers').isVisible(), false)
        await check(['studio'], { dev: true })
        await press('#config summary')
        await press('#vite')
        await check(['studio', 'vite'], { dev: true })
        assert.equal(await page.locator('#peers').isVisible(), true)
        assert.match(await page.textContent('#command'), / typescript@/)
        await press('#peers')
        await check(['studio', 'vite'], { dev: true, peers: false })
        assert.doesNotMatch(await page.textContent('#command'), / typescript@/)
        await press('#clear')
        await check([], { dev: true, peers: false })
        await press('#all')
        await press('#peers')
        await check(Object.keys(info.items), { dev: true })
        await press('.snippet:has(#command) button')
        assert.equal(
          await page.evaluate(() => window.copiedText),
          await page.textContent('#command'),
        )
        await press('.snippet:has(#json) button')
        assert.equal(
          await page.evaluate(() => window.copiedText),
          await page.locator('#json').textContent(),
        )
        await press('#clear')
        await press('#relay')
        await check(['relay'], { dev: true })
        assert.equal(await page.locator('[data-next=relay]').isVisible(), true)
        await page.goto(root + 'install/index.html#typescript')
        await page.locator('[data-next=typescript]').waitFor()
        await check(['typescript'], { dev: true })
        assert.match(await page.textContent('#command'), / typescript@/)
        await press('#peers')
        assert.doesNotMatch(await page.textContent('#command'), / typescript@/)
        await check(['typescript'], { dev: true, peers: false })
        await page.goto(root + 'install/index.html#mcp')
        await page.locator('[data-next=mcp]').waitFor()
        await check(['mcp'], { dev: true })
        await press('#upgrade summary')
        const version = info.items.veyra.version
        assert.equal(
          await page.textContent('#upgrade-command'),
          'npx --package=@veyra-lang/veyra@' + version + ' veyra upgrade --to ' + version,
        )
        for (const path of ['guide/typescript.html', 'guide/index.html', 'workshop/index.html']) {
          await page.goto(root + path)
          assert.doesNotMatch(
            await page.innerText('body'),
            /\.tgz\b|packages\.zip|Install from a local kit/,
          )
        }
        assert.deepEqual(errors, [])
        console.log(engine.name(), width, 'package names, upgrade and registry visibility checked')
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
}
