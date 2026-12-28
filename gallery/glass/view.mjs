import { fresco } from './fresco.mjs'
import {
  circle,
  gradient,
  glow,
  line,
  mono,
  rect,
  rng,
  shape,
  surface,
  tau,
  title,
  txt,
  within,
  saveCanvas,
} from '../paint.mjs'
const gold = '#ecc981',
  white = '#ffefd2',
  slate = '#19233e'
const colors = [
  '#44526b',
  '#ff5e55',
  '#60f69a',
  '#ffde3d',
  '#549aff',
  '#fc77f4',
  '#4cf8ee',
  '#fff5dc',
]
const labels = ['', 'R', 'G', 'Y', 'B', 'M', 'C', 'W']
function rose(g, x, y, r, n, col, angle = 0) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  circle(g, 0, 0, r, null, col, 1)
  for (let i = 0; i < n; i++) {
    g.rotate(tau / n)
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(-0.39 * r, -0.32 * r, -0.14 * r, -r, 0, -r)
    g.bezierCurveTo(0.14 * r, -r, 0.39 * r, -0.32 * r, 0, 0)
    g.strokeStyle = col
    g.lineWidth = 0.85
    g.stroke()
  }
  g.restore()
}
const polygon = (x, y, r, n, angle = 0) =>
  Array.from({ length: n }, (_, i) => [
    x + r * Math.cos((i * tau) / n + angle),
    y + r * Math.sin((i * tau) / n + angle),
  ])
function backdrop(app, x, y, s) {
  const px = app.c.width / app.w
  const p = surface(app.c.width, app.c.height)
  p.scale(px, px)
  const { w, h } = app
  const rand = rng(501)
  rect(p, 0, 0, w, h, gradient(p, 0, 0, 0, h, '#10132e', '#202749', '#0a1021'))
  const unit = Math.max(36, h / 13)
  for (let i = -1; i < w / unit; i++)
    for (let j = -1; j < h / unit; j++) {
      const a = unit * (i + 0.5 * (j % 2)),
        b = unit * j
      for (let k = 0; k < 4; k++) {
        const pt = polygon(a, b, unit * 0.7, 4, tau / 8)
        shape(
          p,
          [[a, b], pt[k], pt[(k + 1) % 4]],
          ['#6a324427', '#28347a46', '#29749929', '#371d564b'][Math.floor(rand() * 4)],
          '#10142655',
          2,
        )
      }
    }
  glow(p, w / 2, h / 2, h * 0.85, '#475dbb55')
  for (const z of [-1, 1]) {
    const cx = w / 2 + z * s * 6.83
    rose(p, cx, h * 0.5, h * 0.616, 18, '#d7ad6542')
    rose(p, cx, h * 0.5, h * 0.486, 12, '#ffc47144')
  }
  for (let i = 0; i < 620; i++) circle(p, rand() * w, rand() * h, rand() * 1.1, '#ecd89551')
  if (!app.phone) {
    for (const z of [-1, 1]) {
      const cx = w / 2 + z * (w / 2 - x / 2)
      glow(p, cx, h / 2, h * 0.46, '#10152cfc')
    }
  }
  const b = 7 * s
  for (const j of [16, 9, 3])
    rect(p, x - j, y - j, b + 2 * j, b + 2 * j, j === 3 ? '#1e2c47' : '#100f20', j, null)
  for (const j of [19, 16, 6])
    rect(
      p,
      x - j,
      y - j,
      b + 2 * j,
      b + 2 * j,
      null,
      j,
      j === 16 ? gold : '#a4875c',
      j === 16 ? 2 : 1,
    )
  for (let i = 0; i < 49; i++) {
    const u = x + (i % 7) * s,
      v = y + Math.floor(i / 7) * s
    rect(
      p,
      u + 1,
      v + 1,
      s - 2,
      s - 2,
      gradient(p, u, v, u + s, v + s, rand() < 0.5 ? '#283c60' : '#273254', '#131a32'),
      5,
      '#8e98b83b',
    )
    const tile = polygon(u + s / 2, v + s / 2, s * 0.47, 4)
    shape(p, tile, null, '#8e9aca24')
    circle(p, u + s / 2, v + s / 2, s * 0.062, '#9babc038')
  }
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const u = x + i * b + (i ? 9 : -9),
        v = y + j * b + (j ? 9 : -9)
      shape(p, polygon(u, v, 16, 4), slate, gold, 2)
      circle(p, u, v, 3.8, gold)
    }
  return p.canvas
}
export default function make(app) {
  document.body.classList.add('glass')
  const { g, e, a, tr, get, $, extra } = app
  const names = app.labels(
    [
      'Рассвет',
      'Перекрёсток',
      'Пурпур',
      'Раздвоение',
      'Белый свет',
      'Близнецы',
      'Три окна',
      'Хор',
      'Фреска',
    ],
    [
      'Matins',
      'Crossing',
      'Magenta',
      'The fork',
      'White light',
      'Twins',
      'Three panes',
      'Choir',
      'Fresco',
    ],
  )
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']
  app.markup(
    extra,
    tr => `
    <div id="mirrorGrid" role="group" aria-label="${tr('Поворот зеркал', 'Mirror controls')}"></div>
    <p id="paneLesson" hidden></p>
    <div id="timeGuide" hidden><b id="arrivalTitle"></b><span id="arrivalTimes"></span><p id="timeHelp"></p></div>
    <dialog id="fresco" aria-labelledby="frescoTitle">
      <h2 id="frescoTitle"></h2>
      <div id="rosette"></div>
      <div class="frameActions"><button id="saveGlass">${tr('Сохранить', 'Save')} PNG</button><button id="closeGlass">${tr('Закрыть', 'Close')}</button><button id="newGlass" class="action"></button></div>
    </dialog>
  `,
  )
  const lesson = $('paneLesson')
  const cells = $('mirrorGrid'),
    panel = $('timeGuide'),
    picture = $('fresco')
  const board = []
  const colorNames = app.labels(
    ['', 'Красный', 'Зелёный', '', 'Синий'],
    ['', 'Red', 'Green', '', 'Blue'],
  )
  let x,
    y,
    s,
    bg,
    selected = -1,
    highlight = 0,
    announced = false,
    turnTime = 0,
    turnIndex = -1,
    focus = false
  const level = app.select(
    'room',
    names.map((_, i) => [i, () => roman[i] + ' · ' + names[i]]),
    v => start(+v),
  )
  const undo = app.button(
    'undo',
    () => tr('Назад', 'Undo'),
    () => {
      e.undo()
      focus = true
      sync()
    },
  )
  const hint = app.button(
    'clue',
    () => tr('Подсказка', 'Hint'),
    () => {
      e.hint()
      focus = true
      highlight = 2.4
      sync()
    },
  )
  const fire = app.button(
    'pulse',
    () => tr('Пустить свет', 'Send light'),
    () => {
      if (e.fire()) sync()
    },
  )
  const next = app.button(
    'advance',
    '',
    () => {
      if (get('stage') === 8) showPicture()
      else start(get('stage') + 1)
    },
    'action',
  )
  app.localize(() => level.setAttribute('aria-label', tr('Зал', 'Chamber')))
  function showPicture() {
    const count = get('cleared').toString(2).split('1').length - 1
    const canvas = fresco(get('stage'), get('cleared'), get('mastered'), tr)
    $('frescoTitle').textContent =
      count === 9
        ? tr('Все девять залов пройдены', 'All nine chambers complete')
        : tr('Лучи совпали', 'The pulses met')
    $('newGlass').textContent =
      get('stage') === 7 ? tr('Последний зал', 'Final chamber') : tr('Первый зал', 'First chamber')
    $('rosette').replaceChildren(canvas)
    $('saveGlass').onclick = () => saveCanvas(canvas, 'prism-abbey-' + count)
    picture.showModal()
  }
  $('closeGlass').onclick = () => picture.close()
  $('newGlass').onclick = () => {
    picture.close()
    start((get('stage') + 1) % 9)
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (picture.open) ev.stopImmediatePropagation()
    },
    true,
  )
  for (let i = 0; i < 49; i++) {
    const cell = document.createElement('button')
    cell.type = 'button'
    cell.id = 'tile-' + String.fromCharCode(65 + (i % 7)) + (Math.floor(i / 7) + 1)
    cell.style.gridColumn = String((i % 7) + 1)
    cell.style.gridRow = String(Math.floor(i / 7) + 1)
    cell.onclick = () => {
      focus = false
      turn(i)
    }
    cell.onpointerenter = () => {
      selected = i
    }
    cell.onpointerleave = () => {
      selected = -1
    }
    cell.onfocus = () => {
      selected = i
    }
    cell.onblur = () => {
      selected = -1
    }
    cells.append(cell)
    board.push(cell)
  }
  app.hint(() =>
    tr(
      'Поверни зеркало мышью или клавишей пробел.',
      'Click a mirror to turn it. Arrow keys and Space also work.',
    ),
  )
  function start(n) {
    e.init(n)
    $('message').hidden = true
    selected = -1
    focus = false
    highlight = 0
    turnIndex = -1
    level.value = String(n)
    announced = false
    sync()
  }
  function sync() {
    const won = !!get('complete'),
      timed = !!get('timed'),
      active = !!get('firing')
    const stage = get('stage')
    hint.disabled = won || active || (timed && !!get('aligned'))
    undo.disabled = !get('retained') || active
    undo.title =
      get('moves') > get('retained')
        ? tr('Доступны последние 256 ходов', 'The most recent 256 turns can be undone')
        : tr('Отменить ход', 'Undo the last turn')
    next.disabled = !won
    next.textContent = stage === 8 ? tr('Фреска', 'Fresco') : tr('Дальше', 'Next pane')
    fire.hidden = !timed || won
    fire.disabled = !get('ready') || active
    fire.classList.toggle('action', !!get('aligned'))
    lesson.textContent = won
      ? tr('Все окна горят. Открой следующий зал.', 'All panes lit. Open the next chamber.')
      : stage === 0
        ? tr(
            'Коснись зеркала. Направь луч в красное окно.',
            'Tap a mirror. Aim the beam at the red pane.',
          )
        : stage === 1
          ? tr(
              'Направь каждый луч в окно того же цвета.',
              'Match each beam to a pane of its colour.',
            )
          : stage === 2 || stage === 4
            ? tr('Смешай лучи в одном окне.', 'Mix the beams inside one pane.')
            : tr('Двойное зеркало разделяет свет.', 'A split mirror reflects a copy of the beam.')
    panel.hidden = !timed
    if (timed) {
      $('arrivalTitle').textContent = tr('Приход света', 'Arrival beats')
      const channels = stage === 7 ? [1, 4] : [1, 2, 4]
      $('arrivalTimes').innerHTML = channels
        .map(
          i =>
            '<b style="color:' +
            colors[i] +
            '">' +
            labels[i] +
            ' ' +
            (a.arrival[i] < 0 ? '–' : a.arrival[i]) +
            '</b>',
        )
        .join('')
      $('timeHelp').textContent = won
        ? tr('Импульсы совпали.', 'The pulses met.')
        : active
          ? tr('Свет идёт через зеркала…', 'The light is travelling…')
          : !get('ready')
            ? tr('Направь лучи в одно окно.', 'Aim the beams at one pane.')
            : get('aligned')
              ? tr('Время совпало. Пусти свет.', 'Times match. Send the light.')
              : get('mismatch')
                ? tr(
                    'Лучи не совпали. Задержи самый ранний источник.',
                    'They missed. Delay the earliest source.',
                  )
                : tr(
                    'Нажми на круглый источник. Каждый щелчок задержит его на один шаг.',
                    'Tap a round source to delay it one beat.',
                  )
    }
    for (const [i, cell] of board.entries()) {
      const type = a['tile.kind'][i]
      const source = timed && type === 3
      cell.hidden = !(type === 1 || type === 2 || source)
      cell.disabled = active
      if (cell.hidden) continue
      const position = cell.id.slice(5)
      const name =
        type === 1
          ? tr('Зеркало', 'Mirror')
          : type === 2
            ? tr('Делитель', 'Splitter')
            : colorNames[a['tile.target'][i]]
      const action = source
        ? tr('Задержка ', 'Delay ') + a['tile.delay'][i]
        : tr('Повернуть', 'Turn')
      const label = name + ' ' + position + ' · ' + action
      cell.setAttribute('aria-label', label)
      cell.title = label
    }
    if (!announced && won) {
      if (timed) showPicture()
      else
        app.say(
          stage === 6
            ? tr(
                'Цвета совпали. Дальше нужно согласовать время.',
                'Colours matched. Next, synchronise the pulses.',
              )
            : tr('Окна горят. Открой следующий зал.', 'All panes lit. Open the next chamber.'),
        )
    }
    announced = won
  }
  function update(dt) {
    if (get('firing')) {
      e.step(dt)
      if (!get('firing')) sync()
    }
  }
  function turn(i) {
    if (e.turn(i)) {
      turnIndex = i
      turnTime = app.time
      if (get('moves') === 257)
        app.say(
          tr(
            'Игра продолжается. Можно отменить последние 256 ходов.',
            'Keep playing. Undo retains the last 256 turns.',
          ),
          2750,
        )
      highlight = 0
      sync()
    }
  }
  function coords(p) {
    return within(p, x, y, s * 7, s * 7)
      ? Math.floor((p.x - x) / s) + Math.floor((p.y - y) / s) * 7
      : -1
  }
  function draw(t, dt) {
    const { w, h, phone } = app
    if (!bg) {
      s = phone ? Math.min((w - 52) / 7, (h - 174) / 7) : Math.min((h - 62) / 7, (w - 520) / 7)
      x = w / 2 - 3.5 * s
      y = h / 2 - 3.5 * s
      bg = backdrop(app, x, y, s)
      const px = app.scale
      cells.style.left = x * px + 'px'
      cells.style.top = y * px + 'px'
      cells.style.width = cells.style.height = 7 * s * px + 'px'
      lesson.style.top = (y + 7 * s + Math.min(101, y * 0.79)) * px + 'px'
      panel.classList.toggle('stacked', phone)
      panel.style.left = (phone ? w / 2 : w - x / 2) * px + 'px'
      panel.style.top = (phone ? y + 7 * s + (h - y - 7 * s) * 0.56 : h / 2) * px + 'px'
      panel.style.width = (phone ? w * 0.95 : x * 0.84) * px + 'px'
    }
    g.drawImage(bg, 0, 0, w, h)
    highlight -= dt
    const stage = get('stage'),
      cx = x / 2,
      moves = get('moves'),
      par = get('perfect')
    const timed = !!get('timed')
    const status = get('locked') + ' / ' + get('required') + tr(' окон', ' panes')
    const line1 = tr('Ходов ', 'Turns ') + moves + '   ·   ' + tr('цель ', 'par ') + par
    lesson.hidden = !phone || timed
    if (phone) {
      if (h - 7 * s > 280 && !timed) rose(g, w / 2, y - 119, 26, 8, gold, t * 0.04)
      title(g, roman[stage] + '   ' + names[stage], w / 2, y - 61, 23, white, 'center')
      if (!timed)
        mono(
          g,
          line1 + '     ' + status,
          w / 2,
          y + 7 * s + Math.min(53, y * 0.51),
          14,
          gold,
          'center',
        )
    } else {
      rose(g, cx, h / 2 - 139, 55, 8, gold, t * 0.042)
      title(g, roman[stage], cx, h / 2 - 24, 28, gold, 'center')
      title(
        g,
        names[stage],
        cx,
        h / 2 + 23,
        Math.min(34, ((x - 52) / names[stage].length) * 1.52),
        white,
        'center',
      )
      mono(g, line1, cx, h / 2 + 88, 14, gold, 'center')
      mono(g, status, cx, h / 2 + 118, 14, white, 'center')
      for (let j = 0; j < 9; j++)
        shape(
          g,
          polygon(cx + (j - 4) * 22, h / 2 + 177, 6, 4),
          (get('mastered') >> j) & 1 ? gold : (get('cleared') >> j) & 1 ? '#8f826b' : null,
          j === stage ? white : gold,
          1.3,
        )
      if (!timed) {
        const intro =
          stage < 2
            ? tr(
                ['Поверни зеркала.', 'Направь лучи', 'к окнам в тон.'],
                ['Turn the mirrors.', 'Send each beam', 'to its own colour.'],
              )
            : stage === 2 || stage === 4
              ? tr(
                  ['Смешивай лучи', 'в одном окне.', 'Цвет должен совпасть.'],
                  ['Mix the beams', 'inside one pane.', 'Match its colour.'],
                )
              : tr(
                  ['Двойное зеркало', 'пропускает луч', 'и отражает копию.'],
                  ['A split mirror', 'passes a beam on', 'and reflects a copy.'],
                )
        const rx = w - cx
        for (let j = 0; j < 3; j++)
          title(g, intro[j], rx, h / 2 - 130 + 29 * j, Math.min(21, x / 15), white, 'center')
        for (const [j, color] of [1, 2, 4, 5, 7].entries()) {
          const u = rx - 69,
            v = h / 2 - 10 + j * 35
          circle(g, u, v, 7, colors[color])
          const mixing = ['R', 'G', 'B', 'R + B', 'R + G + B'][j]
          mono(g, mixing, u + 19, v, 14, gold)
        }
      }
    }
    const cx0 = i => x + ((i % 7) + 0.5) * s,
      cy0 = i => y + (0.5 + Math.floor(i / 7)) * s
    const dirs = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]
    for (let k = 0; k < 196; k++) {
      const col = a.light[k]
      if (!col) continue
      const i = k >> 2,
        u = cx0(i),
        v = cy0(i),
        [dx, dy] = dirs[k & 3]
      let len = s
      if ((i % 7) + dx < 0 || (i % 7) + dx > 6 || v + dy * s < y || v + dy * s >= y + s * 7)
        len *= 0.46
      const pts = [
        [u, v],
        [u + dx * len, v + dy * len],
      ]
      for (const [width, alpha] of [
        [0.28, '16'],
        [0.15, '40'],
        [0.063, 'ef'],
      ])
        line(g, pts, colors[col] + alpha, s * width)
      line(g, pts, '#ffffffcd', 1.25)
      const p = timed ? get('beat') - a.departure[k] : (t * 1.52 + k * 0.713) % 1
      if (!timed || (get('firing') && p >= 0 && p <= 1)) {
        if (timed) glow(g, u + dx * p * len, v + dy * p * len, s * 0.37, '#ffffaae8')
        circle(g, u + dx * p * len, v + dy * p * len, timed ? s * 0.115 : 2.4, '#ffffff')
      }
    }
    for (let i = 0; i < 49; i++) {
      const kind = a['tile.kind'][i]
      if (!kind) continue
      const u = cx0(i),
        v = cy0(i),
        way = a['tile.way'][i],
        col = a['tile.target'][i]
      const active =
        col && a['tile.received'][i] === col && (!timed || kind === 3 || get('complete'))
      g.save()
      g.translate(u, v)
      g.scale(s / 82, s / 82)
      if (kind < 3) {
        if (selected === i || (focus && i === get('cursor'))) {
          circle(
            g,
            0,
            0,
            37,
            '#d5a8562b',
            highlight > 0 && i === get('cursor') ? '#fff' : gold,
            2.7,
          )
          if (highlight > 0) glow(g, 0, 0, 61, '#ffeeabcd')
        }
        circle(g, 0, 0, 30, '#1b2439ac', '#c3a773', 1.3)
        for (let j = 0; j < 8; j++) {
          g.rotate(tau / 8)
          circle(g, 0, -30, 2, gold)
        }
        let angle = ((way ? -1 : 1) * tau) / 8
        if (turnIndex === i)
          angle -= ((Math.sign(angle) * tau) / 4) * (1 - Math.min(1, (t - turnTime) / 0.146))
        g.rotate(angle)
        rect(
          g,
          -36,
          -6,
          72,
          12,
          gradient(g, 0, -6, 0, 6, '#76b2c7', '#f7fcfc', '#477d97'),
          4,
          gold,
          1,
        )
        if (kind === 2)
          line(
            g,
            [
              [-30, 0],
              [30, 0],
            ],
            slate,
            3.2,
          )
        for (let j of [-35, 35]) circle(g, j, 0, 5, gold, slate, 1.6)
      } else {
        if (kind === 3 || active) glow(g, 0, 0, 58, colors[col] + '9d')
        if (kind === 3) {
          g.rotate((tau * way) / 4)
          shape(
            g,
            [
              [39, 0],
              [20, -12],
              [20, 12],
            ],
            colors[col],
          )
          circle(g, 0, 0, 26, colors[col], gold, 2)
          g.rotate((-tau * way) / 4)
          mono(g, labels[col], 0, timed ? -6 : 0, 18, slate, 'center')
          if (timed) {
            mono(g, '+' + a['tile.delay'][i], 0, 11, 15, slate, 'center')
            if (selected === i || (focus && i === get('cursor')))
              circle(g, 0, 0, 34, null, white, 3)
          }
        } else {
          shape(g, polygon(0, 0, 36, 8, tau / 16), slate, gold, 2)
          for (let j = 0; j < 8; j++) {
            g.rotate(tau / 8)
            shape(
              g,
              [
                [0, -12],
                [6, -23],
                [0, -30],
                [-6, -23],
              ],
              colors[col] + (active ? 'ff' : '87'),
            )
          }
          circle(g, 0, 0, 15, active ? colors[col] : slate, colors[col], 1.6)
          mono(g, labels[col], 0, 0, 15, active ? slate : colors[col], 'center')
        }
      }
      g.restore()
    }
  }
  start(0)
  return {
    language() {
      sync()
    },
    draw,
    update,
    pause(on) {
      app.bar.inert = on
      cells.inert = on
    },
    reset: () => start(get('stage')),
    resize() {
      bg = null
    },
    press(p) {
      focus = false
      turn(coords(p))
    },
    move(p) {
      selected = coords(p)
      app.c.style.cursor =
        selected >= 0 && [1, 2].includes(a['tile.kind'][selected]) ? 'pointer' : ''
    },
    key(k, ev) {
      if (ev?.target?.closest('#mirrorGrid button')) {
        if (k === 'Space') ev.target.click()
        if (k === 'Space' || k === 'Enter') return
      }
      if (k === 'Space') turn(get('cursor'))
      if (k === 'Enter' && !next.disabled) next.click()
      if (k.startsWith('Arrow')) {
        e.select(/Right|Down/.test(k) ? 1 : -1)
        focus = true
      }
    },
  }
}
