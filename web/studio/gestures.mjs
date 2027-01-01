import { bases, localVector } from '../../packages/engine/transforms.mjs'
import { family } from './document.mjs'
const $ = id => document.getElementById(id)
export function gestures(api) {
  const { doc, view, select, commit } = api
  const root = $('canvas')
  let tool = 'select',
    drag = null
  const pointers = new Map()
  let pinch = null
  function mode(name) {
    tool = name
    for (const button of document.querySelectorAll('[data-tool]'))
      button.setAttribute('aria-pressed', String(button.dataset.tool === name))
    root.className = name
    root.style.cursor = ''
  }
  for (const button of document.querySelectorAll('[data-tool]'))
    button.onclick = () => mode(button.dataset.tool)
  function local(event) {
    const rect = root.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const span = () => {
    const [a, b] = pointers.values()
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  function preview(d, delta) {
    const vm = d.vm
    for (const n of d.nodes) {
      for (const key of ['x', 'y', 'z']) {
        const next = n[key] + delta[key]
        vm.arrays['item.' + key][n.i] = next
        if (n.player) vm.exports['player' + key.toUpperCase()].value = next
      }
    }
    const change = localVector(d.parent, delta)
    for (const key of ['x', 'y', 'z']) {
      const el = $('prop-' + key)
      if (el && doc.id === d.id) el.value = String(+(d.values[key] + change[key]).toFixed(3))
    }
    api.dirty()
  }
  const zero = { x: 0, y: 0, z: 0 }
  function finish(ok) {
    const d = drag
    drag = null
    root.classList.remove('drag')
    root.style.cursor = ''
    if (!d || d.type !== 'select' || !d.delta || d.vm !== doc.game.vm) return
    preview(d, zero)
    if (ok && d.id === doc.id) {
      const change = localVector(d.parent, d.delta)
      commit(n => {
        for (const key of ['x', 'y', 'z']) {
          if (change[key] !== 0) n[key] = +(d.values[key] + change[key]).toFixed(d.parent ? 8 : 3)
        }
      })
    }
  }
  root.addEventListener('contextmenu', e => e.preventDefault())
  root.addEventListener(
    'wheel',
    e => {
      if (api.playing) return
      e.preventDefault()
      view.zoom *= Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0017)
      api.dirty()
    },
    { passive: false },
  )
  root.addEventListener('pointerdown', e => {
    if (api.playing) return
    root.setPointerCapture(e.pointerId)
    const p = local(e)
    pointers.set(e.pointerId, p)
    if (pointers.size === 2) {
      finish(false)
      pinch = { zoom: view.zoom, span: span() }
      return
    }
    if (pointers.size > 1 || pinch) return
    const type = e.button === 1 ? 'pan' : e.button === 2 && view.path === 'WebGL 2' ? 'orbit' : tool
    const index = view.pick(p.x, p.y)
    if (type === 'select' && index === -1) {
      if (view.path !== 'WebGL 2') return
      drag = { type: 'orbit', p, owner: e.pointerId }
    } else if (type === 'select') {
      const objs = doc.objects
      if (!objs[index]) return
      select(objs[index].id)
      const id = doc.id
      const origin = doc.world()
      const ids = family(objs, id)
      const vm = doc.game.vm
      const nodes = objs.flatMap((obj, i) =>
        ids.has(obj.id)
          ? [
              {
                i,
                player: obj.kind === 'player',
                x: vm.arrays['item.x'][i],
                y: vm.arrays['item.y'][i],
                z: vm.arrays['item.z'][i],
              },
            ]
          : [],
      )
      drag = {
        id,
        type,
        p,
        origin,
        vm,
        values: { ...doc.selection },
        parent: bases(objs, doc.level.mode === '2d').get(doc.selection.parent),
        owner: e.pointerId,
        nodes,
        from: view.point(p.x, p.y, origin.y),
        vertical: e.shiftKey,
      }
    } else drag = { type, p, owner: e.pointerId }
    root.classList.add('drag')
  })
  root.addEventListener('pointermove', e => {
    if (api.playing) return
    const p = local(e)
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p)
    if (pinch && pointers.size === 2) {
      view.zoom = (pinch.zoom * span()) / pinch.span
      api.dirty()
      return
    }
    const d = drag
    if (!d) {
      if (e.pointerType === 'mouse' && tool === 'select')
        root.style.cursor =
          view.pick(p.x, p.y) >= 0 ? 'move' : view.path === 'WebGL 2' ? 'grab' : 'default'
      return
    }
    if (d.owner !== e.pointerId) return
    const dx = p.x - d.p.x,
      dy = p.y - d.p.y
    if (d.type === 'orbit') {
      view.orbit(-dx * 0.006, dy * 0.006)
      d.p = p
    } else if (d.type === 'pan') {
      const a = view.point(d.p.x, d.p.y),
        b = view.point(p.x, p.y)
      if (!a || !b) return
      const center = view.view.center
      view.recenter({ x: center.x + a.x - b.x, y: center.y + a.y - b.y, z: center.z + a.z - b.z })
      d.p = p
    } else if (d.vm === doc.game.vm) {
      if (Math.hypot(dx, dy) < 4 && !d.delta) return
      const end = view.point(p.x, p.y, d.origin.y)
      if (!end || !d.from) return
      const snap = $('snap').checked ? 0.25 : 0.01
      const base = d.parent ? d.origin : d.values
      const rounded = (key, amount) => Math.round((base[key] + amount) / snap) * snap - base[key]
      const delta = (d.delta = { x: rounded('x', end.x - d.from.x), y: 0, z: 0 })
      if (doc.level.mode === '2d') delta.y = rounded('y', end.y - d.from.y)
      else if (d.vertical || e.shiftKey) {
        const scale = view.project(0, 0, 0).y - view.project(0, 1, 0).y
        delta.x = 0
        delta.y = rounded('y', -dy / Math.max(1, scale))
      } else delta.z = rounded('z', end.z - d.from.z)
      preview(d, delta)
    }
    api.dirty()
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
    root.addEventListener(end, e => {
      pointers.delete(e.pointerId)
      if (!pointers.size) pinch = null
      if (drag?.owner === e.pointerId) finish(end === 'pointerup')
    })
  mode(tool)
  return { mode, cancel: () => finish(false) }
}
