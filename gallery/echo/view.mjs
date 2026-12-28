import { Reels } from './reels.mjs'
import { cuttingRoom } from './cutting-room.mjs'
import {
  circle,
  ellipse,
  title,
  txt,
  mono,
  rect,
  line,
  shape,
  clamp,
  tau,
  pad,
  gradient,
  rng,
  surface,
} from '../paint.mjs'
const ink = '#141413',
  paper = '#e6dbc1',
  white = '#fff9eb',
  gold = '#ffc751'
function burglar(g, x, y, hue, phase, isGhost) {
  g.save()
  g.translate(x, y)
  ellipse(g, 6, 13, 22, 6, '#14151466')
  const s = Math.sin(phase)
  for (const d of [-1, 1]) {
    const off = d * (6 + s * 4)
    line(
      g,
      [
        [d * 3, 2],
        [off, 12],
        [off + 4, 12],
      ],
      ink,
      8,
    )
    line(
      g,
      [
        [d * 3, 2],
        [off, 12],
        [off + 4, 12],
      ],
      hue,
      4,
    )
  }
  rect(g, -10, -15, 21, 21, ink, 7, hue, 2)
  for (let i = 0; i < 3; i++) rect(g, -9, -11 + i * 5, 18, 2.1, hue)
  circle(g, 0, -24, 14, ink, hue, 2.5)
  ellipse(g, 3, -23, 10, 5, hue)
  for (const i of [1, 8]) circle(g, i, -23, 2, ink)
  rect(g, -17, -32, 34, 4, ink, 2, hue, 1)
  rect(g, -11, -42, 21, 11, ink, 3, hue, 1.7)
  if (isGhost)
    line(
      g,
      [
        [-5, -38],
        [5, -38],
      ],
      hue,
      1.5,
    )
  g.restore()
}
export default function make(app) {
  const { a, e, g, tr } = app,
    read = app.get
  const rand = rng(245)
  const { extra, $, c } = app
  document.body.classList.add('echo')
  extra.innerHTML =
    '<div id="filmGuide" role="status"><strong id="cue"></strong><span id="filmText"></span></div>'
  let panel,
    frame = 0,
    scene = 1,
    clock = 0,
    signature = ''
  const reels = new Reels(app.vm)
  const targets = []
  function spot(id, label, x, y, radius) {
    const button = document.createElement('button')
    button.className = 'spot'
    button.type = 'button'
    button.id = id
    app.localize(() => {
      button.title = label()
      button.setAttribute('aria-label', button.title)
    })
    button.onclick = () => {
      button.blur()
      reels.walk(x(), y())
      sync()
    }
    extra.append(button)
    targets.push({ button, x, y, radius })
  }
  for (let i = 0; i < 3; i++)
    spot(
      'plate' + i,
      () => tr('Круг ', 'Plate ') + (i + 1),
      () => a['plate.x'][i],
      () => a['plate.y'][i],
      36,
    )
  spot(
    'diamond',
    () => tr('Алмаз', 'Diamond'),
    () => read('lootX'),
    () => read('lootY'),
    42,
  )
  spot(
    'meeting',
    () => tr('Место встречи', 'Rendezvous'),
    () => read('meetX'),
    () => read('meetY'),
    39,
  )
  spot(
    'exit',
    () => tr('Выход', 'Exit'),
    () => 53,
    () => 196,
    36,
  )
  const texture = surface(880, 480)
  for (let i = 0; i < 42000; i++) {
    texture.fillStyle = rand() < 0.52 ? '#fff5d416' : '#18150a19'
    texture.fillRect(rand() * 880, rand() * 480, 1 + rand() * 2.2, rand() * 1.7)
  }
  function reset() {
    reels.reset(scene)
    refresh()
  }
  function refresh() {
    scene = read('stage')
    scenes.value = String(scene)
    frame = 0
    clock = 0
    signature = ''
    sync()
    if (panel) place()
  }
  const scenes = app.select(
    'scene',
    [
      [1, () => tr('Акт I · Касса', 'Act I · The till')],
      [2, () => tr('Акт II · Архив', 'Act II · Records')],
      [3, () => tr('Акт III · Сейф', 'Act III · The vault')],
    ],
    v => {
      scene = +v
      reset()
    },
  )
  app.localize(() => scenes.setAttribute('aria-label', tr('Выбрать акт', 'Choose act')))
  const review = cuttingRoom(app, reels, refresh)
  function undo() {
    reels.undo()
    frame = 0
    sync()
  }
  function cut() {
    if (read('won')) {
      scene = (scene % 3) + 1
      scenes.value = scene
      reset()
    } else if (read('failed')) reset()
    else if (read('courier') >= 0) undo()
    else {
      reels.cut()
      frame = 0
      sync()
    }
  }
  const cutBtn = app.button('cut', () => tr('Завершить дубль', 'Cut this take'), cut, 'action')
  const go = app.button('waypoint', '', () => $(go.dataset.target)?.click())
  const wait = app.button(
    'wait',
    () => tr('Ждать', 'Wait'),
    () => {
      reels.wait()
      sync()
    },
  )
  const back = app.button('undo', () => tr('Отменить', 'Undo'), undo)
  app.hint(() =>
    tr(
      'WASD или клик по плану. Пробел — монтаж.',
      'Walk with WASD or click the plan. Space to cut.',
    ),
  )
  function place() {
    const { x0, y0, scale, phone, stretch, zoom } = panel
    for (const { button, x, y, radius } of targets) {
      const size = Math.max(34, 2 * radius * scale * app.scale * zoom)
      const u = x(),
        v = y() * stretch
      button.style.width = size + 'px'
      button.style.height = size + 'px'
      button.style.left = (x0 + (phone ? v : u) * scale) * app.scale + 'px'
      button.style.top = (y0 + (phone ? 960 - u : v) * scale) * app.scale + 'px'
    }
  }
  function sync() {
    const n = read('take'),
      gates = read('gates'),
      tick = read('tick'),
      owner = read('owner')
    const arrived =
      n < gates &&
      Math.hypot(a['actor.x'][n] - a['plate.x'][n], a['actor.y'][n] - a['plate.y'][n]) < 31
    const won = read('won'),
      failed = read('failed')
    const meeting = read('meeting'),
      departing = read('departing')
    const late = departing >= 0 && tick > departing + 15
    const returning = read('returned'),
      moving = read('moving')
    const role = e.filmingCourier(),
      relay = read('courier') >= 0
    const handed = read('exchange') >= 0
    const armed = read('armed')
    const running = read('recording')
    const key = [
      scene,
      n,
      arrived,
      won,
      failed,
      role,
      relay,
      owner,
      handed,
      meeting,
      late,
      returning,
      moving,
      armed,
      running,
      tick > 0,
    ].join()
    if (signature === key) return
    signature = key
    let cue,
      description,
      target = '',
      label = ''
    let cutText = tr('Завершить дубль', 'Cut this take')
    if (won) {
      cue = tr('Алмаз твой', 'Diamond secured')
      description =
        scene === 1
          ? tr(
              'В архиве понадобится курьер из прошлого.',
              'The archive needs a courier from a past take.',
            )
          : tr(
              'Курьер вынес единственный алмаз через выход.',
              'The courier carried the only diamond out.',
            )
      cutText = scene === 3 ? tr('Первый акт', 'First act') : tr('Следующий акт', 'Next act')
    } else if (failed) {
      cue = tr('Плёнка кончилась', 'Out of film')
      description = tr(
        'Отмени последний дубль или начни акт заново.',
        'Undo this take or restart the act.',
      )
      cutText = tr('Сначала', 'New run')
    } else if (n < gates) {
      cue = arrived
        ? tr('Круг нажат. Заверши дубль.', 'Plate held. Cut this take.')
        : tr('Встань на круг ', 'Stand on plate ') + (n + 1)
      description = arrived
        ? tr('Запись удержит дверь открытой.', 'Your recording will hold the door open.')
        : n === 0
          ? tr(
              'Нажми на круг. Остановись на нём и заверши дубль.',
              'Tap the circle, stand on it and cut the take.',
            )
          : tr(
              'Дождись двойника или сразу укажи следующий круг.',
              'Wait for the ghost or select the next plate now.',
            )
      target = 'plate' + n
      label = tr('К кругу ', 'Plate ') + (n + 1)
    } else if (role) {
      if (returning) {
        cue = tr('Курьер вернулся. Заверши дубль.', 'Courier back. Cut this take.')
        description = tr(
          'В следующем дубле передай ему алмаз.',
          'Give the courier the diamond in the next take.',
        )
      } else if (meeting < 0) {
        cue = tr('Сними путь курьера', 'Record the courier’s route')
        description = tr(
          'Нажми на голубые часы. Потом укажи выход.',
          'Tap the blue clock. Then choose the exit.',
        )
        target = 'meeting'
        label = tr('К часам', 'Meet')
      } else {
        cue = moving
          ? tr('Путь назад записывается', 'Recording the return')
          : tr('Нажми на выход', 'Choose the exit')
        description = moving
          ? tr(
              'Курьер ждёт до отметки на плёнке и идёт назад.',
              'The courier waits for the cue and heads back.',
            )
          : tr(
              'Курьер задержится у часов, пока ты найдёшь алмаз.',
              'The courier will wait here while you find the gem.',
            )
        target = 'exit'
        label = tr('К выходу', 'Exit')
      }
    } else if (!relay || owner < 0) {
      cue = tr('Забери алмаз', 'Take the diamond')
      description = relay
        ? tr(
            'Дойди до алмаза, затем передай его курьеру у часов.',
            'Reach the gem, then hand it to the courier by the clock.',
          )
        : tr(
            'Нажми на алмаз. Двойники откроют обе двери.',
            'Tap the diamond. Your ghosts will hold both doors.',
          )
      target = 'diamond'
      label = tr('К алмазу', 'Gem')
    } else if (handed) {
      cue = tr('Алмаз у курьера', 'The courier has the gem')
      description = tr('Проследи за ним до выхода.', 'Watch the courier return to the exit.')
    } else {
      cue = armed
        ? tr('Встреча у часов', 'Meeting by the clock')
        : tr('Передай алмаз у часов', 'Hand over the diamond')
      description = armed
        ? tr('Передача произойдёт при встрече.', 'The handover happens when you meet.')
        : tr(
            'Нажми на голубые часы, пока курьер ждёт.',
            'Tap the blue clock while the courier waits.',
          )
      target = 'meeting'
      label = tr('Передать', 'Pass gem')
    }
    if (!won && !failed && relay) {
      cutText = tr('Переснять', 'Retake')
      if (late && !handed) {
        cue = tr('Курьер ушёл', 'You missed the courier')
        description = tr(
          'Пересними дубль и передай алмаз раньше.',
          'Retake and hand over the gem sooner.',
        )
      }
    }
    $('viewReels').textContent = won || failed ? tr('Смотреть', 'Review') : tr('Плёнка', 'Reels')
    $('viewReels').classList.toggle('ready', !!won)
    $('cue').textContent = cue
    $('filmText').textContent = description
    cutBtn.textContent = cutText
    cutBtn.disabled = !won && !failed && (!tick || (role && !returning) || handed)
    go.dataset.target = target
    go.textContent = label || tr('Встреча', 'Meet')
    go.disabled = !target || !!won || !!failed || !!arrived || !!armed
    back.disabled = !!won || (!tick && !n)
    wait.disabled = !!won || !!failed || handed || !!returning
    wait.setAttribute('aria-pressed', String(!!running && !moving))
    c.style.cursor = won || failed || handed ? 'default' : 'crosshair'
    for (const [i, { button }] of targets.entries()) {
      button.hidden = i < 3 ? i >= gates : i === 3 ? owner >= 0 : scene === 1
      button.disabled = !!won || !!failed || handed
      button.classList.toggle('expected', button.id === target)
    }
  }
  function update(dt) {
    if (review.active()) {
      review.update(dt)
      return
    }
    frame += dt * 60
    const keys = app.keys
    while (frame >= 1) {
      frame--
      let dx =
        +(keys.has('KeyD') || keys.has('ArrowRight')) - +(keys.has('KeyA') || keys.has('ArrowLeft'))
      let dy =
        +(keys.has('KeyS') || keys.has('ArrowDown')) - +(keys.has('KeyW') || keys.has('ArrowUp'))
      if (app.phone) [dx, dy] = [-dy, dx]
      if (dx || dy || read('moving')) clock += 0.21
      reels.step(dx, dy)
    }
    sync()
  }
  reset()
  function draw(t) {
    const { w, h, phone } = app
    rect(g, 0, 0, w, h, '#171714')
    const n = read('take'),
      k = read('tick'),
      gate = read('gates')
    const head = (phone ? 60 : Math.min(83, app.py * 0.145)) / app.scale
    const foot = (phone ? 74 : Math.min(86, app.py * 0.15)) / app.scale
    const scale = Math.min(
      (w - (phone ? 42 : 90)) / (phone ? 392 : 960),
      (h - head - foot) / (phone ? 960 : 392),
    )
    const height = phone ? clamp((w - 48) / scale, 392, 840) : 392
    const stretch = height / 392,
      zoom = Math.sqrt(stretch)
    const ww = (phone ? height : 960) * scale,
      hh = (phone ? 960 : 392) * scale,
      x0 = w / 2 - ww / 2,
      y0 = head + (h - head - foot - hh) / 2
    if (
      !panel ||
      x0 !== panel.x0 ||
      y0 !== panel.y0 ||
      scale !== panel.scale ||
      phone !== panel.phone
    ) {
      panel = { x0, y0, scale, phone, stretch, zoom }
      place()
    }
    const main = tr('ВТОРОЙ ДУБЛЬ', 'SECOND TAKE')
    const top = y0 - head * 0.66
    const strip = y0 - Math.max(15, head * 0.215)
    const headingSize = phone ? (app.px < 355 ? 22 : 25) : 51
    title(g, main, phone ? 20 : x0, top, Math.min(headingSize, head * 0.57), white)
    const right = phone ? w - 23 : x0 + ww
    mono(
      g,
      tr('ДУБЛЬ ', 'TAKE ') + pad(n + 1) + ' / 05',
      right,
      top - head * 0.16,
      phone ? 11 : 15,
      gold,
      'right',
    )
    mono(
      g,
      ((720 - k) / 60).toFixed(2) + tr(' с', ' s'),
      right,
      top + head * 0.15,
      Math.min(phone ? 17 : 24, head * 0.3),
      white,
      'right',
    )
    rect(g, x0, strip, ww, 3, '#554e3e')
    rect(g, x0, strip, ww * (1 - k / 720), 3, gold)
    if (read('meeting') >= 0) {
      const from = x0 + ww * (1 - read('departing') / 720)
      const to = x0 + ww * (1 - read('meeting') / 720)
      rect(g, from, strip - 2, to - from, 7, '#78cabf', 2)
      line(
        g,
        [
          [x0 + ww * (1 - k / 720), strip - 6],
          [x0 + ww * (1 - k / 720), strip + 9],
        ],
        white,
        3,
      )
    }
    g.save()
    g.translate(x0, y0)
    g.scale(scale, scale)
    if (phone) {
      g.translate(0, 960)
      g.rotate(-Math.PI / 2)
    }
    rect(g, -12, -12, 984, height + 24, '#38362c', 2, '#bba983', 1.8)
    for (let i = 0; i < 35; i++)
      for (const y of [-9, height + 3]) rect(g, 6 + i * 27.5, y, 13, 6, '#110e0a', 1)
    rect(g, 0, 0, 960, height, paper)
    for (let i = 0; i < 960; i += 32)
      for (let j = 0; j < height; j += 32)
        rect(
          g,
          i,
          j,
          32,
          Math.min(32, height - j),
          ((i + j) / 32) % 2 ? '#e4d8ba' : '#dbccab',
          0,
          '#2d241826',
          0.8,
        )
    function boardNumber(text, u, v, size, color) {
      g.save()
      g.translate(u, v)
      if (phone) g.rotate(Math.PI / 2)
      mono(g, text, 0, 0, size, color, 'center')
      g.restore()
    }
    for (let i = 0; i < gate + 1; i++) {
      const room = 960 / (gate + 1),
        left = room * i
      rect(g, left + 17, 18, room - 34, height - 36, null, 0, '#5954416a', 1)
      for (const j of [0, 1]) {
        const py = j ? height - 48 : 20
        for (let l = 0; l < 3; l++) {
          const px = left + room * 0.5 - 51 + l * 34
          shape(
            g,
            [
              [px, py],
              [px + 27, py],
              [px + 84, py + (j ? -109 : 135)],
              [px + 49, py + (j ? -109 : 135)],
            ],
            '#fff4d63d',
          )
        }
        for (const z of [left + 24, left + room - 53]) {
          rect(g, z + 3, py + 5, 28, 26, '#17171563')
          rect(g, z, py, 28, 25, '#36372c', 1, ink, 2)
          rect(g, z + 4, py + 4, 20, 17, null, 0, paper, 1)
        }
      }
      boardNumber(
        '0' + (i + 1),
        left + room * 0.5,
        height / 2,
        phone ? 79 * zoom : 104,
        '#42362115',
      )
    }
    g.drawImage(texture.canvas, 0, 0, 960, height)
    for (let i = 0; i < gate; i++) {
      const x = a['plate.x'][i],
        y = a['plate.y'][i] * stretch,
        bar = a['plate.wall'][i],
        gap = a['plate.gap'][i] * stretch,
        open = a['plate.open'][i]
      g.setLineDash([6, 6])
      line(
        g,
        [
          [x, y],
          [bar - 36, y],
          [bar - 36, gap],
          [bar, gap],
        ],
        '#514629',
        2.4,
      )
      g.setLineDash([])
      for (const [a0, b0] of [
        [0, gap - 69 * stretch],
        [gap + 69 * stretch, height],
      ]) {
        rect(g, bar - 6, a0 + 5, 25, b0 - a0, '#0004')
        rect(g, bar - 10, a0, 20, b0 - a0, ink)
        for (let y = a0 + 3; y < b0; y += 9)
          line(
            g,
            [
              [bar - 6, y],
              [bar + 6, y],
            ],
            '#655e50',
            1,
          )
      }
      if (!open) {
        for (let y = gap - 63 * stretch; y < gap + 67 * stretch; y += 9)
          rect(g, bar - 8, y, 15, 4, ink)
        rect(g, bar - 2, gap - 70 * stretch, 4, 140 * stretch, ink)
        rect(g, bar - 14, gap - 14, 28, 28, ink, 3, gold, 2)
        boardNumber(String(i + 1), bar, gap, 15, gold)
      } else {
        for (let y of [gap - 66 * stretch, gap + 66 * stretch])
          rect(g, bar - 14, y - 4, 28, 8, gold, 1, ink, 2)
      }
      circle(g, x, y, 35 * zoom, open ? '#eee8cd' : ink, '#4d412d', 2)
      circle(g, x, y, 29 * zoom, open ? '#849075' : gold, ink, 2)
      boardNumber(String(i + 1), x, y, 21 * zoom, ink)
      if (!open && i === n) circle(g, x, y, 40 * zoom + Math.sin(t * 5) * 3, null, '#a47128', 2)
    }
    const owner = read('owner')
    if (scene > 1) {
      const x = read('meetX'),
        y = read('meetY') * stretch
      const at = read('meeting') >= 0 && k >= read('meeting') && k <= read('departing')
      circle(g, x, y, 40 * zoom, at ? '#44c4ae' : '#90d8d1', ink, 3)
      circle(g, x, y, 30 * zoom, null, '#24544b', 2)
      g.save()
      g.translate(x, y)
      g.scale(zoom, zoom)
      if (phone) g.rotate(Math.PI / 2)
      line(
        g,
        [
          [0, -19],
          [0, 0],
          [12, 7],
        ],
        ink,
        4,
      )
      g.rotate((tau * k) / 720)
      line(
        g,
        [
          [0, 5],
          [0, -25],
        ],
        '#ae351d',
        2.4,
      )
      g.restore()
      rect(g, 12, 196 * stretch - 40 * zoom, 82, 80 * zoom, '#b3c58f', 3, ink, 3)
      boardNumber(tr('ВЫХ', 'OUT'), 53, 196 * stretch, 20 * zoom, ink)
    }
    const dx = read('lootX'),
      dy = read('lootY') * stretch
    function diamond(x, y, size) {
      g.save()
      g.translate(x, y)
      g.scale(size, size)
      if (phone) g.rotate(Math.PI / 2)
      shape(
        g,
        [
          [-27, -6],
          [-15, -19],
          [15, -19],
          [27, -6],
          [0, 24],
        ],
        gold,
        white,
        2,
      )
      line(
        g,
        [
          [-27, -6],
          [27, -6],
          [0, 24],
          [-11, -6],
          [0, -19],
          [11, -6],
          [0, 24],
        ],
        ink,
        1.4,
      )
      g.restore()
    }
    circle(g, dx, dy, 44 * zoom, ink, paper, 2)
    if (owner < 0) {
      g.save()
      g.translate(dx, dy)
      g.scale(zoom, zoom)
      for (let j = 0; j < 16; j++) {
        g.rotate(tau / 16)
        line(
          g,
          [
            [0, 49],
            [0, 53 + 4 * Math.sin(t * 5 + j)],
          ],
          ink,
          1.6,
        )
      }
      g.restore()
      diamond(dx, dy, zoom)
    }
    for (let j = 0; j < n; j++) {
      const points = []
      for (let f = 0; f < 720; f += 5)
        points.push([a['film.x'][j * 720 + f], a['film.y'][j * 720 + f] * stretch])
      g.setLineDash([5, 8])
      line(g, points, '#34445b9c', 2.3)
      g.setLineDash([])
    }
    if (read('moving'))
      circle(g, read('targetX'), read('targetY') * stretch, 13 * zoom, null, '#a63426', 3)
    for (let j = 0; j <= n; j++) {
      g.save()
      g.translate(a['actor.x'][j], a['actor.y'][j] * stretch)
      g.scale(zoom, zoom)
      if (phone) g.rotate(Math.PI / 2)
      const ghost = j !== n
      if (ghost) g.globalAlpha = 0.72
      burglar(g, 0, 0, ghost ? '#a2cde1' : white, ghost ? k * 0.22 : clock, ghost)
      if (!ghost)
        shape(
          g,
          [
            [-7, -55],
            [7, -55],
            [0, -46],
          ],
          '#c44726',
          ink,
          1.5,
        )
      g.restore()
    }
    if (owner >= 0) {
      const x = a['actor.x'][owner],
        y = a['actor.y'][owner] * stretch
      diamond(x - (phone ? 0 : 30), y - (phone ? 30 * zoom : 0), 0.8 * zoom)
    }
    if (read('won') || read('failed')) {
      const passed = read('won')
      const stamp = tr(passed ? 'СНЯТО' : 'ДУБЛЬ СОРВАН', passed ? 'PRINT IT' : 'CUT')
      g.save()
      g.translate(480, height / 2)
      g.scale(zoom, zoom)
      g.rotate((phone ? Math.PI / 2 : 0) - 0.12)
      const colour = passed ? '#1f574a' : '#96301e'
      rect(g, -145, -52, 290, 104, '#f8ebcfed', 2, colour, 6)
      rect(g, -136, -43, 272, 86, null, 1, colour, 2)
      title(g, stamp, 0, -1, stamp.length > 9 ? 35 : 53, colour, 'center')
      g.restore()
    }
    g.restore()
  }
  return {
    language() {
      signature = ''
      sync()
    },
    draw,
    update,
    reset,
    resize() {
      panel = null
    },
    pause(on) {
      extra.inert = on
      app.bar.inert = on
    },
    key(code) {
      if (code === 'Space') cutBtn.click()
      if (code === 'KeyZ') back.click()
      if (code === 'KeyQ') wait.click()
      if (code === 'KeyE') go.click()
      if (code === 'KeyF') review.show()
    },
    press(p) {
      if (!panel) return
      let x = (p.x - panel.x0) / panel.scale,
        y = (p.y - panel.y0) / panel.scale
      if (panel.phone) [x, y] = [960 - y, x / panel.stretch]
      if (x >= 0 && x <= 960 && y >= 0 && y <= 392) reels.walk(x, y)
    },
    move(p) {
      if (!panel) return
      let x = (p.x - panel.x0) / panel.scale,
        y = (p.y - panel.y0) / panel.scale
      if (panel.phone) [x, y] = [960 - y, x / panel.stretch]
      c.style.cursor =
        x >= 0 &&
        x <= 960 &&
        y >= 0 &&
        y <= 392 &&
        !read('won') &&
        !read('failed') &&
        read('exchange') < 0
          ? 'crosshair'
          : 'default'
    },
  }
}
