// Only the anonymous handshake carries the signed launch. It cannot reserve a
// seat or upload a local save. All failures use fixed, non-sensitive messages.
export const reopen = 'Reopen the game in Telegram.'
export const unavailable = 'No connection.'
export const refresh = 'Update the game and try again.'
export const relaunch = 'Relaunch Rover Rally from your Steam Library.'
const BIND = 'rover-mini-browser-1'

// A preload on a different origin must not turn an ordinary web page
// into an authenticated desktop. A malformed desktop cannot become a guest.
export function desktopMode(where, scope) {
  if (where.protocol !== 'rover:') return null
  if (where.hostname !== 'app' || where.port || where.username || where.password) return 'blocked'
  if (scope.RoverLocalPreview === true) return scope.RoverSteam ? 'blocked' : 'preview'
  const engine = scope.RoverSteam
  return ['login', 'presence', 'achieve', 'invite', 'friends', 'onInvite'].every(
    k => typeof engine?.[k] === 'function',
  )
    ? 'steam'
    : 'blocked'
}

export function validGrant(a, platform) {
  return (
    ['steam', 'telegram'].includes(platform) &&
    !!a &&
    a.platform === platform &&
    typeof a.key === 'string' &&
    (platform === 'steam' ? /^st2_[a-zA-Z0-9_-]{40}$/ : /^tg2_[a-zA-Z0-9_-]{40}$/).test(a.key) &&
    Number.isSafeInteger(a.id) &&
    a.id > 0 &&
    typeof a.tag === 'string' &&
    /^[A-Z2-9]{5}$/.test(a.tag) &&
    typeof a.name === 'string' &&
    a.name.length > 0 &&
    a.name.length <= 64 &&
    Number.isSafeInteger(a.rev) &&
    a.rev >= 0 &&
    a.newDriver === (a.rev === 0)
  )
}

// The OS client obtains a platform ticket and exchanges it with the game
// server. Neither the ticket nor the Steam ID crosses this JS boundary.
// Allow the native ticket, server exchange and initial lobby lookup to
// finish before enabling another request on a slow connection.
export async function desktopLogin(engine, print, rules, timeout = 28000) {
  let timer
  let grant
  try {
    grant = await Promise.race([
      engine.login(print, rules),
      new Promise(resolve => {
        timer = setTimeout(() => resolve({ ok: false, why: 'offline' }), timeout)
      }),
    ])
  } catch {
    throw Error(relaunch)
  } finally {
    clearTimeout(timer)
  }
  if (grant?.ok !== true) {
    if (grant?.why === 'rules') throw Error(refresh)
    if (['offline', 'timeout', 'busy', 'network', 'slow'].includes(grant?.why))
      throw Error(unavailable)
    throw Error(relaunch)
  }
  if (!validGrant(grant, 'steam')) throw Error(relaunch)
  return grant
}
export function webviewNonce(storage) {
  try {
    const previous = storage.getItem(BIND)
    if (/^[a-f0-9]{32}$/.test(previous)) return previous
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const bind = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
    storage.setItem(BIND, bind)
    if (storage.getItem(BIND) === bind) return bind
  } catch {}
  throw Error(reopen)
}

export async function authorize({
  url,
  print,
  rules,
  launch,
  bind,
  open = url => new WebSocket(url),
  timeout = 9000,
}) {
  if (
    !launch ||
    typeof launch !== 'string' ||
    launch.length > 8192 ||
    typeof bind !== 'string' ||
    !/^[a-f0-9]{32}$/.test(bind)
  )
    throw Error(reopen)
  const endpoint = new URL(url)
  if (endpoint.username || endpoint.password || endpoint.hash || endpoint.search)
    throw Error(reopen)
  if (
    endpoint.protocol !== 'wss:' &&
    !(
      endpoint.protocol === 'ws:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
    )
  )
    throw Error(reopen)
  return new Promise((resolve, reject) => {
    let ws,
      done = false,
      expect = 'hello'
    const timer = setTimeout(() => end(unavailable), timeout)
    function end(reason, answer) {
      if (done) return
      done = true
      clearTimeout(timer)
      launch = ''
      if (ws) {
        ws.onmessage = ws.onclose = ws.onerror = null
        try {
          ws.close()
        } catch {}
      }
      if (answer) resolve(answer)
      else reject(Error(reason))
    }
    try {
      ws = open(url)
    } catch {
      return end(unavailable)
    }
    ws.onclose = e => end(e?.code === 4003 ? reopen : unavailable)
    ws.onerror = () => end(unavailable)
    ws.onmessage = event => {
      if (done) return
      try {
        if (typeof event.data !== 'string' || event.data.length > 32768) return end(reopen)
        const m = JSON.parse(event.data)
        if (m.op === 'error') return end(reopen)
        if (m.op === 'event' || m.op === 'pong') return
        if (m.op !== expect) return end(reopen)
        if (expect === 'hello') {
          if (m.protocol !== 1 || m.upto < 2 || !m.upto || m.print !== print) return end(refresh)
          expect = 'ready'
          ws.send(JSON.stringify({ op: 'speak', protocol: 2, rules, print }))
        } else if (expect === 'ready') {
          if (m.me || m.rules !== rules || !m.features?.telegram || !m.features.progress)
            return end(refresh)
          expect = 'answer'
          ws.send(JSON.stringify({ op: 'ask', id: 1, what: 'telegram', initData: launch, bind }))
          launch = ''
        } else if (m.id === 1 && !m.why && validGrant(m.body, 'telegram')) end('', m.body)
        else end(m.why === 'slow' ? unavailable : reopen)
      } catch {
        end(reopen)
      }
    }
  })
}
