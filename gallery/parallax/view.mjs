import summit from '../stack/summit.png'
import { download } from '../paint.mjs'
import { pictureTypes } from '../photos.mjs'
import { W, H, N, sourceWidth, sourceHeight, ply, history } from './geometry.mjs'
import { renderer } from './render.mjs'
import { screen, icon } from './screen.mjs'

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value))
function surface(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d', { alpha: false, willReadFrequently: true })
}
async function decode(file, tr) {
  if (typeof file === 'string') {
    const image = new Image()
    image.src = file
    await image.decode()
    return image
  }
  if (file.size > 20971520 || !pictureTypes.split(',').includes(file.type))
    throw Error(
      tr('Выберите PNG, JPEG или WebP до 20 МиБ.', 'Choose a PNG, JPEG or WebP up to 20 MiB.'),
    )
  const image = await createImageBitmap(file)
  const ratio = image.width / image.height
  if (
    image.width * image.height > 36000000 ||
    !Number.isFinite(ratio) ||
    ratio < 0.3 ||
    ratio > 3.5
  ) {
    image.close()
    throw Error(
      tr(
        'До 36 мегапикселей. Соотношение сторон от 0,3 до 3,5.',
        'Use up to 36 megapixels and an aspect ratio between 0.3 and 3.5.',
      ),
    )
  }
  return image
}
function drawImage(target, image) {
  const { width, height } = target.canvas
  target.fillStyle = '#fff'
  target.fillRect(0, 0, width, height)
  target.imageSmoothingQuality = 'high'
  target.drawImage(image, 0, 0, width, height)
  return target.getImageData(0, 0, width, height).data
}

export default async function depthStudio(app) {
  screen(app)
  const { a, e, get, tr } = app
  const $ = key => app.$('dp-' + key)
  const press = (key, value) => $(key).setAttribute('aria-pressed', String(!!value))
  const map = $('map').getContext('2d', { alpha: false })
  const small = surface(W, H),
    backup = surface(sourceWidth, sourceHeight)
  const stack = history(a)
  let photo = surface(W, H),
    source = 'summit',
    method = 0,
    mode = 0,
    brush = 0
  let painting = false,
    original = false,
    playing = false,
    angle = 0
  let request = 0,
    drawing = false,
    drag = null,
    stale = true,
    needsMesh = true,
    needsBack = true
  let settleTimer,
    previousSize = '',
    lastRender = 0
  const defaults = { x: 0.04, y: 0, z: 0.025, gain: 1, radius: 0.1, amount: 0.14 }
  const camera = { ...defaults }
  const host = $('frame'),
    board = $('board')
  const shell = $('shell'),
    panel = $('panel'),
    jump = $('scroll')
  const scroller = () => (panel.scrollHeight > panel.clientHeight + 2 ? panel : shell)
  function scrolling() {
    const pane = scroller()
    const distance = pane.scrollHeight - pane.clientHeight
    jump.hidden = distance <= 2
    jump.setAttribute('aria-controls', pane.id)
    const label =
      pane.scrollTop > distance / 2 ? tr('В начало', 'To top') : tr('Настройки', 'Settings')
    if (jump.textContent !== label) jump.textContent = label
  }
  jump.onclick = () => {
    const pane = scroller()
    const distance = pane.scrollHeight - pane.clientHeight
    pane.scrollTop = pane.scrollTop > distance / 2 ? 0 : distance
    scrolling()
  }
  shell.addEventListener('scroll', scrolling, { passive: true })
  panel.addEventListener('scroll', scrolling, { passive: true })
  const layoutObserver = new ResizeObserver(scrolling)
  layoutObserver.observe(shell)
  layoutObserver.observe(panel)
  layoutObserver.observe($('pose'))
  layoutObserver.observe($('brush'))
  const raster = renderer(app, host, () => invalidate())
  const effectiveMode = () => (original ? 0 : mode)
  function pose() {
    const fixed = original || painting
    e.camera(
      fixed ? 0 : camera.x * Math.min(1, get('aspect')),
      fixed ? 0 : camera.y,
      fixed ? 0 : camera.z,
      3.2,
    )
  }

  function invalidate(mesh = false, background = false) {
    needsMesh ||= mesh
    needsBack ||= background
    stale = true
    host.dataset.ready = 'false'
  }
  function moving() {
    clearTimeout(settleTimer)
    drawing = true
    invalidate()
    settleTimer = setTimeout(() => {
      drawing = false
      invalidate()
    }, 140)
  }
  function updateReadings() {
    for (const key of Object.keys(camera)) {
      $(key).value = String(camera[key])
      const value =
        key === 'gain'
          ? camera[key].toFixed(2) + '×'
          : key === 'radius' || key === 'amount'
            ? Math.round(100 * camera[key]) + '%'
            : (camera[key] > 0 ? '+' : '') + camera[key].toFixed(2)
      $(key + '-value').textContent = value
      $(key).setAttribute('aria-valuetext', value)
    }
  }
  function controls() {
    $('source').value = source
    $('method').querySelector('[value="0"]').hidden = source !== 'summit'
    $('method').querySelector('[value="4"]').hidden = source !== 'study'
    $('method').value = String(method)
    $('pose').hidden = painting
    $('brush').hidden = !painting
    press('camera', !painting)
    press('paint', painting)
    press('original', original)
    press('play', playing)
    $('play').innerHTML =
      icon(playing ? 'pause' : 'play') +
      (playing ? tr('Остановить', 'Stop motion') : tr('Запустить движение', 'Play motion'))
    for (let i = 0; i < 4; i++) {
      press('mode' + i, !original && mode === i)
      press('brush' + i, brush === i)
    }
    $('undo').disabled = !stack.undoable
    $('redo').disabled = !stack.redoable
    host.classList.toggle('editing', painting && !original)
    if (!painting || original) $('cursor').hidden = true
    const hint = original
      ? tr('Снимок без смещения', 'Original viewpoint')
      : mode === 2
        ? tr(
            'Голубой — задано · янтарный — оценка · розовый — фон',
            'Cyan assigned · amber estimated · pink unseen',
          )
        : painting
          ? tr('Светлее — ближе. Проведите кистью.', 'Brighter is closer. Paint on the image.')
          : mode === 3
            ? tr('Линии через восемь ячеек', 'Lines every eight cells')
            : tr('Перетащите для смены ракурса', 'Drag to move the camera')
    $('advice').textContent = hint
    updateReadings()
  }
  function size() {
    app.c.width = app.c.height = 1
    const aspect = get('aspect')
    const width = Math.max(1, Math.min(board.clientWidth, board.clientHeight * aspect))
    const height = width / aspect
    const extent = width + 'x' + height + '@' + devicePixelRatio
    if (extent === previousSize) return
    previousSize = extent
    host.style.width = width + 'px'
    host.style.height = height + 'px'
    invalidate()
  }
  function quality() {
    const edited = ((100 * get('corrections')) / N).toFixed(1)
    const guessed = method === 1 || method === 2 || method === 3
    $('quality').textContent =
      tr('Правки ' + edited + '%', 'Edited ' + edited + '%') +
      (guessed ? tr(' · оценка', ' · estimate') : '')
  }
  function draw() {
    if (!stale) return
    stale = false
    if (needsBack) e.extend()
    if (needsMesh) e.geometry(camera.gain)
    if (needsBack || needsMesh) {
      raster.geometry(needsBack)
      const bytes = new Uint8ClampedArray(a.ramp.buffer, a.ramp.byteOffset, N * 4)
      map.putImageData(new ImageData(bytes, W, H), 0, 0)
      quality()
      needsBack = needsMesh = false
    }
    pose()
    raster.render(effectiveMode(), $('gaps').checked, drawing || playing)
    host.dataset.ready = 'true'
    host.dataset.renderer = raster.backend
    const { width, height } = raster.canvas
    $('stats').textContent = raster.backend + ' · ' + width + ' × ' + height
    lastRender = performance.now()
  }
  function estimate(value) {
    method = value
    if (method === 4) e.study()
    else if (method === 5) e.importDepth()
    else e.infer(method, photo.canvas.width / photo.canvas.height)
    stack.clear()
    original = false
    controls()
    invalidate(true, true)
  }
  function resetView() {
    playing = original = painting = false
    Object.assign(camera, defaults)
    $('gaps').checked = $('edges').checked = true
    angle = 0
    mode = brush = 0
    controls()
    invalidate(true, true)
  }
  async function load(kind, file) {
    const token = ++request
    let image
    try {
      if (kind === 'study') {
        e.study()
        photo = surface(W, H)
        const bytes = new Uint8ClampedArray(a.image.buffer, a.image.byteOffset, N * 4)
        photo.putImageData(new ImageData(bytes, W, H), 0, 0)
      } else {
        image = await decode(kind === 'summit' ? summit : file, tr)
        if (token !== request) return
        const scale = Math.min(1, 2048 / Math.max(image.width, image.height))
        const full = surface(
          Math.max(1, Math.round(image.width * scale)),
          Math.max(1, Math.round(image.height * scale)),
        )
        full.fillStyle = '#fff'
        full.fillRect(0, 0, full.canvas.width, full.canvas.height)
        full.imageSmoothingQuality = 'high'
        full.drawImage(image, 0, 0, full.canvas.width, full.canvas.height)
        a.image.set(drawImage(small, full.canvas))
        a.texture.set(new Int32Array(drawImage(backup, full.canvas).buffer))
        photo = full
      }
      source = kind
      raster.load(photo.canvas)
      const start =
        kind === 'study'
          ? 4
          : kind === 'summit'
            ? 0
            : photo.canvas.width >= photo.canvas.height
              ? 1
              : 2
      estimate(start)
      resetView()
      size()
      draw()
      if (kind === 'local')
        app.say(
          tr(
            'Это начальная оценка. Исправьте глубину кистью.',
            'This is a starting estimate. Refine depth with the brush.',
          ),
          4000,
        )
    } catch (error) {
      if (token === request) {
        $('source').value = source
        app.say(
          error.name === 'Error'
            ? error.message
            : tr('Не удалось прочитать изображение', 'Cannot read the image'),
          5000,
        )
      }
    } finally {
      image?.close?.()
    }
  }
  async function loadMap(file) {
    const token = ++request
    const image = await decode(file, tr)
    try {
      if (token !== request) return
      const data = drawImage(small, image)
      for (let i = 0; i < N; i++)
        a.brushMap[i] = Math.round((data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3)
      estimate(5)
      mode = 1
      controls()
      invalidate(true, true)
    } finally {
      image.close()
    }
  }
  function pause() {
    if (playing) {
      playing = false
      controls()
      invalidate()
    }
  }
  function chooseView(next) {
    original = false
    mode = next
    controls()
    invalidate()
  }
  function tool(edit) {
    pause()
    painting = edit
    chooseView(edit ? 1 : 0)
  }
  $('source').onchange = event => load(event.target.value)
  $('method').onchange = event => estimate(Number(event.target.value))
  $('open').onclick = () => $('image-file').click()
  $('image-file').onchange = event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) load('local', file)
  }
  for (let i = 0; i < 4; i++) {
    $('mode' + i).onclick = () => chooseView(i)
    $('brush' + i).onclick = () => {
      brush = i
      original = false
      controls()
      invalidate()
    }
  }
  $('overview').onclick = () => chooseView(mode === 1 ? 0 : 1)
  $('original').onclick = () => {
    pause()
    original = !original
    controls()
    invalidate()
  }
  $('camera').onclick = $('done').onclick = () => tool(false)
  $('paint').onclick = () => tool(true)
  $('play').onclick = () => {
    original = false
    playing = !playing
    if (playing) angle = Math.asin(clamp(camera.x / 0.16, -1, 1))
    controls()
    invalidate()
  }
  $('home').onclick = () => {
    pause()
    camera.x = camera.y = camera.z = 0
    original = false
    controls()
    invalidate()
  }
  $('gaps').onchange = () => invalidate()
  for (const key of Object.keys(camera)) {
    $(key).oninput = event => {
      pause()
      original = false
      camera[key] = Number(event.target.value)
      controls()
      if (key === 'gain') invalidate(true)
      moving()
    }
  }
  function transfer(forward) {
    if (forward ? stack.redo() : stack.undo()) {
      controls()
      invalidate(true, true)
    }
  }
  $('undo').onclick = () => transfer(false)
  $('redo').onclick = () => transfer(true)
  function locate(event) {
    const bounds = host.getBoundingClientRect()
    return {
      x: clamp((event.clientX - bounds.x) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.y) / bounds.height, 0, 1),
    }
  }
  function cursor(p) {
    $('cursor').hidden = !painting || original
    const size = camera.radius * host.clientHeight * 2
    Object.assign($('cursor').style, {
      left: p.x * 100 + '%',
      top: p.y * 100 + '%',
      width: size + 'px',
      height: size + 'px',
    })
  }
  function dab(x, y, weight = 1) {
    e.brush(x, y, camera.radius, camera.amount * weight, brush, $('edges').checked)
    invalidate(true)
  }
  host.onpointerdown = event => {
    if (event.button !== 0 || drag) return
    pause()
    original = false
    host.setPointerCapture(event.pointerId)
    const p = locate(event)
    drag = { ...p, id: event.pointerId }
    if (painting) {
      stack.push()
      dab(p.x, p.y)
      cursor(p)
    }
    controls()
    moving()
  }
  host.onpointermove = event => {
    const p = locate(event)
    if (painting) cursor(p)
    if (!drag || drag.id !== event.pointerId) return
    const dx = p.x - drag.x,
      dy = p.y - drag.y
    if (painting) {
      const size = Math.hypot(dx * get('aspect'), dy)
      if (size < camera.radius * 0.22) return
      const steps = Math.max(1, Math.ceil(size / (camera.radius * 0.38)))
      for (let i = 1; i <= steps; i++)
        dab(drag.x + (dx * i) / steps, drag.y + (dy * i) / steps, 0.64)
    } else {
      camera.x = clamp(camera.x - dx * 1.25, -0.55, 0.55)
      camera.y = clamp(camera.y + dy * 0.82, -0.34, 0.34)
      updateReadings()
    }
    drag.x = p.x
    drag.y = p.y
    moving()
  }
  host.onpointerup =
    host.onpointercancel =
    host.onlostpointercapture =
      event => {
        if (event.pointerId !== drag?.id) return
        drag = null
        if (painting) invalidate(false, true)
        moving()
      }
  host.onpointerleave = () => {
    $('cursor').hidden = true
  }
  host.addEventListener(
    'wheel',
    event => {
      event.preventDefault()
      pause()
      original = false
      if (painting) {
        camera.radius = clamp(camera.radius * Math.exp(-event.deltaY * 0.002), 0.025, 0.32)
        cursor(locate(event))
      } else camera.z = clamp(camera.z - event.deltaY * 0.00075, -0.26, 0.36)
      controls()
      moving()
    },
    { passive: false },
  )

  function update(dt) {
    if (!playing || !dt) return
    angle += dt * 0.68
    camera.x = Math.sin(angle) * 0.16
    if (performance.now() - lastRender > 9) {
      updateReadings()
      invalidate()
    }
  }
  function key(code, event) {
    if ($('guide').open || event.target.closest('input,button,select')) return
    if (code === 'KeyB') tool(!painting)
    if (code === 'KeyZ' && painting) transfer(false)
    if (code === 'KeyY' && painting) transfer(true)
    if (!painting && code.startsWith('Arrow')) {
      pause()
      const increment = event.shiftKey ? 0.08 : 0.025
      camera.x = clamp(
        camera.x + (code === 'ArrowRight' ? increment : code === 'ArrowLeft' ? -increment : 0),
        -0.55,
        0.55,
      )
      camera.y = clamp(
        camera.y + (code === 'ArrowUp' ? increment : code === 'ArrowDown' ? -increment : 0),
        -0.34,
        0.34,
      )
      updateReadings()
      moving()
    }
  }
  function flush() {
    pause()
    clearTimeout(settleTimer)
    drawing = false
    invalidate()
    draw()
  }
  function save(canvas, name) {
    canvas.toBlob(blob => {
      if (blob) download(blob, name + '.png')
      else app.say(tr('Ошибка сохранения', 'Export failed'))
    }, 'image/png')
  }
  app.button(
    'dp-png',
    'PNG ↓',
    () => {
      flush()
      save(raster.canvas, 'depth-view')
    },
    'action',
  )
  app.button(
    'dp-depth',
    () => tr('Глубина ↓', 'Depth PNG ↓'),
    () => {
      flush()
      const bytes = new Uint8ClampedArray(N * 4)
      for (let i = 0; i < N; i++) {
        const n = a.brushMap[i]
        bytes[i * 4] = bytes[i * 4 + 1] = bytes[i * 4 + 2] = n
        bytes[i * 4 + 3] = 255
      }
      small.putImageData(new ImageData(bytes, W, H), 0, 0)
      save(small.canvas, 'depth-map')
    },
  )
  app.button('dp-ply', 'PLY ↓', () => {
    flush()
    download(ply(a), 'depth-surface.ply')
  })
  app.upload('dp-import', () => tr('Открыть карту', 'Load depth'), pictureTypes, loadMap)
  app.button(
    'dp-help',
    () => tr('Как работает', 'How it works'),
    () => {
      pause()
      $('guide').showModal()
    },
  )
  $('close').onclick = () => $('guide').close()
  await load('summit')
  new ResizeObserver(size).observe(board)
  window.addEventListener('pagehide', () => {
    request++
    layoutObserver.disconnect()
    clearTimeout(settleTimer)
    stack.clear()
    raster.close()
    if (source === 'local') {
      for (const values of Object.values(a)) values.fill(0)
      for (const ctx of [small, backup, photo, map])
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    }
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  return {
    language() {
      controls()
      quality()
      scrolling()
    },
    draw,
    update,
    key,
    pause: value => {
      if (value) pause()
    },
    resize: size,
    reset: () => {
      request++
      estimate(source === 'study' ? 4 : source === 'summit' ? 0 : get('aspect') >= 1 ? 1 : 2)
      resetView()
      draw()
    },
    snapshot: () => ({
      source,
      method,
      mode,
      painting,
      original,
      playing,
      backend: raster.backend,
      camera: { ...camera },
      history: stack.count,
    }),
  }
}
