import { Journal } from './journal.mjs'
import { notebook } from './notebook.mjs'
import { channel } from './channel.mjs'
import bg from './guardian.png'
import {
  rect,
  circle,
  txt,
  mono,
  title,
  line,
  shape,
  gradient,
  glow,
  clamp,
  tau,
  rng,
} from '../paint.mjs'
const ivory = '#fff3d4',
  gold = '#ffd483'
export default async function runes(app) {
  document.body.classList.add('runes')
  const { a, e, g, get, tr, extra, c, $ } = app,
    image = new Image()
  image.src = bg
  await image.decode()
  const labels = app.labels(['Гора', 'Прилив', 'Молния'], ['Summit', 'Tide', 'Bolt'])
  extra.innerHTML =
    '<div id="spellStatus" aria-live="polite"><strong id="spellTitle"></strong><span id="spellCue"></span><span id="spellCount"></span></div><div id="strokeArea" role="img"></div>'
  const rand = rng(311)
  const sparks = Array.from({ length: 98 }, () => [rand(), rand(), rand()])
  let pen = false,
    points = [],
    x = 0,
    y = 0,
    r = 50,
    pulse = -4,
    teaching = -1,
    slots = [],
    memory = false,
    dots = false,
    penId = null,
    flash = 0,
    layout = '',
    statusKey = ''
  const book = new Journal(app.vm)
  let carry = 0
  function reset() {
    book.reset()
    refresh()
  }
  function refresh() {
    carry = 0
    pen = false
    points = []
    teaching = -1
    pulse = -4
    flash = 0
    statusKey = ''
  }
  refresh()
  const journal = notebook(app, book, labels, refresh, () => {
    book.start()
    refresh()
    cancel()
    memory = true
    $('memory').setAttribute('aria-pressed', 'true')
    $('memory').classList.add('active')
    teaching = 0
  })
  const pal = ['#ffeeae', '#80f0fc', '#ff876f']
  function path(j, x, y, s) {
    return Array.from({ length: 20 }, (_, i) => [
      x + a.runes[40 * j + i * 2] * s,
      y + a.runes[40 * j + i * 2 + 1] * s,
    ])
  }
  function stroke(pts, col, width) {
    g.shadowColor = col
    g.shadowBlur = 14
    line(g, pts, col, width)
    g.shadowBlur = 0
  }
  function draw(t) {
    const { w, h, phone } = app
    if (phone) {
      rect(g, 0, 0, w, h, '#092433')
      const imgH = Math.min(h * 0.6, w * 0.98)
      g.drawImage(image, 0, 0, 941, 941, 0, -12, w, imgH)
      rect(
        g,
        0,
        imgH * 0.58,
        w,
        imgH * 0.42 + 8,
        gradient(g, 0, imgH * 0.58, 0, imgH, '#09243300', '#092433'),
      )
    } else {
      const zoom = Math.max(h / image.height, w / image.width)
      g.drawImage(image, 0, (h - image.height * zoom) / 2, image.width * zoom, image.height * zoom)
    }
    x = phone ? w / 2 : w * 0.714
    r = phone ? Math.min(w * 0.31, h * 0.166) : Math.min(w * 0.152, h * 0.27)
    y = phone ? h * 0.615 : h * 0.483
    const base = phone ? 0 : y - r - 72,
      target = teaching < 0 ? get('goal') : teaching
    if (phone) rect(g, 0, 0, w, h * 0.16, gradient(g, 0, 0, 0, h * 0.16, '#071d2de6', '#071d2d00'))
    const gridKey = [w, h, app.scale].join()
    if (gridKey !== layout) {
      layout = gridKey
      const status = $('spellStatus').style,
        area = $('strokeArea').style
      status.left = x * app.scale + 'px'
      status.top = (phone ? 12 : Math.max(5, (base - 30) * app.scale)) + 'px'
      status.width = (phone ? w * 0.95 : w * 0.49) * app.scale + 'px'
      area.left = (x - r) * app.scale + 'px'
      area.top = (y - r) * app.scale + 'px'
      area.width = area.height = 2 * r * app.scale + 'px'
    }
    const tint = pal[get('effect') || target]
    const after = clamp(1 - (t - pulse) / 0.63)
    for (const [a, b, v] of sparks) {
      const xx = a * w + 13 * Math.cos(t * v + b * 44),
        yy = ((b + 1 - time01(t * 0.024 * v)) % 1) * h
      const br = 0.55 + 0.45 * Math.sin(t * 2.7 + v * 51)
      g.globalAlpha = br * 0.9
      circle(g, xx, yy, 0.6 + v * 1.35, gold)
    }
    g.globalAlpha = 1
    if (after > 0)
      glow(
        g,
        x,
        y,
        r * 1.65,
        (flash > 0 ? '#84ffe0' : '#ff623f') +
          Math.floor(after * 110)
            .toString(16)
            .padStart(2, '0'),
      )
    const status = get('result')
    const effect = get('effect')
    const signature = [
      status,
      teaching,
      target,
      get('roundNo'),
      get('hearts'),
      effect,
      dots,
      get('running'),
      memory,
      points.length > 1,
    ].join()
    if (signature !== statusKey) {
      statusKey = signature
      const heading =
        teaching >= 0
          ? tr('Новый знак', 'New glyph')
          : status === 1
            ? tr('Лес проснулся', 'The grove awakens')
            : status < 0
              ? tr('Попробуй снова', 'Try again')
              : effect === 1
                ? tr('Поток', 'Water flows')
                : effect === 2
                  ? tr('Свет в корнях', 'Root alight')
                  : labels[target]
      $('spellTitle').textContent = heading
      $('spellTitle').style.color = effect || status ? ivory : tint
      const aim = tr(
        ['Подними гору', 'Пусти воду по склону', 'Направь разряд по воде'],
        ['Raise a ridge', 'Send water down the slope', 'Conduct lightning through water'],
      )[target]
      const cue =
        teaching >= 0
          ? tr('Нарисуй свой знак для руны ', 'Draw a new glyph for ') + labels[target]
          : status
            ? tr('Дневник сохраняет знаки и повтор.', 'Open Journal to save your run.')
            : effect === 1
              ? tr('Вода ищет путь к корням', 'Water is reaching the roots')
              : effect === 2
                ? tr('Разряд прошёл по воде', 'The current followed the water')
                : !get('running')
                  ? dots
                    ? tr('Отметь вершины и нажми «Применить»', 'Tap points, then choose Cast')
                    : tr('Повтори знак одной линией', 'Trace the glyph in one stroke')
                  : aim
      $('spellCue').textContent = cue
      $('spellCount').textContent = tr('Верно ', 'Matched ') + get('roundNo') + ' / 9'
      $('fieldNotes').classList.toggle('finished', !!status)
      $('strokeArea').setAttribute('aria-label', heading + ' · ' + cue)
      $('strokeArea').setAttribute('aria-busy', String(!!effect && !status))
      $('seal').disabled = !dots || points.length < 2 || !!effect || !!status
      $('teach').disabled = !!effect || !!status
      $('teach').textContent =
        teaching >= 0 ? tr('Отмена', 'Cancel') : tr('Свой знак', 'Teach a glyph')
      $('teach').setAttribute('aria-pressed', String(teaching >= 0))
    }
    const bed = phone
      ? { x: w * 0.066, y: y - r - 25, width: w * 0.868, height: Math.min(h * 0.16, w * 0.36) }
      : { x: w * 0.038, y: h - 72, width: w * 0.37, height: h * 0.24 }
    if (!effect || status) {
      const current =
        status === 1
          ? { ...app, get: key => (key === 'age' ? Math.min(1.4, t - pulse) : get(key)) }
          : app
      channel(current, bed, t)
    }
    circle(g, x, y, r, '#02162267', '#dec69263', 1)
    circle(g, x, y, r - 9, null, '#efdbb94a', 1)
    for (let i = 0; i < 60; i++) {
      const angle = (tau * i) / 60
      const p = rr => [x + Math.cos(angle) * rr, y + Math.sin(angle) * rr]
      line(g, [p(r - 2), p(r - (i % 5 ? 5 : 12))], '#e8c79499', 1.2)
    }
    g.beginPath()
    g.arc(x, y, r + 3, -Math.PI / 2, -Math.PI / 2 + tau * clamp(get('seconds') / get('limit')))
    g.lineWidth = 3.5
    g.strokeStyle = tint
    g.stroke()
    if (status) {
      title(g, get('roundNo') + ' / 9', x, y, 53, gold, 'center')
    } else if (effect) {
      // The input circle becomes a magnifying lens while casting. Keep the
      // actual droplet count and both receiving roots in view on a phone.
      g.save()
      g.beginPath()
      g.arc(x, y, r - 12, 0, tau)
      g.clip()
      rect(g, x - r, y - r, 2 * r, 2 * r, '#061d29')
      channel(app, { x: x - r * 0.8, y: y + r * 0.24, width: r * 1.6, height: r * 0.86 }, t)
      const water = get('leftPool') + '  /  ' + get('rightPool')
      mono(g, water, x, y + r * 0.49, Math.max(13 / app.scale, r * 0.14), ivory, 'center')
      mono(
        g,
        tr('слева  справа', 'left   right'),
        x,
        y + r * 0.67,
        Math.max(10 / app.scale, r * 0.092),
        gold,
        'center',
      )
      g.restore()
    } else if (teaching < 0) {
      const pts = path(target, x, y, r * 0.615)
      if (!memory || !get('running') || get('seconds') > get('limit') - 0.69) {
        g.globalAlpha = pen ? 0.23 : 0.89
        stroke(pts, tint, 3.8)
        const cur = (t * 8) % 19
        const l = Math.floor(cur),
          p = pts[l],
          q = pts[l + 1]
        circle(g, p[0] + (q[0] - p[0]) * (cur - l), p[1] + (q[1] - p[1]) * (cur - l), 5.2, ivory)
        g.globalAlpha = 1
      }
    }
    if (!status && !effect && points.length && (pen || after > 0 || (dots && !get('feedback')))) {
      g.globalAlpha = pen || dots ? 1 : after
      stroke(points, ivory, 5.1)
      if (dots) for (const [cx, cy] of points) circle(g, cx, cy, 5, gold, '#453a25', 1.5)
      g.globalAlpha = 1
    }
    const row = phone ? h - 58 : y + r + 84
    const foot = y + r + (phone ? 23 : 30)
    if (after > 0 || (!get('running') && get('last') === -1 && flash === -2)) {
      const message =
        flash === -2
          ? tr('Не узнал. Повтори медленнее.', 'Try a slower stroke.')
          : flash === 2
            ? tr('Запомнил', 'Learned')
            : flash < 0
              ? tr('Потеря света', 'Light lost')
              : tr('Верно', 'Matched')
      txt(g, message, x, foot, 15, flash < 0 ? '#ff9576' : ivory, 'center')
    } else {
      for (let j = 0; j < 3; j++) {
        const xx = x + (j - 1) * 23
        shape(
          g,
          [
            [xx, foot - 7],
            [xx + 5, foot],
            [xx, foot + 7],
            [xx - 5, foot],
          ],
          j < get('hearts') ? gold : '#668488',
        )
      }
    }
    slots = labels.map((s, i) => {
      const xx = x + (i - 1) * Math.min(126, r * 0.9)
      circle(
        g,
        xx,
        row,
        27,
        i === teaching ? '#754d37' : '#081e2fbc',
        i === teaching ? ivory : '#ba9e67',
        1,
      )
      line(g, path(i, xx, row, 15), pal[i], 2.7)
      txt(g, s, xx, row + 42, 13, ivory, 'center')
      return { x: xx, y: row }
    })
    if (!phone) {
      const note = status
        ? tr('Лучшая серия ', 'Longest chain ') + get('bestStreak') + ' / 9'
        : tr(
            'Свой знак можно задать, выбрав малую руну.',
            'Select a small rune to teach it your own mark.',
          )
      txt(g, note, 36, h - 26, 15, ivory)
    }
  }
  const time01 = x => x - Math.floor(x)
  function plot(p) {
    const dx = p.x - x,
      dy = p.y - y
    if (Math.hypot(dx, dy) > r * 1.1) return
    if (points.length > 0) {
      const last = points.at(-1),
        d = Math.hypot(p.x - last[0], p.y - last[1])
      if (d < 1.6) return
    }
    points.push([p.x, p.y])
    e.plot(dx / r, dy / r)
  }
  function cancel() {
    pen = false
    penId = null
    points = []
    e.begin()
  }
  function press(p) {
    if (pen || (get('effect') && !get('result'))) return
    if (get('result')) {
      if (Math.hypot(p.x - x, p.y - y) < r * 1.1) {
        book.start()
        carry = 0
        teaching = -1
        cancel()
        pulse = -4
      }
      return
    }
    for (const [i, b] of slots.entries())
      if (Math.hypot(p.x - b.x, p.y - b.y) < 37) {
        teaching = teaching === i ? -1 : i
        points = []
        e.begin()
        return
      }
    if (Math.hypot(p.x - x, p.y - y) > r * 1.1) return
    if (!dots) {
      e.begin()
      points = []
    }
    pen = true
    penId = p.id
    plot(p)
  }
  function release(p) {
    if (!pen || p.id !== penId) return
    pen = false
    penId = null
    if (!dots) {
      plot(p)
      cast()
    }
  }
  function cast() {
    if (!points.length || get('result') || get('effect')) return
    pulse = app.time
    if (teaching >= 0) {
      if (book.cast(teaching)) {
        teaching = -1
        flash = 2
      } else {
        flash = -2
        app.say(
          tr(
            'Нужен более отличимый знак. Предыдущий сохранён.',
            'Draw a more distinct glyph. The old one is safe.',
          ),
          2100,
        )
      }
    } else {
      book.cast()
      flash = get('feedback')
    }
    e.feedback.value = 0
    if (dots) {
      points = []
      e.begin()
    }
  }
  app.button(
    'again',
    () => tr('Сначала', 'New trial'),
    () => {
      book.start()
      carry = 0
      teaching = -1
      cancel()
      flash = 0
      pulse = -4
    },
  )
  app.button('restore', () => tr('Сброс знаков', 'Reset glyphs'), reset)
  app.button(
    'memory',
    () => tr('По памяти', 'Memory'),
    b => {
      memory = !memory
      b.classList.toggle('active', memory)
      b.setAttribute('aria-pressed', String(memory))
    },
  )
  app.button(
    'teach',
    () => tr('Свой знак', 'Teach a glyph'),
    () => {
      teaching = teaching < 0 ? get('goal') : -1
      cancel()
    },
  )
  app.button(
    'dots',
    () => tr('По точкам', 'Tap points'),
    b => {
      dots = !dots
      b.classList.toggle('active', dots)
      b.setAttribute('aria-pressed', String(dots))
      cancel()
    },
  )
  const seal = app.button('seal', () => tr('Применить', 'Cast'), cast, 'action')
  seal.disabled = true
  app.hint(() => tr('Девять верных знаков за три жизни', 'Match nine signs with three lives'))
  c.addEventListener('pointercancel', cancel, true)
  c.addEventListener('pointerleave', () => {
    if (!pen) c.style.cursor = 'default'
  })
  return {
    language() {
      statusKey = ''
    },
    draw,
    reset,
    press,
    move(p) {
      if (pen && p.id === penId && !dots) plot(p)
      const slot = slots.some(b => Math.hypot(p.x - b.x, p.y - b.y) < 37)
      const inside = Math.hypot(p.x - x, p.y - y) < r * 1.1
      c.style.cursor = get('result')
        ? inside
          ? 'pointer'
          : 'default'
        : get('effect')
          ? 'wait'
          : slot
            ? 'pointer'
            : inside
              ? 'crosshair'
              : 'default'
    },
    pause(on) {
      app.bar.inert = on
      if (on) cancel()
    },
    key(k) {
      if (k === 'Enter' && dots) seal.click()
      if (k === 'Backspace' && dots) cancel()
      if (k === 'KeyJ') journal.show()
    },
    release,
    update(dt) {
      if (journal.active()) {
        journal.update(dt)
        return
      }
      if (teaching < 0) {
        carry += dt * 120
        while (carry >= 1) {
          book.step()
          carry--
        }
      }
      if (get('feedback') < 0) {
        pen = false
        points = []
        flash = get('feedback')
        pulse = app.time
        e.feedback.value = 0
      }
    },
    get ring() {
      return { x, y, r }
    },
    get slots() {
      return slots
    },
  }
}
