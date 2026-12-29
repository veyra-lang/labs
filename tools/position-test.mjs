// Check the public build and both worker transports. No input leaves loopback.
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { readFileSync as read, mkdirSync } from 'node:fs'
import { chromium, webkit } from 'playwright-core'
import { demoServer } from '../examples/positions/serve.mjs'
import { compile } from '../src/index.mjs'

const base = process.argv.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.match(base, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const output = '.tmp/visual-review/positions'
mkdirSync(output, { recursive: true })
const code = compile(read('examples/positions/snapshot.vey', 'utf8'), {
  file: 'snapshot.vey',
}).bytes
assert.ok(read('docs/network/positions/snapshot.wasm').equals(code))
const errors = []
const server = demoServer(code)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port + '/'
const expected = (a, b, c) => {
  const buf = Buffer.alloc(5)
  buf.writeInt16LE(a)
  buf.writeInt16LE(b, 2)
  buf.writeUInt8(c, 4)
  return [buf.subarray(0, 2), buf.subarray(2, 4), buf.subarray(4)].map(chunk =>
    chunk.toString('hex').toUpperCase().match(/../g).join(' '),
  )
}
try {
  for (const driver of [chromium, webkit]) {
    const browser = await driver.launch({ headless: true })
    try {
      for (const [name, url, width, height] of [
        ['site', base + 'network/positions/', 1440, 940],
        ['small', base + 'network/positions/', 320, 568],
        ['shared', host, 1024, 768],
        ['transfer', host + '?plain=1', 390, 844],
      ]) {
        const tag = driver.name() + '-' + name
        const phone = width < 480
        const p = await browser.newPage({
          viewport: { width, height },
          isMobile: phone,
          hasTouch: phone,
        })
        p.on('pageerror', err => errors.push(err.message))
        p.on('response', response => {
          if (response.status() >= 400) errors.push([response.status(), response.url()])
        })
        p.setDefaultTimeout(7500)
        const $ = s => p.locator(s)
        const shot = part =>
          p.screenshot({ path: output + '/' + tag + '-' + part + '.png', fullPage: true })
        const check = async values => {
          const bytes = expected(...values)
          await p.waitForFunction(
            v =>
              v.every(
                (hex, i) =>
                  document.getElementById(['xBytes', 'zBytes', 'flagByte'][i]).textContent === hex,
              ),
            bytes,
          )
          assert.deepEqual(await $('.packet-wire strong').allTextContents(), bytes)
        }
        try {
          await p.goto(url)
          await check([-20, 513, 165])
          const transport = await $('#transport').getAttribute('data-mode')
          const isolated = await p.evaluate(() => crossOriginIsolated)
          if (name === 'shared' || name === 'transfer') assert.equal(transport, name)
          else assert.equal(transport, isolated ? 'shared' : 'transfer')
          assert.equal(await $('#payload').innerText(), '9 B in · 5 B out · 14 B copied')
          await p.evaluate(() => document.fonts.ready)
          await shot('first')
          await $('[name="players"]').selectOption('4096')
          await $('[name="x"]').fill('32767')
          await $('[name="z"]').fill('-32768')
          await $('[name="flags"]').fill('7')
          await check([32767, -32768, 7])
          assert.equal(
            await $('#payload').innerText(),
            '36,864 B in · 20,480 B out · 57,344 B copied',
          )
          await shot('maximum')
          await $('[name="flags"]').fill('256')
          assert.match(await $('#payload').innerText(), /limits/)
          assert.equal(await $('#flagByte').innerText(), '–')
          await $('[name="flags"]').fill('255')
          await check([32767, -32768, 255])
          await $('#arena').scrollIntoViewIfNeeded()
          const r = await $('#arena').boundingBox()
          if (phone) await p.touchscreen.tap(r.x + r.width * 0.73, r.y + r.height * 0.22)
          else {
            await p.mouse.move(r.x + r.width * 0.47, r.y + r.height * 0.47)
            await p.mouse.down()
            await p.mouse.move(r.x + r.width * 0.73, r.y + r.height * 0.22, { steps: 14 })
            await p.mouse.up()
          }
          const get = async name => Number(await $('[name="' + name + '"]').inputValue())
          const x = await get('x'),
            z = await get('z')
          assert.ok(x > 5000 && x < 22000 && z > x && z < 30000)
          await check([x, z, 255])
          const visible = await p.evaluate(() => [
            document.documentElement.scrollWidth <= innerWidth + 1,
            ...Array.from(
              document.querySelectorAll(
                '.packet-board input,.packet-board button,.packet-wire strong',
              ),
            ).map(el => el.scrollWidth <= el.clientWidth + 1),
          ])
          assert.ok(visible.every(Boolean), tag + ' field overflow ' + JSON.stringify(visible))
          console.log(tag, transport, 'boundary bytes, 4096 rows, validation and map passed')
        } catch (e) {
          await shot('problem')
          console.error(
            tag,
            errors,
            await $('#transport').innerText(),
            await $('#payload').innerText(),
          )
          throw e
        } finally {
          await p.close()
        }
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
assert.deepEqual(errors, [])
