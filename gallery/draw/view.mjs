import {
  rect,
  circle,
  ellipse,
  shape,
  line,
  txt,
  title,
  mono,
  clamp,
  within,
  download,
} from '../paint.mjs'
import { saveWeights, loadWeights } from '../../src/index.mjs'
import {
  WIDTH,
  HEIGHT,
  svg,
  polygon,
  palette,
  labelStyle,
  routeColour,
  routeBadge,
} from './sheet.mjs'
import { inspectFlow } from './project.mjs'
import { pathPanel, projectPanel } from './panels.mjs'
const navy = '#1b2c4a',
  dim = '#566475'
const even = n => Math.round(n / 2) * 2
const four = n => Math.round(n / 4) * 4
export default function make(app) {
  document.body.classList.add('draft')
  const { vm, e, a, g, tr, get } = app
  let drawing = [],
    active = [],
    links = [],
    history = []
  let focus = -1,
    from = -1,
    mode = 'pen',
    show = true
  let frame,
    pointer = null,
    selected = -1,
    dirty = true,
    reroute = true,
    upload = 0,
    overlay = null,
    analysis = null,
    summaryButton = null
  const labels = app.labels(
    ['Овал', 'Прямоугольник', 'Ромб', 'Треугольник'],
    ['Ellipse', 'Rectangle', 'Diamond', 'Triangle'],
  )
  function feed(item) {
    item.data.forEach(([x, y], i) => {
      a['pen.x'][i] = x
      a['pen.y'][i] = y
    })
    return e.classify(item.data.length)
  }
  function change(index) {
    overlay = analysis = null
    focus = index
    const item = drawing[index]
    for (const btn of [...controls, editLabel, erase]) btn.disabled = !item
    if (item) feed(item)
    controls.forEach((b, i) => b.classList.toggle('active', item?.k === i))
    dirty = true
  }
  function checkpoint(withModel = false) {
    return {
      items: drawing.map(o => ({ ...o })),
      links: links.map(({ src, dst }) => ({ src, dst })),
      focus,
      show,
      model: withModel
        ? {
            data: saveWeights(vm, 'Sketch'),
            momentum: a.Sketch_velocity.slice(),
            corrections: get('corrections'),
          }
        : null,
    }
  }
  function remember(before = checkpoint()) {
    upload++
    overlay = analysis = null
    history.push(before)
    // Project imports bring fresh pen traces. Bound the total sample count
    // retained by undo while sharing unchanged strokes between snapshots.
    const distinct = new Set()
    let count = 0
    for (let i = history.length - 1; i >= 0; i--) {
      for (const row of history[i].items)
        if (!distinct.has(row.data)) {
          distinct.add(row.data)
          count += row.data.length
        }
      if (count > 32768 || history.length - i > 80) {
        history.splice(0, i + 1)
        break
      }
    }
    undo.disabled = false
  }
  const put = (i, o) => e.place(i, o.k, o.x, o.y, o.w, o.h)
  function sync() {
    overlay = analysis = null
    e.clearSheet()
    drawing.forEach((o, i) => {
      if (!put(i, o)) throw Error('Invalid diagram layout')
    })
    reroute = dirty = true
  }
  function routeAll() {
    if (!reroute) return
    for (const edge of links) {
      const n = e.route(edge.src, edge.dst)
      if (!n) throw Error('Connector unavailable')
      edge.path = Array.from({ length: n }, (_, i) => [a.viaX[i], a.viaY[i]])
    }
    reroute = false
  }
  const controls = labels.map((_, k) =>
    app.button(
      'shape' + k,
      () => labels[k],
      () => {
        const item = drawing[focus]
        if (!item) return
        remember(checkpoint(true))
        feed(item)
        e.correct(k, item.data.length)
        item.k = k
        put(focus, item)
        reroute = true
        change(focus)
      },
    ),
  )
  function tool(next) {
    overlay = null
    mode = next
    from = -1
    active = []
    pointer = null
    for (const [button, name] of [
      [edit, 'move'],
      [wire, 'wire'],
    ]) {
      button.classList.toggle('active', mode === name)
      button.setAttribute('aria-pressed', String(mode === name))
    }
    app.c.style.cursor = mode === 'move' ? 'move' : mode === 'wire' ? 'pointer' : 'crosshair'
    dirty = true
  }
  const edit = app.button(
    'edit',
    () => tr('Двигать', 'Move'),
    () => tool(mode === 'move' ? 'pen' : 'move'),
  )
  const wire = app.button(
    'connect',
    () => tr('Стрелка', 'Connect'),
    () => tool(mode === 'wire' ? 'pen' : 'wire'),
  )
  const dlg = document.createElement('dialog')
  dlg.id = 'caption'
  app.markup(
    dlg,
    tr => `<form method="dialog"><label>${tr('Подпись блока', 'Block label')} <input id="label" maxlength="28" autocomplete="off"></label>
    <div><button type="button" id="cancel">${tr('Отмена', 'Cancel')}</button><button id="apply" class="action">${tr('Сохранить', 'Save')}</button></div></form>`,
  )
  document.body.append(dlg)
  const input = dlg.querySelector('input')
  dlg.onkeydown = ev => ev.stopPropagation()
  dlg.querySelector('#cancel').onclick = () => dlg.close()
  dlg.querySelector('form').onsubmit = () => {
    const label = input.value
      .trim()
      .toWellFormed()
      .replace(/[\x00-\x1f\ufffe\uffff]/g, '')
    if (label !== drawing[focus].label) {
      remember()
      drawing[focus].label = label
      dirty = true
    }
  }
  const editLabel = app.button(
    'rename',
    () => tr('Подпись', 'Label'),
    () => {
      input.value = drawing[focus].label
      dlg.showModal()
      input.select()
    },
  )
  const trace = app.button(
    'sketch',
    () => tr('Эскиз', 'Ink'),
    b => {
      show = !show
      b.classList.toggle('active', show)
      b.setAttribute('aria-pressed', String(show))
      dirty = true
    },
  )
  const erase = app.button(
    'erase',
    () => tr('Удалить', 'Delete'),
    () => {
      if (focus < 0) return
      remember()
      drawing.splice(focus, 1)
      links = links
        .filter(o => o.src !== focus && o.dst !== focus)
        .map(({ src, dst }) => ({
          src: src > focus ? src - 1 : src,
          dst: dst > focus ? dst - 1 : dst,
        }))
      from = -1
      sync()
      change(drawing.length - 1)
    },
  )
  app.button(
    'blank',
    () => tr('Очистить', 'Clear'),
    () => {
      if (drawing.length) remember()
      drawing = []
      links = []
      tool('pen')
      sync()
      change(-1)
    },
  )
  function restoreSheet(before) {
    upload++
    if (before.model) {
      loadWeights(vm, 'Sketch', before.model.data)
      a.Sketch_velocity.set(before.model.momentum)
      e.corrections.value = before.model.corrections
    }
    drawing = before.items
    links = before.links
    show = before.show
    trace.classList.toggle('active', show)
    trace.setAttribute('aria-pressed', String(show))
    tool('pen')
    sync()
    change(before.focus)
    undo.disabled = !history.length
  }
  const undo = app.button(
    'undo',
    () => tr('Назад', 'Undo'),
    () => {
      if (history.length) restoreSheet(history.pop())
    },
  )
  app.button(
    'export',
    'SVG ↓',
    () => {
      routeAll()
      download(svg(drawing, links), 'shape-school.svg', 'image/svg+xml')
    },
    'action',
  )
  app.button(
    'weights',
    () => tr('Модель ↓', 'Model ↓'),
    () => download(saveWeights(vm, 'Sketch'), 'shapes.vyn'),
  )
  app.upload(
    'loadModel',
    () => tr('Модель…', 'Model…'),
    '.vyn',
    async f => {
      const token = ++upload
      if (f.size > 100000) throw Error('Oversize model')
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (token !== upload) return
      if (bytes[4] !== 32) throw Error(tr('Выбери модель в формате f32', 'Choose an f32 model'))
      const before = checkpoint(true)
      loadWeights(vm, 'Sketch', bytes)
      e.corrections.value = 0
      remember(before)
      change(focus)
      app.say(tr('Модель загружена', 'Model loaded'))
    },
  )
  function appendExit(src) {
    const w = 208,
      h = 96
    if (links.length >= 192 || !e.suggestExit(src, w, h)) return -1
    const x = get('proposedX'),
      y = get('proposedY')
    const data = Array.from({ length: 72 }, (_, i) => [
      0.5 + 0.5 * Math.cos((i * Math.PI) / 36),
      0.5 + 0.5 * Math.sin((i * Math.PI) / 36),
    ])
    const item = { x, y, w, h, k: 0, label: tr('Выход', 'End'), data }
    const dst = drawing.length
    if (!put(dst, item)) return -1
    remember()
    drawing.push(item)
    links.push({ src, dst })
    reroute = true
    tool('pen')
    change(dst)
    routeAll()
    return dst
  }
  const paths = pathPanel(app, {
    current() {
      routeAll()
      return { items: drawing, links, focus }
    },
    appendExit,
    highlight(report) {
      tool('pen')
      change(report.origin)
      overlay = report
      dirty = true
    },
  })
  const showPaths = app.button('paths', () => tr('Пути', 'Paths'), paths)
  const project = projectPanel(app, {
    capture: () => checkpoint(true),
    restore(data) {
      remember(checkpoint(true))
      restoreSheet(data)
    },
  })
  app.button('sheet-file', () => tr('Проект', 'Project'), project)
  function reset() {
    upload++
    e.train(2800)
    drawing = []
    history = []
    links = [
      { src: 0, dst: 1 },
      { src: 1, dst: 2 },
      { src: 2, dst: 3 },
      { src: 3, dst: 1 },
    ]
    undo.disabled = true
    tool('pen')
    show = true
    trace.classList.add('active')
    trace.setAttribute('aria-pressed', 'true')
    for (const [k, x, y, w, h, label] of [
      [0, 76, 108, 264, 156, tr('Идея', 'Idea')],
      [1, 472, 92, 288, 188, tr('Черновик', 'Draft')],
      [2, 850, 338, 288, 240, tr('Готово?', 'Ready?')],
      [3, 216, 456, 328, 252, tr('Правки', 'Revise')],
    ]) {
      e.sample(k, 0.08)
      const data = Array.from({ length: 72 }, (_, i) => [a['pen.x'][i], a['pen.y'][i]])
      const item = { x, y, w, h, label, data }
      item.k = feed(item)
      drawing.push(item)
    }
    sync()
    change(0)
  }
  function draw() {
    if (!dirty) return
    dirty = false
    routeAll()
    showPaths.disabled = !drawing.length
    if (!analysis) analysis = inspectFlow(vm, links, Math.max(0, focus))
    const { w, h, phone } = app
    rect(g, 0, 0, w, h, '#e5e9e9')
    const pw = phone
      ? Math.min(w - 24, ((h - 241) * WIDTH) / HEIGHT)
      : Math.min(((h - 101) * WIDTH) / HEIGHT, w - 444)
    const ph = (pw * HEIGHT) / WIDTH,
      u = phone ? (w - pw) / 2 : (w - pw - 364) / 2,
      spare = phone ? Math.max(0, Math.min(175, h - ph - 241)) : 0,
      v = phone ? 9 + spare * 0.18 : (h - ph) / 2
    frame = { x: u, y: v, w: pw, h: ph }
    const scale = pw / WIDTH
    g.save()
    g.shadowColor = '#202f461f'
    g.shadowBlur = 22
    g.shadowOffsetY = 5
    rect(g, u, v, pw, ph, '#fffef7')
    g.restore()
    g.save()
    g.translate(u, v)
    g.scale(scale, scale)
    g.beginPath()
    g.rect(0, 0, WIDTH, HEIGHT)
    g.clip()
    for (let i = 40; i < WIDTH; i += 40)
      for (let j = 40; j < HEIGHT; j += 40) circle(g, i, j, 1.3 / scale, '#99a5a855')
    for (const [j, { path }] of links.entries()) {
      const flags = overlay?.edges[j],
        tone = routeColour(flags, navy)
      if (flags?.cycle) g.setLineDash([14, 8])
      line(g, path, tone, flags?.chosen ? 8 : phone ? 5.25 : 4)
      if (flags?.cycle) g.setLineDash([])
      const [x, y] = path.at(-1),
        [u, v] = path.at(-2)
      const dx = Math.sign(x - u),
        dy = Math.sign(y - v)
      shape(
        g,
        [
          [x, y],
          [x - dx * 14 - dy * 7, y - dy * 14 + dx * 7],
          [x - dx * 14 + dy * 7, y - dy * 14 - dx * 7],
        ],
        tone,
      )
    }
    for (const [i, o] of drawing.entries()) {
      const { x, y, w: b, h: d } = o
      const flags = overlay?.nodes[i],
        color = routeColour(flags, palette[o.k]),
        lw = flags?.chosen ? 7 : phone ? 5.25 : 4
      if (show)
        line(
          g,
          o.data.map(([ux, uy]) => [x + b * ux, y + d * uy]),
          '#5a738573',
          2.4,
        )
      if (o.k === 0) ellipse(g, x + b / 2, y + d / 2, b / 2, d / 2, color + '17', 0, color, lw)
      else if (o.k === 1) rect(g, x, y, b, d, color + '17', 0, color, lw)
      else shape(g, polygon(o), color + '17', color, lw)
      if (o.label) {
        const label = labelStyle(o)
        const size = phone ? Math.min(label.size * 1.35, d * 0.32) : label.size
        g.font = '800 ' + size + 'px Manrope,sans-serif'
        g.fillStyle = navy
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(o.label, label.x, label.y, label.maxWidth)
      }
      if (flags?.chosen) {
        const index = overlay.path.indexOf(i)
        const [cx, cy] = routeBadge(o)
        circle(g, cx, cy, 22, '#06715b', '#fffef7', 4)
        txt(g, String(index + 1), cx, cy, 24, '#ffffff', 'center')
      }
      if (i === focus || i === from) {
        g.setLineDash([12, 6])
        rect(g, x - 9, y - 9, b + 18, d + 18, null, 0, i === from ? '#0c846c' : navy, 2.4)
        g.setLineDash([])
        if (mode === 'move') rect(g, x + b - 9, y + d - 9, 24, 24, '#fff', 1, navy, 3)
      }
    }
    if (!drawing.length && !active.length)
      title(g, tr('Нарисуй фигуру', 'Draw a shape'), WIDTH / 2, HEIGHT / 2, 77, navy, 'center')
    if (active.length) line(g, active, navy, 3 / scale)
    g.restore()
    const l = phone ? u : u + pw + 46,
      y = phone ? v + ph + 14 : v
    if (!phone) {
      title(g, tr('Чертёжная', 'Shape School'), l, y + 45, 46, navy)
      if (tr(true, false)) title(g, 'доска', l, y + 88, 45, navy)
    }
    const dy = phone ? y + 12 + spare * 0.11 : y + 146
    const count = get('corrections')
    mono(
      g,
      tr('Блоки ', 'Blocks ') +
        drawing.length +
        tr(' · стрелки ', ' · links ') +
        links.length +
        tr(' · правки ', ' · edits ') +
        count,
      l,
      dy,
      phone ? 15 : 13,
      dim,
    )
    const span = phone ? pw : 303
    for (let i = 0; i < 4; i++) {
      const row = dy + (phone ? 26 + spare * 0.08 : 53) + i * (phone ? 23 + spare * 0.11 : 48)
      const num = focus < 0 ? 0 : a.guess[i]
      txt(g, labels[i], l, row, 15, palette[i])
      const offset = tr(153, 101),
        rw = span - offset - 49
      rect(g, l + offset, row - 4, rw, 8, '#cbd4da', 4)
      if (num > 0.005) rect(g, l + offset, row - 4, rw * num, 8, palette[i], 4)
      mono(g, num.toFixed(2), l + span, row, phone ? 15 : 13, navy, 'right')
    }
    const lines =
      mode === 'wire'
        ? tr(
            [
              from < 0 ? 'Выбери начальный блок.' : 'Теперь выбери конечный блок.',
              'Повтори пару, чтобы убрать стрелку.',
            ],
            [
              from < 0 ? 'Select the starting block.' : 'Now select the destination.',
              'Repeat a pair to remove its arrow.',
            ],
          )
        : mode === 'move'
          ? tr(
              ['Перетащи блок или правый нижний угол.', 'Стрелки обойдут остальные блоки.'],
              ['Drag a block or its lower right handle.', 'Arrows route around the other blocks.'],
            )
          : tr(
              ['Нарисуй фигуру одним жестом.', 'Исправь ответ или добавь стрелку.'],
              ['Draw in one stroke.', 'Correct the shape or connect two blocks.'],
            )
    const hintY = dy + (phone ? 121 + spare * 0.48 : 254)
    lines.forEach((s, i) => txt(g, s, l, hintY + i * (phone ? 20 : 26), 15, navy))
    summaryButton = null
    const summary = overlay ?? analysis
    if (drawing.length) {
      const py = hintY + (phone ? 55 + spare * 0.08 : 76)
      summaryButton = [l, py - 16, span, 34]
      const blocked = overlay ? !overlay.path.length : summary.stranded > 0
      const label = overlay
        ? overlay.path.length
          ? tr('Переходов · ', 'Steps · ') + (overlay.path.length - 1)
          : tr('Пути нет', 'No path')
        : blocked
          ? tr('Без выхода · ', 'No exit · ') + summary.stranded + ' / ' + drawing.length
          : tr('Выходов · ', 'Ends · ') + summary.exits
      rect(g, l, py - 16, span, 34, blocked ? '#f8e8d0' : '#d7efe5', 6)
      txt(g, label, l + 10, py + 1, phone ? 15 : 13, blocked ? '#87421b' : '#165a48')
      txt(
        g,
        overlay ? tr('Закрыть маршрут', 'Hide route') : tr('Проверить пути', 'Check paths'),
        l + span - 10,
        py + 1,
        phone ? 15 : 12,
        navy,
        'right',
      )
    }
  }
  const pos = p => [
    clamp(((p.x - frame.x) * WIDTH) / frame.w, 0, WIDTH),
    clamp(((p.y - frame.y) * HEIGHT) / frame.h, 0, HEIGHT),
  ]
  function press(p) {
    if (summaryButton && within(p, ...summaryButton) && !pointer && !active.length) {
      if (overlay) {
        overlay = null
        dirty = true
      } else paths()
      return
    }
    if (!within(p, frame.x, frame.y, frame.w, frame.h) || pointer || active.length) return
    if (overlay) {
      overlay = null
      dirty = true
    }
    const [x, y] = pos(p)
    const id = drawing.findLastIndex(o => within({ x, y }, o.x, o.y, o.w, o.h))
    if (mode === 'wire') {
      if (id < 0 || id === from) {
        from = -1
        change(id)
        return
      }
      if (from < 0) {
        from = id
        change(id)
        return
      }
      const i = links.findIndex(o => o.src === from && o.dst === id)
      if (i < 0 && links.length >= 192) {
        app.say(tr('Лимит в 192 стрелки', 'Up to 192 links'))
        return
      }
      remember()
      if (i < 0) links.push({ src: from, dst: id })
      else links.splice(i, 1)
      from = -1
      reroute = true
      change(id)
      return
    }
    if (mode === 'move') {
      const current = drawing[focus]
      const handle =
        current &&
        Math.hypot(current.x + current.w - x, current.y + current.h - y) <
          Math.min((14 * WIDTH) / frame.w, Math.min(current.w, current.h) * 0.36)
      if (!handle) change(id)
      const o = drawing[focus]
      if (o)
        pointer = { x: x - o.x, y: y - o.y, handle, before: checkpoint(), moved: false, id: p.id }
      return
    }
    active = [[x, y]]
    selected = id
    dirty = true
  }
  function drag(p) {
    const [x, y] = pos(p)
    if (pointer && pointer.id === p.id && drawing[focus]) {
      const o = drawing[focus],
        next = { ...o }
      if (pointer.handle) {
        next.w = four(clamp(x - o.x, 32, 1180 - o.x))
        next.h = even(clamp(y - o.y, 32, 800 - o.y))
      } else {
        next.x = even(clamp(x - pointer.x, 20, 1180 - o.w))
        next.y = even(clamp(y - pointer.y, 20, 800 - o.h))
      }
      if (next.x === o.x && next.y === o.y && next.w === o.w && next.h === o.h) return
      if (!put(focus, next)) return
      drawing[focus] = next
      pointer.moved = true
      reroute = dirty = true
    } else if (active.length && active.length < 512) {
      const [u, v] = active.at(-1)
      if (Math.hypot(x - u, y - v) > 2) {
        active.push([x, y])
        dirty = true
      }
    }
  }
  function release(p) {
    if (pointer) {
      if (pointer.id !== p.id) return
      drag(p)
      if (pointer.moved) remember(pointer.before)
      pointer = null
      return
    }
    if (!active.length) return
    drag(p)
    const points = active
    active = []
    dirty = true
    const xs = points.map(p => p[0]),
      ys = points.map(p => p[1])
    const x0 = Math.min(...xs),
      y0 = Math.min(...ys)
    const width = Math.max(...xs) - x0,
      height = Math.max(...ys) - y0
    if (width < 24 || height < 20 || points.length < 5) {
      change(selected)
      return
    }
    if (drawing.length >= 96) {
      app.say(tr('На листе уже 96 фигур', 'This page holds 96 shapes'))
      return
    }
    const w = four(clamp(width, 32, 1160)),
      h = even(clamp(height, 32, 780))
    const x = even(clamp(x0, 20, 1180 - w)),
      y = even(clamp(y0, 20, 800 - h))
    // Resample by arc length. A slow corner must not outweigh a fast edge.
    const normalized = points.map(([u, v]) => [(u - x0) / width, (v - y0) / height])
    const lengths = [0]
    for (let i = 1; i < points.length; i++)
      lengths[i] =
        lengths[i - 1] +
        Math.hypot(normalized[i][0] - normalized[i - 1][0], normalized[i][1] - normalized[i - 1][1])
    const data = []
    for (let i = 0, j = 1; i < 128; i++) {
      const p = (lengths.at(-1) * i) / 127
      while (j < lengths.length - 1 && lengths[j] < p) j++
      const f = (p - lengths[j - 1]) / (lengths[j] - lengths[j - 1])
      data.push(normalized[j].map((v, k) => v * f + normalized[j - 1][k] * (1 - f)))
    }
    const item = { x, y, w, h, data, label: '' }
    item.k = feed(item)
    if (!put(drawing.length, item)) {
      app.say(
        tr('Оставь место между блоками для стрелок.', 'Leave space between blocks for connectors.'),
      )
      change(focus)
      return
    }
    remember()
    drawing.push(item)
    reroute = true
    change(drawing.length - 1)
  }
  reset()
  return {
    language() {
      dirty = true
    },
    draw,
    press,
    move: drag,
    release,
    reset,
    resize() {
      dirty = true
    },
    get items() {
      return drawing
    },
    get links() {
      routeAll()
      return links
    },
    get frame() {
      return frame
    },
  }
}
