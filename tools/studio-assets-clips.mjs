// Real Studio controls, downloaded bytes and a separate offline player.
// Only local files and the loopback test site are used.
import { chromium, webkit } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  rmSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { assetInfo, assetBytes, importAsset, modelFrame } from '../packages/engine/assets/index.mjs'
import { readScene } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { harbourTern } from '../web/studio/artwork-tern.mjs'
import { pennant, embedded } from '../tests/engine-clips-fixture.mjs'
import { boat, glb, readGLB } from './studio-assets-fixtures.mjs'

const args = process.argv.slice(2)
const root = args.find(arg => arg.startsWith('http')) ?? 'http://127.0.0.1:42173/'
assert.equal(new URL(root).hostname, '127.0.0.1')
const engine = args.includes('--webkit') ? webkit : chromium
const out = resolve('.tmp/studio-clips')
mkdirSync(out, { recursive: true })
const sizes = { 320: 568, 390: 844, 568: 320, 844: 390, 1080: 720, 1440: 900 }
const widths = args.filter(k => Object.hasOwn(sizes, k)).map(Number)
const modes = args.includes('--legacy')
  ? ['legacy']
  : args.includes('--direct')
    ? ['direct']
    : ['direct', 'legacy']
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const hidden = args.includes('--software')
const side = args.includes('--side')
const variant = side ? '-side' : hidden ? '-software' : ''
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
function rebuild(project, desktop, level, html) {
  const temp = mkdtempSync(resolve(out, 'verify-'))
  const extract = (items, dir) => {
    const dest = resolve(temp, dir)
    for (const [name, bytes] of Object.entries(items)) {
      assert.match(name, /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/)
      assert(!name.includes('..'))
      const path = resolve(dest, name)
      mkdirSync(dirname(path), { recursive: true })
      write(path, bytes)
    }
    return dest
  }
  try {
    const web = extract(project, 'web')
    const native = extract(desktop, 'frozen')
    const options = { encoding: 'utf8', timeout: 120000, stdio: 'pipe' }
    const run = mode =>
      execFileSync(process.execPath, ['build.mjs', mode], { ...options, cwd: web })
    assert.match(run('--test'), /Recording matched/)
    run('--preview')
    assert.deepEqual(read(resolve(web, 'dist/index.html')), html)
    assert.deepEqual(readScene(read(resolve(web, 'dist/stage.json'), 'utf8')), level)
    assert.throws(
      () => run('--desktop'),
      e => /fixed GLB pose/.test(String(e.stderr)),
    )
    // Resolve the archive's file:vendor/veyra dependency exactly as a
    // local npm link would. Reuse this checkout's installed bundler and
    // graphics libraries without fetching any packages.
    const pkg = JSON.parse(read(resolve(web, 'package.json'), 'utf8'))
    assert.equal(pkg.dependencies['@veyra-lang/veyra'], 'file:vendor/veyra')
    const scope = resolve(web, 'node_modules/@veyra-lang')
    mkdirSync(scope, { recursive: true })
    symlinkSync(resolve(web, 'vendor/veyra'), resolve(scope, 'veyra'), 'junction')
    execFileSync(process.execPath, ['build.mjs'], { ...options, cwd: web })
    const rebuilt = read(resolve(web, 'dist/index.html'))
    assert.deepEqual(readScene(read(resolve(web, 'dist/stage.json'), 'utf8')), level)
    const name = resolve(web, 'assets/tern.glb')
    const { doc, bin } = readGLB(read(name))
    doc.animations.reverse()
    write(name, glb(doc, bin))
    run('--preview')
    const changed = readScene(read(resolve(web, 'dist/stage.json'), 'utf8'))
    assert.deepEqual(changed.nodes.find(n => n.kind === 'player').clip, {
      index: 3,
      moving: 2,
      airborne: 1,
      face: true,
    })
    write(name, boat())
    assert.throws(
      () => run('--test'),
      e => /selected animation is missing/.test(String(e.stderr)),
    )
    const check = JSON.parse(
      execFileSync('make', ['-s', 'check'], { ...options, cwd: resolve(native, 'desktop') }),
    )
    const { tick } = JSON.parse(read(resolve(native, 'desktop/POSES.json'), 'utf8'))
    assert.equal(check.tick, tick)
    assert.equal(check.result, 0)
    return rebuilt
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

const results = []
async function run(width, routeMode) {
  const height = sizes[width],
    mobile = width <= 900
  const tag = engine.name() + '-' + width + '-' + routeMode + variant
  const path = label => out + '/' + tag + '-' + label
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
    locale: routeMode === 'legacy' ? 'de-DE' : 'en-US',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  const result = { tag, checks: [], errors: [], images: [] }
  const bad = e => result.errors.push(String(e?.message ?? e).slice(0, 800))
  page.on('pageerror', bad)
  page.on('console', message => {
    if (message.type() === 'error') bad(message.text())
  })
  await page.context().route(/^https?:/, request => {
    if (request.request().url().startsWith(root)) return request.continue()
    bad('Unexpected external request')
    return request.abort()
  })
  if (hidden)
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name === 'webgl2' ? null : real.call(this, name, ...args)
      }
    })
  page.setDefaultTimeout(7500)
  const el = id => page.locator(id)
  const hit = name => (mobile ? el(name).tap() : el(name).click())
  const shot = async label => {
    await page.waitForTimeout(100)
    await page.screenshot({ path: path(label + '.png') })
    result.images.push(label)
  }
  async function audit(label) {
    await shot(label)
    const clips = await page.evaluate(() => {
      const broken = []
      for (const node of document.querySelectorAll(
        '#modal[open],#clipEditor,#clipEditor button,#clipEditor select,.clipField,.clipFooter,.clipToolbar,.artCourier,.artCourier button,#editClip',
      )) {
        const box = node.getBoundingClientRect()
        if (!box.width || !box.height) continue
        if (box.x < -0.5 || box.right > innerWidth + 0.5 || node.scrollWidth > node.clientWidth + 2)
          broken.push([
            node.id || node.className,
            node.clientWidth,
            node.scrollWidth,
            box.x,
            box.right,
          ])
      }
      return broken
    })
    assert.deepEqual(clips, [], label + ' clipped ' + JSON.stringify(clips))
    if (args.includes('--audit') && (await el('#modal').isVisible())) {
      if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axe)
      const found = await page.evaluate(async () =>
        (
          await window.axe.run(document.querySelector('#modal'), {
            runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          })
        ).violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => n.target)]),
      )
      if (found.length) bad(label + ' ' + JSON.stringify(found))
    }
  }
  async function get(control) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 24000 }),
      hit(control),
    ])
    return read(await download.path())
  }
  const exportFile = async control => {
    await hit('#export')
    return get('#' + control)
  }
  async function send(control, name, buffer) {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), hit(control)])
    await dialog.setFiles({
      name,
      buffer,
      mimeType: name.endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary',
    })
  }
  const scene = async () => readScene((await exportFile('saveScene')).toString())
  const select = (id, index) => el('#' + id).selectOption(String(index))
  const closed = () => el('#modal').waitFor({ state: 'hidden' })
  const jumpBar = async (id, value) => {
    const b = await el(id).boundingBox()
    const x = b.x + 9 + (b.width - 18) * value,
      y = b.y + b.height / 2
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
  }
  const tree = async () => {
    if (mobile && !(await el('#tree').isVisible())) await hit('[data-pane=tree]:visible')
  }
  const choose = async id => {
    await tree()
    await hit('[data-node="' + id + '"]')
  }
  const undo = async redo => {
    if (mobile) {
      await tree()
      await hit(redo ? '#mRedo' : '#mUndo')
    } else await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z')
  }
  async function traverse(offline = false) {
    if (!offline) await hit('#play')
    const start = offline ? 0 : +(await el('#seek').inputValue())
    const flight = () =>
      offline
        ? page.waitForTimeout(720)
        : page.waitForFunction(t => Number(document.getElementById('seek').value) >= t, start + 82)
    const finish = () => el('#finish').waitFor({ timeout: 13500 })
    const snapshots = async () => {
      await page.waitForTimeout(180)
      await shot(offline ? 'offline-flight' : 'flight')
      await finish()
    }
    if (mobile && engine === chromium) {
      const session = await page.context().newCDPSession(page)
      try {
        const touch = (type, touchPoints) =>
          session.send('Input.dispatchTouchEvent', { type, touchPoints })
        const point = async (id, key) => {
          const btn = el('[data-control=' + key + ']')
          await btn.waitFor()
          const { x, y, width, height } = await btn.boundingBox()
          return { id, x: x + width / 2, y: y + height / 2 }
        }
        const right = await point(1, 'right'),
          jump = await point(2, 'jump')
        await touch('touchStart', [right])
        await flight()
        await touch('touchStart', [right, jump])
        await snapshots()
        await touch('touchEnd', [])
      } finally {
        await session.detach()
      }
    } else {
      await page.keyboard.down('d')
      await flight()
      await page.keyboard.down('Space')
      await snapshots()
      await page.keyboard.up('Space')
      await page.keyboard.up('d')
    }
    await shot(offline ? 'offline-finish' : 'finish')
    assert.match(await el('#finish').innerText(), /500/)
  }
  const archive = bytes => unzipSync(bytes)
  const json = bytes => JSON.parse(strFromU8(bytes))
  try {
    await page.goto(root + 'studio/index.html#orchard' + (routeMode === 'legacy' ? '/zz' : ''))
    await el('#canvas canvas').waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (side) {
      await select('prop-mode', '2d')
      await el('#canvas canvas').waitFor()
    }
    await hit('#chooseArt')
    await audit('library')
    await hit('#tryTern')
    await el('#clipEditor').waitFor()
    await audit('lookout')
    const bytes = await get('#clipDownload')
    assert.deepEqual(bytes, Buffer.from(harbourTern()))
    write(path('tern.glb'), bytes)
    await hit('#clipTab-run')
    await jumpBar('#clipPosition', 0.24)
    await audit('run')
    await hit('#clipTab-air')
    await jumpBar('#clipPosition', 0.3)
    await audit('glide')
    await hit('#clipRotate')
    await shot('profile')
    await hit('#clipPlay')
    await page.waitForTimeout(330)
    await hit('#clipPlay')
    const frozen = await el('#clipPosition').inputValue()
    await page.waitForTimeout(130)
    assert.equal(await el('#clipPosition').inputValue(), frozen)
    await hit('#clipApply')
    await closed()
    const level = await scene()
    assert.equal(level.mode, side ? '2d' : '3d')
    const player = p => p.nodes.find(n => n.kind === 'player')
    assert.deepEqual(player(level).clip, { index: 0, moving: 1, airborne: 2, face: true })
    assert.deepEqual(Buffer.from(assetBytes(level.assets[0])), bytes)
    result.checks.push(
      'downloaded the courier GLB, inspected three clips and applied the animated player',
    )
    await audit('hero')
    if (args.includes('--quick')) return
    await hit('#editClip')
    await select('clipSelect', 3)
    await select('clipMode', 'pose')
    await jumpBar('#clipPosition', 0.4)
    await audit('pose')
    const poseTime = +(await el('#clipPosition').inputValue())
    await hit('#clipApply')
    await closed()
    const still = await scene()
    assert.equal(player(still).clip.mode, 'pose')
    assert.equal(player(still).clip.index, 3)
    assert.equal(player(still).clip.offset, poseTime)
    const native = archive(await exportFile('nativeSource'))
    assert(native['desktop/scene.zlib'].length > 1024)
    assert(!native['desktop/POSES.json'])
    await hit('#editClip')
    await hit('#clipOff')
    await closed()
    assert(!player(await scene()).clip)
    await undo(false)
    assert.deepEqual(await scene(), still)
    await undo(false)
    assert.deepEqual(await scene(), level)
    result.checks.push(
      'held a pose, baked the native scene, disabled motion and restored both edits',
    )
    await choose('pilot')
    await hit('#chooseArt')
    await send(
      '#importAsset',
      'broken.glb',
      pennant(d => {
        d.skins[0].joints = [1, 96]
      }),
    )
    await el('#modalError').waitFor()
    await audit('invalid')
    await send('#importAsset', 'flag.glb', pennant())
    await el('#clipEditor').waitFor()
    await hit('#clipCancel')
    await closed()
    assert.deepEqual(await scene(), level)
    await hit('#chooseArt')
    await send('#importAsset', 'flag.glb', pennant())
    await select('clipSelect', 2)
    await select('clipMode', 'pingpong')
    await el('#clipSpeed').fill('1.5')
    await el('#clipSpeed').blur()
    await audit('external')
    await hit('#clipApply')
    await closed()
    const changed = await scene()
    assert.deepEqual(player(changed).clip, { index: 2, mode: 'pingpong', speed: 1.5 })
    assert.deepEqual(
      Buffer.from(assetBytes(changed.assets.find(a => a.id === player(changed).asset))),
      pennant(),
    )
    await hit('#chooseArt')
    const replace = '[data-art="' + player(changed).asset + '"] [data-art-action=replace]'
    await send(replace, 'wrong.glb', boat())
    await el('#modalError').waitFor()
    await audit('missing-clip')
    await send(
      replace,
      'reordered.glb',
      pennant(d => d.animations.reverse()),
    )
    await closed()
    const relinked = await scene()
    assert.deepEqual(player(relinked).clip, { index: 3, mode: 'pingpong', speed: 1.5 })
    await undo(false)
    assert.deepEqual(await scene(), changed)
    await undo(false)
    assert.deepEqual(await scene(), level)
    result.checks.push(
      'rejected a missing animation, rebound a named clip after replacement and restored the old file',
    )
    result.checks.push(
      'rejected a bad skin, cancelled a valid file without changes, then imported the same GLB',
    )
    await choose('pilot')
    await hit('#chooseArt')
    await send(
      '#importAsset',
      'blocked.gltf',
      embedded(pennant(), d => (d.buffers[0].uri = 'outside.bin')),
    )
    await el('#modalError').waitFor()
    await shot('external-error')
    await send('#importAsset', 'banner.gltf', embedded(pennant()))
    await el('#clipEditor').waitFor()
    const converted = await get('#clipDownload')
    assert.equal(converted.toString('ascii', 0, 4), 'glTF')
    assert.equal(assetInfo(importAsset(converted)).clips.length, 6)
    await hit('#clipApply')
    await closed()
    const packed = await scene()
    assert.equal(packed.assets.find(f => f.id === player(packed).asset).name, 'banner.glb')
    await undo(false)
    assert.deepEqual(await scene(), level)
    result.checks.push('rejected an external buffer and packed a local text glTF into GLB')
    await page.reload()
    await el('#canvas canvas').waitFor()
    assert.deepEqual(await scene(), level)
    await hit('#play')
    if ((await el('#follow').getAttribute('aria-pressed')) === 'true') await hit('#follow')
    await page.waitForFunction(() => +document.getElementById('seek').value >= 140)
    await hit('#play')
    await page.waitForTimeout(140)
    const tick = +(await el('#seek').inputValue())
    const saved = await exportFile('saveFrame')
    await el('#seek').press('Home')
    await page.waitForTimeout(140)
    assert.equal(+(await el('#seek').inputValue()), 0)
    const first = await exportFile('saveFrame')
    assert(!first.equals(saved))
    await el('#seek').press('End')
    await page.waitForTimeout(140)
    assert.equal(+(await el('#seek').inputValue()), tick)
    const after = await exportFile('saveFrame')
    write(path('frame.png'), saved)
    write(path('repeated.png'), after)
    assert(saved.equals(after), 'Revisiting the same tick changed a fixed-camera PNG')
    const nativeData = await exportFile('freezeNative')
    const frozenFiles = archive(nativeData)
    const held = json(frozenFiles['desktop/POSES.json'])
    assert.equal(held.tick, tick)
    const frame = modelFrame(assetInfo(level.assets[0]), player(level).clip, tick)
    assert.equal(held.poses[0].seconds, frame.seconds)
    assert(frozenFiles['desktop/scene.zlib'].length > 1024)
    assert.deepEqual(await scene(), level)
    result.checks.push(
      'preserved the paused frame byte for byte after a rewind and exported an explicit native pose',
    )
    await hit('#stop')
    await traverse()
    const replay = json(await get('#keep'))
    const game = Stage.fromReplay(replay)
    assert(game.won)
    assert.equal(game.state.score, 500)
    assert.equal(game.state.falls, 0)
    assert.deepEqual(game.level, level)
    game.dispose()
    await hit('#export')
    await audit('export')
    const packageData = await get('#zip')
    const zip = archive(packageData)
    write(path('scene.json'), zip['scene.json'])
    write(path('replay.json'), zip['replay.json'])
    if (args.includes('--artifacts')) {
      write(path('project.zip'), packageData)
      write(path('desktop-poses.zip'), nativeData)
    }
    assert.deepEqual(json(zip['scene.json']), level)
    assert.deepEqual(json(zip['replay.json']), replay)
    assert.deepEqual(Buffer.from(zip['assets/' + player(level).asset + '.glb']), bytes)
    assert.match(strFromU8(zip['desktop/BUILD-NOTE.txt']), /fixed GLB pose/)
    assert(!zip['desktop/scene.zlib'])
    assert(zip['engine/assets/pose.mjs'] && zip['engine/assets/gltf-motion.mjs'])
    const html = await exportFile('saveGame')
    assert(html.equals(Buffer.from(zip['index.html'])))
    let rebuilt
    if (args.includes('--rebuild') && width === 1440 && routeMode === 'direct') {
      rebuilt = path('rebuilt.html')
      write(rebuilt, rebuild(zip, frozenFiles, level, html))
      result.checks.push(
        'rebuilt the web archive offline and compiled and checked the frozen C11 game',
      )
    }
    const gamePage = path('offline.html')
    write(gamePage, html)
    result.checks.push(
      'finished Orchard and verified recorded state, GLB bytes, native build note, web game and zipped sources',
    )
    await hit('#stop')
    await choose('apricot')
    await hit('#chooseArt')
    await hit('[data-art-action=attach]')
    await select('clipSelect', 3)
    await select('clipMode', 'pingpong')
    await hit('#clipApply')
    await closed()
    await choose('grove')
    await tree()
    await hit('#prefabs')
    await hit('#pfCreate')
    await hit('#pfPlace')
    await el('#pfCount').fill('2')
    await hit('#pfReview')
    await hit('#pfApply')
    await closed()
    const linked = json(await exportFile('saveLinked'))
    write(path('components.json'), JSON.stringify(linked))
    assert.equal(linked.instances.length, 3)
    assert.equal(linked.level.nodes.filter(n => n.clip?.index === 3).length, 3)
    const project = archive(await exportFile('zip'))
    assert.deepEqual(json(project['studio-project.json']), linked)
    await undo(false)
    assert.equal(json(await exportFile('saveLinked')).instances.length, 1)
    await undo(true)
    assert.deepEqual(json(await exportFile('saveLinked')), linked)
    await page.reload()
    await el('#canvas canvas').waitFor()
    assert.deepEqual(json(await exportFile('saveLinked')), linked)
    result.checks.push(
      'preserved animation in component copies, undo, redo, linked projects, browser storage and zipped sources',
    )
    if (args.includes('--exchange')) {
      const other = engine === chromium ? 'webkit' : 'chromium'
      const input = read(out + '/' + other + '-320-' + routeMode + variant + '-components.json')
      await page.goto(root + 'studio/start.html#orchard' + (routeMode === 'legacy' ? '/zz' : ''))
      await el('#view canvas').waitFor()
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), hit('#open')])
      await picker.setFiles({
        name: 'courier-project.json',
        buffer: input,
        mimeType: 'application/json',
      })
      await page.waitForURL(/studio\/index\.html#draft\//)
      await el('#canvas canvas').waitFor()
      assert.deepEqual(json(await exportFile('saveLinked')), linked)
      result.checks.push('opened the animated component project downloaded by ' + other)
    }
    await page.goto(pathToFileURL(gamePage).href)
    await el('#game canvas').waitFor()
    await traverse(true)
    result.checks.push('finished the exported HTML again offline')
    if (rebuilt) {
      await page.goto(pathToFileURL(rebuilt).href)
      await el('#game canvas').waitFor()
      await traverse(true)
      result.checks.push('finished the fully rebuilt player offline')
    }
  } catch (error) {
    bad(error)
    result.note = await el('#message,#modalError')
      .allTextContents()
      .catch(() => [])
    await shot('error').catch(() => {})
  } finally {
    await page.close()
    write(out + '/' + tag + '.json', JSON.stringify(result, null, 2))
    results.push(result)
    console.log(tag, result.checks.length, result.errors, result.note ?? [])
  }
}
try {
  for (const w of widths.length ? widths : [320, 1440])
    for (const routeMode of modes) await run(w, routeMode)
} finally {
  await browser.close()
}
if (results.some(r => r.errors.length)) process.exitCode = 1
