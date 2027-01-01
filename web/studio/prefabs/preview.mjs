import { bases, envelope } from '../../../packages/engine/transforms.mjs'
import { Stage } from '../../../packages/engine/runtime.mjs'
import { StageView } from '../../../packages/engine/view.mjs'
import { element as el } from '../panels.mjs'

function extent(game, roots) {
  const ids = new Set(roots)
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity]
  const objects = game.objects,
    frames = bases(objects, game.level.mode === '2d')
  for (const [i, n] of objects.entries()) {
    if (ids.has(n.parent)) ids.add(n.id)
    if (!ids.has(n.id)) continue
    const scale = n.scale ?? 1
    const { center, radii } = envelope(n, frames.get(n.id))
    for (const [k, axis] of ['x', 'y', 'z'].entries()) {
      const centre = game.vm.arrays['item.' + axis][i] + center[k] * scale
      low[k] = Math.min(low[k], centre - radii[k] * scale)
      high[k] = Math.max(high[k], centre + radii[k] * scale)
    }
  }
  const centre = low.map((v, k) => (high[k] + v) / 2)
  const span = low.map((v, k) => high[k] - v)
  return { centre: { x: centre[0], y: centre[1], z: centre[2] }, span }
}

// A proposal has its own stage and uses the same camera for both views.
// Showing a component never advances or rewrites the editor's timeline.
export function compareFrames({ api, host, report, controls, button }) {
  const { doc, tr } = api
  const scene = host.appendChild(el('div', null, 'pf-scene'))
  scene.id = 'pfScene'
  const proposed = new Stage(report.level)
  const view = new StageView(scene, {
    label: 'Component preview',
    quality: 1.6,
    onLost: () => draw(),
  })
  let after = true,
    focus = null
  const before = button('pfBefore', 'Before', () => switchTo(false))
  const next = button('pfAfter', 'After', () => switchTo(true))
  const group = el('div', null, 'pf-toggle')
  group.append(before, next)
  controls.append(group)
  if (report.copies.length > 1) {
    const select = el('select')
    select.id = 'pfFocus'
    select.setAttribute('aria-label', 'Show copy')
    select.add(new Option('All copies', ''))
    for (const copy of report.copies)
      select.add(new Option(copy.name + ' · ' + copy.root, copy.root))
    select.onchange = () => {
      focus = select.value || null
      draw()
    }
    controls.append(select)
  }
  function draw() {
    if (!scene.isConnected || !scene.clientHeight) return
    const roots = focus
      ? [focus]
      : report.copies.length
        ? report.copies.map(c => c.root)
        : [report.selection]
    const { centre, span } = extent(proposed, roots)
    const depth = report.level.mode === '3d' ? span[2] : 0
    const ratio = scene.clientWidth / scene.clientHeight
    const visible = Math.max(3, span[0] + depth * 0.34, (span[1] + depth * 0.67) * ratio)
    view.home(false)
    view.recenter(centre)
    view.zoom = Math.max(report.level.camera, 7.5 * ratio) / (visible * 1.35)
    view.render({ time: 0, editing: false, follow: false })
    view.canvas.style.touchAction = 'pan-y'
  }
  function switchTo(value) {
    after = value
    before.setAttribute('aria-pressed', String(!after))
    next.setAttribute('aria-pressed', String(after))
    view.setup(after ? proposed : doc.game)
    draw()
  }
  const observer = new ResizeObserver(draw)
  function dispose() {
    observer.disconnect()
    view.dispose()
    proposed.dispose()
  }
  try {
    switchTo(true)
    observer.observe(scene)
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
