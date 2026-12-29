// Exercise the authoring workflow through Studio controls. No page hooks
// create or modify components. The same saved files can be opened in either
// browser, and all sample art is built from local fixtures.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import { make } from '../tests/prefabs-fixture.mjs'
import { inspect, readProject, readPrefab } from '../packages/engine/prefabs/index.mjs'
import { readScene } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { importAsset } from '../packages/engine/assets/index.mjs'
import { boat, sprite } from './studio-assets-fixtures.mjs'

const args = process.argv.slice(2)
const root = args.find(s => s.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.equal(new URL(root).hostname, '127.0.0.1')
const out = resolve('.tmp/studio-prefabs')
mkdirSync(out, { recursive: true })
const sizes = { 320: 568, 390: 844, 568: 320, 844: 390, 1080: 720, 1440: 900 }
const widths = args.filter(k => Object.hasOwn(sizes, k)).map(Number)
const variants = ['legacy', 'direct']
const engine = args.includes('--webkit') ? webkit : chromium
// --exchange imports the opposite browser's actual downloaded files from
// its full 320px run, in a new storage partition, through both file pickers.
const exchange = args.includes('--exchange')
const otherBrowser = engine === chromium ? 'webkit' : 'chromium'
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const checked = []
const json = object => Buffer.from(JSON.stringify(object))
const child = (p, instance, id) => {
  const key = p.instances[0].parts.find(row => row[1] === id)[0]
  return new Map(instance.parts).get(key)
}
function sample(mode, assembly) {
  const original = make(mode)
  if (assembly) {
    original.assets = [
      importAsset(mode === '3d' ? boat() : sprite(), {
        id: 'art1',
        name: mode === '3d' ? 'mark.glb' : 'mark.png',
      }),
    ]
    const grass = original.nodes.find(v => v.id === 'grass')
    grass.asset = 'art1'
    grass.y = 0.3
    grass.rotationZ = 18
  } else {
    original.nodes = original.nodes.filter(n => !n.parent && n.id !== 'arch')
    original.actions = original.actions.filter(n => !n.source)
    original.name = 'An independent project'
    original.assets = [importAsset(sprite('solid'), { id: 'art1', name: 'other.png' })]
  }
  return readScene(original)
}
async function check(width, variant) {
  const mobile = width <= 900,
    height = sizes[width],
    orchard = args.includes('--orchard'),
    mode = orchard || variant === 'legacy' ? '3d' : '2d'
  const tag = engine.name() + '-' + width + '-' + variant + (orchard ? '-orchard' : '')
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
    locale: variant === 'legacy' ? 'en-GB' : 'en-US',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  const record = { tag, mode, checks: [], errors: [], images: [] }
  const transfer = (name, own) =>
    exchange ? read(out + '/' + otherBrowser + '-320-' + variant + '-' + name) : own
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
  page.setDefaultTimeout(7500)
  const sel = name => page.locator(name)
  const hit = async name => {
    const node = sel(name)
    if (mobile) await node.tap()
    else await node.click()
  }
  const shot = async label => {
    await page.waitForTimeout(100)
    await page.screenshot({ path: out + '/' + tag + '-' + label + '.png' })
    record.images.push(label)
  }
  const audit = async label => {
    await shot(label)
    const clips = await page.evaluate(() => {
      const bad = []
      for (const el of document.querySelectorAll(
        '#components, #modal, .asset-foot, #components button, #components select,#components .pf-field, #components h3,#components .pf-result, #components .pf-diff,#components .pf-actions',
      )) {
        const box = el.getBoundingClientRect()
        if (!box.width || !box.height) continue
        if (el.matches('#components select') && box.height < 33)
          bad.push([el.id, 'picker too short', box.height])
        if (el.scrollWidth > el.clientWidth + 2 || box.x < -1 || box.right > innerWidth + 1)
          bad.push([el.id || el.className, el.clientWidth, el.scrollWidth, box.x, box.right])
      }
      const image = document.getElementById('pfScene')?.getBoundingClientRect()
      const footer = document.querySelector('#components .pf-sticky')?.getBoundingClientRect()
      if (image && footer && (image.height < 95 || image.bottom > footer.top + 1))
        bad.push(['Preview obscured', image.height, image.bottom, footer.top])
      return bad
    })
    assert.deepEqual(clips, [], label + ' ' + JSON.stringify(clips))
    if (args.includes('--audit') && (await sel('#components').isVisible())) {
      if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axe)
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run(document.querySelector('#modal'), {
            runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          })
        ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
      )
      if (issues.length) fail(label + ' ' + JSON.stringify(issues))
    }
  }
  const send = async (control, name, buffer) => {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), hit(control)])
    await dialog.setFiles({ name, buffer, mimeType: 'application/json' })
  }
  const get = async control => {
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 24000 }),
      hit(control),
    ])
    return read(await file.path())
  }
  const download = async id => {
    await hit('#export')
    return get('#' + id)
  }
  const snapshot = async () => JSON.parse(await download('saveLinked'))
  const waitClosed = () => sel('#modal').waitFor({ state: 'hidden' })
  const close = () => hit('#modal [data-dismiss]')
  const tree = async () => {
    if (mobile && !(await sel('#tree').isVisible())) await hit('[data-pane=tree]:visible')
  }
  const pick = async id => {
    await tree()
    await hit('[data-node="' + id + '"]')
  }
  const change = async (name, value) => {
    const key = '#prop-' + name
    await sel(key).fill(String(value))
    await sel(key).blur()
    assert.equal(await sel(key).inputValue(), String(value))
  }
  const undo = async redo => {
    if (mobile) {
      await tree()
      await hit(redo ? '#mRedo' : '#mUndo')
    } else await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z')
  }
  const open = async () => {
    if (!mobile) await page.keyboard.press('g')
    else {
      await tree()
      await hit('#prefabs')
    }
    await sel('#components').waitFor()
  }
  const set = async (id, value) => sel('#' + id).fill(String(value))
  const uploadScene = async (data, name) => {
    await hit('#projects')
    await send('#load', name, json(data))
    await page.waitForFunction(
      title => document.getElementById('projectName').textContent === title,
      data.level?.name ?? data.name,
    )
    await page.waitForTimeout(130)
  }
  const apply = async () => {
    await hit('#pfApply')
    await waitClosed()
  }
  const saved = async () =>
    page.waitForFunction(
      () =>
        document.getElementById('app')?.dataset.storage === 'saved' &&
        location.hash.startsWith('#draft/'),
    )
  async function extendOrchard() {
    // All choices are made through visible object names and inspector fields.
    // The test only reads linked metadata after placement to verify the result.
    const choose = async (label, index = 0) => {
      await tree()
      const item = sel('#objects').getByText(label, { exact: true }).nth(index)
      if (mobile) await item.tap()
      else await item.click()
    }
    await choose('Beacon hill')
    await shot('selected')
    await open()
    await audit('capture')
    await hit('#pfCreate')
    await hit('#pfPlace')
    for (const [key, value] of [
      ['pfCount', 3],
      ['pfX', 13.5],
      ['pfY', 1.35],
      ['pfZ', 0],
      ['pfDX', 5.6],
    ])
      await set(key, value)
    await audit('placement')
    await hit('#pfReview')
    await sel('#pfScene canvas').waitFor()
    await audit('preview')
    await apply()
    await saved()
    const original = await snapshot()
    assert.equal(original.instances.length, 4)
    assert.equal(original.level.nodes.length, 46)
    record.checks.push('captured Beacon hill and placed three new hills with a 5.6 metre step')
    await choose('Red maple', 1)
    await change('height', 5.4)
    await choose('Red maple', 2)
    await change('color', '#2e8291')
    await open()
    await audit('edited')
    await hit('#pfPublish')
    await sel('#pfScene canvas').waitFor()
    await audit('propagate')
    const report = (await sel('#pfSummary').innerText()).trim()
    assert.match(report, /3 \/ 3/)
    assert.match(report, /1$/)
    await sel('#pfFocus').selectOption({ index: 2 })
    await hit('#pfBefore')
    await shot('maple-before')
    await hit('#pfAfter')
    await shot('maple-after')
    await apply()
    const result = await snapshot()
    const maples = p => p.level.nodes.filter(n => n.name === 'Red maple')
    assert.deepEqual(
      maples(result).map(n => n.height),
      [3.6, 5.4, 3.6, 3.6],
    )
    assert.deepEqual(
      maples(result).map(n => n.color),
      Array(4).fill('#2e8291'),
    )
    assert.deepEqual(result.instances, original.instances)
    await undo(false)
    const previous = await snapshot()
    assert.deepEqual(
      maples(previous).map(n => n.color),
      ['#d66446', '#d66446', '#2e8291', '#d66446'],
    )
    await undo(true)
    assert.deepEqual(await snapshot(), result)
    write(out + '/' + tag + '-project.json', json(result))
    record.checks.push(
      'changed the third maple tint, preserved the second height and verified undo and redo',
    )
    if (exchange) {
      await page.goto(root + 'studio/start.html#orchard' + (variant === 'legacy' ? '/en' : ''))
      await sel('#view canvas').waitFor()
      await send('#open', 'linked-orchard.json', transfer('orchard-project.json', json(result)))
      await page.waitForURL(/studio\/index\.html#draft\//)
      await sel('#canvas canvas').waitFor()
      assert.deepEqual(await snapshot(), result)
      record.checks.push('opened the project exported by ' + otherBrowser)
    } else {
      await saved()
      await page.reload()
      await sel('#canvas canvas').waitFor()
      assert.deepEqual(await snapshot(), result)
      record.checks.push('opened the saved project in a fresh document')
    }
    await hit('#play')
    const jumpTime = () =>
      page.waitForFunction(() => Number(document.getElementById('seek').value) >= 82)
    if (mobile && engine === chromium) {
      const session = await page.context().newCDPSession(page)
      try {
        const touch = (type, touchPoints) =>
          session.send('Input.dispatchTouchEvent', { type, touchPoints })
        const point = async (id, control) => {
          const button = sel('[data-control=' + control + ']')
          await button.waitFor()
          const { x, y, width, height } = await button.boundingBox()
          return { id, x: x + width / 2, y: y + height / 2 }
        }
        const right = await point(1, 'right')
        const jump = await point(2, 'jump')
        await touch('touchStart', [right])
        await jumpTime()
        await touch('touchStart', [right, jump])
        await sel('#finish').waitFor({ timeout: 18000 })
        await touch('touchEnd', [])
      } finally {
        await session.detach()
      }
      record.checks.push('held right and jump on the touch controls')
    } else {
      await page.keyboard.down('d')
      await jumpTime()
      await page.keyboard.down('Space')
      await sel('#finish').waitFor({ timeout: 18000 })
      await page.keyboard.up('Space')
      await page.keyboard.up('d')
      record.checks.push('held D and Space on the keyboard')
    }
    await shot('finish')
    assert.match(await sel('#finish').innerText(), /800/)
    const replay = await get('#keep')
    write(out + '/' + tag + '-replay.json', replay)
    const game = Stage.fromReplay(JSON.parse(replay))
    try {
      assert(game.won)
      assert.equal(game.state.lights, 6)
      assert.equal(game.state.score, 800)
      assert.equal(game.state.falls, 0)
      assert.deepEqual(game.level, result.level)
      record.tick = game.state.tick
    } finally {
      game.dispose()
    }
    record.checks.push(
      'collected six lights for 800 points without a fall and verified the downloaded replay',
    )
  }
  async function finish(standalone = false) {
    if (!standalone) await hit('#play')
    if (!mobile) {
      await page.keyboard.down('d')
      await sel('#finish').waitFor({ timeout: 13500 })
      await page.keyboard.up('d')
    } else {
      await sel('[data-control=right]').waitFor()
      const r = await sel('[data-control=right]').boundingBox()
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2
      if (engine === chromium) {
        const session = await page.context().newCDPSession(page)
        try {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y, id: 1 }],
          })
          await sel('#finish').waitFor({ timeout: 13500 })
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await session.detach()
        }
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await sel('#finish').waitFor({ timeout: 13500 })
        await page.mouse.up()
      }
    }
    await shot(standalone ? 'offline-finish' : 'finish')
    assert.match(await sel('#finish').innerText(), /382/)
  }
  try {
    await page.goto(root + 'studio/index.html#orchard' + (variant === 'legacy' ? '/en' : ''))
    await sel('#canvas canvas').waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (orchard) return await extendOrchard()
    await uploadScene(sample(mode, true), 'training.json')
    await pick('arch')
    await open()
    assert.equal(await sel('#pfSource').inputValue(), 'arch')
    await set('pfName', variant === 'legacy' ? 'Gate ✧ 17' : 'A gate and its signal')
    await audit('capture')
    await hit('#pfCreate')
    await sel('#pfPlace').waitFor()
    await audit('linked')
    const file = await get('[data-save-component]')
    const template = readPrefab(file.toString())
    assert.equal(template.template.nodes.length, 7)
    assert.equal(template.assets.length, 1)
    assert.equal(template.template.ports.length, 1)
    write(out + '/' + tag + '-component.prefab.json', file)
    record.checks.push('captured and exported branch with independent art')
    await hit('#pfPlace')
    await set('pfCount', 16)
    await set('pfX', 0)
    await set('pfDX', 4)
    assert.equal(await sel('#pfTargetsocket1').inputValue(), '')
    await sel('#pfTargetsocket1').selectOption('outer')
    await audit('placement')
    await hit('#pfReview')
    await sel('#modalError').filter({ hasText: /16/ }).waitFor()
    await shot('channel-limit')
    await set('pfCount', 2)
    await hit('#pfReview')
    await sel('#pfScene canvas').waitFor()
    await audit('preview')
    const before = await sel('#pfScene').screenshot()
    await hit('#pfBefore')
    await shot('previous')
    assert(!before.equals(await sel('#pfScene').screenshot()))
    await hit('#pfAfter')
    await hit('#pfBack')
    assert.equal(await sel('#pfCount').inputValue(), '2')
    assert.equal(await sel('#pfTargetsocket1').inputValue(), 'outer')
    await hit('#pfReview')
    await apply()
    await saved()
    const original = await snapshot()
    assert.deepEqual(original, readProject(original))
    assert.equal(original.instances.length, 3)
    assert.deepEqual(
      original.instances.map(a => a.channels[0][1]),
      [3, 0, 1],
    )
    assert.equal(original.level.assets.length, 1)
    const copy = original.instances[1]
    const last = original.instances[2]
    const firstTree = child(original, copy, 'tree')
    const lastTree = child(original, last, 'tree')
    const heightOf = (p, id) => p.level.nodes.find(n => n.id === id).height
    record.checks.push('previewed and placed two linked copies with channel remapping')
    await pick(firstTree)
    await change('height', 2.5)
    await pick('tree')
    await change('height', 4.5)
    await change('width', 1.25)
    await open()
    await audit('edited')
    await hit('#pfPublish')
    await sel('#pfScene canvas').waitFor()
    await audit('propagate')
    await sel('.pf-result').first().scrollIntoViewIfNeeded()
    await shot('retained')
    await apply()
    const next = await snapshot()
    assert.equal(next.templates[0].version, 2)
    assert.equal(heightOf(next, firstTree), 2.5)
    assert.equal(heightOf(next, lastTree), 4.5)
    assert.equal(next.level.nodes.find(n => n.id === firstTree).width, 1.25)
    assert.deepEqual(
      inspect(next, firstTree).overrides.map(d => d.field),
      ['height'],
    )
    await undo(false)
    const prior = await snapshot()
    assert.equal(prior.templates[0].version, 1)
    assert.equal(heightOf(prior, lastTree), 3.8)
    await undo(true)
    assert.deepEqual(await snapshot(), next)
    await pick(firstTree)
    await open()
    await hit('#pfRevert')
    await apply()
    assert.equal(heightOf(await snapshot(), firstTree), 4.5)
    await undo(false)
    assert.deepEqual(await snapshot(), next)
    record.checks.push('field overrides survive update, undo, redo and restore')
    if (args.includes('--quick')) return
    await pick(firstTree)
    await open()
    await hit('#pfVariant')
    await set('pfVariantName', 'Sunset variant')
    await hit('#pfFork')
    await sel('[data-template=component2]').waitFor()
    await audit('variant')
    await close()
    assert.equal((await snapshot()).templates.length, 2)
    await undo(false)
    await pick(firstTree)
    await open()
    await hit('#pfDetach')
    await hit('#pfConfirm')
    await close()
    assert.equal((await snapshot()).instances.length, 2)
    await undo(false)
    assert.deepEqual(await snapshot(), next)
    await pick(firstTree)
    await open()
    await hit('#pfBind')
    await sel('#pfChannel3').selectOption('6')
    await hit('#pfReview')
    await apply()
    const linked = await snapshot()
    assert.equal(linked.instances[1].channels[0][1], 6)
    assert.equal(linked.level.nodes.find(n => n.id === child(linked, copy, 'door')).channel, 6)
    const script = sel('#editor')
    await hit(mobile ? '#mobileTabs [data-pane=script]' : '#tabs [data-pane=script]')
    const draft = (await script.inputValue()) + '\n// Unfinished\nfn draft() {\n'
    await script.fill(draft)
    await page.waitForTimeout(470)
    await saved()
    await page.reload()
    await sel('#canvas canvas').waitFor()
    await sel('#editor').waitFor()
    assert.equal(await script.inputValue(), draft)
    assert.deepEqual(await snapshot(), linked)
    const workFile = await download('saveWork')
    const work = JSON.parse(workFile)
    write(out + '/' + tag + '-working-copy.json', workFile)
    assert.deepEqual(work.data, linked)
    assert.equal(work.draft, draft)
    const plain = JSON.parse(await download('saveScene'))
    assert.deepEqual(plain, linked.level)
    const zip = unzipSync(await download('zip'))
    assert.deepEqual(JSON.parse(strFromU8(zip['studio-project.json'])), linked)
    assert.deepEqual(JSON.parse(strFromU8(zip['scene.json'])), plain)
    assert(!Object.keys(zip).some(name => name.startsWith('http')))
    const html = await download('saveGame')
    assert(!html.includes('veyra.scene-project.1'))
    assert.deepEqual(
      JSON.parse(html.toString().match(/id="data">([^<]+)<\/script>/)[1]).scene,
      plain,
    )
    const savedPath = out + '/' + tag + '-game.html'
    write(savedPath, html)
    write(out + '/' + tag + '-studio-project.json', json(linked))
    record.checks.push(
      'variant, unlink, binding, reload, draft, plain scene, project archive and self-contained HTML',
    )
    await page.goto(root + 'studio/start.html#orchard' + (variant === 'legacy' ? '/en' : ''))
    await sel('#view canvas').waitFor()
    await send('#open', 'linked-work.json', transfer('working-copy.json', workFile))
    await page.waitForURL(/studio\/index\.html#draft\//)
    await sel('#editor').waitFor()
    assert.equal(await script.inputValue(), draft)
    assert.deepEqual(await snapshot(), linked)
    await uploadScene(sample(mode, false), 'new-scene.json')
    await open()
    const broken = structuredClone(template)
    broken.template.actions[0].target = 'unknown'
    await send('#pfImport', 'broken.prefab.json', json(broken))
    await sel('#modalError').waitFor()
    await shot('import-error')
    await close()
    await open()
    await send('#pfImport', 'gate.prefab.json', transfer('component.prefab.json', file))
    await sel('[data-place=component1]').waitFor()
    await audit('imported')
    await hit('[data-place=component1]')
    await set('pfX', -4)
    await set('pfDX', 4)
    await set('pfCount', 3)
    assert.equal(await sel('#pfTargetsocket1').inputValue(), '')
    await sel('#pfTargetsocket1').selectOption('outer')
    await hit('#pfReview')
    await apply()
    const other = await snapshot()
    assert.equal(other.instances.length, 3)
    assert.equal(other.level.assets.length, 2)
    assert(other.level.nodes.filter(n => n.asset).every(n => n.asset !== 'art1'))
    record.checks.push(
      'launcher draft recovery, rejected broken file and explicit imported binding',
    )
    if (exchange)
      record.checks.push('imported a working copy and a component exported by ' + otherBrowser)
    await finish()
    const replay = JSON.parse(await get('#keep'))
    const recorded = Stage.fromReplay(replay)
    assert(recorded.state.won)
    assert.equal(recorded.state.lights, 3)
    assert.equal(recorded.state.falls, 0)
    recorded.dispose()
    await page.goto(pathToFileURL(savedPath).href)
    await sel('#finish').waitFor({ state: 'hidden' })
    await page.waitForTimeout(280)
    await finish(true)
    record.checks.push(
      'completed after a fresh import, replayed and won again in the offline export',
    )
  } catch (error) {
    fail(error)
    const note = await sel('#modalError,#message')
      .allTextContents()
      .catch(() => [])
    record.notes = note
    await shot('error').catch(() => {})
  } finally {
    write(out + '/' + tag + '.json', JSON.stringify(record, null, 2))
    await page.close()
    checked.push(record)
    console.log(tag, record.checks.length, record.errors, record.notes ?? [])
  }
}
try {
  for (const width of widths.length ? widths : [320, 1440])
    for (const variant of variants) await check(width, variant)
} finally {
  await browser.close()
}
if (checked.some(r => r.errors.length)) process.exitCode = 1
