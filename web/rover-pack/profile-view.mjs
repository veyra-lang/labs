import { appearance, equipment, driverPaint } from './profile-look.mjs'
import { inspectionStage } from './profile-stage.mjs'
import { esc } from './hud.mjs'

export function inspectRover(host, pack, state) {
  if (!state?.root?.isConnected || (state.busy && !state.row?.loadout && !state.self)) return
  state.closeView?.()
  const { kit, origin } = appearance(host, state)
  const trigger = document.activeElement
  const dialog = document.createElement('dialog')
  dialog.className = 'rover-scope'
  dialog.setAttribute('aria-label', 'Inspect rover')
  const owner = state.self ? host.profile().name : (state.who?.name ?? state.row?.name ?? 'Driver')
  dialog.style.setProperty('--ink', host.paint[kit.skin] ?? '#eaff00')
  dialog.innerHTML =
    '<header><div><small>' +
    esc(owner) +
    ' · ' +
    origin +
    '</small><h2>' +
    esc(pack.kindName(kit.kind) || 'Courier') +
    '</h2></div><button data-tool="back">' +
    host.icon('back') +
    ' Back</button></header>' +
    '<section class="scope-pad"><canvas tabindex="0" aria-label="Rotate with arrow keys or drag. Zoom with plus, minus, wheel, or pinch. R resets the camera."></canvas><div class="scope-status" role="status">Preparing rover…</div>' +
    '<div class="scope-tools"><button data-tool="minus" aria-label="Zoom out">−</button><button data-tool="reset">Reset</button><button data-tool="plus" aria-label="Zoom in">+</button></div></section>' +
    '<aside><h3>Fitted parts</h3><div class="scope-kit scroll">' +
    equipment(host, kit, true) +
    '</div></aside>' +
    '<footer><span>Drag to orbit</span><span>Pinch or scroll to zoom</span></footer>'
  const canvas = dialog.querySelector('canvas')
  const status = dialog.querySelector('.scope-status')
  let stage,
    closed = false
  const pointers = new Map()
  const valid = () => !closed && state.root.isConnected && dialog.isConnected && dialog.open
  const observer = new MutationObserver(() => {
    if (!valid()) close()
  })
  function close() {
    if (closed) return
    closed = true
    observer.disconnect()
    state.closeView = null
    pointers.clear()
    stage?.stop()
    dialog.close()
    dialog.remove()
    if (trigger?.isConnected) trigger.focus({ preventScroll: true })
  }
  state.closeView = close
  const cleared = () =>
    dialog
      .querySelectorAll('[data-part][aria-pressed=true]')
      .forEach(n => n.setAttribute('aria-pressed', 'false'))
  function move(dx, dy, scale) {
    cleared()
    stage?.move(dx, dy, scale)
  }
  function reset() {
    cleared()
    stage?.look('all')
  }
  function distance() {
    const [a, b] = pointers.values()
    return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0 || pointers.size >= 2) return
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      /* A cancelled gesture can already have lost its touch. */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.focus({ preventScroll: true })
  }
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const d = distance(),
      x = e.clientX,
      y = e.clientY
    const sensitivity = 4 / Math.max(250, Math.min(canvas.clientWidth, canvas.clientHeight))
    pointers.set(e.pointerId, { x, y })
    if (d) move(0, 0, distance() / d)
    else move((x - prev.x) * sensitivity, (y - prev.y) * sensitivity)
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      e => pointers.delete(e.pointerId)
  canvas.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      move(
        0,
        0,
        Math.exp(Math.max(-0.35, Math.min(0.35, -e.deltaY * (e.deltaMode ? 0.05 : 0.002)))),
      )
    },
    { passive: false },
  )
  canvas.ondblclick = reset
  dialog.onkeydown = e => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const operations = {
      ArrowLeft: [-0.17, 0],
      ArrowRight: [0.17, 0],
      ArrowUp: [0, 0.12],
      ArrowDown: [0, -0.12],
      '+': [0, 0, 1.16],
      '=': [0, 0, 1.16],
      '-': [0, 0, 1 / 1.16],
    }
    if (['Home', '0', 'r', 'R'].includes(e.key)) {
      e.preventDefault()
      reset()
    } else if (Object.hasOwn(operations, e.key)) {
      e.preventDefault()
      move(...operations[e.key])
    }
  }
  dialog.onclick = e => {
    e.stopPropagation()
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.part) {
      cleared()
      b.setAttribute('aria-pressed', 'true')
      stage?.look(b.dataset.part)
    } else if (b.dataset.tool === 'back') close()
    else if (b.dataset.tool === 'reset') reset()
    else move(0, 0, b.dataset.tool === 'plus' ? 1.2 : 1 / 1.2)
  }
  dialog.oncancel = e => {
    e.preventDefault()
    close()
  }
  dialog.onclose = close
  host.ui.append(dialog)
  dialog.showModal()
  canvas.focus({ preventScroll: true })
  observer.observe(host.ui, { subtree: true, childList: true })
  const failed = () => {
    if (!valid()) return
    status.textContent = '3D view unavailable. Close and try again.'
    dialog.dataset.failed = ''
  }
  const start = async () => {
    const art = await driverPaint(host, pack, state).catch(() => null)
    if (!valid()) return
    stage = inspectionStage(host, pack, canvas, kit, art, failed)
  }
  requestAnimationFrame(() => {
    if (valid()) start().catch(failed)
  })
}
