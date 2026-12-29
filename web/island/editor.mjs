import * as R from '../../packages/engine/render/index.mjs'
import { brushes, dimensions } from '../../packages/engine/island/index.mjs'
const clamp = (n, a, b) => Math.max(a, Math.min(n, b)),
  step = dimensions.spacing
const point = new R.Vec3(),
  plane = new R.Plane(new R.Vec3(0, 1, 0), 0)
const number = n => Number(n.toFixed(2))
function cursor(view) {
  const g = new R.Group()
  view.scene.add(g)
  const paper = new R.Flat({
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    depthTest: false,
    side: 'both',
  })
  const paint = new R.Mesh(R.plane(1, 1), paper)
  paint.rotation.x = -Math.PI * 0.5
  paint.renderOrder = 90
  g.add(paint)
  const edge = new R.LineSegments(
    R.edges(R.box()),
    new R.LinePaint({
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      depthTest: false,
    }),
  )
  edge.renderOrder = 91
  g.add(edge)
  const halo = new R.Mesh(R.ring(0.87, 1, 36), paper.clone())
  halo.rotation.x = -Math.PI * 0.5
  halo.renderOrder = 92
  halo.material.opacity = 0.92
  g.add(halo)
  function show(x, y, z, w, d, height, ok, circle = false) {
    const tone = ok ? 0xffef99 : 0xff6045
    g.visible = true
    g.position.set(x, y + 0.045, z)
    paint.visible = edge.visible = !circle
    halo.visible = circle
    edge.scale.set(w, height, d)
    edge.position.y = height * 0.5
    paint.scale.set(w, d, 1)
    halo.scale.setScalar(w * 0.51)
    for (const node of g.children) node.material.color.setHex(tone)
  }
  return {
    show,
    hide() {
      g.visible = false
    },
    dispose() {
      for (const node of g.children) {
        node.geometry.dispose()
        node.material.dispose()
      }
      g.removeFromParent()
    },
  }
}
function home(a, i) {
  const h = a.house
  return {
    i,
    u: h.u[i],
    v: h.v[i],
    w: h.w[i],
    d: h.d[i],
    wall: h.wall[i],
    roof: h.roof[i],
    angle: h.angle[i],
    style: h.style[i],
    y: h.floorY[i],
  }
}
export function builder(c, changed, refresh, tip) {
  const { view, vm } = c,
    { api: e, s, a } = vm
  const mark = cursor(view),
    pointers = new Map(),
    keys = new Set()
  const cam = view.cameraState,
    walker = view.playerView
  let task = null,
    gesture = null,
    stage = null,
    brushPoint = null,
    stick = null,
    ax = 0,
    az = 0,
    jump = false
  const idle = () => !c.dialog && c.mode !== 'cover'
  function meter() {
    return Math.max(
      0.001,
      (cam.distance * 2 * Math.tan((21 * Math.PI) / 180)) / (innerHeight * view.camera.zoom),
    )
  }
  function locate(x, y, height) {
    if (height == null) return view.locate(x, y, false)
    plane.constant = -height
    const source = view.ray(x, y).intersectPlane(plane, point)
    if (!source) return null
    const k = e.address(source.x, source.z)
    return k < 0
      ? null
      : { x: source.x, z: source.z, u: k % 48, v: Math.floor(k / 48), y: height, k }
  }
  function choose(i) {
    e.selectHouse(i)
    if (i >= 0) c.style = a.house.style[i]
    mark.hide()
    refresh()
  }
  function paintAt(target) {
    if (!target || !task) return
    if (task.last?.k === target.k) return
    const tree = c.tool === 'tree',
      kind = tree ? [4, 5, 6, 8][c.tree] : brushes[c.tool]
    const old = task.last ?? target
    e.paintLine(old.u, old.v, target.u, target.v, kind, tree ? 0 : c.radius)
    task.last = target
    brushPoint = target
    stage = 'paint'
  }
  function setBox(r) {
    return !!e.resizeHouse(r.i, r.u, r.v, r.w, r.d, r.wall, r.roof, r.style, r.angle)
  }
  function dragShape(x, y) {
    const base = task.original
    let row = base ? { ...base } : null
    const vertical = task.type === 'wall' || task.type === 'roof'
    const target = vertical ? null : locate(x, y, base?.y ?? task.plane)
    if (!vertical && !target) return
    if (task.type === 'house') {
      let u = task.start.u,
        v = task.start.v
      let w = clamp(Math.abs(target.u - u) + 1, 2, 10),
        d = clamp(Math.abs(target.v - v) + 1, 2, 10)
      if (!task.moved) {
        w = 3
        d = 3
        u -= 1
        v -= 1
      } else {
        if (target.u < u) u -= w - 1
        if (target.v < v) v -= d - 1
      }
      row = { u, v, w, d }
    } else if (task.type === 'corner') {
      row.w = clamp(target.u - base.u + 1, 2, 10)
      row.d = clamp(target.v - base.v + 1, 2, 10)
    } else if (task.type === 'move') {
      row.u += target.u - task.start.u
      row.v += target.v - task.start.v
    } else if (vertical) {
      const meters = ((task.y - y) * meter()) / Math.max(0.29, Math.cos(cam.tilt))
      if (task.type === 'wall') row.wall = clamp(Math.round(base.wall + meters / 0.2), 6, 24)
      else row.roof = clamp(Math.round(base.roof + meters / 0.12), 2, 18)
    }
    const identity = task.type === 'bridge' ? target.k : JSON.stringify(row)
    if (identity === task.signature) return
    task.signature = identity
    e.cancelEdit()
    e.beginEdit()
    let ok = false
    if (task.type === 'bridge') {
      const from = task.start
      ok = e.addBridge(from.u, from.v, target.u, target.v) >= 0
      task.tail = target
    } else if (!base) {
      const i = e.addHouse(row.u, row.v, row.w, row.d, c.style)
      ok = i >= 0
      if (ok && c.style === 1) e.resizeHouse(i, row.u, row.v, row.w, row.d, 12, 5, 1, 0)
    } else ok = setBox(row)
    task.valid = ok
    task.row = row
    if (ok) {
      e.preview()
      stage = null
    } else if (base) e.selectHouse(base.i)
    refresh(false)
  }
  function stop(commit = true) {
    pointers.clear()
    gesture = null
    mark.hide()
    if (!task) return
    if (task.type === 'pick') choose(task.i)
    else if (s.drawing) {
      const valid = task.valid !== false
      if (!commit || !valid) {
        e.cancelEdit()
        if (commit && !valid)
          tip(
            task.type === 'bridge'
              ? 'Start and end on dry land.'
              : 'Leave room around buildings and water.',
          )
      } else if (e.commit()) changed()
      refresh()
    }
    task = stage = brushPoint = null
  }
  function geometryPinch() {
    const [a, b] = [...pointers.values()]
    return {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      distance: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    }
  }
  function begin(ev, handle) {
    if (!idle()) return
    const x = ev.clientX,
      y = ev.clientY
    ev.preventDefault()
    const target = handle ?? ev.currentTarget
    target.setPointerCapture?.(ev.pointerId)
    pointers.set(ev.pointerId, { x, y })
    if (pointers.size >= 2) {
      if (s.drawing) e.cancelEdit()
      task = null
      mark.hide()
      gesture = geometryPinch()
      refresh()
      return
    }
    const base = { x, y, px: x, py: y, id: ev.pointerId, moved: false }
    if (c.mode === 'walk') {
      task = { ...base, type: 'look' }
      return
    }
    if (handle && s.selected >= 0) {
      const original = home(a, s.selected),
        start = locate(x, y, original.y)
      if (!start) return
      task = { ...base, type: handle.dataset.handle, original, start }
      return
    }
    if (ev.button === 1 || ev.shiftKey) {
      task = { ...base, type: 'pan' }
      return
    }
    if (ev.button === 2 || c.mode === 'photo' || ev.altKey) {
      task = { ...base, type: 'orbit' }
      return
    }
    const select = c.tool === 'house' || c.tool === 'select' || c.tool === 'erase'
    const hit = view.locate(x, y, select)
    if (!hit) {
      task = { ...base, type: 'orbit' }
      return
    }
    if (hit.house >= 0 && select) {
      if (c.tool === 'erase') {
        task = { ...base, type: 'paint', last: hit }
        e.beginEdit()
        e.removeHouse(hit.house)
        e.preview()
      } else {
        const original = home(a, hit.house)
        task = {
          ...base,
          type: 'pick',
          i: hit.house,
          original,
          start: locate(x, y, original.y) ?? hit,
        }
      }
      return
    }
    if (c.tool === 'select') {
      choose(-1)
      task = { ...base, type: 'orbit' }
      return
    }
    choose(-1)
    if (c.tool === 'house' || c.tool === 'bridge') {
      task = { ...base, type: c.tool, start: hit, plane: hit.y }
      if (c.tool === 'house') dragShape(x, y)
      else {
        task.valid = false
        e.beginEdit()
      }
      return
    }
    task = { ...base, type: 'paint' }
    e.beginEdit()
    paintAt(hit)
  }
  function pan(dx, dy) {
    const speed = meter(),
      drag = dy / Math.max(0.19, Math.sin(cam.tilt))
    cam.x = clamp(cam.x - speed * (dx * Math.cos(cam.yaw) + drag * Math.sin(cam.yaw)), -16, 16)
    cam.z = clamp(cam.z - speed * (-dx * Math.sin(cam.yaw) + drag * Math.cos(cam.yaw)), -14, 14)
  }
  function zoom(multiplier) {
    if (c.mode === 'walk') walker.distance = clamp(walker.distance * multiplier, 1.3, 7.8)
    else cam.distance = clamp(cam.distance * multiplier, c.mode === 'photo' ? 2.5 : 5.1, 66)
  }
  function drag(ev) {
    if (!idle()) return
    const x = ev.clientX,
      y = ev.clientY
    if (!pointers.has(ev.pointerId)) {
      if (
        c.mode === 'edit' &&
        !task &&
        !ev.buttons &&
        ev.pointerType === 'mouse' &&
        c.tool !== 'select'
      )
        brushPoint = view.locate(x, y)
      return
    }
    pointers.set(ev.pointerId, { x, y })
    if (gesture && pointers.size >= 2) {
      const now = geometryPinch()
      zoom(gesture.distance / now.distance)
      if (c.mode !== 'walk') {
        pan(now.x - gesture.x, now.y - gesture.y)
        const t = now.angle - gesture.angle
        if (Math.abs(t) < 0.28) cam.yaw -= t
      }
      gesture = now
      return
    }
    if (!task || task.id !== ev.pointerId) return
    const dx = x - task.px,
      dy = y - task.py
    task.px = x
    task.py = y
    if (Math.hypot(x - task.x, y - task.y) > 4) task.moved = true
    if (task.type === 'look') {
      walker.yaw -= dx * 0.006
      walker.pitch = clamp(walker.pitch + dy * 0.005, -0.19, 1.1)
    } else if (task.type === 'orbit') {
      cam.yaw -= dx * 0.0054
      cam.tilt = clamp(cam.tilt + dy * 0.004, c.mode === 'photo' ? 0.075 : 0.21, 1.5)
    } else if (task.type === 'pan') pan(dx, dy)
    else if (task.type === 'paint') paintAt(locate(x, y))
    else if (task.moved) {
      if (task.type === 'pick') {
        task.type = 'move'
        e.selectHouse(task.i)
        refresh(false)
      }
      stage = { x, y }
    }
  }
  function update() {
    if (stage === 'paint') {
      e.preview()
      stage = null
    } else if (stage && task) {
      const { x, y } = stage
      stage = null
      dragShape(x, y)
    }
  }
  function finish(ev, cancel) {
    if (!pointers.has(ev.pointerId)) return
    pointers.delete(ev.pointerId)
    if (gesture) {
      if (!pointers.size) gesture = null
      return
    }
    if (!task || task.id !== ev.pointerId) return
    if (!cancel) update()
    stop(!cancel)
  }
  function decorate() {
    if (c.mode !== 'edit' || c.dialog) {
      mark.hide()
      return
    }
    const i = s.selected
    if (task?.type === 'bridge') {
      const p = task.tail ?? task.start
      mark.show(e.center(p.u), p.y, e.middle(p.v), 1.01, 1.01, 0.04, task.valid, true)
    } else if (task?.row && !task.valid) {
      const r = task.row
      mark.show(
        (r.u + r.w * 0.5 - 24) * step,
        r.y ?? task.plane ?? 1,
        (r.v + r.d * 0.5 - 20) * step,
        step * r.w,
        step * r.d,
        0.08,
        false,
      )
    } else if (i >= 0) {
      const r = home(a, i),
        x = e.houseX(i),
        z = e.houseZ(i),
        w = r.w * step,
        d = r.d * step,
        h = e.walls(i),
        peak = e.ridge(i)
      mark.show(x, r.y, z, w, d, 0.065, true)
      const location = {
        wall: view.project(x + w * 0.5 + 0.15, r.y + h, z + d * 0.33),
        roof: view.project(x, r.y + h + peak + 0.54, z),
        move: view.project(x, r.y + 0.32, z + d * 0.5),
        corner: view.project(x + w * 0.5, r.y + 0.22, z + d * 0.5),
      }
      for (const pin of document.querySelectorAll('[data-handle]')) {
        const q = location[pin.dataset.handle]
        let left = q.x,
          top = q.y
        if (pin.dataset.handle === 'move') left = Math.min(left, location.corner.x - 43)
        if (pin.dataset.handle === 'wall') top = Math.min(top, location.corner.y - 41)
        pin.style.left = left + 'px'
        pin.style.top = top + 'px'
        pin.hidden = !q.visible || task?.type === 'house'
      }
      const measure = document.getElementById('measure')
      if (measure) {
        measure.hidden = !task?.moved
        measure.style.left = clamp(location.roof.x, 80, innerWidth - 80) + 'px'
        measure.style.top = Math.max(69, location.roof.y - 53) + 'px'
        measure.textContent = number(w) + ' × ' + number(d) + ' × ' + number(h + peak) + ' m'
      }
    } else if (brushPoint) {
      const p = brushPoint,
        w = c.tool === 'tree' || c.tool === 'bridge' ? step : (c.radius * 2 + 1) * step
      if (c.tool === 'house')
        mark.show(
          e.center(p.u),
          p.y,
          e.middle(p.v),
          3 * step,
          3 * step,
          0.06,
          e.lot(p.u - 1, p.v - 1, 3, 3, -1),
        )
      else mark.show(e.center(p.u), p.y, e.middle(p.v), w, w, 0.02, true, true)
    } else mark.hide()
  }
  function steer(dt) {
    const key = n => Number(keys.has(n))
    if (c.mode === 'walk') {
      const right = key('KeyD') - key('KeyA') + ax
      const forward = key('KeyW') - key('KeyS') + az
      walker.yaw += (key('ArrowLeft') - key('ArrowRight')) * dt * 1.83
      walker.pitch = clamp(walker.pitch + (key('ArrowDown') - key('ArrowUp')) * dt, -0.19, 1.1)
      const dx = right * Math.cos(walker.yaw) - forward * Math.sin(walker.yaw)
      const dz = -right * Math.sin(walker.yaw) - forward * Math.cos(walker.yaw)
      e.stepWalk(dx, dz, jump, !!(keys.has('ShiftLeft') || keys.has('ShiftRight')))
      jump = false
    } else if (c.mode === 'edit' || c.mode === 'photo') {
      cam.yaw += (key('KeyQ') - key('KeyE')) * dt
      const x = key('KeyA') - key('KeyD') + key('ArrowLeft') - key('ArrowRight')
      const z = key('KeyW') - key('KeyS') + key('ArrowUp') - key('ArrowDown')
      if (x || z) pan(x * dt * 250, z * dt * 250)
    }
  }
  const canvas = document.getElementById('cala')
  canvas.addEventListener('pointerdown', ev => begin(ev))
  canvas.addEventListener('pointerleave', () => {
    if (!task) brushPoint = null
  })
  canvas.addEventListener('contextmenu', ev => ev.preventDefault())
  canvas.addEventListener(
    'wheel',
    ev => {
      if (idle()) {
        ev.preventDefault()
        zoom(Math.exp(clamp(ev.deltaY, -150, 150) * 0.0019))
      }
    },
    { passive: false },
  )
  const moveStick = ev => {
    const d = Math.max(stick.r, Math.hypot(ev.clientX - stick.x, ev.clientY - stick.y))
    ax = (ev.clientX - stick.x) / d
    az = (stick.y - ev.clientY) / d
    stick.el.firstElementChild.style.transform = 'translate(' + ax * 76 + '%,' + -az * 76 + '%)'
  }
  document.addEventListener('pointerdown', ev => {
    const handle = ev.target.closest('[data-handle]')
    if (handle) begin(ev, handle)
    const pad = ev.target.closest('#stick')
    if (pad) {
      ev.preventDefault()
      const rect = pad.getBoundingClientRect()
      stick = {
        id: ev.pointerId,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        r: rect.width * 0.36,
        el: pad,
      }
      pad.setPointerCapture(ev.pointerId)
      moveStick(ev)
    }
  })
  document.addEventListener('pointermove', ev => {
    if (stick?.id === ev.pointerId) moveStick(ev)
    else if (ev.target === canvas || pointers.has(ev.pointerId)) drag(ev)
  })
  function lift(ev) {
    if (stick?.id === ev.pointerId) {
      stick.el.firstElementChild.style.transform = 'none'
      stick = null
      ax = az = 0
    }
    finish(ev, ev.type === 'pointercancel')
  }
  document.addEventListener('pointerup', lift)
  document.addEventListener('pointercancel', lift)
  function reset() {
    keys.clear()
    ax = az = 0
    stick = null
    jump = false
    stop(false)
    brushPoint = null
  }
  window.addEventListener('blur', reset)
  return {
    keys,
    choose,
    reset,
    update,
    decorate,
    steer,
    zoom,
    dispose: mark.dispose,
    jump: () => {
      jump = true
    },
    get active() {
      return !!task
    },
    change(property, value) {
      const i = s.selected
      if (i < 0) return
      const r = home(a, i)
      r[property] = value
      if (vm.edit(() => setBox(r))) {
        changed()
        refresh()
      }
    },
  }
}
