import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { options } from './build.mjs'
import { checkPage, nativeFiles, supported } from './stage.mjs'
import { locations } from './native.mjs'
import { steamPipe } from './vdf.mjs'
import policy from './policy.cjs'
import { SERVER } from '../../web/rover-pack/address.mjs'

const { START, FIRST, settings, hash, inventory, localGame, rangeOf, shortcut } = policy
const empty = hash('')
const demo = { appId: 0, preview: true, inventory: empty, server: null }
const live = { appId: 1234567, preview: false, inventory: empty, server: SERVER }

test('only an explicit offline build can start without registration', () => {
  assert.ok(settings(demo).preview)
  assert.ok(!settings(live).preview)
  for (const appId of [0, 480, -1, 2.5, 2 ** 32, null, '042', undefined]) {
    assert.throws(() => settings({ ...live, appId }), /AppID/)
    assert.throws(() => options(['release', '--app-id=' + appId]), /AppID/)
  }
  for (const args of [
    ['release'],
    ['preview', '--app-id=1234567'],
    ['preview', '--target=win32-arm64'],
    ['preview', '--lab'],
    ['other'],
  ])
    assert.throws(() => options(args))
  assert.throws(() => settings({ ...demo, server: SERVER }))
  assert.throws(() => settings({ ...live, server: 'wss://example.invalid/rally/ws' }))
  assert.equal(options(['preview', '--target=win32-x64']).appId, 0)
  assert.equal(options(['release', '--app-id=1234567']).preview, false)
})
test('signed pages retain one exact script, with networking removed for preview', () => {
  const page = preview => {
    const js = '/* RoverSteam RoverLocalPreview */'
    const url = preview ? 'wss://preview.invalid/rally/ws' : SERVER
    return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' '${hash(js)}'; connect-src 'self' blob: data: ${url}"><script>${js}</script>`
  }
  const test = checkPage(page(true), true)
  assert.doesNotMatch(test, /wss:/)
  assert.equal(checkPage(page(false), false), page(false))
  assert.throws(() => checkPage(page(false), true))
  assert.throws(() => checkPage(page(true).replace('<script>', '<script>/*x*/'), true))
  assert.throws(() => checkPage(page(true).replace('RoverLocalPreview', ''), true))
})
async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rover-desktop-test-'))
  t.after(() => fs.rm(folder, { recursive: true, force: true }))
  const assets = [
    'index.html',
    'rally.wasm',
    'pack/rover.wasm',
    'manifest.webmanifest',
    'pack/i18n-fa.json',
    'pack/exhaust.wav',
    'pack/room.js',
    'pack/ignition-v12.mp3',
  ]
  await fs.mkdir(path.join(folder, 'pack'))
  for (const f of assets) await fs.writeFile(path.join(folder, f), f)
  const meta = JSON.stringify({ version: '2.9.0', files: assets.map(f => [f, hash(f)]) })
  await fs.writeFile(path.join(folder, 'offline.json'), meta)
  const entry = { ...demo, inventory: hash(meta) }
  const p = await localGame(folder, entry)
  const s = await localGame(folder, { ...live, inventory: entry.inventory })
  const get = (key, method = 'GET', range = '') =>
    p.serve({ url: FIRST + key, method, headers: new Headers(range ? { Range: range } : {}) })
  return { folder, meta, p, s, get }
}
test('local assets, versioned paths, worker MIME, byte ranges and HEAD', async t => {
  const { get } = await fixture(t)
  assert.equal(await (await get('index.html')).text(), 'index.html')
  assert.match(
    (await get('index.html')).headers.get('content-security-policy'),
    /frame-ancestors 'none'/,
  )
  assert.equal(
    (await get('pack/rover.wasm?v=2.9.0')).headers.get('Content-Type'),
    'application/wasm',
  )
  assert.match((await get('pack/i18n-fa.json?v=2.9.0')).headers.get('Content-Type'), /json/)
  assert.match((await get('pack/room.js')).headers.get('Content-Type'), /javascript/)
  const head = await get('pack/exhaust.wav', 'HEAD')
  assert.equal(head.headers.get('Content-Type'), 'audio/wav')
  assert.equal(await head.text(), '')
  const clip = await get('pack/ignition-v12.mp3', 'GET', 'bytes=0-3')
  assert.equal(clip.status, 206)
  assert.equal(clip.headers.get('Content-Length'), '4')
  assert.equal(await clip.text(), 'pack')
  assert.equal((await get('pack/exhaust.wav', 'GET', 'bytes=30-40')).status, 416)
  assert.deepEqual(rangeOf('bytes=2-', 4), [2, 4])
  assert.deepEqual(rangeOf('bytes=-2', 4), [2, 4])
  assert.equal(rangeOf('bytes=2-1', 4), null)
})
test('only the local document and listed assets; no network in preview', async t => {
  const { folder, p, s, get, meta } = await fixture(t)
  assert.ok(p.allowed({ url: START, resourceType: 'mainFrame' }))
  assert.equal(p.allowed({ url: START, resourceType: 'subFrame' }), false)
  for (const url of [
    'rover://other/index.html',
    FIRST + 'main.cjs',
    'file:///test.html',
    'https://example.invalid/',
    START + '?v=2.9.0',
  ])
    assert.equal(p.allowed({ url, resourceType: 'mainFrame' }), false)
  for (const name of [
    'preload.cjs',
    'package.json',
    'pack/..',
    'pack/unknown.png',
    'pack/room.js?x=1',
    'pack/room.js#v',
  ])
    assert.equal((await get(name)).status, 404)
  assert.equal((await get('index.html', 'POST')).status, 405)
  const socket = url => ({ url, resourceType: 'webSocket' })
  assert.equal(p.allowed(socket(SERVER)), false)
  assert.ok(s.allowed(socket(SERVER)))
  assert.equal(s.allowed(socket(SERVER + '?q=1')), false)
  assert.equal(s.allowed({ url: SERVER, resourceType: 'xhr' }), false)
  assert.throws(() => inventory(meta.replace('pack/room.js', 'main.cjs')))
  await assert.rejects(() => localGame(folder, demo), /inventory/)
  await fs.writeFile(path.join(folder, 'pack/room.js'), 'stale')
  assert.equal((await get('pack/room.js')).status, 500)
})
test('fullscreen consumes only one F11 or Alt+Enter per press', () => {
  const key = (key, opts) => shortcut({ key, type: 'keyDown', ...opts })
  assert.ok(key('F11'))
  assert.ok(key('Enter', { alt: true }))
  for (const [name, how] of [
    ['Escape'],
    ['Enter'],
    ['F11', { type: 'keyUp' }],
    ['F11', { isAutoRepeat: true }],
    ['Enter', { alt: true, control: true }],
  ])
    assert.equal(key(name, how), false)
})
test('target launch paths and native bindings match', () => {
  for (const target of supported) {
    const bins = nativeFiles(target)
    assert.equal(bins.length, target === 'darwin-universal' ? 3 : 2)
    assert.ok(bins.some(f => f.endsWith('.node')))
    assert.notEqual(locations(target, false).launcher, locations(target, true).launcher)
  }
  assert.equal(locations('win32-x64', false).launcher, 'RoverRally.exe')
  assert.equal(locations('linux-x64', false).launcher, 'RoverRally')
  assert.match(locations('darwin-universal', false).launcher, /\.app\/Contents\/MacOS\//)
})
test('three distinct SteamPipe depots; no publishing or credentials', () => {
  const args = [
    'vdf',
    '--app-id=1234567',
    '--win-depot=1234568',
    '--linux-depot=1234569',
    '--mac-depot=1234570',
  ]
  const o = options(args)
  const vdf = steamPipe({ ...o, version: '2.9.0' })
  assert.equal(vdf.size, 4)
  const app = vdf.get('app_build_1234567.vdf')
  assert.match(app, /"Preview" "1"/)
  for (const [target, id] of Object.entries(o.depots)) {
    const file = 'depot_build_' + id + '.vdf'
    assert.ok(app.includes(file))
    const dep = vdf.get(file)
    assert.ok(dep.includes('"../content/' + target + '"'))
    assert.ok(dep.includes('"Recursive" "1"'))
  }
  const all = Array.from(vdf.values()).join('\n')
  assert.doesNotMatch(all, /SetLive|[+]login|\.env|passwd|steamcmd/i)
  const win = options(args.slice(0, 3))
  assert.deepEqual(Object.keys(win.depots), ['win32-x64'])
  assert.equal(steamPipe({ ...win, version: '2.9.0' }).size, 2)
  assert.equal(steamPipe({ ...options(args.slice(0, 4)), version: '2.9.0' }).size, 3)
  assert.throws(() => options(args.slice(0, 2)), /depot/i)
  assert.throws(() =>
    steamPipe({
      version: '2.9.0',
      appId: win.appId,
      depots: { 'darwin-arm64': 1234, 'darwin-x64': 1235 },
    }),
  )
  assert.throws(() => options([...args.slice(0, 4), '--mac-depot=1234569']))
  assert.throws(() => steamPipe({ ...o, version: 'invalid' }))
  assert.match(
    steamPipe({ ...options([...args, '--emit-upload']), version: '2.9.0' }).get(
      'app_build_1234567.vdf',
    ),
    /"Preview" "0"/,
  )
})

import { identifiers, steps } from './prepare.mjs'
test('interactive builds take public IDs only, with no network command or live branch', async () => {
  const responses = ['1234567', '1234568', '', '1234569']
  const ask = async () => responses.shift()
  const ids = await identifiers(ask)
  const { builds, preview, upload } = steps(ids, path.resolve('site'), path.resolve('out'))
  assert.equal(builds.length, 2)
  assert.deepEqual(
    builds.map(b => options(b).target),
    ['win32-x64', 'darwin-universal'],
  )
  assert.equal(options(preview).upload, false)
  assert.equal(options(upload).upload, true)
  assert.doesNotMatch(
    JSON.stringify({ builds, preview, upload }),
    /\+login|password|steamcmd|setlive/i,
  )
  for (const values of [
    ['480'],
    ['wrong'],
    ['1234567', '1234568', '1234568'],
    ['1234567', '', '', ''],
  ]) {
    await assert.rejects(identifiers(async () => values.shift()))
  }
})
