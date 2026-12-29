// Edit and play the shipped pages. Inspect only their visible controls and
// downloaded files. The archive runs without installing any dependencies.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync as write,
  readFileSync as read,
  rmSync,
} from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const args = process.argv.slice(2)
const root = args.find(arg => arg.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.match(root, /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/$/)
const type = args.includes('--webkit') ? webkit : chromium
const out = resolve('.tmp/studio-references')
mkdirSync(out, { recursive: true })
const folder = mkdtempSync(join(out, 'run-'))

function rebuild(zip, stage, id, name) {
  const pkg = unzipSync(zip)
  assert(pkg['engine/play/references.mjs'])
  const rules = strFromU8(pkg['rules.vey'])
  assert(rules.includes(name))
  const path = stage ? 'scene.json' : 'game.json'
  const project = JSON.parse(strFromU8(pkg[path]))
  const items = stage ? project.nodes : project.objects
  assert(!items.some(item => item.id === (stage ? 'apricot' : 'lamp1')))
  assert(items.some(item => item.id === id))
  const work = mkdtempSync(join(folder, 'offline-'))
  for (const [file, bytes] of Object.entries(pkg)) {
    assert(/^[a-zA-Z0-9._/-]+$/.test(file) && !file.startsWith('/') && !file.includes('..'))
    const target = join(work, file)
    mkdirSync(dirname(target), { recursive: true })
    write(target, bytes)
  }
  const run = option =>
    execFileSync(process.execPath, ['build.mjs', option], {
      cwd: work,
      encoding: 'utf8',
      stdio: 'pipe',
      timeout: 45000,
    })
  run('--test')
  run('--preview')
  assert.deepEqual(read(join(work, 'dist/index.html')), Buffer.from(pkg['index.html']))
  // Change only the current level. The downloaded standalone game retains
  // its original slots and would falsely pass if the editor checked it.
  items.splice(
    items.findIndex(item => item.id === id),
    1,
  )
  write(join(work, path), JSON.stringify(project))
  for (const command of ['--test', '--preview'])
    assert.throws(
      () => run(command),
      error => error.stderr.includes(name) && error.stderr.includes('No object matches'),
    )
  write(join(work, path), pkg[path])
  write(join(work, 'rules.vey'), rules.replace(name, 'OBJ_deleted'))
  assert.throws(
    () => run('--test'),
    error => error.stderr.includes('OBJ_deleted'),
  )
  assert.deepEqual(read(join(work, 'dist/index.html')), Buffer.from(pkg['index.html']))
}

const browser = await type.launch({ headless: true })
const sizes = { 320: 568, 390: 844, 568: 320, 1440: 900 }
async function run(stage, width, routeMode) {
  const mobile = width < 1000
  const label = stage ? 'orchard' : 'sparks'
  const tag = [type.name(), width, routeMode, label].join('-')
  const page = await browser.newPage({
    viewport: { width, height: sizes[width] },
    acceptDownloads: true,
    isMobile: mobile,
    hasTouch: mobile,
    locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
  })
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const el = s => page.locator(s)
  const hit = s => (mobile ? el(s).tap() : el(s).click())
  const nav = name => hit('button[data-pane=' + name + ']:visible')
  const item = id => (stage ? '[data-node="' + id + '"]' : '[data-record="' + id + '"]')
  const pick = async id => {
    if (!(await el(item(id)).isVisible())) await nav(stage ? 'tree' : 'scene')
    await hit(item(id))
    if (!(await el('#objectRef').isVisible())) await nav(stage ? 'properties' : 'inspect')
    await el('#objectRef').waitFor()
    assert.equal(await el('#objectRef').inputValue(), 'OBJ_' + id)
  }
  const shot = name => page.screenshot({ path: join(out, tag + '-' + name + '.png') })
  const noOverflow = async () =>
    assert.deepEqual(
      await page.evaluate(() =>
        [...document.querySelectorAll('body,#script,#insertObject,#objectRef,#properties')]
          .filter(n => n.getClientRects().length && n.scrollWidth > n.clientWidth + 1)
          .map(n => ({
            id: n.id || 'body',
            width: n.clientWidth,
            scroll: n.scrollWidth,
            items: [...n.querySelectorAll('*')]
              .filter(k => k.scrollWidth > k.clientWidth + 1 && k.clientWidth > 0)
              .slice(0, 18)
              .map(k => [
                k.id || k.tagName,
                k.className?.baseVal || String(k.className),
                k.textContent.trim().slice(0, 42),
                k.getBoundingClientRect().right,
                k.clientWidth,
                k.scrollWidth,
              ]),
          })),
      ),
      [],
    )
  const id = stage ? 'first' : 'lamp2'
  const name = 'OBJ_' + id
  try {
    await page.goto(
      root +
        'studio/' +
        (stage ? 'index' : 'play') +
        '.html#' +
        label +
        (routeMode === 'legacy' ? '/zz' : ''),
    )
    await el(stage ? '#canvas canvas' : '#workspace[data-ready=true]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await pick(id)
    await noOverflow()
    await shot('selected')
    await nav('script')
    const editor = el('#editor')
    const original = await editor.inputValue()
    const source = stage
      ? original.replace(
          'score += 100',
          'score += 100\n        if object == TARGET { score += 37 }',
        )
      : original.replace('pointAt(0)', 'pointAt(TARGET)')
    const [before, after] = source.split('TARGET')
    assert(after)
    await editor.fill(before)
    await el('#insertObject').selectOption(name)
    assert.equal(await editor.inputValue(), before + name)
    await page.keyboard.insertText(after)
    assert.equal(await editor.inputValue(), before + name + after)
    await hit('#apply')
    assert(await el('#apply').isDisabled(), await el('#diagnostic').innerText())
    await noOverflow()
    if (!stage) {
      await el('#file').selectOption('bindings.vey')
      assert(await el('#insertObject').isHidden())
      assert((await editor.inputValue()).includes('const OBJ_lamp2 = 1'))
      await el('#file').selectOption('rules.vey')
    }
    await editor.fill(before + 'OBJ_missing' + after)
    await hit('#apply')
    assert.match(await el('#diagnostic').innerText(), /G1001/)
    assert.equal(
      await editor.evaluate(e => e.value.slice(e.selectionStart, e.selectionEnd)),
      'OBJ_missing',
    )
    assert(await el('#message').isHidden())
    assert(
      await el('#diagnostic').evaluate(n => {
        const r = n.getBoundingClientRect()
        const host = n.parentElement.getBoundingClientRect()
        return r.height >= 36 && r.top >= host.top - 1 && r.bottom <= host.bottom + 1
      }),
    )
    await shot('diagnostic')
    await hit(stage ? '#restore' : '#discard')
    assert.equal(await editor.inputValue(), before + name + after)
    await pick(stage ? 'apricot' : 'lamp1')
    const remove = stage ? '#act-delete' : '#delete'
    await hit(remove)
    await pick(id)
    await hit(remove)
    await el('#message')
      .filter({ hasText: /No object matches/ })
      .waitFor()
    assert.equal(await el('#objectRef').inputValue(), name)
    await shot('rejected')
    await nav('script')
    if (!stage) {
      await el('#file').selectOption('bindings.vey')
      assert((await editor.inputValue()).includes('const OBJ_lamp2 = 0'))
      await el('#file').selectOption('rules.vey')
    }
    await hit('#play')
    if (stage) {
      await page.keyboard.down('KeyD')
      await el('#tally').filter({ hasText: /137/ }).waitFor()
      await page.keyboard.up('KeyD')
    } else {
      await el('#workspace[data-mode=run]').waitFor()
      const box = await el('#canvas').boundingBox()
      const scale = Math.min(box.width / 640, box.height / 380)
      for (const [px, py] of [
        [197, 94],
        [326, 204],
        [486, 87],
        [543, 285],
      ]) {
        const x = box.x + box.width / 2 + (px - 320) * scale
        const y = box.y + box.height / 2 + (py - 190) * scale
        if (mobile) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
        await page.waitForTimeout(70)
      }
      await el('#result').waitFor()
      assert.match(await el('#outcome').innerText(), /You won/)
    }
    assert(await el('#message').isHidden())
    await shot('played')
    await hit('#stop')
    await hit(stage ? '#export' : '#publish')
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 24000 }),
      hit(stage ? '#zip' : '#archive'),
    ])
    const zip = read(await file.path())
    write(join(out, tag + '.zip'), zip)
    rebuild(zip, stage, id, name)
    assert.deepEqual(errors, [])
    console.log(
      tag,
      'insert, error selection, slot change, rejected deletion, play, offline archive and negative tests',
    )
  } catch (error) {
    await shot('error').catch(() => {})
    console.error(
      tag,
      errors,
      await page
        .locator('#diagnostic,#message')
        .allTextContents()
        .catch(() => []),
    )
    throw error
  } finally {
    await page.close()
  }
}

try {
  const widths = args.filter(s => Object.hasOwn(sizes, s)).map(Number)
  for (const width of widths.length ? widths : [320, 1440])
    for (const stage of args.includes('--stage')
      ? [true]
      : args.includes('--board')
        ? [false]
        : [true, false])
      for (const routeMode of args.includes('--both')
        ? ['legacy', 'direct']
        : [width < 1000 ? 'legacy' : 'direct'])
        await run(stage, width, routeMode)
} finally {
  await browser.close()
  rmSync(folder, { force: true, recursive: true })
}
