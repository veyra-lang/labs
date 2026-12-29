// Real browser storage and real export links. Only the test contexts can
// hold a write notification, emulate a quota or deny database access.
import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'

function storageControl(denied) {
  if (denied) {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: {
        open() {
          throw new DOMException('Denied', 'SecurityError')
        },
      },
    })
    return
  }
  let full = false,
    hold = false,
    wait = []
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (...args) {
    if (full) throw new DOMException('Test quota reached', 'QuotaExceededError')
    return put.apply(this, args)
  }
  // The actual transaction commits or aborts. Delay only the editor's
  // notification, so its saving indicator remains truthful while we click.
  const transaction = IDBDatabase.prototype.transaction
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args)
    if (tx.mode !== 'readwrite') return tx
    for (const name of ['oncomplete', 'onabort']) {
      const setter = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, name).set
      Object.defineProperty(tx, name, {
        configurable: true,
        set(fn) {
          setter.call(tx, function (event) {
            if (hold) wait.push(() => fn.call(tx, event))
            else fn.call(tx, event)
          })
        },
      })
    }
    return tx
  }
  window.writes = {
    hold(fail = false) {
      hold = true
      full = fail
    },
    release() {
      hold = false
      for (const cb of wait.splice(0)) cb()
    },
    fill() {
      full = true
    },
    available() {
      full = false
    },
    get waiting() {
      return wait.length
    },
  }
}

export async function testDeparture(
  browser,
  base,
  out,
  { stage, width, denied = false, legacy = false },
) {
  const mobile = width < 1000
  const label =
    browser.browserType().name() +
    '-' +
    width +
    '-' +
    (stage ? 'stage' : 'board') +
    '-' +
    (denied ? 'blocked' : 'quota')
  const ctx = await browser.newContext({
    viewport: { width, height: width === 320 ? 568 : width === 390 ? 844 : 900 },
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
  })
  await ctx.addInitScript(storageControl, denied)
  ctx.setDefaultTimeout(7500)
  const page = await ctx.newPage(),
    errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('dialog', async dialog => {
    errors.push(dialog.type())
    await dialog.dismiss()
  })
  const root = stage ? '#app' : '#workspace',
    code = stage ? 'script' : 'source'
  const first = stage ? 'orchard' : 'sparks',
    next = stage ? 'crossing' : 'tidepost'
  const go = async id => {
    await page.goto(
      base + 'studio/' + (stage ? 'index' : 'play') + '.html#' + id + (legacy ? '/en' : ''),
    )
    await page.locator(stage ? '#canvas canvas' : '#workspace[data-ready=true]').waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  const el = s => page.locator(s)
  const hit = s => (mobile ? el(s).tap() : el(s).click())
  const shot = id => page.screenshot({ path: out + '/' + label + '-' + id + '.png' })
  const saved = state => el(root + '[data-storage=' + state + ']').waitFor()
  const warning = state => el('#unsaved[open][data-state=' + state + ']').waitFor()
  const closed = () => el('#unsaved').waitFor({ state: 'hidden' })
  const get = async selector => {
    const [download] = await Promise.all([page.waitForEvent('download'), hit(selector)])
    return JSON.parse(read(await download.path(), 'utf8'))
  }
  async function exporting(id) {
    await hit(stage ? '#export' : '#publish')
    return get('#' + id)
  }
  const original = () => exporting(stage ? 'saveScene' : 'editable')
  const menu = () => hit('#projects')
  async function switchTo(id) {
    await menu()
    await hit('[data-project="' + id + '"]')
  }
  const script = async () => {
    if (!(await el('#editor').isVisible())) await hit('[data-pane=script]:visible')
    return el('#editor').inputValue()
  }
  const upload = async data => {
    await menu()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), hit('#load')])
    await chooser.setFiles({
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  }
  const preserve = async (draft, working) => {
    await closed()
    assert.equal(await script(), draft)
    assert.deepEqual(await original(), working)
  }
  try {
    await go(first)
    const source = await original()
    await hit('#play')
    await page.waitForTimeout(100)
    await hit('#play')
    const run = await exporting(stage ? 'saveReplay' : 'saveRecording')
    await hit('#stop')
    const initial = await script()
    const applied = initial + '\n// locally changed\n'
    await el('#editor').fill(applied)
    await hit('#apply')
    await saved(denied ? 'failed' : 'saved')
    const working = await original()
    assert.equal(working[code], applied)
    const draft = applied + '\nfn unfinished('
    if (!denied) {
      // A file selected before a subsequent edit must not replace it even
      // if the new revision has already committed when File.text returns.
      await page.evaluate(() => {
        const read = File.prototype.text
        File.prototype.text = async function () {
          File.prototype.text = read
          const body = await read.call(this)
          await new Promise(resolve => {
            window.resumeFile = resolve
          })
          return body
        }
      })
      await upload(source)
      await page.waitForFunction(() => typeof window.resumeFile === 'function')
      await script()
      await el('#editor').fill(draft + ' // later')
      await saved('saved')
      await page.evaluate(() => window.resumeFile())
      await page.waitForFunction(() =>
        /changed while/i.test(document.getElementById('message').textContent),
      )
      await preserve(draft + ' // later', working)
      // Cancel before a failed write arrives. It must not continue an old
      // request, hide the diagnostic or replace the active undo history.
      await page.evaluate(() => writes.hold(true))
      await el('#editor').fill(draft + ' ')
      await page.waitForFunction(() => writes.waiting > 0)
      await saved('saving')
      await switchTo(next)
      await warning('saving')
      await shot('waiting')
      await hit('#keepEditing')
      await page.evaluate(() => writes.release())
      await saved('failed')
      await preserve(draft + ' ', working)
      await page.evaluate(() => writes.hold(true))
    }
    await el('#editor').fill(draft)
    if (!denied) await page.waitForFunction(() => writes.waiting > 0)
    await switchTo(next)
    if (!denied) {
      await warning('saving')
      await page.evaluate(() => writes.release())
    }
    await warning('failed')
    await shot('failed')
    const backup = await get('#backupWork')
    assert.deepEqual(backup, { format: 'veyra.workspace.1', data: working, draft })
    await warning('failed')
    await hit('#keepEditing')
    await preserve(draft, working)
    await menu()
    await hit('#modalBody a.option[href^="' + (stage ? 'play' : 'index') + '.html"]')
    await warning('failed')
    await hit('#keepEditing')
    await preserve(draft, working)
    if (!denied) {
      await menu()
      await hit('#duplicateProject')
      await warning('failed')
      await hit('#keepEditing')
      await preserve(draft, working)
    }
    const compact = { format: run.format, state: run.state, commands: run.commands }
    for (const file of [source, run, compact]) {
      await upload(file)
      await warning('failed')
      await page.keyboard.press('Escape')
      await preserve(draft, working)
    }
    // Returning to the launcher or asking the native host to leave must
    // use exactly the same decision as opening a sample.
    const brand = stage ? '.brand' : '.wordmark'
    await hit(brand)
    await warning('failed')
    await hit('#keepEditing')
    await preserve(draft, working)
    const decision = page.evaluate(sel => document.querySelector(sel).prepareDeparture(), root)
    await warning('failed')
    await hit('#keepEditing')
    assert.equal(await decision, false)
    await preserve(draft, working)
    // Undo of an earlier applied change must preserve a later draft.
    // A replacement that touched the history would also fail here.
    if (mobile) await hit('[data-pane=' + (stage ? 'tree' : 'scene') + ']:visible')
    await hit(mobile ? (stage ? '#mUndo' : '#backEdit') : '#undo')
    await preserve(draft, source)
    await hit(stage ? '#restore' : '#discard')
    assert.equal(await script(), initial)
    if (!denied) {
      await page.evaluate(() => writes.available())
      await el('#editor').fill(draft)
      await saved('saved')
      await page.evaluate(() => writes.hold())
      const final = draft + ' // saved late'
      await el('#editor').fill(final)
      await page.waitForFunction(() => writes.waiting > 0)
      await switchTo(next)
      await warning('saving')
      const slow = width === 1440 && browser.browserType().name() === 'chromium'
      if (slow) {
        await warning('slow')
        const copy = await get('#backupWork')
        assert.equal(copy.draft, final)
        assert.deepEqual(copy.data, source)
      }
      await page.evaluate(() => writes.release())
      if (slow) {
        await warning('saved')
        await hit('#leaveProject')
      }
      await closed()
      await saved('template')
      assert.notEqual(await script(), final)
      await menu()
      await hit('.project-open:enabled')
      await saved('saved')
      assert.equal(await script(), final)
      await page.evaluate(() => writes.fill())
      await el('#editor').fill(draft)
      await saved('failed')
    }
    await switchTo(next)
    await warning('failed')
    await hit('#leaveProject')
    await closed()
    await saved('template')
    assert.notEqual(await script(), draft)
    await upload(backup)
    await saved('failed')
    await preserve(draft, working)
    await hit(brand)
    await warning('failed')
    await hit('#leaveProject')
    await page.waitForURL(/start\.html/)
    assert.deepEqual(errors, [])
    console.log(
      label,
      'protected template, file, recording, backup, undo, launcher, native decision',
    )
  } catch (error) {
    await shot('problem').catch(() => {})
    console.error(
      label,
      errors,
      await el('#message,#modalError,#menuError,#diagnostic,#unsavedBody')
        .allTextContents()
        .catch(() => []),
    )
    throw error
  } finally {
    await ctx.close()
  }
}
