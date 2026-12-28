import { makeRaster } from './raster.mjs'
import { download } from '../paint.mjs'

const icons = {
  back: 'M14 5l-7 7 7 7',
  next: 'M10 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  target: 'M12 2v5M2 12h5M12 17v5M17 12h5M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z',
  close: 'M5 5l14 14M19 5 5 19',
  export: 'M3 16v5h18v-5M12 3v12m-5-5 5 5 5-5',
  expand: 'M5 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',
  swap: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  focus: 'M9 10H4V5m11 5h5V5M9 14H4v5m11-5h5v5',
  play: 'M6 4l14 8-14 8Z',
  pause: 'M8 5v14M16 5v14',
  all: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18ZM3 12h18M12 3Q4 12 12 21Q20 12 12 3Z',
  camera: 'M3 8h4l2-4h6l2 4h4v12H3ZM12 10a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z',
}
export function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[name] +
    '"/></svg>'
  )
}
export function button(id, glyph, label) {
  return (
    '<button type="button" id="' +
    id +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    icon(glyph) +
    '</button>'
  )
}
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
export const field = (n, lo, hi) =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
export function point(event, node) {
  const box = node.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top, w: box.width, h: box.height }
}
export function gesture(node, { pan, zoom, tap, end }) {
  const points = new Map()
  let moved = false,
    origin
  const centre = () => {
    const [a, b] = points.values()
    return !b
      ? a
      : {
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          w: a.w,
          h: a.h,
          d: Math.hypot(a.x - b.x, a.y - b.y),
        }
  }
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || points.size >= 2) return
    node.setPointerCapture(event.pointerId)
    points.set(event.pointerId, point(event, node))
    moved = points.size > 1
    origin = centre()
  })
  node.addEventListener('pointermove', event => {
    if (!points.has(event.pointerId)) return
    const before = centre()
    points.set(event.pointerId, point(event, node))
    const after = centre()
    if (!moved && Math.hypot(after.x - origin.x, after.y - origin.y) < 3) return
    moved = true
    pan?.(after.x - before.x, after.y - before.y, after)
    if (after.d > 8 && before.d > 8) zoom?.(before.d / after.d, after)
  })
  function release(event) {
    if (!points.delete(event.pointerId)) return
    if (!moved && event.type === 'pointerup') tap?.(point(event, node))
    if (!points.size && moved) end?.()
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    node.addEventListener(name, release)
  node.addEventListener(
    'wheel',
    event => {
      event.preventDefault()
      const delta =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1)
      zoom?.(
        Math.exp(clamp(delta * (event.ctrlKey ? 0.012 : 0.002), -0.8, 0.8)),
        point(event, node),
      )
    },
    { passive: false },
  )
}

export async function studio(app, program, adapter) {
  const { $, tr } = app
  const host = $('fr-view')
  const output = $('fr-stats')
  const state = $('fr-progress')
  app.localize(() => {
    document
      .querySelector('.home')
      .setAttribute('aria-label', tr('Veyra · Галерея', 'Veyra · Gallery'))
  })
  app.localize(() => {
    app.$('lang').setAttribute('aria-label', tr('EN · Switch to English', 'RU · По-русски'))
  })
  app.$('area').setAttribute('role', 'main')
  app.localize(() => {
    app.$('area').setAttribute('aria-label', tr(app.meta.ru, app.meta.name))
  })
  const dialog = document.createElement('dialog')
  dialog.id = 'fr-dialog'
  dialog.setAttribute('aria-labelledby', 'fr-title')
  app.markup(
    dialog,
    tr =>
      button('fr-close', 'close', tr('Закрыть', 'Close')) +
      '<h2 id="fr-title"></h2><div id="fr-copy"></div><div role="status" id="fr-result"></div>',
  )
  app.extra.append(dialog)
  $('fr-close').onclick = () => dialog.close()
  let timer = 0,
    measurement = null,
    lastSize = '',
    backend
  function describeFrame(frame) {
    const who =
      frame.path === 'gl'
        ? 'WebGL 2'
        : 'Wasm' +
          (frame.quality === 2 ? ' f64' : '') +
          (frame.workers ? ' × ' + frame.workers : '')
    const pace = frame.fps
      ? Math.round(frame.fps) + tr(' кадр/с', ' fps')
      : Math.round(frame.ms) + tr(' мс', ' ms')
    output.textContent = who + ' · ' + frame.w + ' × ' + frame.h + ' · ' + pace
  }
  function report(frame) {
    describeFrame(frame)
    state.style.width = '0%'
    host.dataset.backend = frame.path
    host.dataset.quality = String(frame.quality)
    if (backend && !raster.available) {
      backend.querySelector('[value=gl]').disabled = true
      backend.value = raster.backend
    }
    adapter.finished?.(frame)
  }
  const raster = await makeRaster(app, host, program, adapter.reference, {
    label: adapter.label,
    progress: value => {
      state.style.width = value * 100 + '%'
    },
    finished: report,
  })
  app.localize(() => {
    for (const canvas of host.querySelectorAll('canvas.raster'))
      canvas.setAttribute('aria-label', adapter.label)
    if (raster.current) describeFrame(raster.current)
  })
  function draw(draft = false) {
    clearTimeout(timer)
    timer = 0
    const { args, deep = false } = adapter.frame()
    raster.request(args, draft, deep)
    if (draft) timer = setTimeout(() => draw(false), 190)
  }
  function resize() {
    app.c.width = app.c.height = 1
    const size = host.clientWidth + 'x' + host.clientHeight + '@' + devicePixelRatio
    if (size === lastSize) return
    lastSize = size
    adapter.resize?.()
    draw(false)
  }
  async function settled() {
    adapter.pause?.()
    if ((host.dataset.state !== 'ready' && !raster.busy) || raster.current?.draft || timer) {
      clearTimeout(timer)
      timer = 0
      draw(false)
    }
    const result = await raster.ready()
    if (!result || result.draft || host.dataset.state !== 'ready') throw Error('Incomplete image')
    return result
  }
  async function save() {
    const btn = $('fr-png')
    if (btn.disabled) return
    btn.disabled = true
    try {
      await settled()
      const blob = await new Promise(resolve => raster.canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw Error('No image')
      download(blob, app.meta.id + '.png')
    } catch {
      app.say(
        tr(
          'Не удалось сохранить кадр. Дождитесь отрисовки.',
          'Wait for the render to finish and try again.',
        ),
      )
    } finally {
      btn.disabled = false
    }
  }
  function preset() {
    return { schema: 'veyra.fractal.1', scene: app.meta.id, parameters: adapter.snapshot() }
  }
  async function restore(file) {
    try {
      if (file.size > 8192) throw Error()
      const item = JSON.parse(await file.text())
      if (
        item?.schema !== 'veyra.fractal.1' ||
        item.scene !== app.meta.id ||
        !adapter.valid(item.parameters)
      )
        throw Error()
      adapter.pause?.()
      adapter.load(item.parameters)
      draw(false)
      app.say(tr('Настройки загружены', 'Preset loaded'))
    } catch {
      app.say(tr('Проверьте файл настроек этой сцены', 'Choose a valid preset for this scene'))
    }
  }
  function popup(title, body) {
    $('fr-title').textContent = title
    $('fr-copy').innerHTML = body
    $('fr-result').textContent = ''
    if (!dialog.open) dialog.showModal()
  }
  function explain() {
    adapter.pause?.()
    const fallback = tr(
      'При движении разрешение подстраивается под скорость устройства. После остановки строится полный кадр. Если WebGL 2 недоступен, работают фоновые потоки WebAssembly.',
      'Resolution adapts during motion. A full-size image follows at rest. Wasm workers take over if WebGL 2 is unavailable.',
    )
    popup(adapter.label, adapter.help + '<p>' + fallback + '</p>')
  }
  async function compare() {
    const button = $('fr-compare')
    adapter.pause?.()
    popup(
      tr('Сравнение на этом устройстве', 'Compare on this device'),
      '<p>' +
        tr(
          'Один фиксированный вид, 288 × 162 точки, 32-битные вычисления. Каждый способ строит тот же кадр пять раз после прогрева. Считаем время до получения всех пикселей в браузере.',
          'One fixed 288 × 162 view using 32-bit coordinates. Both paths render it five times after a warm-up. Time ends when the browser has all the pixels.',
        ) +
        '</p><p>' +
        tr(
          'Показываем медиану. Для сравнения средняя разница цветов должна быть не больше 3 из 255. Разница свыше 32 допустима максимум у 3,5% пикселей.',
          'We report the median. Mean channel error must stay within 3 of 255. At most 3.5% of pixels may differ by more than 32 in any channel.',
        ) +
        '</p>',
    )
    button.disabled = true
    const result = $('fr-result')
    result.textContent = tr('Сравниваем кадры…', 'Comparing frames…')
    try {
      await settled()
      measurement = await raster.compare()
      if (!measurement) {
        result.textContent = tr(
          'WebGL 2 недоступен. Используется WebAssembly.',
          'WebGL 2 is unavailable. Rendering with WebAssembly.',
        )
      } else if (!measurement.equivalent) {
        result.textContent = tr(
          'Кадры различаются. Сравнение скорости скрыто.',
          'The images differ. No speed comparison is shown.',
        )
      } else {
        const { workers, wasm, gl, mean } = measurement
        const units = tr(' мс', ' ms')
        result.textContent =
          'Wasm' +
          (workers ? ' × ' + workers : '') +
          '   ' +
          wasm.toFixed(2) +
          units +
          '\nWebGL 2   ' +
          gl.toFixed(2) +
          units +
          '\n' +
          tr('Средняя разница ', 'Mean difference ') +
          mean.toFixed(4)
      }
    } catch {
      result.textContent = tr(
        'Повторите замер после остановки.',
        'Wait for motion to stop and retry.',
      )
    } finally {
      button.disabled = false
    }
  }
  backend = app.select(
    'fr-backend',
    [
      ['auto', () => tr('Авто', 'Auto')],
      ['gl', 'WebGL 2'],
      ['wasm', 'Wasm'],
    ],
    value => {
      raster.backend = value
      draw(false)
    },
  )
  app.localize(() => {
    backend.setAttribute('aria-label', tr('Способ отрисовки', 'Renderer'))
  })
  backend.querySelector('[value=gl]').disabled = !raster.available
  app.button('fr-compare', () => tr('Сравнить', 'Compare'), compare)
  app.button('fr-help', () => tr('Управление', 'Controls'), explain)
  app.button(
    'fr-save',
    () => tr('Настройки ↓', 'Preset ↓'),
    () => download(JSON.stringify(preset(), null, 2), app.meta.id + '.json', 'application/json'),
  )
  app.upload('fr-open', () => tr('Загрузить', 'Load preset'), '.json,application/json', restore)
  app.button('fr-png', 'PNG ↓', save, 'action')
  new ResizeObserver(resize).observe(host)
  resize()
  return {
    draw,
    resize,
    settled,
    raster,
    preset,
    get measurement() {
      return measurement
    },
    get modal() {
      return dialog.open
    },
  }
}
