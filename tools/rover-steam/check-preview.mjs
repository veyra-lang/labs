// This launcher only opens a staged, offline game with a disposable profile.
import { _electron as electron } from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'
import policy from './policy.cjs'
const require = createRequire(import.meta.url)
const arg = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
if (!arg('stage')) throw Error('Pass --stage=staged-preview')
const stage = path.resolve(arg('stage'))
const settings = JSON.parse(await fs.readFile(path.join(stage, 'package.json'), 'utf8'))
assert.equal(policy.settings(settings.rover).preview, true, 'Dry checks refuse release packages.')
assert.ok(!(await fs.stat(path.join(stage, 'node_modules')).catch(() => null)))
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'rover-preview-'))
const shots = arg('shots')
if (shots) await fs.mkdir(shots, { recursive: true })
let app
try {
  app = await electron.launch({
    executablePath: require('electron'),
    chromiumSandbox: true,
    args: ['--user-data-dir=' + profile, '--no-first-run', stage],
    timeout: 20000,
  })
  const p = await app.firstWindow()
  const errors = []
  p.on('request', request => {
    const protocol = new URL(request.url()).protocol
    if (!['rover:', 'blob:', 'data:'].includes(protocol))
      errors.push('Unexpected preview transport ' + protocol)
  })
  console.log('Isolated window opened')
  const prefs = await app.evaluate(({ BrowserWindow, app }, profile) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents
    return [contents.isDevToolsOpened(), app.getPath('userData') === profile]
  }, profile)
  assert.deepEqual(prefs, [false, true])
  p.setDefaultTimeout(9000)
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') console.log(m.text().slice(0, 170))
  })
  const snap = async name => {
    if (shots) await p.screenshot({ path: path.join(shots, name + '.jpg'), quality: 91 })
  }
  await p.waitForURL(policy.START)
  console.log('Local game document loaded')
  const state = await p.evaluate(async () => {
    const wasm = await fetch('./pack/rover.wasm')
    const music = await fetch('./pack/ignition-diesel.mp3', { headers: { Range: 'bytes=0-63' } })
    const language = await (await fetch('./pack/i18n-de.json')).json()
    localStorage.setItem('rover.test', 'ok')
    const product = {
      url: location.href,
      origin: location.origin,
      secure: isSecureContext,
      preview: globalThis.RoverLocalPreview === true,
      steam: typeof globalThis.RoverSteam,
      require: typeof globalThis.require,
      node: typeof globalThis.process,
      wasm: wasm.headers.get('Content-Type'),
      binary: WebAssembly.validate(await wasm.arrayBuffer()),
      audio: [music.status, (await music.arrayBuffer()).byteLength],
      language: Object.keys(language).length > 0,
      gamepad: typeof navigator.getGamepads,
      workers: typeof Worker,
      local: localStorage.getItem('rover.test'),
    }
    localStorage.removeItem('rover.test')
    return product
  })
  console.log('IPC and assets', JSON.stringify(state))
  assert.deepEqual(state, {
    url: policy.START,
    origin: 'rover://app',
    secure: true,
    preview: true,
    steam: 'undefined',
    require: 'undefined',
    node: 'undefined',
    wasm: 'application/wasm',
    binary: true,
    audio: [206, 64],
    language: true,
    gamepad: 'function',
    workers: 'function',
    local: 'ok',
  })
  await snap('boot')
  await p.locator('.welcome,.rover-welcome,.race-now').first().waitFor()
  const act = name =>
    p
      .locator('[data-act="' + name + '"]:visible')
      .first()
      .click()
  if (await p.locator('.welcome').count()) await act('name-skip')
  if (!(await p.locator('.race-now').count())) await act('kind-buy')
  await p.locator('.race-now').waitFor()
  await snap('home')
  const fullscreen = () =>
    app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      return process.platform === 'darwin' ? w.isSimpleFullScreen() : w.isFullScreen()
    })
  for (const [key, state] of [
    ['F11', true],
    ['Alt+Enter', false],
  ]) {
    // Page.keyboard dispatches directly to Blink. Exercise the desktop
    // shortcut listener with native Electron input, one complete press.
    const receipt = await app.evaluate(async ({ BrowserWindow }, key) => {
      const win = BrowserWindow.getAllWindows()[0]
      const c = win.webContents
      win.focus()
      c.focus()
      const keyCode = key === 'F11' ? 'F11' : 'Enter'
      const modifiers = key === 'F11' ? [] : ['alt']
      let received = false
      const observe = (_, input) => {
        if (input.type === 'keyDown' && (input.code === keyCode || input.key === keyCode))
          received = true
      }
      c.on('before-input-event', observe)
      c.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
      c.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
      await new Promise(resolve => setTimeout(resolve, 85))
      c.removeListener('before-input-event', observe)
      return received
    }, key)
    assert.equal(receipt, true, key + ' reached native input handler')
    for (let i = 0; i < 30 && (await fullscreen()) !== state; i++) await p.waitForTimeout(50)
    assert.equal(await fullscreen(), state, key)
  }
  console.log('F11 and Alt+Enter OK')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1024, 640),
  )
  await act('garage')
  await p.locator('[data-act="upgrades"]:visible').first().waitFor()
  await snap('garage')
  await act('home')
  await act('race-now')
  await p.locator('.hud [data-act="pause"]:visible').first().waitFor()
  await p.keyboard.down('ArrowUp')
  try {
    await p.waitForTimeout(850)
    await snap('race')
  } finally {
    await p.keyboard.up('ArrowUp')
  }
  assert.deepEqual(errors, [])
  console.log('Local garage and solo grid ready, no external requests')
} finally {
  try {
    await app?.close()
  } finally {
    await fs.rm(profile, { recursive: true, force: true })
  }
}
