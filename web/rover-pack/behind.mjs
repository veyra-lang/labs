// Looking back while a key is held: B, Q, the right stick of a controller, or a
// long press on the camera button. Letting go returns to the driving view.
const BEHIND = 5
const LONG_PRESS = 180

export function lookBack() {
  let last = 0
  return {
    behind: false,
    /** The view to draw instead of the chosen one. */
    view(view) {
      return this.behind && view < 3 ? BEHIND : view
    },
    /** Whether the view turned since the last call, so the filters need no restart. */
    turned(view) {
      const turned = view !== last && (view === BEHIND || last === BEHIND)
      last = view
      return turned
    },
    /** A finger on the camera button: short changes the camera, long looks back. */
    press(event, held, active) {
      const button = event.target.closest('.hud [data-act="camera"]')
      if (!button || !active()) return null
      const id = event.pointerId
      const timer = setTimeout(() => held.set(id, 'look'), LONG_PRESS)
      const swallow = click => {
        click.stopImmediatePropagation()
        click.preventDefault()
      }
      const end = up => {
        if (up.pointerId !== id) return
        clearTimeout(timer)
        removeEventListener('pointerup', end, true)
        removeEventListener('pointercancel', end, true)
        if (!held.has(id)) return
        // The click that follows a long press must not change the camera.
        addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => removeEventListener('click', swallow, true), 60)
      }
      addEventListener('pointerup', end, true)
      addEventListener('pointercancel', end, true)
      return null
    },
  }
}
