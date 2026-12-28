import * as T from 'three'
import { densityVolume } from '../../src/index.mjs'
import { TerrainView } from '../../packages/engine/terrain.mjs'
import { clamp, download, tau } from '../paint.mjs'
import { sky, ocean, stoneMaterial } from './sea.mjs'
import { port, ranges } from './harbour.mjs'

const hues = [0x88aa88, 0x55595a, 0xb19d83, 0x7d983e, 0xecc78d, 0xc34b2c].map(x => new T.Color(x))
const sage = new T.Color(0x687d30),
  light = new T.Color(0xc3b398),
  black = new T.Color(0x383e42)
const warm = new T.Color(0xf7ba7a),
  day = new T.Color(0xffefd7)
const golden = new T.Color(0xf78949),
  sunlight = new T.Color(0xffefcd)
const haze = new T.Color(0xb6d5dc),
  pink = new T.Color(0xf18f66)
const home = [0.21, 0.178, 89]
const keys = ['orbit', 'cut', 'raise', 'paint']
const modes = ['block', 'faceted', 'smooth']
export default function make(app) {
  document.body.classList.add('headlands')
  const { c, e, tr, get, $, vm } = app
  const touch = matchMedia('(pointer:coarse)').matches
  $('tools').hidden = true
  $('restart').hidden = true
  $('pause').hidden = true
  const panel = document.createElement('section')
  panel.className = 'coast'
  app.extra.append(panel)
  app.markup(
    panel,
    tr => `
  <section class="coast-label">
    <strong>${tr('Северный мыс', 'North Head')}</strong>
    <div class="coast-modes" role="group" aria-label="${tr('Поверхность', 'Surface')}">
      ${tr(['Блоки', 'Грани', 'Скала'], ['Blocks', 'Low poly', 'Weathered'])
        .map((mode, i) => `<button data-coast-mode="${i}">${mode}</button>`)
        .join('')}
    </div>
    <p id="coast-hint"></p>
  </section>
  <div class="coast-stats" aria-live="polite">
    <div><b id="coast-tris"></b><span>${tr('треугольников', 'triangles')}</span></div>
    <div><b id="coast-scan"></b><span>${tr('участков обновлено', 'chunks rebuilt')}</span></div>
    <div><b id="coast-ms"></b><span>${tr('построение · Wasm', 'mesh · Wasm')}</span></div>
    <div><b id="coast-mem"></b><span>${tr('буферы графики', 'geometry buffers')}</span></div>
  </div>
  <div class="coast-edit">
    <div id="radius" hidden><label>${tr('Радиус', 'Radius')} <input type="range" min="1" max="9" value="4" id="brush-size"><output>4 m</output></label>
    <select id="soil" aria-label="${tr('Материал', 'Material')}">
      ${tr(
        ['Сланец', 'Известняк', 'Трава', 'Песок', 'Глина'],
        ['Slate', 'Chalk', 'Turf', 'Sand', 'Clay'],
      )
        .map((s, i) => `<option value="${i + 1}" ${i === 4 ? 'selected' : ''}>${s}</option>`)
        .join('')}
    </select></div>
    <div class="coast-tools" role="group" aria-label="${tr('Инструменты', 'Sculpting tools')}">
      ${tr(['Камера', 'Срез', 'Добавить', 'Красить'], ['Orbit', 'Carve', 'Build', 'Paint'])
        .map((s, i) => `<button id="coast-${keys[i]}" data-brush="${i}">${s}</button>`)
        .join('')}
    <button id="coast-undo">${tr('Отмена', 'Undo')}</button>
    <button id="coast-redo">${tr('Повтор', 'Redo')}</button></div>
    <div class="coast-nav">
      <button id="coast-light">${tr('Закат', 'Dusk')}</button>
      <button id="coast-home">${tr('Вид', 'View')}</button>
      <button id="coast-zoomout" aria-label="${tr('Отдалить', 'Zoom out')}">−</button>
      <button id="coast-zoomin" aria-label="${tr('Приблизить', 'Zoom in')}">+</button>
      <button id="coast-reset">${tr('Сброс', 'Reset')}</button>
      <button id="coast-glb">${tr('Рельеф .glb', 'Terrain .glb')}</button>
    </div>
  </div>`,
  )
  const renderer = new T.WebGLRenderer({
    canvas: c,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.1, 640)
  scene.fog = new T.FogExp2(haze, 0.00345)
  const v = densityVolume(vm, 'Coast')
  const ambient = new T.HemisphereLight(0xd7e9ff, 0xbca689, 1.53)
  const sun = new T.DirectionalLight(day, 3.2)
  sun.target.position.set(44, 14, 44)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(app.phone ? 1024 : 2048)
  Object.assign(sun.shadow.camera, {
    left: -58,
    right: 58,
    top: 58,
    bottom: -58,
    near: 1,
    far: 245,
  })
  sun.shadow.normalBias = 0.035
  sun.shadow.bias = -0.00015
  sun.shadow.radius = 3
  scene.add(sun, sun.target, ambient)
  const solar = new T.Vector3(-0.72, 0.69, 0.52).normalize()
  const skyUniform = sky(scene, solar),
    sea = ocean(scene, solar, v, app.phone)
  const { material, uniforms } = stoneMaterial()
  let style = 2,
    tool = 0,
    radius = 4,
    paint = 5,
    twilight = 0,
    targetTwilight = 0
  let yaw = home[0],
    pitch = home[1],
    distance = home[2],
    viewIndex = 0,
    held = null
  let changed = false,
    growAt = 0,
    lastDab = null,
    active = false
  let version = 0
  const editing = new Map()
  const randomOffset = (x, z) => Math.sin(x * 0.31) * Math.sin(z * 0.62) * 0.08
  function tint(x, y, z, n, id, out) {
    out.copy(hues[id] || light)
    if (id === 2) out.lerp(light, 0.44 + 0.32 * Math.sin(y * 0.92 + z * 0.072))
    if (id === 3 && n.y < 0.56) out.lerp(light, clamp((0.56 - n.y) * 1.8))
    if (id === 3 && n.y > 0.73) out.lerp(sage, 0.32)
    if (id === 1) out.lerp(black, 0.31)
    if (style === 0)
      out.multiplyScalar(
        0.87 + 0.105 * Math.cos(Math.round(x) * 3.1 + Math.round(y) * 1.5 + Math.round(z)),
      )
    else out.multiplyScalar(0.98 + randomOffset(x, z) + 0.12 * Math.cos(x * 1.72 - z * 0.58))
  }
  e.init(1124)
  const terrain = new TerrainView(v, { color: tint, material, style })
  scene.add(terrain.group)
  ranges(scene)
  const decor = port(scene, v, app.phone)
  const marker = new T.Mesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial({
      depthWrite: false,
      transparent: true,
      opacity: 0.27,
      color: 0xffe6a3,
    }),
  )
  const guide = new T.Mesh(
    new T.RingGeometry(0.985, 1, 48),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.94,
    }),
  )
  guide.renderOrder = 19
  marker.visible = guide.visible = false
  marker.scale.setScalar(radius)
  scene.add(marker, guide)
  const pointer = new T.Vector2(),
    ray = new T.Raycaster()
  const styleButtons = [...panel.querySelectorAll('[data-coast-mode]')]
  const brushButtons = [...panel.querySelectorAll('[data-brush]')]
  function readout() {
    const r = terrain.last
    $('coast-tris').textContent = r.triangles.toLocaleString(tr('ru-RU', 'en-US'))
    $('coast-scan').textContent = r.processed + ' / ' + v.spec.chunks
    $('coast-ms').textContent =
      (r.extraction < 0.005 ? '< 0.01' : r.extraction.toFixed(2)) + tr(' мс', ' ms')
    $('coast-mem').textContent = (r.bytes / 1048576).toFixed(2) + tr(' МиБ', ' MiB')
  }
  const stats = () => {
    readout()
    $('coast-undo').disabled = get('cursor') === 0
    $('coast-redo').disabled = get('cursor') >= get('edits')
    $('coast-reset').disabled = !get('edits')
    renderer.shadowMap.needsUpdate = true
    sea.update()
    version++
  }
  function sunAt(t) {
    if (t === 1 || t === 0) panel.dataset.light = t ? 'evening' : 'day'
    solar.set(-0.86 + 0.745 * t, 0.59 - 0.502 * t, 0.34 - 1.34 * t).normalize()
    sun.position.copy(sun.target.position).addScaledVector(solar, 112)
    sun.color.copy(day).lerp(golden, t)
    sun.intensity = 3.28 + 0.58 * t
    ambient.intensity = 1.22 - 0.66 * t
    scene.fog.color.copy(haze).lerp(pink, t)
    scene.fog.density = 0.00277 + t * 0.00105
    skyUniform.evening.value = t
    sea.material.uniforms.sunDirection.value.copy(solar)
    sea.material.uniforms.sunColor.value.copy(sunlight).lerp(warm, t)
    renderer.shadowMap.needsUpdate = true
  }
  const position = () => {
    const wide = app.px / Math.max(1, app.py)
    const r = distance * (wide < 1.17 ? Math.pow(1.17 / Math.max(0.32, wide), 0.59) : 1)
    camera.fov = wide < 0.92 ? 55 : 42
    const aim = style === 0 ? 18.4 : 18.8
    camera.position.set(
      45 + Math.sin(yaw) * Math.cos(pitch) * r,
      aim + Math.sin(pitch) * r,
      45 + Math.cos(yaw) * Math.cos(pitch) * r,
    )
    camera.lookAt(45, aim, 45)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    guide.quaternion.copy(camera.quaternion)
  }
  const resize = () => {
    camera.aspect = app.px / Math.max(app.py, 1)
    renderer.setPixelRatio(Math.min(app.ratio, Math.sqrt(3276800 / (app.px * app.py))))
    renderer.setSize(app.px, app.py, false)
    position()
  }
  const shape = mode => {
    style = mode
    $('message').hidden = true
    if (terrain.style !== style) terrain.setStyle(style, style === 1 ? 2 : 1)
    for (const b of styleButtons)
      b.setAttribute('aria-pressed', String(+b.dataset.coastMode === style))
    sea.material.uniforms.style.value = skyUniform.style.value = uniforms.style.value = style
    stats()
    decor.grow(style)
    position()
  }
  function hint() {
    $('coast-hint').textContent =
      tool === 0
        ? tr(
            touch
              ? 'Поверни берег пальцем, масштабируй двумя.'
              : 'Потяни, чтобы повернуть. Колесо меняет масштаб.',
            touch ? 'Drag to turn. Pinch to zoom.' : 'Drag to turn. Scroll to zoom.',
          )
        : tr(
            [
              '',
              'Вырежи проход в скале.',
              'Нарасти скалу или остров.',
              'Коснись скалы, чтобы сменить материал.',
            ][tool],
            [
              '',
              'Drag through a cliff to cut a passage.',
              'Build out from the coast or start in the sea.',
              'Drag over rock to change its material.',
            ][tool],
          )
    $('brush-size').nextElementSibling.textContent = radius + tr(' м', ' m')
  }
  function select(index) {
    tool = index
    for (const b of brushButtons) b.setAttribute('aria-pressed', String(+b.dataset.brush === tool))
    $('radius').hidden = !tool
    $('soil').hidden = tool === 1
    marker.visible = guide.visible = false
    hint()
    $('message').hidden = true
    c.style.cursor = tool ? 'crosshair' : 'grab'
    guide.material.color.setHex(tool === 1 ? 0xffba70 : 0xfffce0)
    marker.material.color.copy(tool === 1 ? warm : hues[paint])
    lastDab = null
  }
  function update() {
    if (changed) {
      terrain.update()
      stats()
      changed = false
    }
  }
  function moveAround(first, second) {
    yaw -= (second.x - first.x) * 0.006
    pitch = clamp(pitch + (second.y - first.y) * 0.0034, -0.085, 1.37)
    position()
  }
  function zoom(ratio) {
    distance = clamp(distance * ratio, 43, 185)
    position()
  }
  function cursor(p) {
    marker.visible = guide.visible = false
    pointer.set((p.x / app.w) * 2 - 1, 1 - (p.y / app.h) * 2)
    ray.setFromCamera(pointer, camera)
    const cut = ray.intersectObjects(terrain.group.children, false).find(hit => hit.point.y >= 8.85)
    let target = cut?.point
    if (!target && tool === 2 && ray.ray.direction.y < -0.01) {
      const k = (9 - ray.ray.origin.y) / ray.ray.direction.y
      if (k > 0) target = ray.ray.at(k, new T.Vector3())
    }
    const ok =
      target && target.x >= 1 && target.x <= 94 && target.z >= 1 && target.z <= 94 && target.y <= 46
    c.style.cursor = ok ? 'crosshair' : 'default'
    if (!ok) return null
    marker.visible = guide.visible = true
    marker.position.copy(target)
    guide.position.copy(target)
    marker.scale.setScalar(radius)
    guide.scale.setScalar(radius)
    return target
  }
  function dab(p, begin) {
    const target = cursor(p)
    if (!target) {
      if (begin) app.say(tr('Выбери участок суши.', 'Choose a spot on land.'))
      return
    }
    if (lastDab && target.distanceTo(lastDab) < radius * 0.36) return
    const count = e.edit(target.x, target.y, target.z, radius, tool, paint)
    if (count > 0) {
      changed = true
      lastDab = target.clone()
      growAt = performance.now() + 120
    } else if (count === -2 && begin)
      app.say(tr('Под маяком нельзя копать.', 'The lighthouse needs its foundation.'))
    else if (count === -1 && begin)
      app.say(
        tr(
          '256 мазков. Экспортируй рельеф или отмени последние.',
          '256 strokes used. Export, undo or reset to edit further.',
        ),
      )
    else if (!count && begin)
      app.say(tr('Поверхность не изменилась.', 'This area already matches the brush.'))
  }
  function press(p) {
    editing.set(p.id, p)
    if (editing.size > 1) return
    active = tool !== 0 && !p.shift && p.button !== 2
    held = p
    if (active) dab(p, true)
    else c.style.cursor = 'grabbing'
  }
  function move(p) {
    if (editing.size >= 2 && editing.has(p.id)) {
      const other = [...editing].find(([id]) => id !== p.id)?.[1]
      const prev = editing.get(p.id)
      editing.set(p.id, p)
      if (!other) return
      zoom(
        clamp(
          Math.hypot(prev.x - other.x, prev.y - other.y) /
            Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)),
          0.8,
          1.25,
        ),
      )
      active = false
      held = null
    } else if (held?.id === p.id) {
      editing.set(p.id, p)
      if (active) dab(p, false)
      else moveAround(held, p)
      held = p
    } else if (tool && !touch) cursor(p)
  }
  function release(p) {
    editing.delete(p.id)
    if (p.id === held?.id) {
      held = null
      active = false
      lastDab = null
    }
    if (!tool) c.style.cursor = 'grab'
    if (touch) marker.visible = guide.visible = false
    update()
  }
  const restore = delta => {
    if (e.seek(get('cursor') + delta)) {
      changed = true
      update()
      decor.grow(style)
    }
  }
  const reset = () => {
    e.init(1124)
    changed = true
    update()
    decor.grow(style)
    select(0)
  }
  function switchLight() {
    $('message').hidden = true
    targetTwilight = 1 - targetTwilight
    $('coast-light').textContent = targetTwilight ? tr('День', 'Day') : tr('Закат', 'Dusk')
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      twilight = targetTwilight
      sunAt(twilight)
    }
  }
  async function save() {
    const b = $('coast-glb')
    b.disabled = true
    try {
      update()
      const current = version,
        mode = style,
        n = get('cursor')
      const data = await terrain.glb()
      if (current !== version)
        throw Error(
          tr('Берег изменился. Повтори выгрузку.', 'Coast changed during export. Try again.'),
        )
      download(data, 'north-head-' + modes[mode] + '-' + n + '.glb', 'model/gltf-binary')
      app.say(tr('Рельеф сохранён.', 'Terrain saved.'), 1250)
    } catch (error) {
      app.say(String(error.message))
    } finally {
      b.disabled = false
    }
  }
  for (const node of styleButtons) node.onclick = () => shape(+node.dataset.coastMode)
  for (const node of brushButtons) node.onclick = () => select(+node.dataset.brush)
  $('brush-size').oninput = event => {
    radius = +event.target.value
    event.target.nextElementSibling.textContent = radius + tr(' м', ' m')
    marker.scale.setScalar(radius)
    guide.scale.setScalar(radius)
  }
  $('soil').onchange = event => {
    paint = +event.target.value
    marker.material.color.copy(hues[paint])
  }
  $('coast-undo').onclick = () => restore(-1)
  $('coast-redo').onclick = () => restore(1)
  $('coast-home').onclick = () => {
    viewIndex = (viewIndex + 1) % 3
    ;[yaw, pitch, distance] = [home, [-0.28, 0.042, 63], [0.91, 1.26, 101]][viewIndex]
    position()
  }
  $('coast-zoomin').onclick = () => zoom(0.82)
  $('coast-zoomout').onclick = () => zoom(1.22)
  $('coast-light').onclick = switchLight
  $('coast-reset').onclick = reset
  $('coast-glb').onclick = save
  c.addEventListener('pointerleave', () => (marker.visible = guide.visible = false))
  c.tabIndex = 0
  app.localize(() => {
    c.setAttribute(
      'aria-label',
      tr(
        'Рельеф. Клавиши со стрелками вращают камеру. Enter применяет кисть в центре.',
        'Terrain. Use arrows to orbit. Enter applies the brush at the centre.',
      ),
    )
  })
  function key(k, ev) {
    if (ev.target.matches('button')) return
    if (k === 'KeyZ') restore(-1)
    if (k === 'KeyX') restore(1)
    if (k === 'KeyL') switchLight()
    if (k === 'Enter' && tool) {
      dab({ x: app.w / 2, y: app.h / 2 }, true)
      lastDab = null
    }
    if (k === 'Escape') select(0)
    if (k === 'Equal') zoom(0.87)
    if (k === 'Minus') zoom(1.15)
    if (/^Digit[1-4]$/.test(k)) select(+k.slice(-1) - 1)
    if (k.startsWith('Arrow')) {
      moveAround(
        { x: 0, y: 0 },
        {
          x: k === 'ArrowLeft' ? 21 : k === 'ArrowRight' ? -21 : 0,
          y: k === 'ArrowUp' ? 30 : k === 'ArrowDown' ? -30 : 0,
        },
      )
    }
  }
  sunAt(0)
  shape(2)
  resize()
  select(0)
  let paused = false
  function draw() {
    const t = get('clock')
    if (growAt && performance.now() > growAt) {
      growAt = 0
      decor.grow(style)
      renderer.shadowMap.needsUpdate = true
    }
    skyUniform.time.value = t
    sea.material.uniforms.time.value = t * 0.355
    decor.tick(t, get('lamp'), twilight)
    renderer.render(scene, camera)
  }
  return {
    language() {
      readout()
      hint()
    },
    resize,
    draw,
    move,
    release,
    press,
    key,
    wheel: (p, d) => zoom(d > 0 ? 1.12 : 0.9),
    pause(v) {
      paused = v
      held = null
      editing.clear()
    },
    update(dt) {
      if (!paused) e.advance(dt)
      if (twilight !== targetTwilight) {
        const delta = targetTwilight - twilight
        twilight =
          Math.abs(delta) < 0.012
            ? targetTwilight
            : twilight + Math.sign(delta) * Math.min(Math.abs(delta), dt * 1.91)
        sunAt(twilight)
      }
      update()
    },
  }
}
