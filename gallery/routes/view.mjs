import { rect, circle, line, txt, mono, clamp, surface, rng, download, within } from '../paint.mjs'
const dark = '#163747',
  cream = '#f2f1e7',
  mint = '#9affa1',
  muted = '#a3bfca',
  palette = ['#174add', '#bd431e', '#706d64']
const id = i => 'ABCDEFGHI'[i]
export default function make(app) {
  document.body.classList.add('route')
  const { a, e, g, get, tr } = app
  let chosen = 6,
    drag = false,
    bg = null,
    area,
    hit = [],
    timer = 0,
    running = false,
    previous = null
  const stop = app.select(
    'stop',
    Array.from({ length: 9 }, (_, i) => [i, () => tr('Дом ', 'Stop ') + id(i)]),
    v => select(+v),
  )
  const due = app.range(
    'due',
    () => tr('Срок', 'Due'),
    1,
    60,
    13,
    1,
    v => {
      replan(() => e.deadline(chosen, v))
    },
    v => v + tr(' мин', ' min'),
  )
  const fleet = app.select(
    'fleet',
    [
      [2, () => tr('2 курьера', '2 riders')],
      [1, () => tr('1 курьер', '1 rider')],
    ],
    v => {
      replan(() => e.riders(+v))
    },
  )
  app.localize(() => {
    stop.setAttribute('aria-label', tr('Адрес доставки', 'Delivery stop'))
  })
  app.localize(() => {
    fleet.setAttribute('aria-label', tr('Число курьеров', 'Number of riders'))
  })
  const bridgeNames = app.labels(['Север', 'Центр', 'Юг'], ['North', 'Centre', 'South'])
  const bridges = bridgeNames.map((_, i) =>
    app.button(
      'bridge' + i,
      () => bridgeNames[i],
      () => bridge(i),
    ),
  )
  const dispatch = app.button('dispatch', '', () => play(!running), 'action')
  const minute = app.button(
    'minute',
    () => tr('+1 мин', '+1 min'),
    () => step(1),
  )
  const jump = app.button(
    'jump',
    () => tr('+5 мин', '+5 min'),
    () => step(5),
  )
  app.button('day', '↶ 09:00', () => {
    play(false)
    e.restart()
    previous = null
    refresh()
  })
  app.button(
    'track',
    () => tr('Путь ↓', 'Trace ↓'),
    () => {
      const csv = ['minute,rider,x,y,phase']
      for (let i = 0; i <= get('duration'); i++)
        for (let r = 0; r < 2; r++)
          csv.push([i, r + 1, ...position(r, i), i <= get('now') ? 'actual' : 'planned'].join(','))
      download(csv.join('\r\n') + '\r\n', 'rider-trace.csv', 'text/csv')
    },
  )
  app.button(
    'export',
    'CSV ↓',
    () => {
      const csv = ['id,x,y,deadline,rider,order,arrival,completion,status,as_of']
      for (let i = 0; i < 9; i++) {
        const r = a['stop.rider'][i]
        csv.push(
          [
            id(i),
            a['stop.x'][i],
            a['stop.y'][i],
            a['stop.due'][i],
            r < 0 ? '' : r + 1,
            a['stop.rank'][i],
            r < 0 ? '' : a['stop.arrive'][i],
            r < 0 ? '' : a['stop.complete'][i],
            r < 0 ? 'unassigned' : e.completed(i) ? 'delivered' : 'planned',
            get('now'),
          ].join(','),
        )
      }
      download(csv.join('\r\n') + '\r\n', 'riders.csv', 'text/csv')
    },
    'action',
  )
  function select(i) {
    chosen = i
    stop.value = String(i)
    due.update(a['stop.due'][i])
    due.disabled = !!e.completed(i)
  }
  function play(active) {
    if (active && get('now') >= get('duration')) return
    running = active
    timer = 0
    playLabel()
  }
  function playLabel() {
    dispatch.textContent = running
      ? tr('Пауза', 'Pause')
      : get('now')
        ? tr('Дальше', 'Resume')
        : tr('В путь', 'Dispatch')
    dispatch.setAttribute('aria-pressed', String(running))
  }
  function step(n) {
    play(false)
    e.advance(n)
    refresh()
  }
  function bridge(i) {
    replan(() => e.bridge(i))
  }
  function replan(change) {
    const was = a['stop.complete'].slice(),
      rider = a['stop.rider'].slice(),
      revision = get('replans')
    change()
    if (get('replans') !== revision) {
      previous = { was, rider }
      refresh()
    }
  }
  const position = (r, t) => [a['trail.x'][r * 61 + t], a['trail.y'][r * 61 + t]]
  const xy = i => [a['stop.x'][i], a['stop.y'][i]]
  function refresh() {
    bridges.forEach((b, i) => {
      const open = !!(get('bridges') & (1 << i))
      b.classList.toggle('closed', !open)
      b.setAttribute('aria-pressed', String(open))
      b.setAttribute(
        'aria-label',
        tr('Мост ', 'Bridge ') +
          b.textContent +
          (open ? tr(' открыт', ' open') : tr(' закрыт', ' closed')),
      )
    })
    const finished = get('now') >= get('duration')
    dispatch.disabled = minute.disabled = jump.disabled = finished
    if (finished || !running) play(false)
    select(chosen)
    app.c.setAttribute(
      'aria-label',
      get('delivered') +
        tr(' доставлено, ', ' delivered, ') +
        get('served') +
        tr(' вовремя', ' on time'),
    )
  }
  function reset() {
    e.init()
    previous = null
    fleet.value = '2'
    play(false)
    select(6)
    refresh()
  }
  function map() {
    const pixel = app.c.width / app.w
    const p = surface(Math.round(area.width * pixel), Math.round(area.height * pixel))
    const { w, h } = area
    const r = rng(1417)
    p.scale(pixel, pixel)
    rect(p, 0, 0, area.width, area.height, '#f2eee1')
    for (let i = -1; i < 15; i++)
      for (let j = -1; j < 13; j++) {
        if (i === 6 || i === 7) continue
        const x = (i + 1) * w,
          y = (j + 1) * h
        const park = r() < 0.17
        rect(
          p,
          x + 2.5,
          y + 2.5,
          w - 5,
          h - 5,
          park ? '#acd1ac' : r() > 0.56 ? '#d9d4c6' : '#ddd8c9',
          2,
        )
        if (park) {
          for (let l = 0; l < 12; l++)
            circle(
              p,
              x + w * (0.2 + 0.63 * r()),
              y + h * (0.2 + 0.6 * r()),
              1.2 + 2 * r(),
              '#79ac82',
            )
        } else {
          const cols = w > 45 ? 3 : 2
          for (let l = 0; l < cols; l++) {
            const a = x + 5 + (l * (w - 10)) / cols,
              sz = (w - 10) / cols
            rect(p, a, y + 6, sz - 2, (h - 12) * (0.45 + 0.5 * r()), '#c1bba8', 1)
          }
        }
      }
    for (let i = 0; i < area.height; i++) {
      const v =
        1 + 0.1 * Math.sin((i / area.height) * 17) + 0.085 * Math.cos((i / area.height) * 32)
      rect(p, (8 - v) * w, i, 2 * v * w, 1.3, '#81c3cc')
      rect(p, (8 - v * 0.94) * w, i, 1.88 * v * w, 1.3, '#99d6df')
    }
    for (let i = 0; i < 76; i++)
      line(
        p,
        [[w * (7.3 + r() * 1.25), r() * area.height]].flatMap(([x, y]) => [
          [x, y],
          [x, y + 8 + r() * 13],
        ]),
        '#e8ffff88',
        1,
      )
    for (const [x, y, name] of [
      [2.3, 1.12, 'MILLS'],
      [11.7, 5.1, 'NORTH QUAY'],
      [4.4, 10.3, 'EASTON'],
      [12.4, 12.2, 'ALDER'],
    ]) {
      mono(p, name, x * w, y * h, Math.min(w * 0.38, 15), '#5164478f', 'center')
    }
    return p.canvas
  }
  function resize() {
    const { w, h, phone } = app
    const width = phone ? w : Math.min(w - 374, h * 1.548),
      height = phone ? Math.min(w * 0.85, h - 274) : h
    area = { width, height, w: width / 16, h: height / 14 }
    bg = null
  }
  function draw() {
    const { w, h, phone } = app
    const { width: mw, height: mh, w: sx, h: sy } = area
    const point = ([x, y]) => [(x + 1) * sx, (y + 1) * sy]
    if (!bg) bg = map()
    rect(g, 0, 0, w, h, dark)
    g.drawImage(bg, 0, 0, mw, mh)
    const radius = phone ? 14 : 17
    for (let j = 0; j < 3; j++) {
      const [x, y] = point([7, 2 + j * 4]),
        closed = !(get('bridges') & (1 << j))
      rect(
        g,
        x - 1.09 * sx,
        y - 6,
        2.18 * sx,
        12,
        closed ? '#c76955' : cream,
        1,
        closed ? '#963535' : '#a08c66',
      )
      if (closed) {
        circle(g, x, y, radius, '#be3c27', cream, 2)
        mono(g, '×', x, y, 20, cream, 'center')
      }
    }
    const now = get('now')
    const couriers = []
    for (let r = 0; r < 2; r++) {
      const route = Array.from({ length: get('duration') + 1 }, (_, t) => point(position(r, t)))
      if (now) {
        g.save()
        g.setLineDash([6, 5])
        g.globalAlpha = 0.72
        line(g, route.slice(0, now + 1), palette[r], phone ? 3 : 4)
        g.restore()
      }
      if (now < get('duration')) {
        const future = route.slice(now)
        line(g, future, '#fffdf4', phone ? 6 : 8)
        line(g, future, palette[r], phone ? 3 : 4)
      }
      if (r < get('fleet') || now > 0) couriers.push([...route[now], r])
    }
    const [dx, dy] = point([5, 6])
    rect(g, dx - radius, dy - radius, radius * 2, radius * 2, dark, 2, cream, 2)
    mono(g, 'D0', dx, dy, radius * 0.79, cream, 'center')
    for (let i = 0; i < 9; i++) {
      const [x, y] = point(xy(i)),
        r = a['stop.rider'][i]
      circle(g, x, y, radius, r < 0 ? palette[2] : palette[r], cream, 2.4)
      mono(g, id(i), x, y, phone ? 16 : radius, cream, 'center')
      if (e.completed(i)) {
        circle(g, x + radius * 0.8, y - radius * 0.8, radius * 0.55, mint, dark, 1)
        line(
          g,
          [
            [x + radius * 0.55, y - radius * 0.8],
            [x + radius * 0.74, y - radius * 0.63],
            [x + radius * 1.1, y - radius],
          ],
          dark,
          1.8,
        )
      }
      if (chosen === i) circle(g, x, y, radius + 4, null, dark, 2)
    }
    couriers.forEach(([x, y, r]) => {
      const z = radius * 0.64
      const parked = r >= get('fleet')
      const ux = x + (r === 0 ? -1 : 1) * z,
        uy = y - z
      circle(g, ux, uy, z, parked ? '#c5ced5' : '#fffdf8', palette[r], 2.7)
      mono(g, r + 1, ux, uy, 13, palette[r], 'center')
    })
    const left = phone ? 20 : mw + 37,
      right = w - (phone ? 19 : 37),
      ty = phone ? mh + 30 : 51
    const heading = tr('Последняя миля', 'Last Mile')
    const clock = now === 60 ? '10:00' : '09:' + String(now).padStart(2, '0')
    // Reserve room for the clock even with a wide Cyrillic font.
    g.font = '800 31px Manrope, sans-serif'
    const titleSize = Math.min(
      phone ? 23 : 31,
      (31 * (right - left - 83)) / g.measureText(heading).width,
    )
    txt(g, heading, left, ty, titleSize, cream)
    mono(g, clock, right, ty, 19, mint, 'right')
    const report =
      get('served') +
      tr(' из 9 вовремя', ' / 9 on time') +
      '   ·   ' +
      get('delivered') +
      tr(' вручено', ' delivered')
    mono(
      g,
      report,
      left,
      ty + (phone ? 32 : 55),
      Math.min(phone ? 17 : 19, (right - left) / (0.61 * report.length)),
      mint,
    )
    const start = ty + (phone ? 78 : 123),
      rh = phone ? Math.min(31, (h - start - 60) / 5) : Math.min(48, (h - start - 90) / 9)
    const changes = previous
      ? Array.from({ length: 9 }, (_, i) => i).filter(
          i =>
            previous.was[i] !== a['stop.complete'][i] || previous.rider[i] !== a['stop.rider'][i],
        ).length
      : 0
    const caption =
      get('duration') +
      tr(' мин от старта', ' min from start') +
      '   ·   ' +
      tr('Изменений ', 'Changed ') +
      changes
    mono(
      g,
      caption,
      left,
      ty + (phone ? 52 : 83),
      Math.min(15, (right - left) / (0.61 * caption.length)),
      muted,
    )
    const gap = phone ? 20 : 0,
      span = phone ? (right - left - gap) / 2 : right - left
    hit = []
    const ids = Array.from({ length: 9 }, (_, i) => i).sort((a1, b1) => {
      const rank = x => (a['stop.rider'][x] < 0 ? 3 : a['stop.rider'][x]) * 10 + a['stop.rank'][x]
      return rank(a1) - rank(b1)
    })
    for (const [i, n] of ids.entries()) {
      const x = left + (phone && i >= 5 ? span + gap : 0),
        y = start + rh * (phone ? i % 5 : i)
      hit.push([x, y - rh * 0.48, span, rh, n])
      const r = a['stop.rider'][n]
      if (n === chosen) rect(g, x - 6, y - rh * 0.47, span + 12, rh * 0.93, '#284e5d', 4)
      circle(g, x + 10, y, phone ? 11 : 13, r < 0 ? '#687a81' : palette[r], cream, 1)
      mono(g, id(n), x + 10, y, phone ? 14 : 15, cream, 'center')
      const who =
        r < 0
          ? tr('нет', 'open')
          : tr('К', 'R') +
            (r + 1) +
            (phone ? '·' : ' · ') +
            a['stop.rank'][n] +
            (e.completed(n) ? ' ✓' : '')
      mono(
        g,
        who,
        x + (phone ? 29 : 48),
        y,
        phone ? 14 : 15,
        r < 0 ? '#ffc49a' : e.completed(n) ? mint : cream,
      )
      const changed = previous && previous.was[n] !== a['stop.complete'][n]
      const eta =
        (changed ? (previous.was[n] || '—') + '→' : '') + (r < 0 ? '—' : a['stop.complete'][n])
      mono(
        g,
        eta + (phone ? '/' : ' / ') + a['stop.due'][n],
        x + span - 4,
        y,
        phone ? 14 : 15,
        changed ? '#ffe0a6' : muted,
        'right',
      )
    }
    const lines = tr(
      [
        'Вручение / срок в минутах от 09:00.',
        get('now')
          ? 'Пунктир — уже пройденный путь.'
          : 'Один квартал или вручение занимают минуту.',
      ],
      [
        'Completion / deadline, minutes after 09:00.',
        get('now')
          ? 'Dashes show the route already taken.'
          : 'Each block or handoff takes one minute.',
      ],
    )
    lines.forEach((s, i) => {
      g.font = '800 15px Manrope, sans-serif'
      const size = Math.min(15, (15 * (right - left)) / g.measureText(s).width)
      txt(g, s, left, h - 44 + 22 * i, size, muted)
    })
  }
  function point(p) {
    return [p.x / area.w - 1, p.y / area.h - 1]
  }
  function press(p) {
    for (const [x, y, w, h, n] of hit)
      if (within(p, x, y, w, h)) {
        select(n)
        return
      }
    const [x, y] = point(p)
    for (let i = 0; i < 3; i++)
      if (Math.abs(x - 7) < 0.68 && Math.abs(y - 2 - 4 * i) < 0.65) {
        bridge(i)
        return
      }
    for (let i = 0; i < 9; i++) {
      const [x0, y0] = xy(i)
      if (Math.hypot(x0 - x, y0 - y) < 0.78) {
        drag = !e.completed(i)
        select(i)
        if (!drag) app.say(tr('Заказ уже доставлен.', 'This order has been delivered.'))
        return
      }
    }
  }
  function move(p) {
    if (!drag) return
    const [x, y] = point(p).map(Math.round)
    if (x === a['stop.x'][chosen] && y === a['stop.y'][chosen]) return
    replan(() => e.move(chosen, x, y))
  }
  reset()
  resize()
  return {
    language() {
      playLabel()
      refresh()
    },
    draw,
    get area() {
      return area
    },
    press,
    move,
    release() {
      drag = false
    },
    resize,
    update(dt) {
      if (!running) return
      timer += dt * 2
      if (timer >= 1) {
        const minutes = Math.floor(timer)
        timer -= minutes
        e.advance(minutes)
        refresh()
      }
    },
    reset,
  }
}
