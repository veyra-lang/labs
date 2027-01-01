// https://core.telegram.org/api/web-events
// The inline client speaks the documented bridge itself, so a page sharing
// an origin with browser saves never gives a network script access to them.
// An already injected WebApp SDK can supply the same viewport/back hooks.
const allowed = /^https:\/\/(?:web|webk|webz)\.telegram\.org$/
const value = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0)
const edges = ['top', 'right', 'bottom', 'left']
export function insets(system, content, width, height, visible = 0) {
  const padding = {}
  for (const edge of edges) {
    const bound = Math.floor((edge === 'top' || edge === 'bottom' ? height : width) / 3)
    // Telegram's content inset starts inside the operating system safe area.
    const n = value(system?.[edge], bound) + value(content?.[edge], bound)
    const gap = edge === 'bottom' && visible > 0 && visible < height ? height - visible : 0
    padding[edge] = Math.min(bound, Math.ceil(n + gap))
  }
  return padding
}
export function bridge(w, version, sdk) {
  const root = w.document.documentElement
  const parts = String(version).split('.')
  const api = (+parts[0] || 0) * 100 + (+parts[1] || 0)
  let inset = {},
    content = {},
    stable = 0,
    back = null,
    visible
  const attempt = fn => {
    try {
      fn()
    } catch {}
  }
  let target = 'https://web.telegram.org'
  attempt(() => {
    const parent = new URL(w.document.referrer).origin
    if (allowed.test(parent)) target = parent
  })
  function post(eventType, eventData = {}) {
    attempt(() => {
      if (w.TelegramWebviewProxy?.postEvent)
        return w.TelegramWebviewProxy.postEvent(eventType, JSON.stringify(eventData))
      const message = JSON.stringify({ eventType, eventData })
      if (w.external?.notify) return w.external.notify(message)
      if (w.parent !== w) w.parent.postMessage(message, target)
    })
  }
  function measure() {
    const pad = insets(
      sdk?.safeAreaInset ?? inset,
      sdk?.contentSafeAreaInset ?? content,
      w.innerWidth,
      w.innerHeight,
      sdk?.viewportStableHeight ?? stable,
    )
    for (const side of edges) {
      const name = '--mini-' + side
      const text = 'max(env(safe-area-inset-' + side + ',0px),' + pad[side] + 'px)'
      if (root.style.getPropertyValue(name) !== text) root.style.setProperty(name, text)
    }
  }
  function receive(type, data) {
    if (type === 'back_button_pressed') return back?.()
    if (type === 'safe_area_changed') inset = data
    else if (type === 'content_safe_area_changed') content = data
    else if (type === 'viewport_changed' && data?.is_state_stable) stable = data.height
    else return
    measure()
  }
  function request() {
    if (!sdk) {
      post('web_app_request_viewport')
      if (api >= 800) {
        post('web_app_request_safe_area')
        post('web_app_request_content_safe_area')
      }
    }
    measure()
  }
  if (sdk) {
    for (const event of [
      'viewportChanged',
      'safeAreaChanged',
      'contentSafeAreaChanged',
      'fullscreenChanged',
    ])
      attempt(() => sdk.onEvent(event, measure))
    attempt(() => sdk.BackButton.onClick(() => back?.()))
    if (api >= 707) attempt(() => sdk.disableVerticalSwipes())
    attempt(() => sdk.ready())
    attempt(() => sdk.expand())
  } else {
    // Telegram Web embeds the Mini App in a parent frame. Only accept
    // layout and button events from that exact parent, not sibling games.
    if (w.parent !== w)
      w.addEventListener('message', e => {
        if (
          e.source !== w.parent ||
          !allowed.test(e.origin) ||
          typeof e.data !== 'string' ||
          e.data.length > 8192
        )
          return
        attempt(() => {
          const event = JSON.parse(e.data)
          receive(event.eventType, event.eventData)
        })
      })
    w.Telegram ??= {}
    w.Telegram.WebView ??= {}
    w.Telegram.WebView.receiveEvent = receive
    w.TelegramGameProxy ??= {}
    w.TelegramGameProxy.receiveEvent = receive
    w.TelegramGameProxy_receiveEvent = receive
    post('web_app_ready')
    post('web_app_expand')
    if (api >= 707) post('web_app_setup_swipe_behavior', { allow_vertical_swipe: false })
  }
  request()
  w.addEventListener('resize', () => {
    stable = 0
    measure()
  })
  w.addEventListener('orientationchange', () => {
    stable = 0
    request()
  })
  return {
    back(fn) {
      back = fn
      const shouldShow = !!fn
      if (shouldShow === visible || api < 601) return
      visible = shouldShow
      if (sdk) attempt(() => sdk.BackButton[visible ? 'show' : 'hide']())
      else post('web_app_setup_back_button', { is_visible: visible })
    },
    close() {
      if (sdk) return attempt(() => sdk.close())
      post('web_app_close')
    },
  }
}
