import { picture, pictureTypes } from '../photos.mjs'
import crane from './crane.png'
import { clamp } from '../paint.mjs'
import { platePixels } from './plate.mjs'
import { sheet } from './sheet.mjs'

const paper = '#fffdf5'
const palettes = [
  ['#17223d', '#c93920'],
  ['#111211', '#111211'],
  ['#003ac9', '#003ac9'],
  ['#6d3522', '#e16726'],
]
export default async function make(app) {
  document.body.classList.add('ink')
  const { a, e, get, tr, $, extra } = app
  const metres = length => (length / 4000).toFixed(2) + tr(' м', ' m')
  const number = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  let src,
    token = 0,
    plan,
    plate,
    side,
    dual = false,
    dirty = true
  let order = 'route',
    compare = false,
    moves = false,
    split = 0.4,
    drag = null,
    progress = 1,
    playing = false
  app.markup(
    extra,
    tr => `
    <div id="workbench">
      <div id="ticket">
        <div id="proofTitle">
          <h1>${tr('Путь поднятого пера', 'Pen-up travel')}</h1>
          <span id="jobDimensions">150 × 150 ${tr('мм', 'mm')}</span>
        </div>
        <div id="tripOptions">
          <button id="initial"><span>${tr('Исходный', 'Original')}</span><b id="regular"></b><i></i></button>
          <button id="route"><span>${tr('Короткий', 'Shorter')}</span><b id="short"></b><i id="barShort"></i></button>
        </div>
        <div id="savedBox">
          <span>${tr('Экономия', 'Saved')}</span>
          <output id="saved"></output>
        </div>
      </div>
      <div id="proofs">
        <figure id="reference">
          <div class="paper"><canvas id="photo"></canvas></div>
          <figcaption id="photoTitle"></figcaption>
        </figure>
        <figure id="print">
          <div class="paper"><canvas id="plate"></canvas></div>
          <figcaption><span id="plotLabel"></span><span id="drawn"></span></figcaption>
        </figure>
      </div>
      <div id="benchControls">
        <div id="views">
          <button id="compare">${tr('Сравнить', 'Compare')}</button>
          <button id="travel">${tr('Путь пера', 'Pen travel')}</button>
        </div>
        <div id="plotControls">
          <button id="plot"></button>
          <input id="scrub" type="range" min="0" max="1000" value="1000" step="1" aria-label="${tr('Ход печати', 'Plot progress')}">
          <output id="plotted"></output>
        </div>
      </div>
    </div>`,
  )

  const plateCanvas = $('plate')
  const workbench = $('workbench')
  const timeline = $('scrub')
  const mode = app.select(
    'hatch',
    [
      [0, () => tr('Штриховка', 'Crosshatch')],
      [1, () => tr('Полутон', 'Halftone')],
      [2, () => tr('Перо', 'Single angle')],
    ],
    render,
  )
  app.localize(() => {
    mode.setAttribute('aria-label', tr('Рисунок штрихов', 'Stroke pattern'))
  })
  const ink = app.select(
    'pen',
    [
      [0, () => tr('Киноварь', 'Vermilion')],
      [1, () => tr('Тушь', 'Sumi')],
      [2, () => tr('Кобальт', 'Cobalt')],
      [3, () => tr('Сепия', 'Sepia')],
    ],
    render,
  )
  app.localize(() => {
    ink.setAttribute('aria-label', tr('Чернила', 'Ink'))
  })
  app.upload('open', () => tr('Фото', 'Image'), pictureTypes, load)
  const pitch = app.range('pitch', () => tr('Шаг', 'Spacing'), 3, 12, 5, 1, render)
  const tone = app.range('gain', () => tr('Тон', 'Tone'), -80, 55, 0, 1, render)
  const nib = app.range(
    'weight',
    () => tr('Перо', 'Nib'),
    0.55,
    2.4,
    1.55,
    0.05,
    () => {
      plate?.reset()
      dirty = true
    },
    v => (v / 4).toFixed(2) + tr(' мм', ' mm'),
  )
  const save = app.button(
    'svg',
    () => tr('Сохранить SVG', 'Save SVG'),
    () => {
      plate.save(palettes[+ink.value], +nib.value)
    },
    'action',
  )
  $('views').append(save)
  const pressed = (id, value) => $(id).setAttribute('aria-pressed', String(value))

  async function load(input) {
    const id = ++token
    const size = input === crane ? 1254 : 1200
    let pic
    try {
      pic = await picture(input, size, size)
    } catch (error) {
      if (id !== token) return
      if (input === crane) throw error
      app.say(
        tr(
          'Не удалось открыть фото. Выбери изображение JPEG, PNG или WebP.',
          'Could not open this photo. Choose a JPEG, PNG or WebP image.',
        ),
        5500,
      )
      return
    }
    if (id !== token) return
    src = pic.canvas
    platePixels(pic.getImageData(0, 0, size, size).data, size, a.rgba)
    e.prepare()
    render()
  }

  function metrics(n) {
    $('regular').textContent = metres(get('original'))
    $('short').textContent = metres(get('travel'))
    $('saved').textContent = get('original') > 0 ? get('saving').toFixed(1) + '%' : '—'
    $('tripOptions').classList.toggle('empty', !get('original'))
    $('barShort').style.width = 100 - get('saving') + '%'
    $('drawn').textContent = number(n) + tr(' штрихов', ' strokes') + ' · ' + metres(get('length'))
    $('route').title =
      n <= 10
        ? tr('Точный минимум', 'Exact shortest route')
        : tr('Лучшая найденная последовательность', 'Best order found')
    $('initial').title = tr('Исходный порядок штрихов по цветам', 'Original stroke order by ink')
    $('savedBox').title = tr(
      'Сравнение расстояний между штрихами. Длина линий сохраняется.',
      'Compares pen-up travel between strokes. Inked length stays the same.',
    )
  }
  function saveLabel() {
    save.title =
      tr('Весь рисунок без направляющих. ', 'Complete drawing without guides. ') +
      $(order).firstChild.textContent
  }
  function playLabel() {
    $('plot').textContent = playing
      ? tr('Пауза', 'Pause')
      : progress > 0 && progress < 1
        ? tr('Дальше', 'Resume')
        : tr('Рисовать', 'Plot')
  }
  function render() {
    if (!src) return
    const style = +ink.value
    e.render(+pitch.value, +tone.value, +mode.value, style === 0 || style === 3)
    const n = get('strokes')
    plan = { initial: sheet(a, get, 'initial', n), route: sheet(a, get, 'route', n) }
    metrics(n)
    save.disabled = !n
    $('plot').disabled = timeline.disabled = !n
    if (get('clipped'))
      app.say(
        tr('Достигнут предел штрихов. Увеличь шаг.', 'Stroke limit reached. Increase the spacing.'),
      )
    else if (!n)
      app.say(
        tr(
          'Нет штрихов. Увеличь тон или выбери другой снимок.',
          'No strokes. Raise Tone or choose another image.',
        ),
      )
    else $('message').hidden = true
    choose(order)
  }

  function choose(which) {
    order = which
    plate = plan[order]
    if (!!get('shortPath') !== (order === 'route')) e.path(order === 'route')
    pressed('route', order === 'route')
    pressed('initial', order === 'initial')
    saveLabel()
    show(1)
    layout()
  }

  function show(t, running = false) {
    playing = running && t < 1
    progress = clamp(t)
    e.seek(progress)
    playLabel()
    timeline.value = Math.round(progress * 1000)
    dirty = true
    if (side && !playing) draw()
  }

  function togglePlot() {
    if (!plate?.count) return
    if (compare) {
      compare = false
      layout()
    }
    show(progress === 1 ? 0 : progress, !playing)
  }
  $('plot').onclick = togglePlot
  timeline.oninput = () => {
    if (compare) {
      compare = false
      layout()
    }
    show(timeline.value / 1000)
  }
  $('initial').onclick = () => choose('initial')
  $('route').onclick = () => choose('route')
  $('compare').onclick = () => {
    compare = !compare
    moves = false
    show(1)
    layout()
  }
  $('travel').onclick = () => {
    moves = !moves
    compare = false
    show(1)
    layout()
  }

  function layout() {
    if (!plate) return
    dual = app.px >= 720 && !compare
    $('reference').hidden = !dual
    pressed('compare', compare)
    pressed('travel', moves)
    workbench.classList.toggle('split', compare)
    $('photoTitle').textContent = moves
      ? tr('Исходный путь', 'Original pen travel')
      : tr('Фотография', 'Photograph')
    $('plotLabel').textContent = compare
      ? tr('Веди по листу', 'Drag to compare')
      : moves
        ? order === 'route'
          ? tr('Короткий путь', 'Shorter path')
          : tr('Исходный путь', 'Original path')
        : tr('Оттиск', 'Print')
    if (moves && order === 'initial')
      $('photoTitle').textContent = tr('Короткий путь', 'Shorter pen travel')
    const wrap = $('proofs')
    const gap = dual ? Math.max(28, Math.min(54, wrap.clientWidth * 0.04)) : 0
    const caption = app.px < 720 ? 31 : 41
    const frame = app.px < 720 ? 23 : 33
    side = Math.max(
      16,
      Math.floor(
        Math.min(
          (wrap.clientWidth - gap) / (dual ? 2 : 1) - frame,
          wrap.clientHeight - caption - frame,
        ),
      ),
    )
    wrap.style.setProperty('--size', side + 'px')
    wrap.style.setProperty('--gutter', gap + 'px')
    for (const canvas of [plateCanvas, $('photo')]) {
      canvas.width = canvas.height = Math.round(side * Math.max(1.5, app.ratio))
    }
    if (dual) {
      const ctx = context($('photo'))
      if (moves) plan[order === 'route' ? 'initial' : 'route'].inspect(ctx)
      else ctx.drawImage(src, 0, 0, 600, 600)
    }
    plate.reset()
    dirty = true
    draw()
  }

  function context(canvas) {
    const g = canvas.getContext('2d', { alpha: false })
    const scale = canvas.width / 600
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.fillStyle = paper
    g.fillRect(0, 0, 600, 600)
    g.lineCap = 'round'
    return g
  }

  function draw() {
    if (!plate || !dirty) return
    dirty = false
    const g = context(plateCanvas)
    const colors = palettes[+ink.value]
    const thickness = +nib.value
    if (progress < 1 && get('current') < plate.count) {
      const { done, up } = plate.preview(g, colors, thickness, moves, side / 600)
      $('plotted').textContent =
        (up ? tr('Переход', 'Lift') : tr('Штрих', 'Stroke')) + ' ' + number(done + 1)
    } else {
      if (moves) plate.inspect(g)
      else plate.ready(g, colors, thickness)
      $('plotted').textContent = plate.count ? tr('Готово', 'Complete') : tr('Пусто', 'Empty')
    }
    if (compare) {
      g.save()
      g.beginPath()
      g.rect(0, 0, split * 600, 600)
      g.clip()
      g.drawImage(src, 0, 0, 600, 600)
      g.restore()
      const unit = 600 / side
      g.fillStyle = '#be4023'
      g.fillRect(split * 600 - unit, 0, 2 * unit, 600)
      g.beginPath()
      g.arc(split * 600, 300, 9 * unit, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = paper
      for (const d of [-1, 1])
        g.fillRect(split * 600 + d * 2.7 * unit - unit, 300 - 5 * unit, unit * 1.6, unit * 10)
    }
  }

  function splitAt(ev) {
    if (drag !== ev.pointerId) return
    const box = plateCanvas.getBoundingClientRect()
    split = clamp((ev.clientX - box.x) / box.width)
    dirty = true
  }
  plateCanvas.onpointerdown = ev => {
    if (!compare || drag !== null) return
    drag = ev.pointerId
    plateCanvas.setPointerCapture(drag)
    splitAt(ev)
  }
  plateCanvas.onpointermove = splitAt
  plateCanvas.onpointercancel = plateCanvas.onpointerup = () => {
    drag = null
  }
  await load(crane)
  return {
    language() {
      if (!plate) return
      metrics(get('strokes'))
      saveLabel()
      playLabel()
      layout()
    },
    draw,
    update(dt) {
      if (playing) show(progress + dt / 12, true)
    },
    resize: layout,
    pause(on) {
      if (on && playing) show(progress)
    },
    reset() {
      order = 'route'
      compare = moves = false
      split = 0.4
      mode.value = ink.value = '0'
      pitch.update(5)
      tone.update(0)
      nib.update(1.55)
      show(1)
      load(crane).catch(err => app.say(String(err)))
    },
  }
}
