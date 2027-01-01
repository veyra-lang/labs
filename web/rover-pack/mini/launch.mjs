import {
  authorize,
  desktopMode,
  desktopLogin,
  relaunch,
  reopen,
  unavailable,
  refresh,
  webviewNonce,
} from './session.mjs'
import { appURL, destination } from './identity.mjs'
import { bridge } from './bridge.mjs'

import { beforeGame, loader } from './labels.mjs'
const storage = 'Couldn’t save. Check browser storage before leaving.'
export function start(address, print, rules, play) {
  const desktop = desktopMode(location, globalThis)
  // Normal browser, file, PWA and LAN entries stay synchronous. Platform
  // launches never fall back to a browser driver when offline or malformed.
  if (
    !desktop &&
    !new URLSearchParams(location.search).getAll('mini').includes('telegram') &&
    !/(?:^#|&)tgWebAppData(?:=|&|$)/.test(location.hash)
  )
    return play(null, address)
  let source = new URLSearchParams(desktop ? '' : location.hash.slice(1))
  const app = !desktop && globalThis.Telegram?.WebApp
  let launch = source.get('tgWebAppData') ?? app?.initData ?? ''
  const version = source.get('tgWebAppVersion') ?? app?.version
  if (source.getAll('tgWebAppData').length > 1) launch = ''
  source = null
  const query = location.pathname + (desktop ? '' : '?mini=telegram')
  let invalid = desktop === 'blocked'
  try {
    if (!desktop || location.hash || location.search) history.replaceState(null, '', query)
  } catch {
    invalid = true
  }
  if (desktop === 'preview' && !invalid) return play({ platform: 'preview' }, address)
  const root = document.documentElement
  root.classList.add(desktop ? 'steam-app' : 'mini-app')
  const ui = document.querySelector('#ui')
  const card = document.createElement('section')
  card.className = 'mini-loading'
  card.setAttribute('aria-label', 'Rover Rally')
  card.innerHTML =
    '<div><b>ROVER <em>RALLY</em></b><p role="status" aria-live="polite"></p><i></i><button type="button"></button><a rel="noreferrer noopener"></a></div>'
  const label = card.querySelector('p'),
    button = card.querySelector('button'),
    link = card.querySelector('a')
  document.body.append(card)
  const native = desktop ? null : bridge(window, version, app)
  const engine = desktop === 'steam' ? globalThis.RoverSteam : null
  const observers = new Set()
  let expired = false,
    key = '',
    running = false
  function show(text, retry = null) {
    native?.back(null)
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
    ui.inert = true
    card.hidden = false
    label.textContent = beforeGame(text)
    button.hidden = !retry
    button.textContent = retry ? beforeGame('Try again') : ''
    button.onclick = retry
    link.hidden = !!desktop || !!retry || text === loader
    if (!desktop) {
      link.href = appURL
      link.textContent = beforeGame('Open in Telegram')
    }
    if (!button.hidden) button.focus({ preventScroll: true })
    else if (!link.hidden) link.focus({ preventScroll: true })
    card.querySelector('i').hidden = text !== loader
  }
  function expire() {
    if (expired) return
    expired = true
    launch = key = ''
    for (const fn of observers)
      try {
        fn()
      } catch {}
    observers.clear()
    show(desktop ? relaunch : reopen)
  }
  // Do not leave the old account visible when a WebView is reused.
  if (!desktop)
    window.addEventListener(
      'hashchange',
      () => {
        if (/(?:^#|&)tgWebAppData=/.test(location.hash)) {
          expire()
          location.reload()
        }
      },
      true,
    )
  window.addEventListener('pagehide', e => {
    if (e.persisted) expire()
  })
  const stop = e => {
    if (!card.hidden && !card.contains(e.target)) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
  for (const type of ['keydown', 'keyup', 'pointerdown', 'click'])
    window.addEventListener(type, stop, true)
  function accepted(answer) {
    key = answer.key
    const language =
      typeof answer.language === 'string' &&
      /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(answer.language)
        ? answer.language
        : ''
    if (!desktop) globalThis.RoverTelegram = Object.freeze({ language })
    const route = destination(answer.start)
    const slot = {
      platform: answer.platform,
      language,
      engine,
      cleanup: fn => observers.add(fn),
      id: answer.id,
      tag: answer.tag,
      name: answer.name,
      rev: answer.rev,
      route: !desktop || route?.room ? route : null,
      get expired() {
        return expired
      },
      get pending() {
        return !card.hidden
      },
      access: () => key,
      expire,
      deleted() {
        expire()
        card.dataset.closed = 'deleted'
        label.textContent = 'Online data deleted.'
      },
      wait: () => !expired && show(loader),
      problem: (retry, type) => !expired && show(type === 'storage' ? storage : unavailable, retry),
      reveal() {
        if (expired) return
        ui.inert = false
        card.hidden = true
        button.onclick = null
      },
      back: fn => native?.back(card.hidden ? fn : null),
    }
    play(slot, address)
    Promise.resolve(globalThis.RoverPack?.refreshLanguage?.()).catch(() => {})
  }
  async function login() {
    if (expired || running) return
    if (
      invalid ||
      (!engine && !launch) ||
      !globalThis.isSecureContext ||
      !globalThis.crypto?.subtle
    )
      return expire()
    if (navigator.onLine === false) return show(unavailable, login)
    running = true
    show(loader)
    let result
    try {
      result = engine
        ? await desktopLogin(engine, print, rules)
        : await authorize({
            url: address,
            print,
            rules,
            launch,
            bind: webviewNonce(sessionStorage),
          })
    } catch (e) {
      running = false
      if (expired) return
      if (e?.message === unavailable) show(unavailable, login)
      else if (e?.message === refresh) {
        launch = ''
        show(refresh)
      } else expire()
      return
    }
    launch = ''
    if (expired) return
    try {
      accepted(result)
    } catch {
      expire()
    }
  }
  addEventListener('online', () => {
    if ((launch || engine) && button.onclick === login) void login()
  })
  void login()
}
