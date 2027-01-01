// Saving is explicit: the player can be on a mobile data plan. Do not copy
// accounts, room traffic or personal artwork. Keep the last complete game if
// storage fills up, the release changes, or the connection is lost mid-save.
import { VERSION, releasePath } from '../version.mjs'
import { clientAccount, localPreview } from '../mini/identity.mjs'

const MB = bytes => Math.ceil(bytes / 1e6) + ' MB'

export function offline(host, pack) {
  if (clientAccount || localPreview) return { panel: () => '', open() {} }
  const base = /^https?:/.test(location.protocol) ? new URL('./', location.href).href : ''
  const book = 'rover-rally:' + base
  const index = base + 'offline.json'
  const script = base + 'rover-sw.js'
  let status = '',
    busy = false,
    saved = null,
    available = null
  let install = null
  let download = null
  const cancelled = Error('Download cancelled')
  addEventListener('beforeinstallprompt', e => {
    if (!pack.touch?.handheld) return
    e.preventDefault()
    install = e
    paint()
  })
  addEventListener('appinstalled', () => {
    install = null
    paint()
  })
  const standalone = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone
  const allowed = () => {
    try {
      return !!(
        isSecureContext &&
        navigator.serviceWorker &&
        window.caches &&
        /^https?:/.test(location.protocol)
      )
    } catch {
      return false
    }
  }
  function panel() {
    return `<section class="device-copy">
      <h2 class="subhead">Offline racing</h2>
      <p class="device-note">Play against bots and chase your best laps without a connection.</p>
      <p class="device-note" data-copy-status role="status"></p>
      <progress aria-label="Game download" hidden></progress>
      <div class="copy-buttons">
        <button class="tab" data-act="save-copy" hidden>Download</button>
        <button class="tab" data-act="cancel-copy" hidden>Cancel</button>
        <button class="tab" data-act="remove-copy" hidden>Remove copy</button>
        <button class="tab" data-act="install-game" hidden>Add to home screen</button>
      </div>
    </section>`
  }
  function paint() {
    const node = host.ui.querySelector('.device-copy')
    if (!node) return
    const action = (name, show, label) => {
      const button = node.querySelector('[data-act="' + name + '"]')
      button.hidden = !show
      button.disabled = busy && name !== 'cancel-copy'
      if (label) button.textContent = label
    }
    const current = saved?.version === VERSION
    action('save-copy', !download && !!available && !current, saved ? 'Update copy' : 'Download')
    action('cancel-copy', !!download && !download.controller.signal.aborted)
    action('remove-copy', !download && !!saved)
    action('install-game', !download && !!install && !standalone())
    const meter = node.querySelector('progress')
    meter.hidden = !download
    if (download) {
      meter.max = download.total
      meter.value = download.done
    }
    const message = saved
      ? `Saved · ${MB(saved.bytes)} · v${saved.version}`
      : available
        ? 'Download size · ' + MB(available.bytes)
        : ''
    node.querySelector('[data-copy-status]').textContent = status || message
  }
  async function copyInfo() {
    const record = await caches.match(index, { cacheName: book })
    if (!record) return null
    const data = await record.json()
    if (!data.cache?.startsWith(book + '#') || !(await caches.has(data.cache))) return null
    const store = await caches.open(data.cache)
    if ((await store.keys()).length !== data.count) return null
    const worker = await navigator.serviceWorker.getRegistration(base)
    return worker?.active?.scriptURL === script ? data : null
  }
  async function inventory() {
    const response = await fetch(base + releasePath('offline.json'), { cache: 'no-cache' })
    if (!response.ok) throw Error()
    const result = await response.json()
    if (result.version !== VERSION || !result.files.some(([file]) => file === 'index.html'))
      throw Error()
    return result
  }
  async function open() {
    if (busy) return paint()
    if (!allowed()) {
      status = isSecureContext
        ? 'Offline storage is unavailable in this browser.'
        : 'Open the game over HTTPS to save an offline copy.'
      return paint()
    }
    status = 'Checking this device…'
    available = null
    paint()
    try {
      saved = await copyInfo()
      if (saved?.version !== VERSION) available = await inventory()
      status = ''
    } catch {
      status = saved
        ? 'Your previous offline copy is still available.'
        : 'Connect and reload the game to save a copy.'
    }
    paint()
  }
  async function register() {
    const sw = await navigator.serviceWorker.register(script, { scope: base })
    if (sw.active?.state === 'activated') return
    const worker = sw.installing ?? sw.waiting ?? sw.active
    if (!worker) throw Error()
    await new Promise((ok, no) => {
      const timer = setTimeout(() => finish(false), 30000)
      function finish(fine) {
        clearTimeout(timer)
        worker.removeEventListener('statechange', check)
        if (fine) ok()
        else no(Error())
      }
      function check() {
        if (worker.state === 'activated') finish(true)
        else if (worker.state === 'redundant') finish(false)
      }
      worker.addEventListener('statechange', check)
      check()
    })
  }
  async function tidy(keep) {
    for (const key of await caches.keys())
      if (key.startsWith(book + '#') && key !== keep) await caches.delete(key)
  }
  async function save() {
    const { files, version, bytes } = available
    const cache = book + '#' + crypto.randomUUID()
    await tidy(saved?.cache)
    const store = await caches.open(cache)
    let next = 0
    const abort = new AbortController()
    const transfer = { controller: abort, done: 0, total: files.length }
    download = transfer
    paint()
    async function fetchOne() {
      while (next < files.length && !abort.signal.aborted) {
        const [file, integrity] = files[next++]
        const url = new URL(file, base).href
        if (!url.startsWith(base) || !/^sha256-[a-zA-Z0-9+/]{43}=$/.test(integrity)) throw Error()
        const res = await fetch(new URL(releasePath(file), base).href, {
          integrity,
          cache: 'no-cache',
          signal: abort.signal,
          redirect: 'error',
        })
        if (!res.ok) throw Error()
        await store.put(url, res)
        if (abort.signal.aborted) return
        status = `Saving ${++transfer.done} of ${files.length} files…`
        paint()
      }
    }
    try {
      await Promise.all([fetchOne(), fetchOne(), fetchOne()])
      if (abort.signal.aborted) throw cancelled
      download = null
      status = 'Finishing the offline copy…'
      paint()
      await register()
      const record = { cache, version, bytes, count: files.length }
      await (await caches.open(book)).put(index, Response.json(record))
      saved = record
    } catch (error) {
      const stopped = abort.signal.aborted
      abort.abort()
      await caches.delete(cache)
      throw stopped ? cancelled : error
    } finally {
      download = null
    }
    await tidy(cache)
  }
  async function remove() {
    await caches.delete(book)
    await tidy()
    saved = null
    const registration = await navigator.serviceWorker.getRegistration(base)
    if (registration?.active?.scriptURL === script) await registration.unregister()
  }
  async function change(removeIt) {
    if (busy || (!removeIt && !available)) return
    busy = true
    status = removeIt ? 'Removing copy…' : 'Saving the game…'
    paint()
    try {
      const work = async () => {
        saved = await copyInfo()
        if (removeIt) await remove()
        else await save()
      }
      if (navigator.locks) await navigator.locks.request(book, work)
      else await work()
      busy = false
      if (removeIt) return open()
      status = ''
    } catch (error) {
      if (error === cancelled)
        status = saved
          ? 'Update cancelled. Your previous copy is still available.'
          : 'Download cancelled.'
      else
        status = saved
          ? 'Could not change the offline copy. Your previous copy is still available.'
          : 'Could not save. Check the connection and free space, then try again.'
    } finally {
      busy = false
      paint()
    }
  }
  pack.acts['save-copy'] = () => change(false)
  pack.acts['cancel-copy'] = () => download?.controller.abort()
  pack.acts['remove-copy'] = () => change(true)
  pack.acts['install-game'] = async () => {
    const prompt = install
    if (!prompt) return
    install = null
    paint()
    try {
      await prompt.prompt()
    } catch {
      host.notice('Use your browser’s install menu.')
    }
  }
  // An installed 2.5 copy cannot read garages with repeated models.
  // Leave the download opt-in, and explain how to update the offline game.
  if (allowed() && navigator.serviceWorker.controller?.scriptURL === script) {
    copyInfo()
      .then(info => {
        if (!info || info.version === VERSION || busy) return
        if (host.screen() === 'home')
          host.notice('Update your offline copy in Settings → Device before racing offline.', 7000)
      })
      .catch(() => {})
  }
  return { panel, open }
}
