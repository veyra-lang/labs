import * as R from '../render/index.mjs'
import { createCharacter, characterHz } from './index.mjs'
import { geometryLibrary } from './parts.mjs'
import { courier } from './courier.mjs'
import { courseView } from './scenery.mjs'
import { outdoors } from './sky.mjs'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const target = new R.Vec3(),
  position = new R.Vec3(),
  ray = new R.Raycaster(),
  ndc = new R.Vec2(),
  plane = new R.Plane(new R.Vec3(0, 1, 0), 0)
function shadow(root) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 48
  const c = canvas.getContext('2d'),
    g = c.createRadialGradient(24, 24, 0, 24, 24, 23)
  g.addColorStop(0, 'rgba(49,33,50,.48)')
  g.addColorStop(1, 'rgba(36,24,34,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 48, 48)
  const map = new R.Bitmap(canvas)
  const disk = new R.Mesh(
    R.plane(1, 1),
    new R.Flat({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  disk.rotation.x = -Math.PI * 0.5
  root.add(disk)
  return disk
}
function overlay(scene) {
  const group = new R.Group()
  scene.add(group)
  const stroke = (color, opacity = 1) => {
    const geometry = new R.Geometry()
    const p = new Float32Array(1500)
    geometry.setAttribute('position', new R.Attribute(p, 3))
    const material = new R.LinePaint({ color, transparent: true, depthTest: false, opacity })
    const line = new R.Lines(geometry, material)
    line.frustumCulled = false
    line.renderOrder = 10
    group.add(line)
    return {
      line,
      dispose() {
        geometry.dispose()
        material.dispose()
      },
      draw(points) {
        line.visible = points.length > 1
        for (let j = 0; j < points.length && j < 500; j++) {
          const v = points[j]
          p[j * 3] = v.x
          p[j * 3 + 1] = v.y
          p[j * 3 + 2] = v.z
        }
        geometry.attributes.position.needsUpdate = true
        geometry.setDrawRange(0, Math.min(500, points.length))
      },
    }
  }
  const pathway = stroke(0xffe969),
    arc = stroke(0xffffff),
    boom = stroke(0xf95f46),
    safe = stroke(0x7affd3)
  const bbox = new R.LineSegments(R.edges(R.box()), new R.LinePaint({ color: 0xffdb51 }))
  bbox.material.depthTest = false
  bbox.renderOrder = 9
  group.add(bbox)
  const dots = new R.Instances(
    R.icosahedron(0.064, 1),
    new R.Flat({ color: 0xffffff, depthTest: false }),
    128,
  )
  dots.renderOrder = 12
  dots.frustumCulled = false
  group.add(dots)
  const body = new R.Mesh(R.roundedBox(0.54, 0.42, 0.38, 1, 0.053), new R.Flat({ color: 0x1b665e }))
  const glass = new R.Mesh(R.cylinder(0.136, 0.161, 0.26, 16), new R.Flat({ color: 0x75ffcf }))
  const eyepiece = new R.Mesh(R.box(0.19, 0.109, 0.13), body.material)
  const cameraMarker = new R.Group()
  glass.rotation.x = Math.PI * 0.5
  glass.position.z = 0.246
  eyepiece.position.set(-0.073, 0.251, 0.013)
  cameraMarker.add(body, glass, eyepiece)
  group.add(cameraMarker)
  const direction = new R.Vec3(),
    vertical = new R.Vec3(0, 1, 0)
  const beam = color => {
    const rod = new R.Mesh(
      R.cylinder(0.025, 0.025, 1, 7),
      new R.Flat({ color, depthTest: false, depthWrite: false, transparent: true }),
    )
    group.add(rod)
    return rod
  }
  const desired = beam(0xff5934),
    actual = beam(0x43f8bf)
  desired.renderOrder = 10
  actual.renderOrder = 11
  function mark(rod, a, b) {
    direction.set(b.x - a.x, b.y - a.y, b.z - a.z)
    rod.position.set((b.x + a.x) * 0.5, (b.y + a.y) * 0.5, (b.z + a.z) * 0.5)
    rod.scale.y = direction.length()
    rod.quaternion.setFromUnitVectors(vertical, direction.normalize())
  }
  const matrix = new R.Mat4()
  function draw(rig, mode, opt) {
    group.visible = !!(opt.guide || opt.showLens || opt.prediction || opt.selected != null)
    if (!group.visible) return
    cameraMarker.visible = !!opt.showLens
    desired.visible = actual.visible = cameraMarker.visible
    const { s, a, nodes } = rig
    const i = opt.selected ?? -1,
      n = nodes[i]
    bbox.visible = !!n
    if (n) {
      const o = a.item,
        x = o.x[i],
        y = o.y[i],
        z = o.z[i]
      const b = n.kind === 'floor' ? y - n.height : y
      bbox.position.set(x + (opt.ghost?.x ?? 0), b + n.height * 0.5, z + (opt.ghost?.z ?? 0))
      bbox.scale.set(n.width, n.height, n.depth)
    }
    const head = { x: s.aimX, y: s.aimY, z: s.aimZ }
    if (opt.showLens) {
      cameraMarker.position.set(s.lensX, s.lensY, s.lensZ)
      cameraMarker.lookAt(s.aimX, s.aimY, s.aimZ)
      const d = s.boomLength * Math.cos(s.orbitTilt)
      mark(desired, head, {
        x: s.aimX + d * Math.sin(s.orbitYaw),
        y: s.aimY + s.boomLength * Math.sin(s.orbitTilt),
        z: s.aimZ + d * Math.cos(s.orbitYaw),
      })
      mark(actual, head, cameraMarker.position)
      boom.draw([
        head,
        {
          x: s.aimX + d * Math.sin(s.orbitYaw),
          y: s.aimY + s.boomLength * Math.sin(s.orbitTilt),
          z: s.aimZ + d * Math.cos(s.orbitYaw),
        },
      ])
      safe.draw([head, { x: s.lensX, y: s.lensY, z: s.lensZ }])
    } else {
      safe.draw([])
      boom.draw([])
    }
    pathway.draw(opt.guide ? [{ x: s.birdX, y: s.birdY, z: s.birdZ }, ...rig.route()] : [])
    const path = opt.prediction ?? []
    arc.draw(path)
    dots.visible = path.length > 0
    dots.count = Math.min(128, path.length)
    for (let j = 0; j < dots.count; j++) {
      const v = path[j]
      matrix.makeTranslation(v.x, v.y + 0.027, v.z)
      dots.setMatrixAt(j, matrix)
      dots.setColorAt(j, new R.RGB(v.grounded ? 0x51e9b3 : 0xffe474))
    }
    dots.instanceMatrix.needsUpdate = true
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true
  }
  return {
    draw,
    dispose() {
      for (const b of [pathway, arc, boom, safe]) b.dispose()
      for (const m of [body, glass, eyepiece, desired, actual]) m.geometry.dispose()
      desired.material.dispose()
      actual.material.dispose()
      body.material.dispose()
      glass.material.dispose()
      bbox.geometry.dispose()
      bbox.material.dispose()
      dots.dispose()
      dots.geometry.dispose()
      dots.material.dispose()
      group.removeFromParent()
    },
  }
}
/** A reusable view with no event listeners or animation loop. */
export function characterView(
  canvas,
  controller,
  { low = matchMedia('(pointer:coarse)').matches, quality = 'auto' } = {},
) {
  const renderer = new R.Renderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = 'srgb'
  const display = new R.DisplayQuality({ gl: renderer.getContext(), mode: quality })
  renderer.shadowMap.enabled = true
  const scene = new R.Scene(),
    camera = new R.Perspective(54, 1, 0.047, 198)
  const lib = geometryLibrary(low),
    sky = outdoors(scene, lib, { low }),
    pilot = courier(scene, lib),
    trace = overlay(scene),
    contact = shadow(scene)
  let rig,
    course,
    width = 0,
    height = 0,
    elapsed = 0,
    layout = ''
  const defaults = { yaw: 0.31, pitch: 0.85, distance: 36, x: 0, y: 1, z: -8 }
  const orbit = { ...defaults }
  function setController(next) {
    rig = next
    const level = rig.project.scene
    const key = level.assets?.length ? '' : JSON.stringify([rig.nodes, rig.project.extras])
    if (course && key && key === layout) course.setController(rig)
    else {
      course?.dispose()
      course = courseView(scene, lib, rig)
    }
    layout = key
    sky.mood(rig.project.scene.theme)
  }
  setController(controller)
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return false
    display.resize(w, h, devicePixelRatio || 1)
    const rw = display.width,
      rh = display.height
    renderer.shadowMap.enabled = display.shadows !== 'off'
    sky.shadows(display.shadows)
    if (rw !== width || rh !== height) {
      width = rw
      height = rh
      renderer.setSize(width, height, false)
      camera.aspect = w / h
    }
    return true
  }
  function draw(opt = {}) {
    if (!resize()) return
    const mode = opt.mode ?? 'play',
      portrait = mode === 'portrait'
    const { s, api: e } = rig
    const time = opt.time ?? s.tick / characterHz
    const aspect = camera.aspect
    camera.clearViewOffset()
    camera.fov = rig.project.controls.fov
    if (mode === 'play') {
      camera.position.set(s.lensX, s.lensY, s.lensZ)
      target.set(s.aimX, s.aimY, s.aimZ)
      if (aspect < 0.78) camera.fov = clamp(camera.fov + 11, 37, 85)
    } else {
      let { yaw, pitch, distance, x, y, z } = orbit
      if (portrait) {
        yaw = opt.yaw ?? s.heading - 0.434
        pitch = 0.118 + (opt.pitch ?? 0)
        distance =
          ((opt.distance ?? (s.wingOpen ? 3.5 : 2.26)) * s.stature) /
          Math.min(1, Math.max(0.66, aspect * 1.67))
        camera.fov = 37
        x = s.px
        y = s.py + s.stature * (s.crouched ? 0.396 : 0.612)
        z = s.pz
      } else if (mode === 'inspection') {
        camera.fov = 39
        x = 0
        y = 1.19
        z = 2.24
        yaw = 1.855
        pitch = 0.246
        distance = 11.6 / Math.min(1, Math.max(0.33, aspect / 1.26))
      } else if (mode === 'chase') {
        yaw = opt.yaw ?? 0.76
        pitch = opt.pitch ?? 0.297
        distance = opt.distance ?? 7.26
        x = s.px
        y = s.py + 0.91
        z = s.pz
      } else {
        camera.fov = 47
        distance = distance / Math.min(1, Math.max(0.49, aspect * 1.45))
      }
      target.set(x, y, z)
      const run = distance * Math.cos(pitch)
      camera.position.set(
        x + run * Math.sin(yaw),
        y + distance * Math.sin(pitch),
        z + run * Math.cos(yaw),
      )
    }
    if (opt.shiftX || opt.shiftY)
      camera.setViewOffset(
        width,
        height,
        -(opt.shiftX ?? 0) * width,
        -(opt.shiftY ?? 0) * height,
        width,
        height,
      )
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const hide = mode === 'play' && s.lensTravel < s.radius * 1.12
    sky.update(camera, target, time)
    course.update(time)
    pilot.update(rig, time, { hideActor: hide, hideGuide: portrait, look: opt.look })
    const y = rig.floorAt(s.px, s.pz, s.py + 0.17)
    contact.position.set(s.px, y + 0.038, s.pz)
    contact.visible = y > -9999 && !hide
    contact.scale.setScalar(s.stature * (0.66 + 0.08 * Math.min(4, s.py - y)))
    contact.material.opacity = clamp(1 - (s.py - y) * 0.25, 0.04, 1)
    trace.draw(rig, mode, opt)
    renderer.render(scene, camera)
    elapsed = time
  }
  function rayAt(x, y) {
    const r = canvas.getBoundingClientRect()
    ndc.set((2 * (x - r.left)) / r.width - 1, 1 - (2 * (y - r.top)) / r.height)
    ray.setFromCamera(ndc, camera)
    return ray
  }
  function pick(x, y) {
    return course.hit(rayAt(x, y))
  }
  function planePoint(x, y, height = 0) {
    plane.constant = -height
    const p = rayAt(x, y).ray.intersectPlane(plane, position)
    return p ? { x: p.x, y: p.y, z: p.z } : null
  }
  function project(x, y, z) {
    position.set(x, y, z).project(camera)
    const r = canvas.getBoundingClientRect()
    return {
      x: r.left + (position.x + 1) * r.width * 0.5,
      y: r.top + (1 - position.y) * r.height * 0.5,
      visible: position.z >= -1 && position.z <= 1,
    }
  }
  function frame() {
    const box = new R.Box3()
    for (let i = 0; i < rig.nodes.length; i++) {
      const n = rig.nodes[i],
        a = rig.a.item
      if (n.kind !== 'floor') continue
      const x = a.x[i],
        y = a.y[i],
        z = a.z[i]
      box.expandByPoint(position.set(x - n.width * 0.5, y, z - n.depth * 0.5))
      box.expandByPoint(position.set(x + n.width * 0.5, y, z + n.depth * 0.5))
    }
    if (box.isEmpty()) {
      Object.assign(orbit, defaults)
      return
    }
    const center = box.getCenter(new R.Vec3()),
      size = box.getSize(new R.Vec3())
    Object.assign(orbit, defaults, center, {
      distance: Math.max(9, Math.max(size.x, size.z) * 1.23),
    })
  }
  function dispose() {
    display.dispose()
    pilot.dispose()
    course.dispose()
    contact.geometry.dispose()
    contact.material.map.dispose()
    contact.material.dispose()
    trace.dispose()
    sky.dispose()
    lib.dispose()
    renderer.dispose()
  }
  return {
    renderer,
    display,
    scene,
    camera,
    orbit,
    setController,
    frame,
    pick,
    planePoint,
    project,
    draw,
    dispose,
    get controller() {
      return rig
    },
    get time() {
      return elapsed
    },
    mood: sky.mood,
  }
}

// Map a focused canvas to simulation commands. Hosts can supply readInput
// instead, for example for a gamepad, accessibility switch or replay.
export function characterInput(canvas) {
  const held = new Set(),
    pending = new Set(),
    touch = new Map()
  const events = new AbortController()
  const listen = (el, name, run, options = {}) =>
    el.addEventListener(name, run, { ...options, signal: events.signal })
  const keys = new Set([
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'KeyQ',
    'KeyC',
    'ShiftLeft',
    'ShiftRight',
    'Space',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
  ])
  let angle = 0,
    pitch = 0,
    moveX = 0,
    moveZ = 0,
    live = true
  const tab = canvas.getAttribute('tabindex'),
    action = canvas.style.touchAction
  canvas.tabIndex = 0
  canvas.style.touchAction = 'none'
  function reset() {
    held.clear()
    pending.clear()
    touch.clear()
    angle = pitch = moveX = moveZ = 0
  }
  const set = (code, down) => {
    if (down) {
      held.add(code)
      pending.add(code)
    } else held.delete(code)
  }
  listen(canvas, 'keydown', e => {
    if (!live || e.ctrlKey || e.altKey || e.metaKey || !keys.has(e.code)) return
    e.preventDefault()
    if (!e.repeat) set(e.code, true)
  })
  listen(window, 'keyup', e => set(e.code, false))
  listen(window, 'blur', reset)
  listen(canvas, 'blur', reset)
  listen(canvas, 'contextmenu', e => e.preventDefault())
  listen(canvas, 'pointerdown', e => {
    if (!live) return
    e.preventDefault()
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(e.pointerId)
    const r = canvas.getBoundingClientRect()
    const stick =
      e.pointerType === 'touch' &&
      e.clientX < r.left + r.width * 0.43 &&
      e.clientY > r.top + r.height * 0.46
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY, stick })
  })
  listen(canvas, 'pointermove', e => {
    const point = touch.get(e.pointerId)
    if (!point || !live) return
    const dx = e.clientX - point.x,
      dy = e.clientY - point.y
    if (point.stick) {
      const scale = Math.max(42, Math.hypot(dx, dy))
      moveX = dx / scale
      moveZ = -dy / scale
    } else {
      angle -= dx * 0.0052
      pitch += dy * 0.0042
      point.x = e.clientX
      point.y = e.clientY
    }
  })
  function end(e) {
    if (touch.get(e.pointerId)?.stick) moveX = moveZ = 0
    touch.delete(e.pointerId)
  }
  listen(canvas, 'pointerup', end)
  listen(canvas, 'pointercancel', end)
  listen(canvas, 'lostpointercapture', end)
  function read() {
    const down = k => held.has(k) || pending.has(k)
    const jump = down('Space')
    const state = {
      right: clamp(moveX + Number(down('KeyD')) - Number(down('KeyA')), -1, 1),
      forward: clamp(moveZ + Number(down('KeyW')) - Number(down('KeyS')), -1, 1),
      jump,
      glide: jump,
      run: down('ShiftLeft') || down('ShiftRight'),
      crouch: down('KeyC'),
      track: down('KeyQ'),
      turn: angle + (Number(down('ArrowLeft')) - Number(down('ArrowRight'))) * 0.014,
      pitch: pitch + (Number(down('ArrowDown')) - Number(down('ArrowUp'))) * 0.013,
    }
    angle = 0
    pitch = 0
    pending.clear()
    return state
  }
  function dispose() {
    events.abort()
    reset()
    canvas.style.touchAction = action
    if (tab === null) canvas.removeAttribute('tabindex')
    else canvas.setAttribute('tabindex', tab)
  }
  return {
    read,
    reset,
    set,
    dispose,
    get stick() {
      return [moveX, moveZ]
    },
    get enabled() {
      return live
    },
    set enabled(value) {
      live = !!value
      if (!live) reset()
    },
  }
}

/** Minimal application entry point. The controller and view are also usable
 * independently when the host already owns input or the animation loop. */
export function mountCharacter(canvas, options = {}) {
  let rig = options.controller ?? createCharacter(options.scene, options.controls)
  const view = characterView(canvas, rig, options)
  const input = options.readInput ? null : characterInput(canvas)
  const read = options.readInput ?? (() => input.read())
  let paused = false,
    hidden = false,
    disposed = false,
    stamp = 0,
    carry = 0,
    handle = 0,
    clock = 0
  function replace(controller) {
    rig = controller
    view.setController(rig)
    input?.reset()
    stamp = carry = 0
    redraw()
  }
  function redraw() {
    const settings = options.frame?.(rig, view, clock) ?? {}
    view.draw({ time: clock, ...settings })
  }
  function schedule() {
    if (!handle && !disposed && !paused && !hidden && !document.hidden)
      handle = requestAnimationFrame(frame)
  }
  function frame(now) {
    handle = 0
    if (disposed || paused || hidden || document.hidden) return
    const delta = stamp === 0 ? 0 : Math.min(0.1, (now - stamp) * 0.001)
    stamp = now
    clock += delta
    carry += delta
    try {
      while (carry >= 1 / characterHz) {
        carry -= 1 / characterHz
        const command = read(rig)
        if (command !== null) {
          rig.step(command)
          options.onStep?.(rig, command)
        }
      }
      view.display.begin(now, !document.hidden)
      try {
        redraw()
      } finally {
        view.display.end()
      }
    } catch (error) {
      paused = true
      input?.reset()
      if (options.onError) options.onError(error)
      else throw error
    }
    schedule()
  }
  const observe = new IntersectionObserver(rows => {
    hidden = !rows[0].isIntersecting
    if (hidden) view.display.pause()
    stamp = 0
    schedule()
  })
  const show = () => {
    if (document.hidden) view.display.pause()
    input?.reset()
    stamp = 0
    schedule()
  }
  const resize = () => {
    if (paused && !hidden && !disposed) redraw()
    else schedule()
  }
  const dimensions = new ResizeObserver(resize)
  observe.observe(canvas)
  dimensions.observe(canvas)
  document.addEventListener('visibilitychange', show)
  schedule()
  return {
    view,
    input,
    replace,
    redraw,
    get controller() {
      return rig
    },
    get paused() {
      return paused
    },
    pause() {
      paused = true
      view.display.pause()
      input?.reset()
      stamp = 0
    },
    resume() {
      if (disposed) return
      paused = false
      stamp = 0
      schedule()
    },
    restart() {
      replace(rig.restart())
    },
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(handle)
      observe.disconnect()
      dimensions.disconnect()
      document.removeEventListener('visibilitychange', show)
      input?.dispose()
      view.dispose()
    },
  }
}
