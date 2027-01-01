// One delegated tooltip for menu controls. Keep driving and continuous
// controls out of the gesture recognizer. No layout work during frame ticks.
const DELAY = 280
const HOLD = 470
const TAP_GUARD = 800
const MOVE = 10
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

export function anchorHint(rect, size, viewport) {
  const margin = 9
  const gap = 11
  const mid = (rect.left + rect.right) * 0.5
  const x = clamp(
    mid - size.width / 2,
    viewport.left + margin,
    viewport.right - size.width - margin,
  )
  const below =
    rect.top - viewport.top < size.height + gap + margin &&
    viewport.bottom - rect.bottom >= rect.top - viewport.top
  const y = clamp(
    below ? rect.bottom + gap : rect.top - size.height - gap,
    viewport.top + margin,
    viewport.bottom - margin - size.height,
  )
  return { x, y, below, pointer: clamp(mid - x, 14, size.width - 14) }
}

// Numbers, tags, scores and text labels already identify their controls.
// A few explicit exceptions describe an icon plus a changing piece of data.
export function explainAction(action, text, explicit = false) {
  if (['tables', 'player', 'wallet', 'country', 'avatar', 'race-setup', 'daily'].includes(action))
    return false
  if (explicit || action.startsWith('watch-lap:') || action === 'rate') return true
  return !/[\p{L}\p{N}]/u.test(text)
}

function replayDetail(button) {
  const row = button.closest('li,.rv-pilot-record,.rk-podium')
  if (!row) return ''
  const time = row.querySelector(
    '.rk-target,.rk-score,.pilot-result strong,.row-line em,.rk-metric,.posted-driver time',
  )
  const track = row.querySelector(
    '.rk-open-track .rk-line strong,.pilot-result > div,.rk-event-lead h2',
  )
  return [
    ...new Set(
      [button.dataset.watch, track?.firstChild?.textContent, time?.firstChild?.textContent]
        .map(v => v?.trim())
        .filter(Boolean),
    ),
  ].join(' · ')
}

export function controlHints(host, pack) {
  const { ui } = host
  const tip = document.createElement('div')
  tip.className = 'rr-control-tip'
  tip.id = 'rr-control-tip'
  tip.setAttribute('role', 'tooltip')
  tip.setAttribute('translate', 'no')
  const title = document.createElement('strong')
  const detail = document.createElement('span')
  title.dir = detail.dir = 'auto'
  detail.id = 'rr-hint-detail'
  tip.append(title, detail)
  let current = null,
    timer = 0,
    dismiss = 0,
    hold = null,
    suppress = null
  let keyboard = false
  const modal = () => document.querySelector('dialog[open]')
  function possible(node) {
    const button = node?.closest?.('button[aria-label],button[data-control-hint]')
    if (
      !button ||
      !ui.contains(button) ||
      button.disabled ||
      button.closest(
        '[data-hold],[data-grip],[data-take],[data-do^="tint:"],[hidden],[inert],[aria-disabled=true],[aria-busy=true]',
      )
    )
      return null
    const act = button.dataset.act || ''
    if (['race', 'loading'].includes(host.screen())) return null
    if (!explainAction(act, button.textContent, !!button.dataset.controlHint)) return null
    // Older icon controls may also have a native title. Avoid drawing both.
    button.removeAttribute('title')
    return button
  }
  function intact() {
    return (
      current &&
      current.isConnected &&
      current === possible(current) &&
      (!modal() || current.closest('dialog[open]'))
    )
  }
  function hide() {
    clearTimeout(timer)
    clearTimeout(dismiss)
    observe.disconnect()
    if (current && current.getAttribute('aria-describedby') === detail.id)
      current.removeAttribute('aria-describedby')
    if (tip.isConnected) tip.remove()
    if (hold) clearTimeout(hold.timer)
    current = hold = null
  }
  const observe = new MutationObserver(records => {
    if (
      !tip.isConnected ||
      !current?.isConnected ||
      records.some(r => r.type === 'attributes') ||
      !intact()
    )
      hide()
  })
  function show(button) {
    if (!intact() || current !== button) return false
    const anchor = button.getBoundingClientRect()
    const v = window.visualViewport
    const left = v?.offsetLeft || 0
    const top = v?.offsetTop || 0
    const width = v?.width || innerWidth
    const height = v?.height || innerHeight
    const view = { left, top, right: left + width, bottom: top + height }
    if (
      !anchor.width ||
      !anchor.height ||
      anchor.right <= left ||
      anchor.left >= view.right ||
      anchor.bottom <= top ||
      anchor.top >= view.bottom
    )
      return false
    const key = button.dataset.controlHint
    const caption = key ? pack.language?.t?.(key) || key : button.getAttribute('aria-label')
    if (!caption) return false
    title.textContent = caption
    const replay = button.classList.contains('rv-watch')
    const context = replay ? replayDetail(button) : button.getAttribute('aria-description')
    tip.classList.toggle('rr-tip-play', replay)
    detail.textContent = context || ''
    detail.hidden = !context
    if (
      context &&
      !button.hasAttribute('aria-describedby') &&
      !button.hasAttribute('aria-description')
    )
      button.setAttribute('aria-describedby', detail.id)
    // Native popovers stay over modal and clipped panels without moving
    // keyboard focus. Older browsers get an ordinary fixed-position layer.
    if (tip.showPopover) tip.setAttribute('popover', 'manual')
    const panel = button.closest('dialog[open]') || ui
    panel.append(tip)
    if (tip.showPopover) {
      try {
        tip.showPopover()
      } catch {
        tip.removeAttribute('popover')
      }
    }
    tip.style.maxWidth = Math.max(1, Math.min(310, width - 20)) + 'px'
    const size = { width: tip.offsetWidth, height: tip.offsetHeight }
    const where = anchorHint(anchor, size, view)
    tip.style.left = Math.round(where.x) + 'px'
    tip.style.top = Math.round(where.y) + 'px'
    tip.style.setProperty('--tip-pointer', Math.round(where.pointer) + 'px')
    tip.classList.toggle('rr-tip-below', where.below)
    observe.observe(ui, { childList: true, subtree: true })
    observe.observe(button, {
      attributes: true,
      attributeFilter: ['aria-label', 'aria-busy', 'disabled', 'hidden'],
    })
    return true
  }
  function wait(button, delay) {
    if (button === current && tip.isConnected) return
    hide()
    current = button
    timer = setTimeout(() => {
      if (!show(button)) hide()
    }, delay)
  }
  ui.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse' || hold || event.buttons) return
    const button = possible(event.target)
    if (button && !button.contains(event.relatedTarget)) wait(button, DELAY)
    else if (current && current !== button) hide()
  })
  ui.addEventListener('pointerout', event => {
    if (
      event.pointerType === 'mouse' &&
      current?.contains(event.target) &&
      !current.contains(event.relatedTarget)
    )
      hide()
  })
  ui.addEventListener('focusin', event => {
    if (hold || (!keyboard && document.documentElement.classList.contains('pointing'))) return
    const button = possible(event.target)
    if (
      button &&
      (keyboard ||
        button.matches(':focus-visible') ||
        document.documentElement.classList.contains('pad'))
    )
      wait(button, 35)
  })
  ui.addEventListener('focusout', event => {
    if (!hold && current === event.target) hide()
  })
  // Do not capture the pointer or cancel the normal tap or pan gesture.
  // A completed hold consumes its own compatibility click only.
  const active = { capture: true, passive: true }
  window.addEventListener(
    'pointerdown',
    event => {
      keyboard = false
      suppress = null
      if (current) hide()
      if (
        host.screen() === 'race' ||
        event.pointerType === 'mouse' ||
        !event.isPrimary ||
        event.button !== 0
      )
        return
      const button = possible(event.target)
      if (!button) return
      current = button
      hold = { button, id: event.pointerId, x: event.clientX, y: event.clientY, shown: false }
      hold.timer = setTimeout(() => {
        if (!hold || !show(button)) return hide()
        hold.shown = true
        suppress = { button, until: Infinity }
      }, HOLD)
    },
    active,
  )
  window.addEventListener(
    'pointermove',
    event => {
      if (!hold || hold.id !== event.pointerId) return
      if (Math.hypot(hold.x - event.clientX, hold.y - event.clientY) > MOVE) hide()
    },
    active,
  )
  window.addEventListener(
    'pointerup',
    event => {
      if (suppress) {
        const held = suppress
        held.until = performance.now() + TAP_GUARD
        setTimeout(() => {
          if (suppress === held) suppress = null
        }, TAP_GUARD)
      }
      if (!hold || hold.id !== event.pointerId) return
      if (!hold.shown) return hide()
      hold = null
      dismiss = setTimeout(hide, 1800)
    },
    active,
  )
  window.addEventListener(
    'pointercancel',
    () => {
      suppress = null
      if (current) hide()
    },
    active,
  )
  ui.addEventListener(
    'contextmenu',
    event => {
      if (hold?.button.contains(event.target)) event.preventDefault()
    },
    true,
  )
  window.addEventListener(
    'click',
    event => {
      if (
        suppress &&
        (event.detail || event.pointerType === 'touch') &&
        performance.now() < suppress.until &&
        suppress.button.contains(event.target)
      ) {
        suppress = null
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (current) hide()
    },
    true,
  )
  window.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Tab' || event.key.startsWith('Arrow')) keyboard = true
      if (!current) return
      if (event.key === 'Escape' && tip.isConnected) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      hide()
    },
    true,
  )
  for (const name of ['blur', 'resize', 'pagehide', 'rover-language'])
    window.addEventListener(name, hide)
  window.visualViewport?.addEventListener('resize', hide)
  window.addEventListener(
    'scroll',
    () => {
      if (current && !(keyboard && !tip.isConnected)) hide()
    },
    active,
  )
  document.addEventListener('visibilitychange', hide)
}
