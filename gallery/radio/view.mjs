import { enterCampaign } from '../campaign-map.mjs'
import { coastGuard } from './pilot.mjs'
import { calm } from '../juice.mjs'
import { orders } from './orders.mjs'
import { driftChart, navigatorPanel, minutes } from './plotter.mjs'
import { beam, dusk, lamplight, strikes, swell, windowLight } from './room.mjs'
import { storm } from './storm.mjs'
import {
  circle,
  gradient,
  line,
  rect,
  mono,
  txt,
  rng,
  shape,
  glow,
  surface,
  within,
  tau,
} from '../paint.mjs'
const ink = '#342f26',
  amber = '#ffba54',
  cream = '#ecdaab',
  jade = '#2b6259',
  russet = '#aa3b21'
const colors = [russet, jade, '#545097']
// The empty chart, 502 units wide.
function chartPaper(ratio) {
  const p = surface(Math.ceil(502 * ratio), Math.ceil(502 * ratio)),
    r = rng(937)
  p.scale(ratio, ratio)
  rect(p, 0, 0, 502, 502, gradient(p, 0, 0, 500, 500, '#e1c590', '#f4e3ba', '#d1b785'))
  for (let i = 0; i < 20000; i++)
    rect(p, r() * 502, r() * 502, r() * 2, 1.3, i % 2 ? '#72491812' : '#fff9e414')
  for (let i = 0; i < 16; i++) {
    const tag = i % 2 ? '#775f452b' : '#705b3e50'
    line(
      p,
      [
        [i * 31.25, 0],
        [i * 31.25, 500],
      ],
      tag,
      0.75,
    )
    line(
      p,
      [
        [0, i * 31.25],
        [500, i * 31.25],
      ],
      tag,
      0.75,
    )
  }
  for (const [x, y, w, h] of [
    [15, 112, 112, 123],
    [450, 441, 116, 94],
    [283, 14, 100, 75],
    [90, 460, 80, 74],
    [464, 80, 47, 45],
    [104, 375, 18, 19],
    [122, 356, 9, 11],
    [338, 155, 15, 12],
  ]) {
    const offset = r() * tau
    for (let j = 3; j >= 0; j--) {
      const ring = Array.from({ length: 140 }, (_, i) => {
        const a = (i / 140) * tau,
          k =
            0.85 +
            0.12 * Math.sin(a * 4 + offset) +
            0.09 * Math.sin(a * 9 + offset) +
            0.044 * Math.cos(a * 21) +
            0.026 * r()
        return [x + Math.cos(a) * (w * k + j * 9), y + Math.sin(a) * (h * k + j * 9)]
      })
      shape(p, ring, j === 0 ? '#adac76' : null, j === 0 ? '#706239' : '#3e69594b', j ? 1 : 1.75)
    }
  }
  for (let i = 0; i < 58; i++)
    mono(p, String(14 + Math.floor(82 * r())), r() * 468 + 14, r() * 449 + 10, 9, '#694f3380')
  p.save()
  p.translate(179, 284)
  p.rotate(-0.43)
  mono(p, 'F A L L O W   S O U N D', 0, 0, 15, '#89503180')
  p.restore()
  for (let i = 0; i < 64; i++) {
    const r = 28 + (i % 8 === 0 ? 9 : i % 4 === 0 ? 4 : 0)
    const u = Math.sin((i * tau) / 64),
      v = -Math.cos((i * tau) / 64)
    line(
      p,
      [
        [432 + u * 26, 226 + v * 26],
        [432 + u * r, 226 + v * r],
      ],
      ink,
      0.94,
    )
  }
  circle(p, 432, 226, 28, null, ink)
  shape(
    p,
    [
      [432, 199],
      [426, 233],
      [432, 226],
      [438, 233],
    ],
    ink,
  )
  mono(p, 'N', 432, 180, 13, ink, 'center')
  rect(p, 12, 12, 476, 476, null, 0, '#705a3da0', 1.8)
  for (let j = 0; j < 20; j++) {
    rect(p, 12 + j * 23.8, 12, 23.8, 4, j % 2 ? '#473721a0' : '#f3e5b3')
    rect(p, 12, 12 + j * 23.8, 4, 23.8, j % 2 ? '#473721a0' : '#f3e5b3')
  }
  return p.canvas
}
export default function make(app) {
  document.body.classList.add('radio')
  if (enterCampaign(app)) return coastGuard(app)
  const watching = storm(app, chartPaper)
  if (watching) return watching
  const { g, e, a, get, extra, $ } = app
  let drag = false,
    px = 0,
    py = 0,
    scale = 1,
    phone = false,
    compact = false,
    chartY = 0,
    bg,
    signature = '',
    layout = '',
    mouse = null
  const files = ['Kittiwake', 'Orion', 'Salt', 'Elbe', 'Aster', 'Tern', 'Loft', 'Gull', 'Ember']
  const cases = app.select(
    'case',
    files.map((_, i) => [i, () => '№ ' + (i + 1) + '   ' + files[i]]),
    n => init(+n),
  )
  cases.setAttribute('aria-label', 'Case')

  extra.innerHTML = '<div id="chartArea" role="img"></div><div id="radioGuide" role="status"></div>'
  const chartArea = $('chartArea'),
    guide = $('radioGuide')
  const watch = orders(app, files, init, sync)
  const dial = app.range('dial', 'Frequency', 400, 800, 486, 1, tune, v => v + ' kHz')
  const eta = app.range('eta', 'Time', 0, 14, 0, 0.25, predict, minutes)
  const minus = app.button('minus', '− 1', () => adjust(-1))
  const plus = app.button('plus', '+ 1', () => adjust(1))
  const fine = document.createElement('span')
  fine.className = 'fine'
  app.bar.append(fine)
  fine.append(minus, plus)
  const next = app.button(
    'file',
    '',
    () => {
      if (get('rescued')) init((get('file') + 1) % files.length)
      else if (e.ended()) init(get('file'))
      else if (get('sailing')) {
        e.faster()
        sync()
      } else if (get('turning') && get('report') === 2) {
        if (e.depart()) {
          e.step(0)
          layout = ''
          mouse = null
          sync()
        }
      } else if (get('report') === 4 && e.shortfall()) watch.open()
      else if (e.plotting()) mark(get('aheadX'), get('aheadY'))
      else if (e.later()) {
        e.step(0)
        layout = ''
        sync()
      }
    },
    'action',
  )
  const peaks = [],
    pins = []
  for (let i = 0; i < 3; i++) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'wavePeak'
    b.id = 'peak-' + i
    b.setAttribute('aria-label', ['Left peak', 'Middle peak', 'Right peak'][i])

    b.onclick = () => {
      b.blur()
      tune(a['station.khz'][i])
    }
    extra.append(b)
    peaks.push(b)
    const pin = document.createElement('div')
    pin.id = 'station-' + i
    pin.className = 'bearingMark'
    pin.innerHTML = '<b>' + 'ABC'[i] + '</b><span></span>'
    pin.style.setProperty('--ink', colors[i])
    chartArea.append(pin)
    pins.push(pin)
  }
  function position() {
    const unit = app.scale * scale
    const key = [px, py, unit, phone, get('file'), get('report')].join()
    if (layout === key) return
    layout = key
    chartArea.style.left = (phone ? 0 : 570) * unit + px * app.scale + 'px'
    chartArea.style.top = chartY * unit + py * app.scale + 'px'
    chartArea.style.width = chartArea.style.height = 500 * unit + 'px'
    watch.position(
      (phone ? 0 : 570) * unit + px * app.scale,
      chartY * unit + py * app.scale,
      500 * unit,
    )
    for (const [i, b] of peaks.entries()) {
      b.style.left = px * app.scale + (a['station.khz'][i] - 350) * unit + 'px'
      b.style.top = py * app.scale + 226 * unit + 'px'
      b.style.width = Math.max(30, Math.min(50, unit * 55)) + 'px'
      b.style.height = Math.max(38, Math.min(78, unit * 102)) + 'px'
      pins[i].style.left = 100 * a['station.x'][i] + '%'
      pins[i].style.top = 100 * a['station.y'][i] + '%'
    }
  }
  function adjust(sign) {
    if (e.plotting()) predict(get('forecast') + 0.25 * sign)
    else tune(get('khz') + sign)
  }
  function tune(v) {
    if (e.receiverOpen()) {
      e.tune(v)
      e.step(0)
    }
    dial.update(get('khz'))
    sync()
  }
  function predict(v) {
    e.predict(v)
    eta.update(get('forecast'))
    sync()
  }
  function mark(x, y) {
    if (e.ended() || get('sailing')) return
    if (get('turning') && get('report') === 2) {
      app.say('Use Report III to check the course change.', 1200)
      return
    }
    if (!e.mark(x, y) && !e.ended())
      app.say(
        get('turning')
          ? 'Check the range, fuel and time.'
          : 'Miss. Attempts left ' + (3 - get('attempts')),
        950,
      )
    sync()
  }
  function init(i) {
    watch.close()
    cases.value = String(i)
    e.init(i)
    e.step(0)
    drag = false
    mouse = null
    layout = ''
    signature = ''
    sync()
    bg = null
  }
  function sync() {
    const file = get('file'),
      count = get('bearings'),
      r = get('report'),
      moving = file !== 0
    const over = !!e.ended(),
      plot = !!e.plotting(),
      open = !!e.receiverOpen(),
      aligned = get('aligned')
    const turning = !!get('turning'),
      first = turning && r === 2,
      running = !!get('sailing')
    const risk = e.shortfall()
    const key = [
      file,
      count,
      r,
      over,
      open,
      aligned,
      get('active'),
      get('attempts'),
      get('khz'),
      get('forecast'),
      get('solved'),
      get('sailing'),
      get('rate'),
      get('departure'),
      get('finishGear'),
      get('rewinds'),
    ].join()
    if (signature === key) return
    signature = key
    const saved = get('solved')
    watch.update()
    for (let i = 0; i < files.length; i++)
      cases.options[i].text = (saved & (1 << i) ? '✓ ' : '') + '№ ' + (i + 1) + '  ' + files[i]
    dial.parentElement.hidden = plot
    eta.parentElement.hidden = !plot
    dial.disabled = !open
    dial.update(get('khz'))
    eta.disabled = over || running
    eta.update(get('forecast'))
    plus.disabled = minus.disabled = over || running || (!plot && !open)
    minus.textContent = plot ? '−15 s' : '− 1'
    plus.textContent = plot ? '+15 s' : '+ 1'
    next.disabled = !over && !(plot || (moving && r === 0 && count === 3))
    if (first) next.disabled = !aligned && get('departure') !== 0
    if (r === 4 && !over && !running && !risk) next.disabled = !e.viable() || !get('forecast')
    next.textContent = get('rescued')
      ? file === files.length - 1
        ? 'First case'
        : 'Next case'
      : over
        ? 'Retry'
        : plot
          ? 'Send cutter'
          : moving && r === 0
            ? 'Report II'
            : 'Next case'
    if (turning && !over) {
      if (running) next.textContent = 'Speed ' + get('rate') + '×'
      else if (first) next.textContent = get('known') ? 'Replay III' : 'Report III'
      else if (r === 3) next.textContent = 'Listening'
      else if (risk) next.textContent = 'Orders'
    }
    for (const [i, b] of peaks.entries()) {
      const decoded = !!a['station.decoded'][i]
      b.hidden = plot || over
      b.disabled = !open
      b.setAttribute('aria-pressed', String(decoded))
      const angle = Math.round(360 + (a['station.azimuth'][i] * 180) / Math.PI) % 360
      pins[i].classList.toggle('decoded', decoded)
      pins[i].lastChild.textContent = decoded ? angle + '°' : '···'
    }
    const active = get('active')
    guide.classList.toggle('ready', !!(get('rescued') || aligned))
    guide.textContent = get('rescued')
      ? (saved & 31) === 31 && !turning
        ? 'All five vessels located.'
        : plot
          ? 'Intercept in ' + minutes(get('forecast')) + '. Cutter dispatched.'
          : 'Vessel located. Cutter dispatched.'
      : over
        ? 'Three misses. Retry this case.'
        : plot
          ? aligned
            ? 'Marker on range circle. Send the cutter.'
            : get('margin') > 0
              ? 'Add time until the circle meets the marker.'
              : 'Reduce time until the circle meets the marker.'
          : count === 3
            ? moving
              ? 'Get the report from six minutes later.'
              : 'Mark the intersection of all three lines.'
            : (moving ? (r === 0 ? 'I   ' : 'II   ') : '') +
              count +
              ' / 3  ·  ' +
              (active >= 0 && !a['station.decoded'][active]
                ? 'Hold this frequency to lock.'
                : 'Tap a peak and wait for a letter.')
    if (turning) {
      if (get('rescued'))
        guide.textContent =
          saved === 511
            ? 'All nine vessels located.'
            : 'Rescued. Fuel left ' + (get('fuel') - e.demand(get('forecast'))).toFixed(2) + '.'
      else if (!over) {
        if (running) guide.textContent = 'Cutter under way. Tap Speed to change playback.'
        else if (r === 3) guide.textContent = 'III · ' + count + ' / 3 · Listen for a new course.'
        else if (first) {
          if (!get('departure')) guide.textContent = 'Holding in port. Take report III.'
          else if (aligned) guide.textContent = 'First course set. Take report III.'
        } else if (r === 4) {
          if (risk === 1) guide.textContent = 'Fuel short. Change orders or rewind.'
          else if (risk === 2) guide.textContent = 'Fog arrives first. Change orders or rewind.'
          else if (!e.viable()) guide.textContent = 'Reduce time to stay within limits.'
          else if (aligned) guide.textContent = 'Course corrected. Send the cutter.'
        }
      }
      guide.classList.toggle(
        'ready',
        !!(get('rescued') || running || (aligned && !risk && (first || e.viable()))),
      )
    }
    chartArea.setAttribute('aria-label', 'Chart. ' + guide.textContent)
    if (over || running) app.c.style.cursor = 'default'
  }
  function screw(q, x, y, r) {
    circle(q, x, y + 1, r + 0.5, '#100d0b')
    circle(q, x, y, r, gradient(q, x - r, y - r, x + r, y + r, '#94826c', '#2b2621'))
    line(
      q,
      [
        [x - r * 0.6, y - r * 0.6],
        [x + r * 0.6, y + r * 0.6],
      ],
      '#201a16',
      r * 0.36,
    )
  }
  function chart(t) {
    if (!bg) bg = chartPaper(app.ratio * scale)
    rect(g, -9, -9, 518, 518, '#281e15', 5)
    g.drawImage(bg, 0, 0, 500, 500)
    g.save()
    g.beginPath()
    g.rect(0, 0, 500, 500)
    g.clip()
    dusk(g, 0, 0, 500)
    swell(g, 500, t, e.wet)
    for (let j = 0; j < 3; j++) beam(g, a['station.x'][j] * 500, a['station.y'][j] * 500, 190, t, j)
    for (let j = 0; j < 3; j++) {
      const x = a['station.x'][j] * 500,
        y = a['station.y'][j] * 500,
        az = a['station.azimuth'][j]
      const on = a['station.decoded'][j],
        color = colors[j]
      if (on) {
        if (get('turning') && e.plotting()) g.globalAlpha = 0.24
        const u = Math.sin(az),
          v = -Math.cos(az)
        shape(
          g,
          [
            [x, y],
            [x + 690 * u - 13 * v, y + 690 * v + 13 * u],
            [x + 690 * u + 13 * v, y + 690 * v - 13 * u],
          ],
          color + '23',
        )
        line(
          g,
          [
            [x, y],
            [x + 700 * u, y + 700 * v],
          ],
          color,
          2.1,
        )
        g.globalAlpha = 1
      }
    }
    driftChart(app)
    for (let i = 0; i < get('attempts'); i++) {
      if (get('turning') && get('rescued') && i === get('attempts') - 1) continue
      const x = a.result[i * 2] * 500,
        y = a.result[i * 2 + 1] * 500
      const color = get('rescued') && i === get('attempts') - 1 ? jade : russet
      circle(g, x, y, 19, null, color, 2)
      for (const d of [1, -1])
        line(
          g,
          [
            [x - 9, y - d * 9],
            [x + 9, y + d * 9],
          ],
          color,
          2,
        )
    }
    if (
      mouse &&
      get('bearings') === 3 &&
      !e.ended() &&
      !get('sailing') &&
      (get('file') === 0 || e.plotting())
    ) {
      circle(g, ...mouse, 20, null, ink)
      for (let k = 0; k < 4; k++)
        line(
          g,
          [
            [mouse[0] + Math.cos((k * tau) / 4) * 9, mouse[1] + Math.sin((k * tau) / 4) * 9],
            [mouse[0] + Math.cos((k * tau) / 4) * 25, mouse[1] + Math.sin((k * tau) / 4) * 25],
          ],
          ink,
        )
    }
    g.restore()
  }
  function receiver(t) {
    const freq = get('khz'),
      slot = get('active')
    rect(
      g,
      0,
      0,
      500,
      500,
      gradient(g, 0, 0, 0, 500, '#645644', '#322b24', '#443a2d'),
      17,
      '#17130e',
      4,
    )
    rect(g, 5, 5, 490, 490, null, 14, '#968365', 1)
    for (const x of [18, 482]) for (const y of [18, 482]) screw(g, x, y, 7)
    mono(g, 'V E Y R A     R X  –  3', 39, 35, 16, cream)
    mono(g, files[get('file')].toUpperCase(), 463, 35, 17, cream, 'right')
    rect(g, 31, 61, 438, 256, '#14110c', 15, '#867259', 2)
    rect(g, 42, 71, 416, 236, gradient(g, 42, 70, 42, 308, '#06171c', '#193a3e', '#081819'), 11)
    for (let i = 1; i < 20; i++)
      line(
        g,
        [
          [50 + i * 20, 77],
          [50 + i * 20, 283],
        ],
        '#6183794a',
        0.9,
      )
    for (let i = 0; i < 10; i++)
      line(
        g,
        [
          [45, 84 + i * 22],
          [455, 84 + i * 22],
        ],
        '#61837959',
        0.9,
      )
    const trace = [],
      spec = []
    for (let i = 0; i <= 400; i++) {
      trace.push([50 + i, 125 - a['sweep.trace'][i] * 54])
      spec.push([50 + i, 270 - a['sweep.strength'][i] * 90])
    }
    shape(g, [[50, 270], ...spec, [450, 270]], '#ffba5425')
    g.shadowColor = '#69ffcf'
    g.shadowBlur = 6
    line(g, trace, '#86ffdb', 1.48)
    g.shadowColor = amber
    line(g, spec, amber, 1.95)
    g.shadowBlur = 0
    watch.update()
    for (let i = 0; i < 5; i++) mono(g, i + 4 + '00', 56 + 97 * i, 289, 12, '#ffc980', 'center')
    const px = 50 + freq - 400
    line(
      g,
      [
        [px, 81],
        [px, 275],
      ],
      '#ffe698',
      1.8,
    )
    shape(
      g,
      [
        [px - 6, 77],
        [px + 6, 77],
        [px, 88],
      ],
      amber,
    )
    for (let j = 0; j < 3; j++) {
      const k = a['station.khz'][j] - 350
      if (a['station.decoded'][j]) mono(g, 'ABC'[j], k, 197, 17, '#6cffdd', 'center')
    }
    for (let i = 0; i < 57; i++) rect(g, 47, 77 + i * 4, 406, 0.8, '#020a1420')
    const grip = slot < 0 ? 0 : a['station.lock'][slot]
    rect(g, 39, 348, 209, 71, '#201710', 4, '#aa8a5c', 2)
    glow(g, 140, 383, 95, '#ff912a29')
    mono(g, freq.toFixed(1), 56, 384, 42, amber)
    mono(g, 'kHz', 195, 389, 20, amber)
    const note = slot < 0 ? 'SCAN' : grip < 1 ? 'HOLD' : 'ABC'[slot] + '  FIX'
    mono(g, note, 43, 451, 16, cream)
    rect(g, 142, 443, 106, 13, '#241b14', 2)
    rect(g, 142, 443, 106 * (slot < 0 ? get('power') : grip), 13, slot < 0 ? amber : '#6efdd1', 2)
    for (let j = 0; j < 3; j++) {
      const y = 359 + j * 42,
        active = a['station.decoded'][j]
      mono(g, 'ABC'[j], 279, y, 14, cream)
      circle(g, 307, y, 10, '#231808', '#9b7a56', 1.5)
      if (active) {
        glow(g, 307, y, 18, '#65ffc5a0')
        circle(g, 307, y, 5.9, '#7efdda')
      }
    }
    g.save()
    g.translate(395, 401)
    for (let i = 0; i < 41; i++) {
      const a = (i / 40) * 4.8 + 0.74
      line(
        g,
        [
          [68 * Math.cos(a), 68 * Math.sin(a)],
          [(i % 5 ? 73 : 78) * Math.cos(a), (i % 5 ? 73 : 78) * Math.sin(a)],
        ],
        cream,
        i % 5 ? 1 : 2,
      )
    }
    circle(g, 0, 4, 62, '#19130d')
    circle(g, 0, 0, 59, gradient(g, 0, -59, 0, 59, '#a39880', '#3a362d'))
    circle(g, 0, 0, 52, '#27251e', ink, 4)
    for (let i = 0; i < 48; i++) {
      g.rotate(tau / 48)
      line(
        g,
        [
          [0, 47],
          [0, 53],
        ],
        '#58534a',
        1.75,
      )
    }
    circle(g, 0, 0, 43, gradient(g, -24, -48, 32, 55, '#625f50', '#201f1d'))
    g.rotate(((freq - 400) / 400) * 4.8 - 2.4)
    line(
      g,
      [
        [0, -46],
        [0, -23],
      ],
      amber,
      4,
    )
    g.restore()
  }
  function draw(t) {
    const { w, h } = app
    phone = app.phone
    compact = phone && app.py / app.px < 1.68
    chartY = compact ? 344 : phone ? 540 : 0
    const width = phone ? 500 : 1070,
      height = phone ? (compact ? 860 : 1100) : 568
    scale = Math.min((w - 26) / width, (h - 20) / height)
    px = (w - width * scale) / 2
    py = (h - height * scale) / 2 - (compact ? 59 * scale : 0)
    rect(g, 0, 0, w, h, gradient(g, 0, 0, w, h, '#4e3426', '#281a13', '#422f23'))
    for (let i = 0; i < h; i += 5)
      line(
        g,
        [
          [0, i],
          [w, i - 2],
        ],
        '#0d090720',
        0.6 + (1 + Math.cos(i * 1.1)) * 1.6,
      )
    g.save()
    g.translate(px, py)
    g.scale(scale, scale)
    position()
    g.save()
    if (compact) {
      // Preserve a large spectrum and a square chart on shorter phones.
      g.beginPath()
      g.rect(-3, 59, 506, 263)
      g.clip()
    }
    if (e.plotting()) navigatorPanel(app, screw)
    else receiver(t)
    g.restore()
    g.save()
    g.translate(phone ? 0 : 570, chartY)
    chart(t)
    g.restore()
    g.restore()
    // Rain and lightning outside light the desk through the window.
    windowLight(g, w, h, t, calm() ? 0 : strikes(t))
    lamplight(g, w, h, t, w * (phone ? 0.5 : 0.62), h * 0.42, Math.hypot(w, h) * 0.66)
  }
  function to(p) {
    return [(p.x - px) / scale, (p.y - py) / scale]
  }
  function areas(x, y) {
    const plot = !!e.plotting()
    const face = plot ? within({ x, y }, 45, 70, 410, 220) : within({ x, y }, 38, 68, 424, 241)
    const knob = !compact && !plot && Math.hypot(x - 395, y - 401) < 79
    return e.ended() || get('sailing') || (!plot && !e.receiverOpen()) ? 0 : face ? 1 : knob ? 2 : 0
  }
  function move(p) {
    const [x, y] = to(p)
    if (drag === 1) {
      if (e.plotting()) predict((x - 61) / 27)
      else tune(x + 350)
    }
    if (drag === 2) tune(600 + (Math.atan2(x - 395, 401 - y) * 400) / 4.8)
    const u = x - (phone ? 0 : 570),
      v = y - chartY
    mouse = u >= 0 && u <= 500 && v >= 0 && v <= 500 ? [u, v] : null
    const target = mouse && get('bearings') === 3 && (get('file') === 0 || e.plotting())
    app.c.style.cursor = e.ended()
      ? 'default'
      : drag
        ? 'grabbing'
        : target
          ? 'crosshair'
          : areas(x, y)
            ? 'grab'
            : 'default'
  }
  function press(p) {
    if (e.ended()) return
    const [x, y] = to(p)
    drag = areas(x, y)
    move(p)
    if (!mouse) return
    if (get('bearings') !== 3 || (get('file') > 0 && !e.plotting())) {
      app.say('Collect the bearings first.', 1150)
      return
    }
    mark(mouse[0] / 500, mouse[1] / 500)
  }
  init(0)
  return {
    draw,
    press,
    move,
    result: () => (get('rescued') ? ['won'] : e.ended() ? ['lost'] : null),
    release(p) {
      drag = 0
      move(p)
    },
    resize() {
      layout = ''
      bg = null
    },
    update(dt) {
      if (watch.active) return
      const sailing = get('sailing')
      e.step(dt)
      if (sailing && !get('sailing') && !e.ended())
        app.say('Miss. Attempts left ' + (3 - get('attempts')), 950)
      sync()
    },
    reset() {
      init(get('file'))
    },
    pause(on) {
      extra.inert = on
      app.bar.inert = on
      drag = 0
    },
    wheel(p, d) {
      adjust(Math.sign(d))
    },
    key(k, ev) {
      if (k === 'KeyO') watch.open()
      if (k === 'Space' && ev?.target?.closest('button')) ev.target.click()
      if (k.startsWith('Arrow')) adjust(/Up|Right/.test(k) ? 1 : -1)
    },
  }
}
