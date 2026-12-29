// Export from both real editors. Then make the saved source disagree with
// every cached product and prove which bytes the offline builder consumes.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync as read, writeFileSync as write, mkdirSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { chromium, webkit } from 'playwright-core'
import { example } from './ports-fixtures.mjs'
import { instantiate } from '@veyra-lang/veyra'

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    gen: { type: 'string' },
    screens: { type: 'boolean' },
    all: { type: 'boolean' },
    native: { type: 'boolean' },
    steam: { type: 'boolean' },
    universal: { type: 'boolean' },
    webkit: { type: 'boolean' },
  },
})
assert.ok(values.out, 'Use --out NEW_SCRATCH_DIRECTORY')
if (values.universal && process.platform !== 'darwin')
  throw Error('Use a Mac with Apple developer tools for the universal archive check.')
const out = resolve(values.out)
const desktop = process.platform === 'darwin' ? 'macos' : process.platform + '-' + process.arch
mkdirSync(out)
const generated = resolve(values.gen ?? 'packages/studio/gen')
const pages = new Map([
  ['/studio/index.html', gunzipSync(read(join(generated, 'studio.html.gz')))],
  ['/studio/play.html', gunzipSync(read(join(generated, 'games.html.gz')))],
])
const server = createServer((req, res) => {
  const page = pages.get(req.url)
  if (page) {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' })
    res.end(page)
  } else {
    res.writeHead(404)
    res.end('Offline')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const digest = file => createHash('sha256').update(read(file)).digest('hex')
const json = file => JSON.parse(read(file))
let browser

async function exerciseMobileSwitch(page, id, mobile) {
  const box = page.locator('#portsMobileNative')
  const label = page.locator('#portsActions label')
  const list = page.locator('#portsList')
  const note = page.locator('#portsBuildNote')
  const original = page.viewportSize()
  const check = async expected => {
    assert.equal(await box.isChecked(), expected)
    assert.match(await note.innerText(), expected ? /Native C11.*NDK/ : /Offline WebView/)
    for (const bottom of [true, false]) {
      const info = await list.evaluate((area, bottom) => {
        area.scrollTop = bottom ? area.scrollHeight : 0
        const options = area.getBoundingClientRect()
        const tools = document.getElementById('portsActions').getBoundingClientRect()
        const box = document.getElementById('portsMobileNative')
        const label = box.closest('label')
        const download = document.getElementById('portsDownload')
        const hit = el => {
          const r = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }
        const rect = box.getBoundingClientRect()
        return {
          overlap: options.bottom - tools.top,
          overflow: area.scrollWidth - area.clientWidth,
          offscreen: Math.max(-tools.top, tools.bottom - innerHeight),
          boxWidth: rect.width,
          touchHeight: label.getBoundingClientRect().height,
          controls: [box, label, download].every(hit),
        }
      }, bottom)
      assert.ok(
        info.overlap <= 0.5 && info.overflow <= 1 && info.offscreen <= 1,
        JSON.stringify(info),
      )
      assert.ok(
        info.boxWidth >= 16 && info.boxWidth <= 26 && info.touchHeight >= 44 && info.controls,
        JSON.stringify(info),
      )
    }
  }
  const toggle = async () => {
    if (mobile) await label.tap()
    else {
      await page.locator('#portsBack').focus()
      // WebKit on macOS uses Option-Tab to include non-text controls.
      await page.keyboard.press(values.webkit ? 'Alt+Shift+Tab' : 'Shift+Tab')
      assert.equal(await box.evaluate(el => document.activeElement === el), true)
      await page.keyboard.press('Space')
    }
  }
  await check(false)
  if (values.screens) await page.screenshot({ path: join(out, id + '-webview.png') })
  await toggle()
  await check(true)
  if (values.screens) await page.screenshot({ path: join(out, id + '-native.png') })
  if (mobile) {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 740, height: 360 },
    ]) {
      await page.setViewportSize(viewport)
      await check(true)
      await toggle()
      await check(false)
      await toggle()
      await check(true)
    }
    await page.setViewportSize(original)
  }
  await toggle()
  await check(false)
  if (values.native) {
    await toggle()
    await check(true)
  }
}

async function download(id, mobile) {
  const stage = ['orchard', 'midnight', 'crossing'].includes(id)
  const base = stage ? 'index' : 'play'
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: mobile ? { width: 360, height: 720 } : { width: 1366, height: 850 },
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'en-US',
  })
  const errors = []
  const page = await context.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await context.route(/^https?:/, route =>
    route
      .request()
      .url()
      .startsWith(origin + '/')
      ? route.continue()
      : route.abort(),
  )
  page.setDefaultTimeout(25000)
  try {
    await page.goto(origin + '/studio/' + base + '.html#' + id)
    await page.locator(stage ? '#canvas canvas' : '#canvas').waitFor()
    await page.locator(stage ? '#export' : '#publish').click()
    assert.match(await page.locator('#exportPorts').textContent(), /Choose platforms/)
    await page.locator('#exportPorts').click()
    const targets = [
      'web',
      'source',
      'abi',
      'ios',
      'android',
      'unreal',
      ...(values.steam ? [desktop, 'steam'] : []),
    ]
    const toggle = key => page.locator('#ports-' + key)
    assert.equal(await toggle('web').getAttribute('aria-pressed'), 'true')
    assert.ok(await toggle('steam').isDisabled())
    await toggle('win32-x64').click()
    await toggle('steam').click()
    await page.locator('#portsDownload').click()
    assert.ok(await page.locator('#modal [role=alert]').last().isVisible())
    await toggle('steam').click()
    await toggle('win32-x64').click()
    assert.ok(await toggle('steam').isDisabled())
    await page.locator('#portsBack').click()
    await page.locator('#exportPorts').click()
    const nativeChoice = page.locator('#portsMobileNative')
    assert.ok(await nativeChoice.isHidden())
    for (const target of targets.slice(1)) await toggle(target).click()
    if (values.steam) {
      await page.locator('#portsId-app').fill('1000')
      await page.locator('#portsId-' + desktop).fill('1001')
    }
    assert.ok(await nativeChoice.isVisible())
    assert.ok(!(await nativeChoice.isChecked()))
    await exerciseMobileSwitch(page, id, mobile)
    const overflow = await page
      .locator('#modal')
      .evaluate(dialog => dialog.scrollWidth - dialog.clientWidth)
    assert.ok(overflow <= 2, 'The platform chooser overflows by ' + overflow + ' pixels')
    if (values.screens) {
      await page.locator('#modal').evaluate(dialog => (dialog.scrollTop = 0))
      await page.screenshot({ path: join(out, id + '-choices.png') })
    }
    const waiting = page.waitForEvent('download')
    await page.locator('#portsDownload').click()
    const archive = await waiting
    assert.equal(archive.suggestedFilename(), 'veyra-platforms.zip')
    const zip = join(out, id + '.zip')
    await archive.saveAs(zip)
    assert.deepEqual(errors, [])
    const inputs = unzipSync(read(zip))
    assert.ok(Object.hasOwn(inputs, 'ports/cli.mjs'))
    const cliText = Buffer.from(inputs['ports/cli.mjs']).toString('utf8')
    assert.doesNotMatch(cliText, /\/Users\/|\/private\/tmp\/|\/home\/|\.tmp\/ports28/)
    assert.equal(
      Object.keys(inputs).some(p => p.startsWith('node_modules/')),
      false,
    )
    assert.ok(Object.hasOwn(inputs, 'PORTS.md'))
    assert.equal(Object.hasOwn(inputs, 'steam.json'), !!values.steam)
    const pkg = JSON.parse(Buffer.from(inputs['package.json']).toString('utf8'))
    assert.doesNotMatch(
      pkg.scripts['build:ports'] + pkg.scripts['check:ports'],
      /steamcmd|publish|upload|run_app_build/i,
    )
    const folder = join(out, id)
    mkdirSync(folder)
    for (const [file, bytes] of Object.entries(inputs)) {
      assert.ok(
        file &&
          !file.includes('\\') &&
          file.split('/').every(part => part && part !== '.' && part !== '..'),
      )
      const path = join(folder, file)
      mkdirSync(dirname(path), { recursive: true })
      write(path, bytes, { flag: 'wx' })
    }
    const selected = json(join(folder, 'ports.json'))
    assert.deepEqual(new Set(selected.targets), new Set(targets))
    assert.equal(selected.mobileRuntime, values.native ? 'native' : 'webview')
    assert.equal(
      json(join(folder, 'package.json')).scripts['build:ports'].includes('--mobile-runtime native'),
      !!values.native,
    )
    return { folder, stage }
  } finally {
    await context.close()
  }
}

async function playExport(folder) {
  const { project } = example('sparks')
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      hasTouch: mobile,
      isMobile: mobile,
      viewport: mobile ? { width: 360, height: 720 } : { width: 1100, height: 770 },
    })
    const errors = []
    try {
      await context.route(/^https?:/, route => {
        errors.push('external request')
        return route.abort()
      })
      const page = await context.newPage()
      page.on('pageerror', err => errors.push(err.message))
      page.setDefaultTimeout(12000)
      await page.goto(pathToFileURL(join(folder, 'release/web/index.html')).href)
      if (mobile) await page.locator('#play').tap()
      else await page.locator('#play').press('Enter')
      await page.locator('#pause').waitFor({ state: 'visible' })
      const frame = () =>
        page.evaluate(
          hz =>
            new Promise(resolve => {
              const start = performance.now()
              const observe = now =>
                now - start >= 2000 / hz ? resolve() : requestAnimationFrame(observe)
              requestAnimationFrame(observe)
            }),
          project.hz,
        )
      const key = async code => {
        await page.keyboard.down(code)
        await frame()
        await page.keyboard.up(code)
        await frame()
      }
      const box = await page.locator('canvas').boundingBox()
      const scale = Math.min(box.width / project.width, box.height / project.height)
      for (const [i, lamp] of project.objects.entries()) {
        if (mobile) {
          await page.touchscreen.tap(
            box.x + box.width / 2 + (lamp.x - project.width / 2) * scale,
            box.y + box.height / 2 + (lamp.y - project.height / 2) * scale,
          )
          await frame()
        } else {
          if (i) await key('ArrowRight')
          await key('Space')
        }
        await page.waitForFunction(
          count => document.querySelector('#meters strong')?.textContent === String(count),
          i + 1,
        )
      }
      await page.waitForFunction(
        () => document.querySelector('#heading')?.textContent === 'You won',
      )
      assert.deepEqual(errors, [])
      console.log('Five sparks played to a win using', mobile ? 'touch' : 'keyboard')
    } finally {
      await context.close()
    }
  }
}

function verify({ folder, stage }) {
  const id = basename(folder)
  const home = join(out, 'home-' + id)
  mkdirSync(home)
  const local = (...p) => join(folder, ...p)
  const file = stage ? 'scene.json' : 'game.json'
  const run = (cmd, args, ok = true) => {
    const result = spawnSync(cmd, args, {
      cwd: folder,
      timeout: 90000,
      encoding: 'utf8',
      env: { HOME: home, PATH: process.env.PATH },
    })
    if (result.error) throw result.error
    if (ok) assert.equal(result.status, 0, result.stderr)
    else assert.notEqual(result.status, 0)
    return result
  }
  const npm = task =>
    run('npm', [
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--no-update-notifier',
      '--cache',
      join(home, 'cache'),
      'run',
      task,
    ])
  const cli = (argv, ok = true) => run(process.execPath, ['ports/cli.mjs', ...argv], ok)
  assert.ok(!existsSync(local('node_modules')))
  const cache = ['index.html', 'game.wasm', file, 'reference.vey', 'desktop/game.c']
    .filter(f => existsSync(local(f)))
    .map(f => [f, digest(local(f))])
  const tape = example(id)
  const { format, commands, state } = tape
  write(local('recording.json'), JSON.stringify({ format, commands, state }))
  npm('build:ports')
  npm('check:ports')
  const baseline = json(local('release/manifest.json'))
  assert.equal(baseline.recordedTicks, state.tick)
  if (values.universal) {
    // Exercise the command embedded in this new ZIP before editing its rules.
    const options = ['.', '--target', 'macos', '--universal', '--json']
    if (values.steam) options.push('--steam', 'steam.json')
    const planned = JSON.parse(cli(['plan', ...options]).stdout)
    assert.equal(planned.universal, true)
    assert.equal(planned.recordedTicks, state.tick)
    const result = JSON.parse(cli(['build', ...options, '--out', 'universal']).stdout)
    assert.equal(result.projectSHA256, baseline.projectSHA256)
    assert.equal(result.applicationId, baseline.applicationId)
    assert.equal(result.artifacts.find(r => r.type === 'macos').architecture, 'universal')
    const checked = JSON.parse(cli(['check', 'universal', '--json']).stdout)
    assert.equal(checked.verified, true)
    assert.equal(checked.macSignatureCheck, 'verified')
    const bundle = local('universal/macos/Game.app')
    const binary = join(bundle, 'Contents/MacOS/Game')
    run('/usr/bin/codesign', ['--verify', '--strict', '--all-architectures', bundle])
    const slices = run('/usr/bin/lipo', ['-archs', binary]).stdout.trim().split(/\s+/).sort()
    assert.deepEqual(slices, ['arm64', 'x86_64'])
    assert.deepEqual(JSON.parse(run(binary, ['--verify']).stdout).state, state)
    if (values.steam) {
      const mac = json(local('universal/steam/launch-options.json')).options.find(
        t => t.target === 'macos',
      )
      assert.equal(mac.cpu, 'universal')
      assert.equal(digest(local('universal/steam/' + mac.localBinary)), digest(binary))
      assert.equal(
        JSON.parse(cli(['steam-check', 'universal/steam', '--json']).stdout).uploaded,
        false,
      )
    }
    console.log(id, 'universal Mac player built from the offline ZIP and replayed')
  }
  if (values.steam) {
    const checked = JSON.parse(cli(['steam-check', 'release/steam', '--json']).stdout)
    assert.equal(checked.uploaded, false)
    assert.equal(checked.mode, 'local-dry-run')
    const scripts = 'release/steam/scripts/'
    const preview = read(local(scripts + 'preview_1000.vdf'), 'utf8')
    assert.match(preview, /"Preview" "1"/)
    assert.doesNotMatch(preview, /SetLive|login|password/i)
    assert.ok(!existsSync(local(scripts + 'upload_1000.vdf')))
    assert.equal(
      read(local(scripts + 'upload_1000.vdf.example'), 'utf8'),
      preview.replace('"Preview" "1"', '"Preview" "0"'),
    )
  }
  assert.equal(baseline.mobileRuntime, values.native ? 'native' : 'webview')
  for (const name of ['ios/game.html', 'android/app/src/main/assets/game.html'])
    assert.equal(existsSync(local('release', name)), !values.native)
  for (const name of ['game.c', 'board.c', 'veyra_port.h', 'veyra_port.c']) {
    const abi = digest(local('release/abi', name))
    assert.equal(
      abi,
      digest(local('release/unreal/Plugins/VeyraGame/Source/VeyraGame/Private/Generated', name)),
    )
    if (values.native) {
      assert.equal(abi, digest(local('release/ios/Native', name)))
      assert.equal(abi, digest(local('release/android/app/src/main/cpp', name)))
    }
  }
  assert.equal(existsSync(local('node_modules')), false)
  const marker = 'portMarker'
  const source = read(local('rules.vey'), 'utf8')
  write(local('rules.vey'), source + '\npub fn ' + marker + '() -> int = 271828\n')
  const refresh = values.native
    ? ['--target', 'web,source,abi,android,ios,unreal', '--mobile-runtime', 'native']
    : ['--target', 'web,source,abi']
  cli(['build', '.', ...refresh, '--out', 'changed'])
  cli(['check', 'changed'])
  const changed = json(local('changed/manifest.json'))
  assert.notEqual(changed.projectSHA256, baseline.projectSHA256)
  for (const a of changed.artifacts.filter(a => a.profile)) {
    assert.equal(json(local('changed', a.profile)).projectSHA256, changed.projectSHA256)
  }
  assert.notEqual(digest(local('changed/abi/game.c')), digest(local('release/abi/game.c')))
  assert.notEqual(digest(local('changed/source/game.c')), digest(local('release/source/game.c')))
  const page = read(local('changed/web/index.html'), 'utf8')
  const payload = JSON.parse(page.match(/<script[^>]+id="data"[^>]*>(.*?)<\/script>/s)[1])
  const vm = instantiate(Buffer.from(payload.wasm, 'base64'))
  if (vm.exports.$fuel) vm.exports.$fuel.value = 1000000
  assert.equal(vm.call(marker), 271828)
  for (const [name, value] of cache) assert.equal(digest(local(name)), value, name)
  if (id === 'sparks') {
    const update = source.replace('lit += 1', 'lit += 2')
    assert.notEqual(source, update)
    write(local('rules.vey'), update)
    const result = cli(['build', '.', '--target', 'web', '--out', 'mismatch'], false)
    assert.match(result.stderr, /replay|recording|recorded|event/i)
    assert.equal(existsSync(local('mismatch')), false)
  }
  write(local('rules.vey'), source + '\npub fn brokenPort() -> int = missingPortName\n')
  cli(['build', '.', '--target', 'web', '--out', 'bad-rule'], false)
  assert.equal(existsSync(local('bad-rule')), false)
  assert.equal(existsSync(local('node_modules')), false)
  console.log(id, 'offline ZIP built, current rules returned 271828, stale products unchanged')
}

try {
  browser = await (values.webkit ? webkit : chromium).launch({
    headless: true,
    ...(!values.webkit && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  const list = values.all
    ? ['orchard', 'sparks', 'crossing', 'midnight', 'prism', 'tidepost']
    : ['orchard', 'sparks']
  for (const [i, id] of list.entries()) {
    const archive = await download(id, i % 2 === 1)
    verify(archive)
    if (id === 'sparks') await playExport(archive.folder)
  }
} finally {
  if (browser) await browser.close()
  server.close()
}
