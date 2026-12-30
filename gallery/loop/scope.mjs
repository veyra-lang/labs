import { calm } from '../juice.mjs'
import { slots, bit } from './data.mjs'

const mint = '#81f3bd',
  blue = '#86cbff',
  burnt = '#ff8665',
  butter = '#ffe384',
  dim = '#9fb5a7'
const tone = [mint, blue, '#bad0c2', burnt, mint, butter]
const type = 'Plex, ui-monospace, monospace'
export function scope(app, callbacks) {
  const canvas = app.$('bus-display')
  const c = canvas.getContext('2d', { alpha: false })
  const { a, get } = app
  let geometry,
    drag,
    selected = 0,
    hint = false,
    unit = 10,
    beam = -1
  const jobs = key => a['job.' + key]
  const ticket = i => String.fromCharCode(65 + jobs('lane')[i]) + (i + 1)
  const pixel = value => Math.round(value) + 0.5
  function line(x, y, r, b, ink, w = 1) {
    c.lineWidth = w
    c.strokeStyle = ink
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(r, b)
    c.stroke()
  }
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(3, Math.max(1.5, devicePixelRatio || 1), Math.sqrt(4e6 / (w * h)))
    const pw = Math.round(w * scale),
      ph = Math.round(h * scale)
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    c.setTransform(pw / w, 0, 0, ph / h, 0, 0)
    const glass = c.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.5, w * 0.62)
    glass.addColorStop(0, '#0f2f29')
    glass.addColorStop(1, '#061110')
    c.fillStyle = glass
    c.fillRect(0, 0, w, h)
    const tight = w < 575
    const top = tight ? 26 : 44
    const foot = tight ? 14 : 25
    const left = tight ? 32 : 100,
      right = w - (tight ? 10 : 18)
    const dt = (right - left) / slots
    const x = t => left + dt * t
    const part = (h - top - foot) / 8
    const banner = 2 * part
    const ypos = i => top + (i < 2 ? i * banner : 2 * banner + (i - 2) * part)
    const n = get('queued')
    geometry = { left, right, top, banner, dt }
    const labels = tight
      ? ['A', 'B', 'BUS', 'ERR', 'OK', 'LIM']
      : ['Writer A', 'Writer B', 'Bus', 'Collision', 'Received', 'Too early / late']
    const selectedStart = jobs('start')[selected]
    const selectedEnd = selectedStart + jobs('width')[selected]
    const ready = jobs('ready')[selected],
      deadline = jobs('until')[selected]
    const lane = jobs('lane')[selected],
      low = ypos(lane)
    c.font = '500 ' + (tight ? 10 : 13) + 'px ' + type
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#d5eedc0b'
    c.fillRect(x(selectedStart), top, x(selectedEnd) - x(selectedStart), h - top - foot)
    for (let i = 0; i < 6; i++) {
      const y = ypos(i)
      line(left, pixel(y), right, pixel(y), '#284239')
      c.fillStyle = tone[i]
      c.textAlign = 'left'
      if (tight) c.textAlign = 'right'
      c.fillText(labels[i], tight ? left - 6 : 8, y + (i < 2 ? part : part / 2), left - 12)
    }
    c.textAlign = 'center'
    for (let t = 0; t <= slots; t++) {
      const px = pixel(x(t))
      const major = t % (tight ? 8 : 4) === 0
      line(px, top, px, h - foot, major ? '#2d4d40' : '#142c27')
      if (major) {
        line(px, top - 5, px, top, '#72978b')
        c.fillStyle = dim
        c.fillText(String(t), px, top - (tight ? 15 : 19))
      }
    }
    for (let t = 0; t < slots; t++) {
      if (bit(a, 3, t)) {
        c.fillStyle = '#ff614627'
        c.fillRect(x(t), top, dt, ypos(4) - top)
      }
    }
    const yLabel = low + banner * 0.1
    line(x(ready), yLabel, x(deadline), yLabel, butter, 2)
    for (const edge of [ready, deadline]) line(x(edge), yLabel, x(edge), yLabel + 5, butter, 2)
    c.font = '600 ' + (tight ? 10 : 15) + 'px ' + type
    const packet = (i, front) => {
      const row = jobs('lane')[i]
      const from = jobs('start')[i],
        span = jobs('width')[i]
      const colour = tone[row]
      const y = ypos(row) + banner * 0.23,
        height = banner * 0.5
      const edge = x(from) + 1,
        wl = Math.max(2, span * dt - 2)
      // The sweep lights a packet and the light fades behind it.
      const past = beam < 0 ? 9 : (beam - from - span / 2 + slots) % slots
      const lit = Math.max(0, 1 - past / 14)
      c.save()
      if (front || lit > 0) {
        c.shadowColor = jobs('fault')[i] ? burnt : colour
        c.shadowBlur = front ? 16 : 22 * lit
      }
      const body = c.createLinearGradient(0, y, 0, y + height)
      body.addColorStop(0, front ? '#eafff3' : row === 0 ? '#2c7a5f' : '#2f6591')
      body.addColorStop(front ? 0.25 : 1, front ? colour : row === 0 ? '#143a2f' : '#173149')
      c.fillStyle = body
      c.fillRect(edge, y, wl, height)
      if (lit > 0 && !front) {
        c.globalAlpha = lit * 0.55
        c.fillStyle = colour
        c.fillRect(edge, y, wl, height)
      }
      c.restore()
      c.lineWidth = front ? 2 : 1
      c.strokeStyle = front ? '#fff9d8' : colour
      c.strokeRect(edge, y, wl, height)
      c.fillStyle = front ? '#0c2118' : colour
      c.fillText(
        tight ? String(i + 1) : ticket(i),
        edge + wl / 2,
        y + height / 2,
        Math.max(5, wl - 3),
      )
      if (jobs('fault')[i]) {
        c.fillStyle = burnt
        c.fillRect(edge, y + height + 2, wl, tight ? 2 : 4)
      }
      if (jobs('locked')[i]) {
        c.fillStyle = butter
        c.fillRect(edge + 1, y + 1, Math.min(wl * 0.35, 7), Math.min(7, height * 0.3))
      }
    }
    for (let i = 0; i < n; i++) if (i !== selected) packet(i, false)
    packet(selected, true)
    if (hint && get('cost') >= 0)
      for (let i = 0; i < n; i++) {
        const p = jobs('planned')[i]
        if (p === jobs('start')[i]) continue
        const y = ypos(jobs('lane')[i]) + banner * 0.89
        c.fillStyle = butter
        c.fillRect(x(p) + 1, y, jobs('width')[i] * dt - 2, 3)
        line(x(p), y, x(p), y - 6, butter, 2)
      }
    for (let row = 2; row <= 5; row++) {
      const y = v => ypos(row) + part * (v ? 0.23 : 0.77)
      const ink = tone[row]
      let prior = 0
      c.strokeStyle = ink
      c.lineWidth = tight ? 1.5 : 2
      c.beginPath()
      c.moveTo(left, y(prior))
      for (let t = 0; t < slots; t++) {
        const val = bit(a, row, t)
        if (val !== prior) c.lineTo(x(t), y(val))
        c.lineTo(x(t + 1), y(val))
        if (val) {
          c.fillStyle = ink + '1e'
          c.fillRect(x(t), y(1), dt, y(0) - y(1))
        }
        prior = val
      }
      c.lineTo(right, y(0))
      c.save()
      c.shadowColor = ink
      c.shadowBlur = 9
      c.stroke()
      c.restore()
    }
    if (beam >= 0) {
      const px = x(beam)
      const trail = c.createLinearGradient(px - dt * 7, 0, px, 0)
      trail.addColorStop(0, '#baffdd00')
      trail.addColorStop(1, '#baffdd40')
      c.fillStyle = trail
      c.fillRect(Math.max(left, px - dt * 7), top, px - Math.max(left, px - dt * 7), h - top - foot)
      line(px, top, px, h - foot, '#e8fff4', 1.5)
      // A clash throws light while the sweep crosses it.
      if (bit(a, 3, Math.min(slots - 1, Math.floor(beam)))) {
        const spot = c.createRadialGradient(px, ypos(2), 2, px, ypos(2), banner * 1.5)
        spot.addColorStop(0, '#ffd9b8')
        spot.addColorStop(0.2, '#ff6a45b0')
        spot.addColorStop(1, '#ff6a4500')
        c.fillStyle = spot
        c.fillRect(px - banner * 1.5, ypos(0), banner * 3, banner * 3.4)
      }
    }
    const m = selectedStart
    c.setLineDash([3, 3])
    line(x(m), top - 6, x(m), h - foot + 4, '#ffe5abdf')
    c.setLineDash([])
    c.font = '500 ' + (tight ? 9 : 12) + 'px ' + type
    c.fillStyle = butter
    c.fillText(m * unit + ' ns', Math.max(left + 10, Math.min(x(m), right - 25)), h - foot * 0.46)
  }
  function pick(ev) {
    if (!geometry) return
    const { left, right, top, banner, dt } = geometry
    const box = canvas.getBoundingClientRect()
    const x = ev.clientX - box.left,
      y = ev.clientY - box.top
    const r = Math.floor((y - top) / banner)
    if (r < 0 || r > 1 || x < left || x >= right) return
    const at = (x - left) / dt
    const result = []
    for (let i = 0; i < get('queued'); i++) {
      const start = jobs('start')[i]
      if (jobs('lane')[i] === r && at >= start && at < start + jobs('width')[i]) result.push(i)
    }
    if (!result.length) return
    const id = result[(result.indexOf(selected) + 1) % result.length]
    return { id, dx: at - jobs('start')[id] }
  }
  canvas.onpointerdown = e => {
    if (drag || e.button !== 0) return
    const hit = pick(e)
    if (!hit) return
    callbacks.choose(hit.id)
    if (jobs('locked')[hit.id]) return
    drag = { ...hit, pointer: e.pointerId }
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
    callbacks.begin()
  }
  canvas.onpointermove = e => {
    if (!drag) {
      if (e.pointerType === 'mouse') {
        const hit = pick(e)
        canvas.style.cursor = hit ? (jobs('locked')[hit.id] ? 'pointer' : 'grab') : 'default'
      }
      return
    }
    if (e.pointerId !== drag.pointer) return
    const at = (e.clientX - canvas.getBoundingClientRect().left - geometry.left) / geometry.dt
    callbacks.move(Math.round(at - drag.dx))
  }
  function finish(e) {
    if (!drag || e.pointerId !== drag.pointer) return
    drag = null
    canvas.style.cursor = ''
    callbacks.finish(e.type === 'pointercancel')
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, finish)
  const observer = new ResizeObserver(paint)
  observer.observe(canvas)
  function show(index, preview, tick) {
    selected = index
    hint = preview
    unit = tick
    canvas.setAttribute(
      'aria-label',
      'Packet ' + ticket(index) + '. Starts on tick ' + jobs('start')[index] + '.',
    )
    paint()
  }
  let drawn = 0
  // 16 ticks a second, painted about 30 times a second.
  show.sweep = t => {
    if (calm() || Math.abs(t - drawn) < 1 / 32) return
    drawn = t
    beam = (t * 16) % slots
    paint()
  }
  return show
}
