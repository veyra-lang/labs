import { program } from './gen/shader.mjs'
import { studio, button, icon, gesture, clamp } from './interface.mjs'
import {
  scenes,
  copy,
  valid,
  overview,
  juliaView,
  coordinateAt,
  scaleAt,
  translate,
} from './state.mjs'

export default async function atlas(app) {
  const { tr, $, extra, e, a } = app
  document.body.classList.add('coral')
  const explanation = choose =>
    choose(
      'Перетащите карту для перемещения. Нажмите на точку, чтобы задать параметр для множества Жюлиа.',
      'Drag to pan. Pick a point to set the parameter of the Julia view.',
    )
  app.markup(extra, tr => {
    const labels = tr(
      ['Коралловый риф', 'Два вихря', 'Глубина', 'Дендрит', 'Вся карта', 'Кролик'],
      ['Coral reef', 'Twin spirals', 'Deep water', 'Dendrite', 'Full set', 'Rabbit'],
    )
    const paletteNames = tr(['Коралл', 'Аметист', 'Ламинария'], ['Coral', 'Amethyst', 'Kelp'])
    const mapName = tr('Мандельброт', 'Mandelbrot'),
      juliaName = tr('Жюлиа', 'Julia')

    return `
    <div id="fr-view" tabindex="0" role="group" aria-label="${explanation(tr)}">
      <i id="ca-pin" hidden></i>
    </div>
    <div class="ca-top">
      <div class="ca-tabs" role="group" aria-label="${tr('Вид карты', 'Map view')}">
        <button id="ca-map">${mapName}</button>
        <button id="ca-julia">${juliaName}</button>
      </div>
      <select id="ca-scene" aria-label="${tr('Выбрать место', 'Choose a location')}">
        ${labels.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('')}
        <option value="-1" disabled>${tr('Своя точка', 'Custom view')}</option>
      </select>
    </div>
    <div class="ca-palette" role="group" aria-label="${tr('Палитра', 'Palette')}">
      ${paletteNames.map((name, i) => '<button id="ca-p' + i + '" title="' + name + '" aria-label="' + name + '"><span></span></button>').join('')}
    </div>
    <div class="ca-side">
      <div class="ca-plane">
        <button id="ca-other"><span id="ca-other-title"></span>${icon('swap')}</button>
        <div id="ca-inset" role="group" tabindex="0" aria-label="${tr('Связанная карта', 'Linked map')}">
          <canvas id="ca-thumb" width="270" height="152" aria-hidden="true"></canvas>
          <i id="ca-thumb-pin" hidden></i>
        </div>
        <button id="ca-point" aria-haspopup="dialog"><span id="ca-complex"></span></button>
      </div>
    </div>
    <div class="ca-lower">
      <div class="ca-zoom">
        ${button('ca-out', 'minus', tr('Отдалить', 'Zoom out'))}<output id="ca-scale"></output>${button('ca-in', 'plus', tr('Приблизить', 'Zoom in'))}
        ${button('ca-all', 'all', tr('Всё множество', 'Show entire set'))}
        ${button('ca-position', 'target', tr('Точные координаты', 'Exact coordinates'))}
      </div>
      <div id="ca-hint"></div>
      <div id="fr-stats"></div>
    </div>
    <div id="fr-progress"></div>
    <dialog id="ca-edit" aria-labelledby="ca-title">
      ${button('ca-close', 'close', tr('Закрыть', 'Close'))}
      <h2 id="ca-title">${tr('Координаты карты', 'Map coordinates')}</h2>
      <p>${tr('Центр и высота видимой части комплексной плоскости.', 'Centre and height of the visible complex plane.')}</p>
      <form id="ca-form">
        <div class="ca-fields">
          ${tr(
            ['Центр X', 'Центр Y', 'Высота', 'Шагов', 'Параметр c · X', 'Параметр c · Y'],
            ['Centre X', 'Centre Y', 'Height', 'Iterations', 'Parameter c · X', 'Parameter c · Y'],
          )
            .map(
              (name, i) =>
                '<label>' +
                name +
                '<input id="ca-field' +
                i +
                '" required type="text" autocomplete="off"></label>',
            )
            .join('')}
        </div>
        <label class="ca-phase">${tr('Сдвиг палитры', 'Palette shift')}<input id="ca-phase" type="range" min="0" max="1" step=".001"></label>
        <p id="ca-validation" role="alert" hidden>${tr('Координаты от −4 до 4, высота от 2.4e−11 до 4, от 32 до 2048 шагов.', 'Coordinates must be within ±4. Height ranges from 2.4e−11 to 4, iterations from 32 to 2,048.')}</p>
        <button type="submit" class="action" id="ca-apply">${tr('Применить', 'Apply')}</button>
      </form>
    </dialog>
  `
  })
  const host = $('fr-view'),
    inset = $('ca-inset'),
    thumb = $('ca-thumb'),
    preview = thumb.getContext('2d', { alpha: false })
  let config = copy(scenes[0]),
    ui,
    signature = '',
    moved = false
  const camera = () => (config.active ? 'julia' : 'map')
  const center = () => ({
    w: host.clientWidth,
    h: host.clientHeight,
    x: host.clientWidth / 2,
    y: host.clientHeight / 2,
  })
  const round = v =>
    v === 0 ? '0' : Math.abs(v) < 0.00001 ? v.toExponential(3) : v.toFixed(7).replace(/\.?0+$/, '')
  function marker(element, view, w, h, visible) {
    const x = ((config.point[0] - view[0]) * h) / view[2] + w / 2
    const y = h / 2 - ((config.point[1] - view[1]) * h) / view[2]
    element.hidden = !visible || x < 0 || y < 0 || x > w || y > h
    element.style.left = (100 * x) / w + '%'
    element.style.top = (100 * y) / h + '%'
  }
  function frame() {
    const view = config[camera()]
    const args = [
      ...view,
      ...config.point,
      config.active,
      config.steps,
      config.palette,
      config.phase,
    ]
    return { args, deep: view[2] < 0.00055 }
  }
  function linked() {
    const view = config.active ? overview : juliaView
    const w = thumb.width,
      h = thumb.height
    const id = [
      config.active,
      config.palette,
      config.phase,
      config.active ? '' : config.point.join(','),
    ].join('/')
    if (id !== signature) {
      const image = new ImageData(w, h)
      const n = Math.floor(a.pixels.length / w)
      for (let y = 0; y < h; y += n) {
        const rows = Math.min(n, h - y)
        e.block(
          w,
          h,
          y,
          rows,
          ...view,
          ...config.point,
          1 - config.active,
          196,
          config.palette,
          config.phase,
          2,
        )
        image.data.set(
          new Uint8Array(a.pixels.buffer, a.pixels.byteOffset, w * rows * 4),
          w * y * 4,
        )
      }
      preview.putImageData(image, 0, 0)
      signature = id
    }
    marker($('ca-thumb-pin'), view, inset.clientWidth, inset.clientHeight, !!config.active)
    marker($('ca-pin'), config.map, host.clientWidth, host.clientHeight, !config.active)
  }
  function panel() {
    $('ca-map').setAttribute('aria-pressed', String(!config.active))
    $('ca-julia').setAttribute('aria-pressed', String(!!config.active))
    $('ca-other-title').textContent = $(config.active ? 'ca-map' : 'ca-julia').textContent
    for (let i = 0; i < 3; i++)
      $('ca-p' + i).setAttribute('aria-pressed', String(i === config.palette))
    const [x, y] = config.point
    $('ca-complex').textContent =
      'c = ' + round(x) + (y < 0 ? ' − ' : ' + ') + round(Math.abs(y)) + 'i'
    $('ca-point').title = x + (y < 0 ? ' − ' : ' + ') + Math.abs(y) + 'i'
    const magnification = (config.active ? juliaView[2] : overview[2]) / config[camera()][2]
    $('ca-scale').textContent =
      (magnification < 100
        ? Number(magnification.toFixed(2))
        : Math.round(magnification)
      ).toLocaleString(tr('ru', 'en')) + '×'
    $('ca-hint').textContent = config.active
      ? tr('Сдвиньте точку на малой карте', 'Move the point on the small map')
      : tr('Выберите точку для Жюлиа', 'Pick a point for the Julia view')
    linked()
  }
  function changed(draft = false) {
    $('ca-scene').value = '-1'
    panel()
    ui?.draw(draft)
  }
  function select(index) {
    config = copy(scenes[index])
    $('ca-scene').value = String(index)
    panel()
    ui?.draw(false)
  }
  function switchMap(active) {
    if (config.active === active) return
    config.active = active
    changed()
  }
  function zoom(factor, anchor = center()) {
    const k = camera()
    config[k] = scaleAt(config[k], factor, anchor)
    const needed = 300 + Math.max(0, Math.floor(Math.log2(2.4 / config[k][2]))) * 44
    config.steps = Math.min(2048, Math.max(needed, config.steps))
    changed(true)
  }
  function pan(dx, dy, p) {
    config[camera()] = translate(config[camera()], dx, dy, p.h)
    changed(true)
  }
  function chooseC(p, view, draft) {
    config.point = coordinateAt(view, p).map(v => clamp(v, -4, 4))
    changed(draft)
  }
  function edit() {
    const values = [...config[camera()], config.steps, ...config.point]
    values.forEach((v, i) => {
      $('ca-field' + i).value = String(v)
    })
    $('ca-phase').value = String(config.phase)
    $('ca-validation').hidden = true
    $('ca-edit').showModal()
  }
  $('ca-form').onsubmit = event => {
    event.preventDefault()
    const values = Array.from({ length: 6 }, (_, i) => {
      const text = $('ca-field' + i)
        .value.trim()
        .replace(',', '.')
      return text ? Number(text) : NaN
    })
    const next = {
      ...copy(config),
      [camera()]: values.slice(0, 3),
      steps: values[3],
      point: values.slice(4),
      phase: Number($('ca-phase').value),
    }
    if (!valid(next)) {
      $('ca-validation').hidden = false
      return
    }
    config = next
    $('ca-edit').close()
    changed()
  }
  $('ca-close').onclick = () => $('ca-edit').close()
  $('ca-position').onclick = $('ca-point').onclick = edit
  $('ca-map').onclick = () => switchMap(0)
  $('ca-julia').onclick = () => switchMap(1)
  $('ca-other').onclick = () => switchMap(1 - config.active)
  $('ca-scene').onchange = event => select(Number(event.target.value))
  $('ca-in').onclick = () => zoom(0.5)
  $('ca-out').onclick = () => zoom(2)
  $('ca-all').onclick = () => {
    config[camera()] = [...(config.active ? juliaView : overview)]
    changed()
  }
  for (let i = 0; i < 3; i++)
    $('ca-p' + i).onclick = () => {
      config.palette = i
      changed()
    }
  gesture(host, {
    pan,
    zoom,
    tap: p => {
      if (!config.active) chooseC(p, config.map, false)
      else zoom(0.5, p)
    },
  })
  gesture(inset, {
    tap: p => {
      if (config.active) chooseC(p, overview, true)
      else switchMap(1)
    },
    pan: (dx, dy, p) => {
      if (config.active) chooseC(p, overview, true)
    },
  })
  inset.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      switchMap(1 - config.active)
    }
  }
  panel()
  ui = await studio(app, program, {
    reference: [-0.7463, 0.1102, 0.0027, -0.7463, 0.1102, 0, 384, 0, 0.17],
    frame,
    valid,
    snapshot: () => copy(config),
    resize: linked,
    get label() {
      return tr('Коралловый атлас', 'Coral Atlas')
    },
    get help() {
      return (
        '<p>' +
        explanation(tr) +
        '</p><p>' +
        tr(
          'На большой карте Мандельброта каждая точка задаёт свой параметр c. Начинаем с нуля и повторяем z² + c. В виде Жюлиа параметр фиксирован. Каждая точка становится начальным z.',
          'Each point in the Mandelbrot map is a candidate c. We start at zero and iterate z² + c. In the Julia view c stays fixed and each point supplies the starting z.',
        ) +
        '</p><p>' +
        tr(
          'Колесо или щипок меняют масштаб. J переключает карту. Стрелки сдвигают её. Мишень открывает точные координаты. Тёмные точки не вышли за границу за выбранное число шагов.',
          'Zoom with the wheel or pinch. J swaps maps. Arrow keys pan. The target opens exact coordinates. Dark points did not escape within the selected step count.',
        ) +
        '</p><p>' +
        tr(
          'Итоговый кадр считает WebAssembly с двойной точностью. При малой высоте карты этот режим включён и в движении. Выбор WebGL 2 относится к быстрому просмотру.',
          'Wasm uses 64-bit coordinates for the final frame and for deep views during motion. The WebGL 2 setting applies to the fast preview.',
        ) +
        '</p>'
      )
    },
    load(value) {
      config = copy(value)
      $('ca-scene').value = '-1'
      panel()
    },
  })
  await ui.settled()
  function key(code, event) {
    if (ui.modal || $('ca-edit').open || event.target.closest('button,select,input')) return
    if (code === 'KeyJ') switchMap(1 - config.active)
    else if (['Equal', 'NumpadAdd'].includes(code)) zoom(0.5)
    else if (['Minus', 'NumpadSubtract'].includes(code)) zoom(2)
  }
  function update(dt) {
    if (!dt || ui.modal || $('ca-edit').open) return
    const dx = Number(app.keys.has('ArrowLeft')) - Number(app.keys.has('ArrowRight'))
    const dy = Number(app.keys.has('ArrowUp')) - Number(app.keys.has('ArrowDown'))
    if (dx || dy) {
      moved = true
      const speed = host.clientHeight * dt * 0.61
      pan(dx * speed, dy * speed, center())
    } else if (moved) {
      moved = false
      ui.draw(false)
    }
  }
  return {
    language: panel,
    update,
    key,
    reset: () => select(0),
    resize: ui.resize,
    settled: ui.settled,
    snapshot: ui.preset,
    get metrics() {
      return ui.raster.current
    },
    get measurement() {
      return ui.measurement
    },
  }
}
