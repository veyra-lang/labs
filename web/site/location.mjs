// Range inputs and key repeat can produce hundreds of changes a second.
// Paint every input. Coalesce only address-bar writes, keeping the final one.
export function linkState() {
  let timer = 0,
    last = -Infinity,
    pending = null
  function cancel() {
    clearTimeout(timer)
    timer = 0
    pending = null
  }
  function apply() {
    const next = pending
    cancel()
    if (!next || next === location.href || location.protocol === 'file:') return
    try {
      history.replaceState(history.state, '', next)
      last = performance.now()
    } catch (error) {
      // The app also works in a restricted embed. Leave its URL alone.
      if (error.name !== 'SecurityError') throw error
      last = performance.now()
    }
  }
  window.addEventListener('popstate', cancel)
  window.addEventListener('hashchange', cancel)
  return url => {
    if (url.origin !== location.origin) throw new TypeError('Expected a local page address.')
    pending = url.href
    if (timer) return
    const delay = 220 - (performance.now() - last)
    if (delay <= 0) apply()
    else timer = setTimeout(apply, delay)
  }
}
