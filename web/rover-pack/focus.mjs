// Moving through menus with arrow keys or a controller: the focus goes to the
// nearest control in that direction, as the eye expects.
import { controlHints } from './control-hints.mjs'

const LIST = 'button:not(:disabled),select,input:not([type=hidden]),a[href]'
const seen = node =>
  node.offsetWidth > 0 && node.offsetHeight > 0 && !node.closest('[inert],[hidden]')

/** The best control in a direction from a box. Boxes: {x, y, w, h} with the middle in x, y. */
export function nearest(from, boxes, way) {
  const flat = way === 'left' || way === 'right'
  const sign = way === 'right' || way === 'down' ? 1 : -1
  let best = -1
  let least = Infinity
  boxes.forEach((b, i) => {
    // The near edge must lie ahead, so a wide control does not swallow its neighbours.
    const along = flat ? (b.x - from.x) * sign : (b.y - from.y) * sign
    const edge = along - (flat ? b.w + from.w : b.h + from.h) / 2
    if (along < 2 || edge < -Math.min(flat ? b.w : b.h, flat ? from.w : from.h) * 0.6) return
    const off = flat
      ? Math.max(0, Math.abs(b.y - from.y) - (b.h + from.h) / 2)
      : Math.max(0, Math.abs(b.x - from.x) - (b.w + from.w) / 2)
    const middle = flat ? Math.abs(b.y - from.y) : Math.abs(b.x - from.x)
    const cost = Math.max(0, edge) + off * 3 + middle * 0.12 + along * 0.05
    if (cost < least) [least, best] = [cost, i]
  })
  return best
}

export function focus(host, pack) {
  controlHints(host, pack)
  const { ui } = host
  const root = document.documentElement
  // Dialog.close() restores focus even after a tap. The browser's keyboard
  // hint may stick around, so track actual input without blurring the button.
  addEventListener(
    'pointerdown',
    () => {
      root.classList.remove('pad')
      root.classList.add('pointing')
    },
    { capture: true, passive: true },
  )
  addEventListener(
    'keydown',
    event => {
      if (
        event.key === 'Tab' ||
        event.key.startsWith('Arrow') ||
        event.key === 'Enter' ||
        event.key === ' '
      )
        root.classList.remove('pointing')
    },
    true,
  )
  const all = () => [...ui.querySelectorAll(LIST)].filter(seen)
  const box = node => {
    const r = node.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
  }
  const first = () =>
    ui.querySelector('[data-first]') ??
    ui.querySelector('.nav-choice.main,.action:not(:disabled)') ??
    all()[0]

  pack.step = way => {
    const list = all()
    const active = document.activeElement
    const selected = ui.querySelector('.nav-stack > .nav-choice.main')
    const here =
      selected && (!list.includes(active) || active.closest?.('.nav-stack')) ? selected : active
    if (!list.includes(here)) return first()?.focus()
    const others = list.filter(n => n !== here)
    const k = nearest(box(here), others.map(box), way)
    if (k >= 0) others[k].focus({ preventScroll: false })
    others[k]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  // A gap between slanted rows is not a new choice. Keep the last real
  // target selected until the next mouse, keyboard or gamepad selection.
  function highlight(event) {
    if (event.pointerType === 'touch') return
    const current = event.target.closest?.('.nav-stack > .nav-choice:not(:disabled)')
    if (!current) return
    const group = current.parentElement
    const previous = group.querySelector('.nav-choice.main')
    if (current === previous) return
    previous?.classList.remove('main')
    current.classList.add('main')
  }
  // pointerover also fires when a keyboard change moves the button
  // underneath an idle cursor. Only real motion may reclaim selection.
  ui.addEventListener('pointermove', highlight, { passive: true })
  ui.addEventListener('pointerdown', highlight, { passive: true })
  ui.addEventListener('focusin', highlight)

  // ---- controller ----
  const key = name =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true }),
    )
  let held = {}
  let blowing = false // the horn: up on the cross, which does not steer
  let next = 0
  function press(name, now) {
    const here = document.activeElement
    if (['left', 'right', 'up', 'down'].includes(name)) {
      if (here?.type === 'range' && (name === 'left' || name === 'right')) {
        here[name === 'left' ? 'stepDown' : 'stepUp'](5)
        here.dispatchEvent(new Event('input', { bubbles: true }))
      } else pack.step(name)
      next = now + (held[name] ? 110 : 330)
    } else if (name === 'a') (ui.contains(here) ? here : first())?.click()
    else if (name === 'b' || name === 'start') key('Escape')
    else if (name === 'y') pack.restart?.()
  }
  function poll(now) {
    requestAnimationFrame(poll)
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p?.connected)
    if (!pad) return
    const on = k => pad.buttons[k]?.pressed
    const [x = 0, y = 0] = pad.axes
    const flat = Math.abs(x) > Math.abs(y)
    const state = {
      a: on(0),
      b: on(1),
      y: on(3) || on(8),
      start: on(9),
      up: on(12) || (!flat && y < -0.55),
      down: on(13) || (!flat && y > 0.55),
      left: on(14) || (flat && x < -0.55),
      right: on(15) || (flat && x > 0.55),
    }
    const where = host.screen()
    if (where === 'race' && on(12) && !blowing) pack.act('horn') || host.jingle('horn')
    blowing = on(12)
    // In a race the game reads the controller itself.
    if (!['race', 'loading', 'editor', 'replay'].includes(where)) {
      for (const name of Object.keys(state)) {
        const turn = name.length > 2 && name !== 'start'
        if (!state[name] || (held[name] && !(turn && now > next))) continue
        root.classList.remove('pointing')
        root.classList.add('pad')
        host.keyboard()
        press(name, now)
        break
      }
      if (root.classList.contains('pad') && !ui.contains(document.activeElement)) first()?.focus()
    } else if (where === 'replay' && state.b && !held.b) key('Escape')
    held = state
  }
  requestAnimationFrame(poll)
  addEventListener('pointermove', () => root.classList.remove('pad'), { passive: true })
}
