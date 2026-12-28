// Hardware and touch independently own their buttons. Releasing a touch
// must not release a physical key or a second finger on the same action.
export function bindInputs(root, { active, side = false, onChange = () => {}, ru = false }) {
  const down = new Set(),
    contacts = new Map()
  const abort = new AbortController()
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: abort.signal })
  const keys = {
    KeyA: 1,
    ArrowLeft: 1,
    KeyD: 2,
    ArrowRight: 2,
    KeyW: 4,
    ArrowUp: 4,
    KeyS: 8,
    ArrowDown: 8,
    Space: 16,
  }
  const actions = [
    [1, 'left', ru ? 'Налево' : 'Left'],
    [2, 'right', ru ? 'Направо' : 'Right'],
    [4, 'up', ru ? 'Вперёд' : 'Forward'],
    [8, 'down', ru ? 'Назад' : 'Back'],
    [16, 'jump', ru ? 'Прыжок' : 'Jump'],
  ]
  const buttons = []
  let bits = 0
  function update() {
    let next = 0
    for (const k of down) next |= keys[k]
    for (const m of contacts.values()) next |= m
    if (next === bits) return
    bits = next
    for (const [b, mask] of buttons) b.classList.toggle('pressed', !!(bits & mask))
    onChange(bits)
  }
  function clear() {
    down.clear()
    contacts.clear()
    update()
  }
  root.replaceChildren()
  root.classList.toggle('side', side)
  for (const [mask, id, label] of actions) {
    if (side && (mask === 4 || mask === 8)) continue
    const b = document.createElement('button')
    b.type = 'button'
    b.className = id
    b.setAttribute('aria-label', label)
    b.dataset.control = id
    if (id === 'jump') b.textContent = label
    else b.append(document.createElement('i'))
    root.append(b)
    buttons.push([b, mask])
    listen(b, 'pointerdown', event => {
      if (!active() || event.button !== 0) return
      event.preventDefault()
      b.setPointerCapture(event.pointerId)
      contacts.set(event.pointerId, mask)
      update()
    })
    // A sliding thumb can change direction without lifting. Each finger
    // owns its command independently, so a held jump survives the slide.
    if (id !== 'jump')
      listen(b, 'pointermove', event => {
        if (!contacts.has(event.pointerId) || event.pointerType === 'mouse') return
        const next = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest('[data-control]')
        const mask = buttons.find(([el]) => el === next && el.dataset.control !== 'jump')?.[1] ?? 0
        contacts.set(event.pointerId, mask)
        update()
      })
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
      listen(b, end, event => {
        contacts.delete(event.pointerId)
        update()
      })
    listen(b, 'contextmenu', e => e.preventDefault())
    listen(b, 'keydown', e => {
      if ((e.key === ' ' || e.key === 'Enter') && active()) {
        e.preventDefault()
        contacts.set('key', mask)
        update()
      }
    })
    listen(b, 'keyup', () => {
      contacts.delete('key')
      update()
    })
    listen(b, 'blur', () => {
      contacts.delete('key')
      update()
    })
  }
  listen(window, 'keydown', e => {
    if (
      !active() ||
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      !keys[e.code] ||
      e.target.closest?.('input,textarea,select,dialog,[contenteditable=true]')
    )
      return
    if (e.code === 'Space' && e.target.closest?.('button')) return
    e.preventDefault()
    down.add(e.code)
    update()
  })
  listen(window, 'keyup', e => {
    down.delete(e.code)
    update()
  })
  listen(window, 'blur', clear)
  listen(document, 'visibilitychange', clear)
  return {
    get mask() {
      return bits
    },
    clear,
    dispose() {
      clear()
      abort.abort()
      root.replaceChildren()
    },
  }
}

export function gameClock(step, render, active) {
  let before,
    carry = 0,
    raf
  const tick = now => {
    const dt = before === undefined ? 0 : Math.min(0.1, (now - before) * 0.001)
    before = now
    if (active()) {
      carry += dt * 120
      while (carry >= 1 && active()) {
        carry--
        step()
      }
    } else carry = 0
    render(now * 0.001)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return {
    dispose() {
      cancelAnimationFrame(raf)
    },
  }
}
