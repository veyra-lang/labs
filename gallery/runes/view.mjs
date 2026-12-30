import { campaign } from '../fable-campaign.mjs'
import { Timeline } from '../../src/timeline.mjs'
import { weatherBook, weather, roots, traceHint } from './weather.mjs'
import { tracer } from './bank.mjs'
import { Journal, restoreJournal } from './journal.mjs'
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
  const { a, e, g, get, extra, c, $ } = app,
    image = new Image()
  image.src = bg
  await image.decode()
  const labels = ['Summit', 'Tide', 'Bolt']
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
  let passage = 0,
    priorMemory = false
  const held = new Timeline(app.vm, { steps: 1 })
  const book = new Journal(app.vm)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const trial = document.createElement('button')
  trial.id = 'guardian'
  trial.type = 'button'
  extra.append(trial)
  const sessions = new Map()
  trial.onclick = () => {
    if (journal.active()) return
    const current = !!get('guardian')
    if (!book.overflow) sessions.set(current, JSON.stringify(book.capture()))
    else sessions.delete(current)
    const other = sessions.get(!current)
    if (other) restoreJournal(book, other)
    else book.start(true, !current)
    refresh()
    cancel()
    trial.blur()
  }
  let carry = 0
  function reset() {
    sessions.clear()
    const active = !!get('guardian')
    book.reset()
    if (active) book.start(true, true)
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
    trial.textContent = 'Guardian'
    trial.setAttribute('aria-pressed', String(!!get('guardian')))
    trial.title = get('guardian')
      ? 'Return to the classic grove'
      : 'The guardian tips the ridge after every spell'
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
    if (passage) weather(app, passage, reduced ? 0 : t)
    x = phone ? w / 2 : w * 0.714
    const short = !phone && app.py < 312
    r = phone ? Math.min(w * 0.31, h * 0.166) : Math.min(w * 0.152, h * (short ? 0.229 : 0.27))
    y = phone ? h * 0.615 : h * (short ? 0.523 : 0.483)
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
    const total = get('signs')
    const effect = get('effect')
    const signature = [
      status,
      teaching,
      target,
      get('roundNo'),
      get('hearts'),
      get('guardian'),
      get('slope'),
      get('misdirected'),
      get('targetBank'),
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
          ? 'New glyph'
          : status === 1
            ? 'The grove awakens'
            : status < 0
              ? 'Try again'
              : effect === 1
                ? 'Water flows'
                : effect === 2
                  ? 'Root alight'
                  : labels[target]
      $('spellTitle').textContent = heading
      $('spellTitle').style.color = effect || status ? ivory : tint
      const aim = ['Raise a ridge', 'Send water down the slope', 'Conduct lightning through water'][
        target
      ]
      const cue =
        teaching >= 0
          ? 'Draw a new glyph for ' + labels[target]
          : status
            ? 'Open Journal to save your run.'
            : effect === 1
              ? 'Water is reaching the roots'
              : effect === 2
                ? 'The current followed the water'
                : !get('running')
                  ? dots
                    ? 'Tap points, then choose Cast'
                    : 'Trace the glyph in one stroke'
                  : aim
      const guardian = !!get('guardian')
      let hint = cue
      if (guardian && teaching < 0 && !status) {
        const bank = get('slope') > 0 ? 'right' : 'left'
        if (effect === 1)
          hint = !get('ridge')
            ? 'No ridge. Lift the summit first.'
            : get('targetBank') !== get('pour')
              ? 'Wrong bank. Read the new slope.'
              : 'Rain flows ' + (get('pour') > 0 ? 'right' : 'left')
        else if (!effect)
          hint =
            target === 0
              ? 'Raise the ridge. Watch it tip.'
              : target === 1
                ? e.placeTide()
                  ? 'Shift the glyph ' + bank + '.'
                  : 'Aim ' + bank + '. Start at the gold dot.'
                : 'Strike the wet channel.'
      }
      if (passage) {
        if (status) hint = status === 1 ? 'Every root is lit.' : 'The grove fell dark.'
        else if (!effect) hint = traceHint(app, target, dots)
      }
      $('spellCue').textContent = hint
      $('spellCount').textContent = 'Matched ' + get('roundNo') + ' / ' + total
      $('fieldNotes').classList.toggle('finished', !!status)
      $('strokeArea').setAttribute('aria-label', heading + ' · ' + hint)
      $('strokeArea').setAttribute('aria-busy', String(!!effect && !status))
      $('seal').disabled = !dots || points.length < 2 || !!effect || !!status
      $('teach').disabled = !!effect || !!status
      $('teach').textContent = teaching >= 0 ? 'Cancel' : 'Teach a glyph'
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
      title(g, get('roundNo') + ' / ' + total, x, y, 53, gold, 'center')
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
      mono(g, 'left   right', x, y + r * 0.67, Math.max(10 / app.scale, r * 0.092), gold, 'center')
      g.restore()
    } else if (teaching < 0) {
      const pts = path(target, x + (e.placeTide() ? get('slope') * 0.21 * r : 0), y, r * 0.615)
      const directed = passage || (get('guardian') && target === 1)
      if (directed && (passage ? e.strokeBackward() : e.reverseCue())) pts.reverse()
      if (!memory || !get('running') || get('seconds') > get('limit') - 0.69) {
        g.globalAlpha = pen ? 0.23 : 0.89
        stroke(pts, tint, 3.8)
        const cur = reduced ? 0 : (t * 8) % 19
        const l = Math.floor(cur),
          p = pts[l],
          q = pts[l + 1]
        circle(g, p[0] + (q[0] - p[0]) * (cur - l), p[1] + (q[1] - p[1]) * (cur - l), 5.2, ivory)
        g.globalAlpha = 1
      }
      if (directed && !pen) {
        tracer(g, pts, r)
        if (e.chooseBank()) tracer(g, pts.toReversed(), r)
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
        flash === -6
          ? 'Reverse the stroke'
          : flash === -5
            ? 'Move the mark off centre'
            : flash === -4
              ? 'Wrong bank'
              : flash === -2
                ? 'Try a slower stroke.'
                : flash === 2
                  ? 'Learned'
                  : flash < 0
                    ? 'Light lost'
                    : 'Matched'
      txt(g, message, x, foot, Math.max(15, 9 / app.scale), flash < 0 ? '#ff9576' : ivory, 'center')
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
    if (passage) {
      slots = []
      roots(app, passage, x, row, r)
    } else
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
        txt(g, s, xx, row + 42, Math.max(13, 9 / app.scale), ivory, 'center')
        return { x: xx, y: row }
      })
    if (!phone && !short) {
      const note = status
        ? 'Longest chain ' + get('bestStreak') + ' / ' + total
        : passage
          ? 'Each lit root keeps the water flowing.'
          : get('guardian')
            ? 'Each cast tips the ridge. Follow the steep bank.'
            : 'Select a small rune to teach it your own mark.'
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
      if (passage) return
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
        app.say('Draw a more distinct glyph. The old one is safe.', 2100)
      }
    } else {
      if (passage) e.cast()
      else book.cast()
      flash = get('feedback')
      // Remove a completed mark before showing the next direction.
      if (flash === 1 && get('guardian')) points = []
      $('strokeArea').setAttribute('aria-busy', String(!!get('effect') && !get('result')))
    }
    e.feedback.value = 0
    if (dots) {
      points = []
      e.begin()
    }
  }
  app.button('again', 'New trial', () => {
    book.start()
    carry = 0
    teaching = -1
    cancel()
    flash = 0
    pulse = -4
  })
  app.button('restore', 'Reset glyphs', reset)
  app.button('memory', 'Memory', b => {
    memory = !memory
    b.classList.toggle('active', memory)
    b.setAttribute('aria-pressed', String(memory))
  })
  app.button('teach', 'Teach a glyph', () => {
    teaching = teaching < 0 ? get('goal') : -1
    cancel()
  })
  app.button('dots', 'Tap points', b => {
    dots = !dots
    b.classList.toggle('active', dots)
    b.setAttribute('aria-pressed', String(dots))
    cancel()
  })
  const seal = app.button('seal', 'Cast', cast, 'action')
  seal.disabled = true
  app.hint('Match nine signs with three lives')
  c.addEventListener('pointercancel', cancel, true)
  c.addEventListener('pointerleave', () => {
    if (!pen) c.style.cursor = 'default'
  })
  const player = {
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
      app.bar.inert = trial.inert = $('fieldNotes').inert = on
      if (on) cancel()
    },
    key(k) {
      if (k === 'Enter' && dots) seal.click()
      if (k === 'Backspace' && dots) cancel()
      if (passage) return
      if (k === 'KeyJ') journal.show()
      if (k === 'KeyG') trial.click()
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
          if (passage) e.step(1 / 120)
          else book.step()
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

  function memoryButton() {
    $('memory').setAttribute('aria-pressed', String(memory))
    $('memory').classList.toggle('active', memory)
  }
  player.result = () => (get('result') > 0 ? ['won'] : get('result') < 0 ? ['lost'] : null)
  return campaign(
    app,
    player,
    weatherBook(app, {
      start(n) {
        cancel()
        if (!passage) {
          held.save()
          priorMemory = memory
          memory = false
          memoryButton()
        }
        passage = n
        e.watershed(n)
        refresh()
      },
      leave() {
        held.rewind()
        passage = 0
        memory = priorMemory
        memoryButton()
        refresh()
        cancel()
      },
      outcome: () => e.stormScore(),
    }),
  )
}
