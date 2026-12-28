import { files, format, script, storage } from './files.mjs'
import { currentRelease, publish, discard } from './store.mjs'

const fail = type => {
  throw Error(type)
}
async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}
export async function validateInventory(value) {
  if (
    !value ||
    value.format !== format ||
    typeof value.version !== 'string' ||
    !/^[0-9A-Za-z._+-]{1,48}$/.test(value.version) ||
    !Array.isArray(value.files) ||
    value.files.length !== files.length
  )
    fail('integrity')
  let bytes = 0
  for (const [i, name] of files.entries()) {
    const item = value.files[i]
    if (
      !item ||
      item.name !== name ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes <= 0 ||
      !/^[a-f0-9]{64}$/.test(item.sha256)
    )
      fail('integrity')
    bytes += item.bytes
  }
  if (!Number.isSafeInteger(bytes) || value.bytes !== bytes) fail('integrity')
  const signature = JSON.stringify([value.version, value.files])
  if ((await digest(new TextEncoder().encode(signature))) !== value.revision) fail('integrity')
  return value
}
async function download(url, signal) {
  const response = await fetch(url, {
    credentials: 'omit',
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (response.status !== 200) fail('connection')
  return response
}

function activate(registration) {
  if (registration.active?.state === 'activated') return Promise.resolve()
  const worker = registration.installing || registration.waiting || registration.active
  if (!worker) return Promise.reject(Error('worker'))
  return new Promise((resolve, reject) => {
    const done = ok => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', changed)
      if (ok) resolve()
      else reject(Error('worker'))
    }
    const changed = () => {
      if (worker.state === 'activated') done(true)
      else if (worker.state === 'redundant') done(false)
    }
    const timer = setTimeout(() => done(false), 20000)
    worker.addEventListener('statechange', changed)
    changed()
  })
}

export function offlineStudio() {
  const keys = storage(location.href)
  const workerURL = keys.absolute(script)
  const exclusive = action =>
    navigator.locks?.request
      ? navigator.locks.request(keys.database, { mode: 'exclusive' }, action)
      : action()
  async function registration() {
    const reg = await navigator.serviceWorker.getRegistration(keys.scope)
    if (!reg || reg.scope !== keys.scope) return
    for (const worker of [reg.active, reg.waiting, reg.installing])
      if (worker && worker.scriptURL !== workerURL) fail('scope')
    return reg
  }
  async function current() {
    const reg = await registration()
    if (!reg) return { ready: false, partial: false }
    const record = await currentRelease(keys)
    return reg.active && record
      ? { ready: true, partial: false, record }
      : { ready: false, partial: true }
  }
  async function latest(signal) {
    return validateInventory(await (await download(keys.key, signal)).json())
  }
  async function save(signal, progress) {
    return exclusive(async () => {
      signal.throwIfAborted()
      const [old, release] = await Promise.all([registration(), latest(signal)])
      const assets = new Map()
      let done = 0
      for (const entry of release.files) {
        const res = await download(keys.absolute(entry.name), signal)
        const data = await res.arrayBuffer()
        if (data.byteLength !== entry.bytes || (await digest(data)) !== entry.sha256)
          fail('integrity')
        signal.throwIfAborted()
        // The transfer already decoded gzip or Brotli. Keep the document's
        // response policies without reapplying a transfer encoding or cookie.
        const headers = {
          'cache-control': 'no-store',
          'content-type': entry.name.endsWith('.html')
            ? 'text/html; charset=utf-8'
            : entry.name.endsWith('.png')
              ? 'image/png'
              : 'application/manifest+json',
        }
        for (const name of [
          'content-security-policy',
          'cross-origin-opener-policy',
          'cross-origin-embedder-policy',
          'cross-origin-resource-policy',
          'permissions-policy',
          'referrer-policy',
          'x-content-type-options',
          'x-frame-options',
        ]) {
          if (res.headers.has(name)) headers[name] = res.headers.get(name)
        }
        assets.set(entry.name, { data, headers })
        done += entry.bytes
        progress(done, release.bytes)
      }
      signal.throwIfAborted()
      let registered
      try {
        registered = await navigator.serviceWorker.register(workerURL, {
          scope: keys.scope,
          updateViaCache: 'none',
        })
        await activate(registered)
        signal.throwIfAborted()
        const record = await publish(keys, release, assets, signal)
        return { ready: true, partial: false, record }
      } catch (error) {
        if (!old && registered) await registered.unregister().catch(() => {})
        throw error
      }
    })
  }
  async function remove() {
    return exclusive(async () => {
      const reg = await registration()
      await discard(keys)
      if (reg) await reg.unregister()
      return { ready: false, partial: false }
    })
  }
  return { current, latest, save, remove }
}
