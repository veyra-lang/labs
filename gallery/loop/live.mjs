// Live wire: two queues, one wire and no pause. The rules are in
// extension.vey. This file draws the board and plays the packets as notes.
import { instantiate } from '../../src/index.mjs'
import { offerSheet } from '../offer.mjs'
import { runFrame, runMode } from '../run.mjs'
import { Floats, Shake, Sparks, calm, chase, ease } from '../juice.mjs'
import { passport } from '../passport.mjs'
import { pitch, tones } from '../tones.mjs'
import { chip, currents, paintBoard, route } from './board.mjs'
import { dailyFirst, dailyShifts, liveDay, liveMarks } from './shifts.mjs'

const line = 8
const inks = ['#81f3bd', '#86cbff'],
  gold = '#ffd45e',
  fake = '#d47bff',
  burnt = '#ff6d4a'
const parts = [
  ['M4 12h4l1-4h6l1 4h4M9 8v8h6V8', 'Spare fuse', 'One more mistake before the lights go out.'],
  [
    'M4 4v16M20 4v16M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3',
    'Wide gate',
    'More room for early and late presses.',
  ],
  ['M3 9h7V5l4 7-4 7v-4H3M18 5v14M21 5v14', 'Compressor', 'New packets are one byte shorter.'],
  [
    'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
    'Filter',
    'The first noise in each shift does no harm.',
  ],
  ['M12 3v18M4 7l16 10M20 7 4 17', 'Cool queue', 'Packets wait a quarter longer.'],
  [
    'M12 3l2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z',
    'Gold contacts',
    'Clean links pay double.',
  ],
  [
    'M7 4v14M4 15l3 3 3-3M17 20V6M14 9l3-3 3 3',
    'Sorter',
    'Swap the first two packets. Keys Q and E, or tap the second one.',
  ],
  ['M12 4a8 8 0 1 0 .01 0M12 8v4l3 2', 'Bonus pay', '200 points now.'],
]

export function liveWire(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, g, $ } = app,
    daily = mode === 'daily'
  const lab = instantiate(app.vm.module)
  const twin = { e: lab.exports, a: lab.arrays, get: n => lab.exports[n].value }
  const run = runFrame(app, {
    mode,
    unit: 'points',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' shift' : ' shifts') + ' done'),
    mark: n => (daily ? n + ' points' : n + ' shifts'),
    marks: liveMarks,
    retry: () => start(),
  })
  if (daily) run.marks = liveDay(twin, run.seed)
  const offer = offerSheet('partSheet')
  $('pause').hidden = false
  const sparks = new Sparks(520),
    floats = new Floats('700 1px Plex,monospace'),
    shake = new Shake(15)
  let acc = 0,
    seen = 0,
    wire = [],
    flash = 0,
    alarm = 0,
    power = 0,
    shown = 0,
    started = false,
    wait = 0,
    drop = [0, 0],
    board = null,
    lines = [],
    pressed = [0, 0],
    heat = 0,
    banner = 0,
    news = []

  function layout() {
    const { w, h, phone } = app
    const head = phone ? w * 0.36 : w * 0.34
    const mid = phone ? h * 0.45 : h * 0.47
    const lift = phone ? h * 0.18 : h * 0.205
    return {
      w,
      h,
      phone,
      head,
      mid,
      lift,
      byte: phone ? 15 : 27,
      thick: phone ? 30 : 40,
      rows: [mid - lift, mid + lift],
    }
  }
  function paintBack() {
    const { w, h } = app,
      ratio = app.ratio * app.scale
    board = document.createElement('canvas')
    board.width = Math.max(1, Math.round(w * ratio))
    board.height = Math.max(1, Math.round(h * ratio))
    const b = board.getContext('2d')
    b.setTransform(ratio, 0, 0, ratio, 0, 0)
    lines = route(w, h, 19, app.phone ? 22 : 40)
    paintBoard(b, w, h, lines, { parts: app.phone ? 4 : 8 })
    const L = layout()
    // The wire lies in a milled slot.
    const y = L.mid
    b.fillStyle = '#020a0bd0'
    b.beginPath()
    b.roundRect(L.phone ? 52 : 118, y - L.thick * 0.85, w, L.thick * 1.7, 12)
    b.fill()
    b.strokeStyle = '#d99a4c88'
    b.lineWidth = 2
    b.stroke()
    for (const [i, row] of L.rows.entries()) {
      b.fillStyle = '#031312a8'
      b.beginPath()
      b.roundRect(
        L.phone ? 6 : 20,
        row - L.thick * 0.95,
        L.head + (L.phone ? 128 : 240),
        L.thick * 1.9,
        12,
      )
      b.fill()
      b.strokeStyle = inks[i] + '42'
      b.lineWidth = 1.5
      b.stroke()
    }
    if (!L.phone)
      for (const [i, row] of L.rows.entries())
        chip(b, 34, row - 23, 92, 46, 'WRITER ' + 'AB'[i], { pins: 6, ink: inks[i] })
    // A quiet band keeps the numbers readable.
    const shade = b.createLinearGradient(0, 0, 0, L.phone ? 104 : 86)
    shade.addColorStop(0, '#021110f2')
    shade.addColorStop(0.7, '#021110b0')
    shade.addColorStop(1, '#02111000')
    b.fillStyle = shade
    b.fillRect(0, 0, w, L.phone ? 104 : 86)
    const cw = L.phone ? 48 : 104
    chip(b, L.phone ? 3 : 12, y - 38, cw, 76, L.phone ? 'RX' : 'RECEIVER', {
      pins: L.phone ? 3 : 7,
    })
  }
  function start() {
    run.cancel()
    offer.close()
    e.liveStart(run.seed, daily ? dailyFirst : 1)
    acc = seen = shown = flash = alarm = 0
    wire = []
    news = []
    started = false
    wait = 0
    banner = 2.2
    sparks.clear()
    floats.clear()
    shake.trauma = 0
  }
  const x = t => {
    const L = layout()
    return L.head + ((t - get('clock') - acc * 60) * L.byte) / get('byteSteps')
  }
  function hear() {
    const L = layout()
    for (; seen < get('notes'); seen++) {
      const k = seen % 16
      const what = a['note.what'][k],
        lane = a['note.lane'][k],
        size = a['note.size'][k],
        value = a['note.value'][k]
      const y = L.rows[lane],
        ink = inks[lane]
      if (what === 1 || what === 2) {
        const until = get('edge')
        wire.push({
          lane,
          size,
          from: until - size * get('byteSteps'),
          until,
          step: get('byteSteps'),
          kind: a['note.kind'][k],
          sung: 0,
          fall: 0,
          root: (seen % 4) + lane * 2,
          links: get('links'),
        })
        drop[lane] = 1
        sparks.burst(L.head + 8, L.mid, {
          n: what === 2 ? 22 : 9,
          speed: 210,
          colors: [ink, '#fff8dc', gold],
          kind: 'glow',
          size: 3.4,
          life: 0.5,
          spread: 2.4,
          angle: lane ? Math.PI / 2 : -Math.PI / 2,
        })
        if (value)
          floats.add(
            L.head + 34,
            L.mid - L.thick - 16,
            '+' + value,
            what === 2 ? gold : '#e6fff2',
            what === 2 ? 21 : 16,
          )
        if (what === 2) {
          const n = get('links')
          tones.note(pitch(Math.min(16, 4 + n), 60), {
            type: 'triangle',
            dur: 0.2,
            gain: 0.13,
            wet: 0.7,
          })
          if (n === 12) passport.report('loop', 'feat', { id: 'twelvelinks' })
          if (n > 0 && n % 5 === 0) {
            floats.add(L.head + 90, L.mid - L.lift * 0.5, n + ' links', gold, 30, 1.4)
            tones.chain(Math.min(8, n / 5 + 2), { root: 60 })
          }
        } else tones.play('tap')
      } else if (what === 9) {
        floats.add(L.head + 60, y, 'Filtered', '#c7f5ff', 18)
        tones.play('thud')
      } else if (what === 3 || what === 4 || what === 5) {
        const text = what === 3 ? 'Collision' : what === 4 ? 'Lost in noise' : 'That was a fake'
        flash = 1
        heat = 1
        shake.add(what === 3 ? 0.8 : 0.6)
        const place = L.head + 20
        sparks.burst(place, L.mid, {
          n: 46,
          speed: 420,
          colors: [burnt, '#ffe3a1', '#fff'],
          kind: 'streak',
          size: 2.6,
          gravity: 620,
          life: 0.8,
        })
        sparks.burst(place, L.mid, {
          n: 16,
          speed: 90,
          colors: ['#54606288', '#2a3335aa'],
          kind: 'puff',
          size: 22,
          gravity: -120,
          life: 1.4,
        })
        floats.add(place + 60, L.mid - L.thick - 18, text, what === 5 ? fake : '#ff9d7d', 24, 1.5)
        tones.play('hurt')
        tones.noise({ dur: 0.35, gain: 0.3, from: 3600, to: 180, q: 0.5 })
        if (what === 3) wire = wire.filter(p => p.until < get('clock'))
      } else if (what === 6) {
        flash = 0.7
        shake.add(0.5)
        floats.add(L.head + 10, y - L.thick, 'Burnt out', '#ff9d7d', 22, 1.4)
        sparks.burst(L.head + 18, y, {
          n: 30,
          speed: 220,
          colors: [burnt, gold],
          kind: 'glow',
          size: 4,
          gravity: 260,
        })
        tones.play('hurt')
      } else if (what === 7) {
        floats.add(L.head + 24, y - L.thick, 'Fake gone  +30', fake, 17)
        sparks.burst(L.head + 24, y, {
          n: 14,
          speed: 120,
          colors: [fake, '#fff'],
          kind: 'square',
          size: 4,
        })
        tones.play('coin')
      } else if (what === 8) {
        wait = 1.25
        floats.add(
          L.w * 0.5,
          L.mid - L.lift * 0.5,
          'Shift ' + size + ' done  +' + value,
          gold,
          32,
          1.6,
        )
        for (let i = 0; i < 5; i++)
          sparks.burst(L.w * (0.2 + i * 0.16), L.mid, {
            n: 18,
            speed: 330,
            colors: [...inks, gold, '#fff'],
            kind: 'glow',
            size: 4,
            gravity: 220,
            life: 1.2,
          })
        tones.play('level')
      }
    }
  }
  function press(lane) {
    if (get('phase') !== 0) return
    started = true
    pressed[lane] = 1
    e.livePress(lane)
    hear()
    if (get('phase') === 2) end()
  }
  function swap(lane) {
    if (e.swapFront(lane)) tones.play('turn')
  }
  function end() {
    const won = daily && get('shifts') >= dailyShifts
    offer.close()
    if (daily && !won)
      run.finish(get('points'), {
        wait: 1100,
        note:
          'Shift ' +
          (get('shift') - dailyFirst + 1) +
          ' of ' +
          dailyShifts +
          ' blew the last fuse.',
      })
    else if (daily) run.finish(get('points'), { wait: 1300 })
    else
      run.finish(get('shifts'), {
        wait: 1100,
        note: get('points') + ' points. Best chain: ' + get('bestLink') + ' links.',
      })
  }
  function between() {
    if (daily && get('shifts') >= dailyShifts) {
      end()
      return
    }
    if (get('shifts') === 5) passport.report('loop', 'feat', { id: 'fiveshifts' })
    offer.show({
      label: 'Shift ' + get('shift') + ' done · ' + get('points') + ' points',
      title: 'Fit one part',
      cards: [...a.stall].map(k => parts[k]),
      pick(i) {
        e.takePart(i)
        wire = []
        banner = 2
        started = false
      },
    })
  }
  function capsule(
    px,
    y,
    size,
    lane,
    { kind = 0, left = 1, front = false, glow = 0, small = false, t = 0 } = {},
  ) {
    const L = layout()
    const ink = kind === 2 ? fake : kind === 1 ? gold : inks[lane]
    const bw = small ? (L.phone ? 5 : 8) : L.byte,
      w = size * bw - 3,
      th = small ? L.thick * 0.72 : L.thick
    const danger = left < 0.28
    const jx = danger && !calm() ? Math.sin(t * 60 + size) * 1.6 : 0
    g.save()
    g.translate(px + jx, y - th / 2)
    if (glow) {
      g.shadowColor = ink
      g.shadowBlur = glow
    }
    const fill = g.createLinearGradient(0, 0, 0, th)
    fill.addColorStop(0, ink)
    fill.addColorStop(1, front ? ink : ink + '99')
    g.fillStyle = '#04100f'
    g.beginPath()
    g.roundRect(0, 0, w, th, 7)
    g.fill()
    g.shadowColor = 'transparent'
    g.globalAlpha *= front ? 1 : 0.75
    g.fillStyle = fill
    g.beginPath()
    g.roundRect(1.5, 1.5, w - 3, th - 3, 6)
    g.fill()
    g.fillStyle = '#ffffff55'
    g.fillRect(6, 4, Math.max(0, w - 12), 3)
    // One window for each byte.
    for (let i = 0; i < size; i++) {
      const cell = i * bw + (small ? 1.5 : 4)
      g.fillStyle = kind === 2 ? '#2a0838cc' : '#06201acc'
      g.fillRect(cell, th * 0.33, bw - (small ? 3 : 8) + 1, th * 0.4)
      if (small) continue
      g.fillStyle = ink
      const bits = (size * 37 + i * 53 + lane * 11) & 15
      for (let b = 0; b < 4; b++)
        if (bits & (1 << b) || (kind === 2 && Math.sin(t * 19 + i * 3 + b) > 0))
          g.fillRect(
            cell + 2 + ((b % 2) * (bw - 12)) / 1.6,
            th * (b < 2 ? 0.37 : 0.55),
            (bw - 12) / 2.2,
            th * 0.12,
          )
    }
    if (kind === 2 && !small) {
      g.strokeStyle = '#fff'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(w / 2 - 7, th / 2 - 7)
      g.lineTo(w / 2 + 7, th / 2 + 7)
      g.moveTo(w / 2 + 7, th / 2 - 7)
      g.lineTo(w / 2 - 7, th / 2 + 7)
      g.stroke()
    }
    g.restore()
    if (left < 1) {
      const len = (w - 4) * Math.max(0, left)
      g.fillStyle = '#0009'
      g.fillRect(px + 2, y - th / 2 - 8, w - 4, 4)
      g.fillStyle = danger ? burnt : kind === 2 ? fake : left < 0.55 ? gold : '#d9fff0'
      g.fillRect(px + 2, y - th / 2 - 8, len, 4)
      if (danger && !small && Math.random() < 0.3 && !calm())
        sparks.burst(px + 2 + len, y - th / 2 - 6, {
          n: 1,
          speed: 70,
          colors: [gold, burnt],
          kind: 'glow',
          size: 2,
          life: 0.4,
          gravity: 160,
        })
    }
  }
  function storm(from, to, y, t) {
    const L = layout()
    g.save()
    g.beginPath()
    g.rect(from, y - L.thick * 1.45, to - from, L.thick * 2.9)
    g.clip()
    const haze = g.createLinearGradient(0, y - L.thick * 1.4, 0, y + L.thick * 1.4)
    haze.addColorStop(0, '#ff3d7a00')
    haze.addColorStop(0.5, '#ff3d7a70')
    haze.addColorStop(1, '#ff3d7a00')
    g.fillStyle = haze
    g.fillRect(from, y - L.thick * 1.45, to - from, L.thick * 2.9)
    g.globalCompositeOperation = 'lighter'
    const beat = calm() ? 0 : Math.floor(t * 14)
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = k ? '#ff6f9d99' : '#ffe1ea'
      g.lineWidth = k ? 4 : 1.8
      g.beginPath()
      for (let px = from - 8, i = 0; px < to + 14; px += 9, i++) {
        const n =
          Math.sin((i + k * 7 + Math.round(from / 900)) * 12.9898 + beat * 78.233) * 43758.5453
        const v = (n - Math.floor(n) - 0.5) * L.thick * 2.1
        i ? g.lineTo(px, y + v) : g.moveTo(px, y + v)
      }
      g.stroke()
    }
    g.restore()
  }
  function fuse(px, py, whole, t) {
    g.save()
    g.translate(px, py)
    g.fillStyle = '#c9cdc4'
    g.fillRect(-17, -7, 8, 14)
    g.fillRect(9, -7, 8, 14)
    g.fillStyle = whole ? '#fff3c238' : '#1a1512cc'
    g.strokeStyle = whole ? '#ffe9b0' : '#73635a'
    g.beginPath()
    g.roundRect(-9, -8, 18, 16, 3)
    g.fill()
    g.lineWidth = 1
    g.stroke()
    g.strokeStyle = whole ? gold : '#5d4a40'
    g.lineWidth = 2
    if (whole) {
      g.shadowColor = gold
      g.shadowBlur = 9 + Math.sin(t * 4 + px) * 3
    }
    g.beginPath()
    g.moveTo(-9, 0)
    if (whole) g.bezierCurveTo(-3, -6, 3, 6, 9, 0)
    else {
      g.lineTo(-4, 2)
      g.moveTo(5, -3)
      g.lineTo(9, 0)
    }
    g.stroke()
    g.restore()
  }
  function draw(t, dt) {
    const L = layout()
    if (!board) paintBack()
    shake.step(dt, t)
    sparks.step(dt)
    floats.step(dt)
    const links = get('links')
    power = chase(power, Math.min(1, links / 14), 3, dt)
    flash = Math.max(0, flash - dt * 2.4)
    heat = Math.max(0, heat - dt * 0.7)
    banner = Math.max(0, banner - dt)
    pressed = pressed.map(v => Math.max(0, v - dt * 6))
    drop = drop.map(v => Math.max(0, v - dt * 7))
    shown = chase(shown, get('points'), 9, dt)
    g.save()
    g.translate(shake.x, shake.y)
    g.drawImage(board, 0, 0, L.w, L.h)
    currents(g, lines, t, 0.25 + power * 0.75)
    const y = L.mid,
      clock = get('clock'),
      left0 = L.phone ? 52 : 118
    // The bare wire, brighter with every link.
    const metal = g.createLinearGradient(0, y - 9, 0, y + 9)
    metal.addColorStop(0, '#5f3a16')
    metal.addColorStop(0.35, '#ffcf86')
    metal.addColorStop(1, '#5a3210')
    g.fillStyle = metal
    g.fillRect(left0, y - 5, L.w, 10)
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.shadowColor = gold
    g.shadowBlur = 26
    g.fillStyle = 'rgba(255,205,110,' + (0.1 + power * 0.5) + ')'
    g.fillRect(left0, y - 3, L.w, 6)
    g.restore()
    const step = get('byteSteps')
    for (let k = Math.floor(clock / step) - 20; k < clock / step + 60; k++) {
      const px = x(k * step)
      if (px < left0 || px > L.w) continue
      g.fillStyle = k % 4 ? '#8fb7a63d' : '#d7f2e47a'
      g.fillRect(px - 0.5, y + L.thick * 0.6, 1, k % 4 ? 5 : 10)
    }
    for (let i = 0; i < 12; i++) {
      const from = a['haze.from'][i],
        to = a['haze.until'][i]
      if (to <= from || x(to) < left0 || x(from) > L.w) continue
      storm(Math.max(left0, x(from)), x(to), y, t)
    }
    for (const p of wire) {
      p.fall = Math.min(1, p.fall + dt * 9)
      const from = x(p.from)
      const py = y + (L.rows[p.lane] - y) * (1 - ease.out(p.fall))
      if (from > L.w || x(p.until) < left0 - 10) continue
      g.save()
      g.beginPath()
      g.rect(left0 - 4, 0, L.w, L.h)
      g.clip()
      capsule(from, py, p.size, p.lane, { kind: p.kind, front: true, glow: 20 + power * 24, t })
      g.restore()
      const passed = Math.floor((clock - p.from) / p.step)
      while (p.sung <= passed && p.sung < p.size) {
        tones.note(pitch(p.root + p.sung + (p.lane ? 0 : 5), p.kind ? 60 : 48), {
          type: p.lane ? 'sine' : 'triangle',
          dur: 0.13,
          gain: 0.07,
          wet: 0.8,
          pan: p.lane ? 0.3 : -0.3,
        })
        p.sung++
      }
    }
    wire = wire.filter(p => x(p.until) > left0 - 20)
    // The gate: green when the front packet can leave.
    for (const lane of [0, 1]) {
      const n = get(lane ? 'queueB' : 'queueA'),
        row = L.rows[lane]
      const side = lane ? -1 : 1
      const when = e.frontOpening(lane)
      const kind = a['item.kind'][lane * line]
      const near = when < 0 ? 99 : (when - clock) / step
      const open = n > 0 && kind !== 2 && near <= e.snap() / step
      if (n > 0 && kind !== 2) {
        const wide = a['item.size'][lane * line] * L.byte - 3
        const beam = g.createLinearGradient(0, row, 0, y)
        const ink = open ? inks[lane] : near < 2.5 ? gold : burnt
        beam.addColorStop(0, ink + (open ? '9c' : '40'))
        beam.addColorStop(1, ink + (open ? '30' : '0a'))
        g.fillStyle = beam
        g.beginPath()
        g.moveTo(L.head + 2, row + side * L.thick * 0.5)
        g.lineTo(L.head + wide - 2, row + side * L.thick * 0.5)
        g.lineTo(L.head + wide - 2, y - side * L.thick * 0.6)
        g.lineTo(L.head + 2, y - side * L.thick * 0.6)
        g.fill()
        // Where it would lie on the wire now.
        g.strokeStyle = ink + (open ? 'ff' : '66')
        g.lineWidth = open ? 2.5 : 1.2
        g.setLineDash(open ? [] : [4, 5])
        g.beginPath()
        g.roundRect(L.head + 1, y - side * 2 - L.thick * 0.58 + side * 2, wide, L.thick * 1.16, 8)
        g.stroke()
        g.setLineDash([])
      }
      let px = L.head
      for (let i = 0; i < n; i++) {
        const k = lane * line + i
        const size = a['item.size'][k],
          o = {
            kind: a['item.kind'][k],
            left: a['item.left'][k] / a['item.full'][k],
            front: i === 0,
            small: i > 0,
            glow: i ? 0 : open ? 22 : 6,
            t,
          }
        if (i) px -= size * (L.phone ? 5 : 8) + 7
        if (px < (L.phone ? 10 : 136)) break
        g.save()
        if (i === 0 && drop[lane]) g.globalAlpha = 1 - drop[lane] * 0.6
        capsule(px, row, size, lane, o)
        g.restore()
      }
      if (n === 0) {
        g.fillStyle = '#9fc4b36e'
        g.font = '500 13px Plex,monospace'
        g.textAlign = 'left'
        g.textBaseline = 'middle'
        g.fillText('waiting…', L.head + 6, row)
      }
      const tagX = L.head + (L.phone ? 96 : 206)
      const push = pressed[lane] * 4
      g.fillStyle = '#04100fcc'
      g.beginPath()
      g.roundRect(tagX, row - 15 + 4, 30, 30, 7)
      g.fill()
      g.fillStyle = open ? inks[lane] : '#6f8a7f'
      g.beginPath()
      g.roundRect(tagX, row - 15 + push, 30, 30, 7)
      g.fill()
      g.fillStyle = '#051412'
      g.font = '700 16px Plex,monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(lane ? 'B' : 'A', tagX + 15, row + 1 + push)
    }
    g.strokeStyle = '#fff6d8'
    g.lineWidth = 2
    g.shadowColor = '#fff1b8'
    g.shadowBlur = 14
    g.beginPath()
    g.moveTo(L.head, y - L.thick * 1.15)
    g.lineTo(L.head, y + L.thick * 1.15)
    g.stroke()
    g.shadowColor = 'transparent'
    sparks.draw(g)
    floats.draw(g)
    g.restore()
    hud(t, L, links)
    if (flash) {
      g.fillStyle = 'rgba(255,96,54,' + flash * 0.24 + ')'
      g.fillRect(0, 0, L.w, L.h)
    }
  }
  function hud(t, L, links) {
    const pad = L.phone ? 12 : 26,
      top = L.phone ? 24 : 30
    const n = Math.max(3, get('fuses'))
    for (let i = 0; i < n; i++) fuse(pad + 17 + i * (L.phone ? 38 : 44), top, i < get('fuses'), t)
    g.textBaseline = 'middle'
    g.textAlign = 'right'
    g.fillStyle = gold
    g.font = '500 ' + (L.phone ? 24 : 34) + 'px Plex,monospace'
    g.fillText(String(Math.round(shown)), L.w - pad, top + 1)
    const wide = L.phone ? L.w - pad * 2 : 340,
      bx = (L.w - wide) / 2,
      by = L.phone ? top + 32 : top - 2
    g.fillStyle = '#021110c8'
    g.beginPath()
    g.roundRect(bx - 3, by - 3, wide + 6, 14, 7)
    g.fill()
    const part = Math.min(1, get('sent') / get('quota'))
    if (part > 0) {
      const fill = g.createLinearGradient(bx, 0, bx + wide, 0)
      fill.addColorStop(0, inks[0])
      fill.addColorStop(1, gold)
      g.fillStyle = fill
      g.beginPath()
      g.roundRect(bx, by, Math.max(8, wide * part), 8, 4)
      g.fill()
    }
    g.fillStyle = '#d8efe2'
    g.textAlign = 'center'
    g.font = '500 13px Plex,monospace'
    const count = daily ? get('shift') - dailyFirst + 1 + ' of ' + dailyShifts : get('shift')
    g.fillText(
      'Shift ' + count + '  ·  ' + get('sent') + ' / ' + get('quota') + ' packets',
      L.w / 2,
      by + 24,
    )
    if (links > 1) {
      const size = (L.phone ? 25 : 34) + Math.min(16, links)
      g.save()
      g.shadowColor = gold
      g.shadowBlur = 20 * power
      g.fillStyle = gold
      g.font = '700 ' + size + 'px Plex,monospace'
      g.textAlign = 'left'
      g.fillText('×' + links, L.phone ? L.head + 140 : L.head + 270, L.mid - L.lift * 0.52)
      g.restore()
    }
    const base = L.phone ? L.h - 62 : L.h - 40
    g.textAlign = 'center'
    g.font = '500 ' + (L.phone ? 14 : 16) + 'px Plex,monospace'
    g.fillStyle = '#e4f6ec'
    const tip = get('phase') === 2 ? '' : hint()
    if (tip) {
      const w = g.measureText(tip).width
      g.fillStyle = '#031211d0'
      g.beginPath()
      g.roundRect(L.w / 2 - w / 2 - 16, base - 17, w + 32, 34, 10)
      g.fill()
      g.fillStyle = '#e4f6ec'
      g.fillText(tip, L.w / 2, base + 1)
    }
    if (banner > 0) {
      const k = Math.min(1, banner, (2.2 - banner) * 5)
      g.globalAlpha = Math.max(0, k)
      g.fillStyle = '#fff6dc'
      g.font = '600 ' + (L.phone ? 34 : 58) + 'px Title,sans-serif'
      const name = get('shift') % 5 === 0 ? 'Storm shift' : 'Shift ' + count
      g.lineWidth = 10
      g.strokeStyle = '#04100fd0'
      const bx = L.w * (L.phone ? 0.5 : 0.66),
        by = L.phone ? L.mid + L.lift * 1.6 : L.mid - L.lift
      g.strokeText(name, bx, by)
      g.fillText(name, bx, by)
      g.globalAlpha = 1
    }
  }
  function hint() {
    const s = get('shift')
    if (!started || get('sent') < 3) {
      if (s === 2) return 'Red noise eats packets. Send in the gaps.'
      if (s === 3) return 'Gold packets pay double and burn fast.'
      if (s === 5) return 'Purple packets are fakes. Let them burn out.'
      return app.phone
        ? 'Tap a queue when its light reaches the wire.'
        : 'Press A or B when the light turns bright.'
    }
    return ''
  }
  start()
  return {
    run,
    offer,
    update(dt) {
      if (run.open || offer.open) return
      const phase = get('phase')
      if (phase === 1) {
        // The last packets leave the wire before the parts arrive.
        if (wait > 0 && (wait -= dt) <= 0) between()
        return
      }
      if (phase === 2) return
      acc += dt
      while (acc >= 1 / 60) {
        acc -= 1 / 60
        e.liveStep()
        if (get('phase') !== 0) break
      }
      hear()
      if (get('phase') === 2) end()
    },
    draw,
    resize() {
      board = null
    },
    reset: start,
    key(code) {
      if (code === 'KeyA' || code === 'ArrowUp' || code === 'KeyW') press(0)
      else if (code === 'KeyB' || code === 'ArrowDown' || code === 'KeyS' || code === 'KeyL')
        press(1)
      else if (code === 'KeyQ') swap(0)
      else if (code === 'KeyE') swap(1)
      else if (get('phase') === 2) run.reopen()
    },
    press(p) {
      const L = layout()
      if (get('phase') === 2) return run.reopen()
      const lane = p.y < L.mid ? 0 : 1
      // A tap on the second packet swaps it forward.
      if (
        get('phase') === 0 &&
        a.owned[6] &&
        p.x < L.head - 4 &&
        p.x > L.head - 80 &&
        Math.abs(p.y - L.rows[lane]) < 34
      )
        swap(lane)
      else press(lane)
    },
  }
}
