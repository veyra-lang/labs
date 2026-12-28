import { portrait } from './device.mjs'
import { $, selected, put } from './widgets.mjs'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
export function gestures(api) {
  const { painter, doc, edit, select, dirty, tr } = api
  const canvas = $('canvas')
  let dragging = null,
    hand = false,
    grid = false
  const camera = { x: 0, y: 0, zoom: 1 }
  function fit() {
    camera.zoom = 1
    $('snap').checked = !!doc.project.grid
    const initial = doc.project.grid?.size ?? 32
    if (!Array.from($('interval').options).some(o => +o.value === initial))
      $('interval').add(new Option(String(initial), String(initial)))
    $('interval').value = String(initial)
    camera.x = doc.project.width / 2
    camera.y = doc.project.height / 2
    dirty()
  }
  function pan(flag) {
    hand = flag
    selected($('pan'), hand)
    selected($('select'), !hand)
    cursor()
  }
  function target(e) {
    const picked =
      (api.list === 'objects' ? painter.pick(e.clientX, e.clientY, { objectsOnly: true }) : null) ??
      painter.pick(e.clientX, e.clientY)
    if (!picked) return null
    const list = picked.object ? 'objects' : 'graphics'
    const id = picked.object ?? picked.id
    const item = doc.project[list].find(v => v.id === id)
    const free =
      typeof item?.x === 'number' &&
      typeof item.y === 'number' &&
      (item.kind !== 'line' || (typeof item.x2 === 'number' && typeof item.y2 === 'number'))
    return { picked, list, id, item, free }
  }
  function cursor(e) {
    if (api.playing) {
      canvas.style.cursor = 'default'
      return
    }
    const at = e && target(e)
    canvas.style.cursor = hand ? 'grab' : at?.free ? 'grab' : at ? 'pointer' : 'default'
  }
  function zoom(factor, anchor) {
    if (api.playing) return
    const initial = camera.zoom
    camera.zoom = clamp(camera.zoom * factor, 0.6, 8)
    if (anchor) {
      camera.x += (anchor.x - camera.x) * (1 - initial / camera.zoom)
      camera.y += (anchor.y - camera.y) * (1 - initial / camera.zoom)
    }
    dirty()
  }
  function cancel() {
    dragging = null
    $('pointerText').hidden = true
    cursor()
    dirty()
  }
  canvas.addEventListener('pointerdown', e => {
    if (api.playing || dragging || (e.button !== 0 && e.button !== 1)) return
    const grab = hand || e.button === 1
    const at = grab ? null : target(e)
    if (!at && !grab) return
    e.preventDefault()
    if (at) select(at.list, at.id, true)
    if (!grab && !at.free) {
      api.notify(
        tr(
          'Position comes from Veyra. See the layer bindings.|Координаты задаёт Veyra. Открой привязки слоя.',
        ),
      )
      return
    }
    canvas.setPointerCapture(e.pointerId)
    canvas.focus({ preventScroll: true })
    dragging = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      dy: 0,
      at,
      scale: painter.box.scale,
      camX: camera.x,
      camY: camera.y,
    }
    canvas.style.cursor = 'grabbing'
  })
  function snapped(n, axis) {
    if (!$('snap').checked) return Math.round(n * 10) / 10
    const size = Number($('interval').value)
    const offset = doc.project.grid?.size === size ? doc.project.grid[axis] : 0
    return Math.round((n - offset) / size) * size + offset
  }
  canvas.addEventListener('pointermove', e => {
    if (api.playing) return
    const drag = dragging
    if (!drag) {
      cursor(e)
      return
    }
    if (e.pointerId !== drag.id) return
    const dx = (e.clientX - drag.x) / drag.scale,
      dy = (e.clientY - drag.y) / drag.scale
    if (!drag.at) {
      camera.x = clamp(drag.camX - dx, 0, doc.project.width)
      camera.y = clamp(drag.camY - dy, 0, doc.project.height)
    } else {
      const { x, y } = drag.at.item
      drag.dx = clamp(snapped(x + dx, 'x'), 0, doc.project.width) - x
      drag.dy = clamp(snapped(y + dy, 'y'), 0, doc.project.height) - y
      $('pointerText').hidden = false
      put('pointerText', 'X ' + (x + drag.dx).toFixed(1) + '   Y ' + (y + drag.dy).toFixed(1))
    }
    dirty()
  })
  function commit(e) {
    if (e.pointerId !== dragging?.id) return
    const { at, dx, dy } = dragging
    cancel()
    if (at && (dx || dy))
      edit(p => {
        const obj = p[at.list].find(o => o.id === at.id)
        obj.x += dx
        obj.y += dy
        if (obj.kind === 'line') {
          obj.x2 += dx
          obj.y2 += dy
        }
      })
  }
  canvas.addEventListener('pointerup', commit)
  for (const event of ['pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, e => {
      if (e.pointerId === dragging?.id) cancel()
    })
  canvas.addEventListener(
    'wheel',
    e => {
      if (api.playing || e.ctrlKey) return
      e.preventDefault()
      zoom(Math.exp(-clamp(e.deltaY, -150, 150) * 0.002), painter.point(e.clientX, e.clientY))
    },
    { passive: false },
  )
  function draw(frame) {
    if (api.playing) {
      painter.draw(frame, { language: api.lang, rotate: portrait(doc.project, canvas) })
      return
    }
    if (dragging?.at) {
      const { at, dx, dy } = dragging
      for (const item of frame.graphics) {
        if ((at.list === 'objects' ? item.object : item.id) === at.id) {
          item.x += dx
          item.y += dy
          if (item.kind === 'line') {
            item.x2 += dx
            item.y2 += dy
          }
        }
      }
    }
    painter.draw(frame, {
      language: api.lang,
      selected: api.pane === 'inspect' ? api.current : null,
      grid: grid
        ? doc.project.grid?.size === Number($('interval').value)
          ? true
          : Number($('interval').value)
        : false,
      camera,
    })
  }
  $('grid').onclick = () => {
    grid = !grid
    selected($('grid'), grid)
    dirty()
  }
  $('select').onclick = () => pan(false)
  $('pan').onclick = () => pan(true)
  $('home').onclick = fit
  $('out').onclick = () => zoom(0.8)
  $('in').onclick = () => zoom(1.25)
  $('interval').onchange = () => {
    grid = true
    selected($('grid'), grid)
    dirty()
  }
  pan(false)
  fit()
  return { draw, fit, cancel, cursor }
}
