// The storm watch: several ships call at once and there are two boats. The
// rules are in extension.vey. This file draws the room, the dial and the chart.
import { instantiate } from '../../src/index.mjs'
import { Floats, Shake, Sparks, calm, chase, ease } from '../juice.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { runFrame, runMode } from '../run.mjs'
import { tones } from '../tones.mjs'
import { dailyFirst, dailyHours, dailyStorm, stormMarks } from './nights.mjs'
import { beam, dusk, lamplight, outside, swell, windowLight } from './room.mjs'

const tau = Math.PI * 2,
  calls = 8
const paper = '#342f26',
  cream = '#f3e4ba',
  amber = '#ffba54'
const inks = [
  '#aa3b21',
  '#1f6a5c',
  '#4c4a9c',
  '#8a5a00',
  '#1a6391',
  '#87306b',
  '#4b6d18',
  '#5c4030',
]
const lights = [
  '#ff9a7a',
  '#7ff0d0',
  '#b9b4ff',
  '#ffd05e',
  '#8bd3ff',
  '#ff9ede',
  '#c3ee78',
  '#e0b89c',
]
const names =
  'Kittiwake Orion Salt Elbe Aster Tern Loft Gull Ember Heron Marlin Isolde Plover Ness Corrie Skua Brant Fulmar Linnet Sula Petrel Wren Dunlin Eider'.split(
    ' ',
  )
const kinds = ['Trawler', 'Ferry', 'Yacht', 'Trawler']
const aids = [
  ['M3 14h18l-3 5H6zM12 14V4l6 7h-6', 'Another boat', 'One more boat in port.'],
  ['M4 15l5-8 4 6 3-4 4 6M3 19h18', 'Fast engines', 'Every boat is quicker.'],
  [
    'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
    'Sharp ears',
    'Bearings come sooner and the dial forgives more.',
  ],
  [
    'M12 21V11M12 3v3M6 5l2 3M18 5l-2 3M4 11h4M16 11h4',
    'Bright flares',
    'Crews are seen from farther away.',
  ],
  ['M5 5h14v14H5zM5 12h14M12 5v14', 'Hull patches', 'Ships stay afloat for longer.'],
  ['M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0', 'Tide tables', 'Ships drift half as fast.'],
  ['M12 3a9 9 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0', 'Second chance', 'One lost ship is forgiven.'],
  ['M4 7l8 6 8-6M4 5h16v14H4z', 'Thanks', 'The town sends 200 points.'],
]

export function storm(app, chartPaper) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, g, $, keys } = app,
    daily = mode === 'daily'
  const lab = instantiate(app.vm.module)
  const twin = { e: lab.exports, a: lab.arrays, get: n => lab.exports[n].value }
  const run = runFrame(app, {
    mode,
    unit: 'points',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' hour' : ' hours') + ' on watch'),
    mark: n => (daily ? n + ' points' : n + ' hours'),
    marks: stormMarks,
    retry: () => start(),
  })
  if (daily) run.marks = dailyStorm(twin, run.seed)
  const offer = offerSheet('aidSheet')
  $('pause').hidden = false
  // The header has no room for the campaign during a watch.
  $('changeMode')?.remove()
  const sparks = new Sparks(420),
    floats = new Floats('700 1px "IBM Plex Mono",monospace'),
    shake = new Shake(12)
  const hiss = tones.bed('hiss', { hz: 2600, rate: 1.4 }),
    wind = tones.bed('wind', { hz: 420, rate: 0.5 }),
    tone = tones.bed('carrier', { wave: 'sine', hz: 3000, pitch: 640 })
  let acc = 0,
    seen = 0,
    shown = 0,
    wait = 0,
    flash = 0,
    bolt = 1,
    red = 0,
    drag = 0,
    mouse = null,
    cache = null,
    fixes = [],
    lines = [],
    dots = [],
    banner = 0,
    sent = 0,
    learned = 0,
    knob = 0,
    titles = []

  const box = () => {
    const { w, h, phone } = app
    if (phone) {
      const s = Math.min(w - 16, h * 0.5)
      const top = Math.max(76, h - s - 236)
      return {
        window: [0, 0, w, top - 6],
        chart: [(w - s) / 2, top, s],
        radio: [8, top + s + 10, w - 16, h - top - s - 18],
      }
    }
    const s = Math.min(h - 28, w * 0.5),
      x = w - s - 18,
      left = x - 36,
      high = (h - 28) * 0.47
    return {
      window: [18, 14, left, high],
      chart: [x, 14, s],
      radio: [18, 14 + high + 14, left, h - 28 - high - 14],
    }
  }
  function start() {
    run.cancel()
    offer.close()
    e.stormStart(run.seed, daily ? dailyFirst : 1)
    acc = seen = shown = wait = flash = red = sent = learned = 0
    fixes = Array.from({ length: calls }, () => null)
    lines = Array(calls).fill(0)
    titles = Array(calls).fill('')
    dots = []
    sparks.clear()
    floats.clear()
    banner = 2.4
  }
  const place = (x, y) => {
    const [cx, cy, s] = box().chart
    return [cx + x * s, cy + y * s]
  }
  const kindOf = k => kinds[a['wreck.kind'][k]]
  const say = (x, y, words, ink, size = 1, life = 1.4) =>
    floats.add(x, y, words, ink, (app.phone ? 14 : 18) * size, life)
  function finish() {
    offer.close()
    const crew = get('souls')
    run.finish(daily ? get('fame') : get('hours'), {
      wait: 1600,
      note: daily
        ? get('hours') >= dailyHours
          ? crew + ' people came home.'
          : 'Three ships were lost in hour ' + (get('hours') + 1) + ' of ' + dailyHours + '.'
        : crew + ' people came home. ' + get('fame') + ' points.',
    })
  }
  function hear() {
    for (; seen < get('newsCount'); seen++) {
      const n = seen % 24,
        what = a['news.what'][n],
        k = a['news.who'][n],
        value = a['news.value'][n]
      const [x, y] = place(a['news.x'][n], a['news.y'][n])
      if (what === 1) {
        fixes[k] = null
        lines[k] = 0
        titles[k] = names[(seen * 7 + get('hour') * 5) % names.length]
        tones.note(880, { type: 'square', dur: 0.08, gain: 0.05 })
        tones.note(880, { type: 'square', delay: 0.14, dur: 0.08, gain: 0.05 })
      } else if (what === 2) {
        tones.note(520 + value * 130, { type: 'triangle', dur: 0.2, gain: 0.16, wet: 0.5 })
        learned = Math.max(learned, value)
      } else if (what === 3) {
        learned = 3
        const echo = a['wreck.kind'][k] === 3
        if (!echo) {
          sparks.burst(x, y, {
            n: 20,
            speed: 130,
            colors: [inks[k], '#fff7d0'],
            kind: 'ring',
            size: 5,
            life: 0.7,
          })
          tones.chain(4)
        }
      } else if (what === 4) {
        const [rx, ry, rw] = box().radio
        say(rx + rw / 2, ry + 40, 'An echo. Nobody is there.  +' + value, '#9df3dd')
        tones.play('pop')
        fixes[k] = null
      } else if (what === 5) {
        sent++
        dots.push({ x, y, left: 1 })
        tones.noise({ dur: 0.5, gain: 0.14, from: 300, to: 900, q: 0.6 })
        tones.note(196, { type: 'sawtooth', dur: 0.4, gain: 0.07, to: 233 })
      } else if (what === 6) {
        say(x, y - 26, '+' + value, '#fff0a8', 1.5)
        say(x, y - 4, a['wreck.crew'][k] + ' aboard', '#fff', 1)
        sparks.burst(x, y, {
          n: 46,
          speed: 260,
          colors: ['#ffd65e', '#fff', lights[k]],
          kind: 'star',
          size: 5,
          life: 1.1,
        })
        sparks.burst(x, y, {
          n: 3,
          speed: 10,
          colors: ['#ffe9a8'],
          kind: 'ring',
          size: 12,
          life: 0.8,
        })
        tones.play('coin')
        tones.note(1318, { delay: 0.12, dur: 1.2, gain: 0.12, wet: 1 })
        fixes[k] = null
        if (get('souls') >= 200) passport.report('radio', 'feat', { id: 'twohundred' })
      } else if (what === 7) {
        say(x, y - 14, 'Nobody here', '#ffd6bd')
        tones.play('no')
      } else if (what === 8) {
        const [fx, fy] = place(a['wreck.x'][value], a['wreck.y'][value])
        say(x, y - 14, 'Flare in sight!', '#ffe08a')
        sparks.burst(fx, fy, {
          n: 26,
          speed: 170,
          colors: ['#ff6a4a', '#ffd38a'],
          kind: 'glow',
          size: 5,
          life: 1.1,
          gravity: -60,
        })
        tones.note(700, { dur: 0.7, gain: 0.16, to: 1500, wet: 0.8 })
      } else if (what === 9) {
        red = 1
        shake.add(0.9)
        say(x, y - 18, titles[k] + ' is lost', '#ffb09c', 1.35, 2)
        dots.push({ x, y, left: 2.4, lost: true })
        tones.note(130, { type: 'sawtooth', dur: 1.5, gain: 0.2, to: 62, wet: 0.9 })
        fixes[k] = null
      } else if (what === 10) {
        wait = 1.3
        const [cx, cy, s] = box().chart
        say(cx + s / 2, cy + s * 0.45, 'The hour is over  +' + value, '#fff0a8', 1.6, 1.8)
        tones.play('level')
        if (get('hours') === 5) passport.report('radio', 'feat', { id: 'fivehours' })
      } else if (what === 11) finish()
      else if (what === 12) {
        flash = 1
        bolt = seen
        shake.add(0.3)
        tones.noise({ delay: 0.25, dur: 1.9, gain: 0.32, attack: 0.05, from: 420, to: 60, q: 0.4 })
      } else if (what === 13) tones.play('tap')
    }
  }
  function between() {
    if (daily && get('hours') >= dailyHours) return finish()
    offer.show({
      label: 'Hour ' + get('hour') + ' over · ' + get('souls') + ' people home',
      title: 'What does the port send?',
      cards: [...a.shelf].map(k => aids[k]),
      pick(i) {
        e.takeAid(i)
        fixes.fill(null)
        lines.fill(0)
        banner = 2.4
      },
    })
  }
  // The crossing of the first two lines, as anyone can read it on the chart.
  function crossing(k) {
    const part = i => {
      const an = a['wreck.a' + i][k],
        nx = Math.cos(an),
        ny = Math.sin(an)
      return [nx, ny, nx * a['station.x'][i] + ny * a['station.y'][i]]
    }
    const [p, q] = [part(0), part(1)],
      det = p[0] * q[1] - p[1] * q[0]
    return [(p[2] * q[1] - q[2] * p[1]) / det, (p[0] * q[2] - q[0] * p[2]) / det]
  }
  function launch(x, y) {
    if (get('phase') !== 0) return
    // A finger near a plotted ship means that ship.
    for (const f of fixes) if (f && Math.hypot(f[0] - x, f[1] - y) < 0.045) [x, y] = f
    if (!e.freeBoats()) {
      const [px, py] = place(x, y)
      say(px, py - 14, 'No boat is free', '#ffd6bd')
      tones.play('no')
      return
    }
    e.launch(x, y)
    hear()
  }
  function tuneTo(px) {
    const [rx, , rw] = spectrum()
    const f = 400 + (400 * (px - rx)) / rw
    // The set pulls in a carrier that is close, so a finger can hold it.
    let near = Math.max(5, (13 / rw) * 400),
      pick = f
    for (let k = 0; k < calls; k++) {
      const gap = Math.abs(a['wreck.khz'][k] - f)
      if (a['wreck.stage'][k] === 1 && gap < near) [near, pick] = [gap, a['wreck.khz'][k]]
    }
    e.dialTo(pick)
  }
  const spectrum = () => {
    const [x, y, w, h] = box().radio
    const pad = app.phone ? 12 : 24
    return [x + pad, y + pad, w - pad * 2, h * (app.phone ? 0.62 : 0.6)]
  }
  function ship(x, y, kind, ink, size, t, k) {
    g.save()
    g.translate(x, y + Math.sin(t * 2 + k) * 1.6)
    g.rotate(Math.sin(t * 1.7 + k * 2) * 0.09)
    g.scale(size, size)
    g.fillStyle = ink
    g.strokeStyle = '#fff7df'
    g.lineWidth = 1.6
    g.beginPath()
    if (kind === 1) {
      g.moveTo(-17, 1)
      g.lineTo(17, 1)
      g.lineTo(13, 8)
      g.lineTo(-14, 8)
      g.closePath()
      g.rect(-12, -5, 23, 5)
      g.rect(-7, -10, 13, 4)
    } else if (kind === 2) {
      g.moveTo(-10, 3)
      g.lineTo(11, 3)
      g.lineTo(6, 8)
      g.lineTo(-7, 8)
      g.closePath()
      g.moveTo(-1, 1)
      g.lineTo(-1, -14)
      g.lineTo(9, 1)
      g.closePath()
      g.moveTo(-3, 1)
      g.lineTo(-3, -11)
      g.lineTo(-9, 1)
      g.closePath()
    } else {
      g.moveTo(-14, -1)
      g.lineTo(14, -3)
      g.lineTo(10, 8)
      g.lineTo(-11, 8)
      g.closePath()
      g.rect(-7, -9, 8, 7)
      g.rect(5, -13, 2, 10)
    }
    g.stroke()
    g.fill()
    g.restore()
  }
  function timer(x, y, r, k, ink) {
    const f = a['wreck.left'][k] / a['wreck.full'][k]
    g.lineWidth = 3
    g.strokeStyle = '#0003'
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    g.stroke()
    g.strokeStyle = f < 0.3 ? '#e2401c' : ink
    g.beginPath()
    g.arc(x, y, r, -tau / 4, -tau / 4 + tau * f)
    g.stroke()
    return f
  }
  function chart(t) {
    const [cx, cy, s] = box().chart
    const key = [Math.round(s), app.ratio].join()
    if (cache?.key !== key) cache = { key, art: chartPaper((s / 500) * app.ratio) }
    g.save()
    g.fillStyle = '#1c130c'
    g.shadowColor = '#000c'
    g.shadowBlur = 22
    g.shadowOffsetY = 7
    g.beginPath()
    g.roundRect(cx - 5, cy - 5, s + 10, s + 10, 4)
    g.fill()
    g.restore()
    g.drawImage(cache.art, cx, cy, s, s)
    g.save()
    g.beginPath()
    g.rect(cx, cy, s, s)
    g.clip()
    g.translate(cx, cy)
    dusk(g, 0, 0, s)
    swell(g, s, t, e.wet, 1.5)
    const unit = s / 500
    // Bearings. Lines that were not heard for a while grow pale.
    for (let k = 0; k < calls; k++) {
      if (a['wreck.stage'][k] !== 1) continue
      const n = a['wreck.lines'][k],
        age = a['wreck.age'][k] / 60,
        live = get('tuned') === k
      for (let i = 0; i < n; i++) {
        const an = a['wreck.a' + i][k],
          x = a['station.x'][i] * s,
          y = a['station.y'][i] * s,
          u = Math.sin(an),
          v = -Math.cos(an),
          doubt = n >= 3 ? 0.007 + age * 0.0008 : 0.05
        const long = s * 1.5
        g.globalAlpha = Math.max(0.22, (live ? 1 : 0.62) - age * 0.03)
        g.fillStyle = inks[k] + '2c'
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.sin(an - doubt) * long, y - Math.cos(an - doubt) * long)
        g.lineTo(x + Math.sin(an + doubt) * long, y - Math.cos(an + doubt) * long)
        g.fill()
        g.strokeStyle = inks[k]
        g.lineWidth = live ? 2.8 : 1.8
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + u * long, y + v * long)
        g.stroke()
      }
    }
    g.globalAlpha = 1
    for (let i = 0; i < 3; i++) {
      const x = a['station.x'][i] * s,
        y = a['station.y'][i] * s
      beam(g, x, y, s * 0.42, t, i)
      g.fillStyle = '#fbf3dc'
      g.strokeStyle = paper
      g.lineWidth = 1.5
      g.beginPath()
      g.moveTo(x - 6 * unit, y + 9 * unit)
      g.lineTo(x - 3.5 * unit, y - 8 * unit)
      g.lineTo(x + 3.5 * unit, y - 8 * unit)
      g.lineTo(x + 6 * unit, y + 9 * unit)
      g.closePath()
      g.fill()
      g.stroke()
      g.fillStyle = '#b3402a'
      g.fillRect(x - 4.7 * unit, y - 3 * unit, 9.4 * unit, 4 * unit)
      g.fillStyle = '#ffd764'
      g.beginPath()
      g.arc(x, y - 11 * unit, 4 * unit, 0, tau)
      g.fill()
      g.stroke()
    }
    const hx = e.portX() * s,
      hy = e.portY() * s
    g.fillStyle = '#7a3b22'
    g.strokeStyle = '#fbf3dc'
    g.lineWidth = 2
    g.beginPath()
    g.roundRect(hx - 13 * unit, hy - 7 * unit, 26 * unit, 14 * unit, 3)
    g.fill()
    g.stroke()
    g.fillStyle = '#fbf3dc'
    g.font = '700 ' + Math.max(9, 10 * unit) + 'px Plex,monospace'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('PORT', hx, hy + 1)
    // Ships that are placed. The ring is the time they have.
    for (let k = 0; k < calls; k++) {
      const stage = a['wreck.stage'][k]
      if (stage === 1 && a['wreck.lines'][k] >= 3 && a['wreck.kind'][k] !== 3 && get('tuned') === k)
        fixes[k] = [a['wreck.x'][k], a['wreck.y'][k]]
      if (stage === 2) fixes[k] = [a['wreck.x'][k], a['wreck.y'][k]]
      if (!fixes[k] || (stage !== 1 && stage !== 2)) continue
      const x = fixes[k][0] * s,
        y = fixes[k][1] * s,
        r = Math.max(17, 21 * unit)
      const drift =
        (a['wreck.age'][k] / 60) * Math.hypot(a['wreck.vx'][k], a['wreck.vy'][k]) * 60 * s
      if (drift > 3) {
        g.setLineDash([3, 5])
        g.strokeStyle = inks[k]
        g.lineWidth = 1.3
        g.beginPath()
        g.arc(x, y, r + drift, 0, tau)
        g.stroke()
        g.setLineDash([])
      }
      g.fillStyle = '#fbf0d2e8'
      g.beginPath()
      g.arc(x, y, r, 0, tau)
      g.fill()
      const f = timer(x, y, r, k, inks[k])
      if (f < 0.3 && !calm()) {
        g.globalAlpha = 0.5 - ((t * 1.6) % 1) * 0.5
        g.strokeStyle = '#e2401c'
        g.beginPath()
        g.arc(x, y, r + ((t * 1.6) % 1) * 16, 0, tau)
        g.stroke()
        g.globalAlpha = 1
      }
      ship(x, y, a['wreck.kind'][k], inks[k], unit * 0.95, t, k)
    }
    for (let i = 0; i < get('fleet'); i++) {
      const stage = a['boat.stage'][i]
      if (!stage) continue
      const x = a['boat.x'][i] * s,
        y = a['boat.y'][i] * s,
        tx = a['boat.tx'][i] * s,
        ty = a['boat.ty'][i] * s
      if (stage !== 3) {
        g.setLineDash([6, 6])
        g.lineDashOffset = -t * 18
        g.strokeStyle = stage === 4 ? '#5a4a3480' : '#b3271c'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(tx, ty)
        g.stroke()
        g.setLineDash([])
        if (stage !== 4) {
          g.beginPath()
          for (const q of [-1, 1]) {
            g.moveTo(tx - 6, ty - 6 * q)
            g.lineTo(tx + 6, ty + 6 * q)
          }
          g.stroke()
        }
      }
      const an = stage === 3 ? 0 : Math.atan2(ty - y, tx - x)
      g.save()
      g.translate(x, y)
      g.rotate(an)
      g.scale(unit * 1.15, unit * 1.15)
      if (stage !== 3) {
        g.strokeStyle = '#ffffffb0'
        g.lineWidth = 2
        g.beginPath()
        for (const q of [-1, 1]) {
          g.moveTo(-10, 4 * q)
          g.lineTo(-24 - 3 * Math.sin(t * 9), 10 * q)
        }
        g.stroke()
      }
      g.fillStyle = '#f0521f'
      g.strokeStyle = '#fff8e2'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(15, 0)
      g.quadraticCurveTo(8, 8, -11, 7)
      g.lineTo(-11, -7)
      g.quadraticCurveTo(8, -8, 15, 0)
      g.stroke()
      g.fill()
      g.fillStyle = a['boat.full'][i] ? '#ffe08a' : '#1d3f55'
      g.fillRect(-6, -4, 9, 8)
      g.restore()
    }
    for (const d of dots) {
      if (!d.lost) continue
      g.globalAlpha = Math.min(1, d.left)
      g.strokeStyle = '#c0301a'
      g.lineWidth = 4
      g.beginPath()
      for (const q of [-1, 1]) {
        g.moveTo(d.x - cx - 11, d.y - cy - 11 * q)
        g.lineTo(d.x - cx + 11, d.y - cy + 11 * q)
      }
      g.stroke()
      g.globalAlpha = 1
    }
    if (mouse && e.freeBoats() && get('phase') === 0) {
      const [mx, my] = [mouse[0] * s, mouse[1] * s]
      g.strokeStyle = '#b3271c'
      g.lineWidth = 2
      g.beginPath()
      g.arc(mx, my, 15, 0, tau)
      for (let q = 0; q < 4; q++) {
        g.moveTo(mx + Math.cos((q * tau) / 4) * 9, my + Math.sin((q * tau) / 4) * 9)
        g.lineTo(mx + Math.cos((q * tau) / 4) * 22, my + Math.sin((q * tau) / 4) * 22)
      }
      g.stroke()
    }
    g.restore()
  }
  function radio(t) {
    const [x, y, w, h] = box().radio,
      { phone } = app
    g.save()
    g.shadowColor = '#000b'
    g.shadowBlur = 18
    g.shadowOffsetY = 6
    const metal = g.createLinearGradient(0, y, 0, y + h)
    metal.addColorStop(0, '#6d5c49')
    metal.addColorStop(0.5, '#372f26')
    metal.addColorStop(1, '#4a3f31')
    g.fillStyle = metal
    g.beginPath()
    g.roundRect(x, y, w, h, 14)
    g.fill()
    g.restore()
    g.strokeStyle = '#9c886a'
    g.lineWidth = 1
    g.beginPath()
    g.roundRect(x + 4, y + 4, w - 8, h - 8, 11)
    g.stroke()
    const [sx, sy, sw, sh] = spectrum()
    const glass = g.createLinearGradient(0, sy, 0, sy + sh)
    glass.addColorStop(0, '#05181d')
    glass.addColorStop(0.6, '#123c42')
    glass.addColorStop(1, '#071d22')
    g.fillStyle = glass
    g.beginPath()
    g.roundRect(sx - 8, sy - 6, sw + 16, sh + 12, 10)
    g.fill()
    g.save()
    g.clip()
    g.strokeStyle = '#6d9a9038'
    g.beginPath()
    for (let i = 0; i <= 16; i++) {
      g.moveTo(sx + (i * sw) / 16, sy)
      g.lineTo(sx + (i * sw) / 16, sy + sh)
    }
    for (let i = 1; i < 6; i++) {
      g.moveTo(sx, sy + (i * sh) / 6)
      g.lineTo(sx + sw, sy + (i * sh) / 6)
    }
    g.stroke()
    const base = sy + sh - 22,
      high = sh - 70,
      noise = get('crackle') > 0 ? 0.34 : 0.05
    const at = f => {
      let v = 0.05 + noise * Math.abs(Math.sin(f * 7.7 + t * 31) * Math.cos(f * 3.1 - t * 19))
      for (let k = 0; k < calls; k++) {
        if (a['wreck.stage'][k] !== 1) continue
        const d = (f - a['wreck.khz'][k]) / 4.6
        v +=
          ((a['wreck.kind'][k] === 2 ? 0.5 : 0.8) * (0.86 + 0.14 * Math.sin(t * 13 + k * 2))) /
          (1 + d * d)
      }
      return base - Math.min(1.15, v) * high
    }
    g.beginPath()
    g.moveTo(sx, base)
    for (let i = 0; i <= sw; i += 2) g.lineTo(sx + i, at(400 + (400 * i) / sw))
    g.lineTo(sx + sw, base)
    const hot = g.createLinearGradient(0, base - high, 0, base)
    hot.addColorStop(0, '#ffcf6d77')
    hot.addColorStop(1, '#ffba5408')
    g.fillStyle = hot
    g.fill()
    g.save()
    g.shadowColor = amber
    g.shadowBlur = 9
    g.strokeStyle = '#ffc96f'
    g.lineWidth = 2
    g.stroke()
    g.restore()
    g.fillStyle = '#ffd796'
    g.font = '500 ' + (phone ? 11 : 13) + 'px Plex,monospace'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (let f = 450; f < 800; f += 100) g.fillText(f, sx + ((f - 400) / 400) * sw, sy + sh - 9)
    // Every call flies a tag with its own colour and its time.
    for (let k = 0; k < calls; k++) {
      if (a['wreck.stage'][k] !== 1) continue
      const px = sx + ((a['wreck.khz'][k] - 400) / 400) * sw,
        py = sy + 21,
        r = phone ? 12 : 15
      g.strokeStyle = lights[k] + '70'
      g.lineWidth = 1.5
      g.beginPath()
      g.moveTo(px, py + r)
      g.lineTo(px, base)
      g.stroke()
      g.fillStyle = '#04151af0'
      g.beginPath()
      g.arc(px, py, r + 3, 0, tau)
      g.fill()
      timer(px, py, r, k, lights[k])
      const n = a['wreck.lines'][k]
      g.fillStyle = lights[k]
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = i < n ? 1 : 0.25
        g.beginPath()
        g.arc(px + (i - 1) * r * 0.52, py, r * 0.19, 0, tau)
        g.fill()
      }
      g.globalAlpha = 1
    }
    const dial = sx + ((get('khz') - 400) / 400) * sw,
      k = get('tuned')
    const half = (e.earWidth() / 400) * sw
    g.fillStyle = k >= 0 ? lights[k] + '40' : '#ffe69830'
    g.fillRect(dial - half, sy, half * 2, sh)
    g.strokeStyle = '#fff1c4'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(dial, sy + 2)
    g.lineTo(dial, sy + sh)
    g.stroke()
    if (get('crackle') > 0) {
      g.globalAlpha = 0.25
      for (let i = 0; i < 60; i++) {
        g.fillStyle = i % 2 ? '#fff' : '#9fe'
        g.fillRect(sx + ((i * 83 + t * 4000) % sw), sy + ((i * 47 + t * 2600) % sh), 14, 1.5)
      }
      g.globalAlpha = 1
      g.fillStyle = '#fff'
      g.font = '700 ' + (phone ? 14 : 18) + 'px Plex,monospace'
      g.fillText('STATIC', sx + sw / 2, sy + sh / 2)
    }
    g.fillStyle = '#eaffff0d'
    g.beginPath()
    g.moveTo(sx - 8, sy - 6)
    g.lineTo(sx + sw * 0.4, sy - 6)
    g.lineTo(sx + sw * 0.24, sy + sh + 6)
    g.lineTo(sx - 8, sy + sh + 6)
    g.fill()
    g.restore()
    // Under the glass: the number, who it is and three lamps.
    const by = sy + sh + 14,
      low = y + h - by,
      mid = by + low / 2 - 2
    g.textAlign = 'left'
    g.save()
    g.shadowColor = '#ff9a2a'
    g.shadowBlur = 10
    g.fillStyle = amber
    g.font = '500 ' + Math.min(phone ? 25 : 38, low * 0.62) + 'px Plex,monospace'
    const number = get('khz').toFixed(0)
    g.fillText(number, sx, mid)
    const nw = g.measureText(number).width
    g.restore()
    g.fillStyle = '#d6b27a'
    g.font = '500 ' + (phone ? 12 : 15) + 'px Plex,monospace'
    g.fillText('kHz', sx + nw + 7, mid + 3)
    const tx = sx + nw + (phone ? 44 : 62)
    const heard = k >= 0 ? a['wreck.heard'][k] : 0,
      n = k >= 0 ? a['wreck.lines'][k] : 0
    g.fillStyle = k >= 0 ? lights[k] : '#cbb894'
    g.font = '600 ' + (phone ? 12.5 : 16) + 'px Manrope,sans-serif'
    const who =
      k < 0
        ? hint()
        : n === 0
          ? 'Hold it…'
          : kindOf(k) +
            ' ' +
            titles[k] +
            (a['wreck.crew'][k] ? ' · ' + a['wreck.crew'][k] + ' aboard' : ' · no answer')
    const lampsAt = sx + sw - (phone ? 62 : 84)
    g.fillText(who, tx, mid, Math.max(40, lampsAt - tx - 12))
    for (let i = 0; i < 3; i++) {
      const lx = lampsAt + i * (phone ? 24 : 32) + 8,
        r = phone ? 7 : 9,
        from = i ? e.heardFor(i - 1) : 0,
        f =
          i < n
            ? 1
            : i === n
              ? Math.max(0, Math.min(1, (heard - from) / (e.heardFor(i) - from)))
              : 0
      g.fillStyle = '#1b130c'
      g.beginPath()
      g.arc(lx, mid, r + 2, 0, tau)
      g.fill()
      g.strokeStyle = '#a5896080'
      g.lineWidth = 1.5
      g.stroke()
      if (!f) continue
      g.save()
      g.fillStyle = f === 1 ? '#8dffde' : amber
      if (f === 1) {
        g.shadowColor = '#5effc9'
        g.shadowBlur = 12
      }
      g.beginPath()
      g.moveTo(lx, mid)
      g.arc(lx, mid, r, -tau / 4, -tau / 4 + tau * f)
      g.fill()
      g.restore()
    }
  }
  function hint() {
    const { phone } = app
    if (get('phase') !== 0) return ''
    let calling = 0,
      placed = 0
    for (let i = 0; i < calls; i++) {
      calling += a['wreck.stage'][i] === 1
      placed += !!fixes[i]
    }
    if (!learned)
      return calling
        ? phone
          ? 'Drag to a peak and hold.'
          : 'Drag the dial to a peak and hold it there.'
        : 'Listening…'
    if (!sent && placed)
      return phone ? 'Tap the ship on the chart.' : 'Now tap the ship on the chart to send a boat.'
    return calling > placed
      ? calling - placed + ' without a place'
      : calling
        ? 'All ships are placed'
        : 'Quiet for now'
  }
  function glass(t) {
    const [x, y, w, h] = box().window,
      { phone } = app
    outside(g, x, y, w, h, t, flash, bolt, 0.8 + get('hour') * 0.12)
    if (!phone) {
      // The frame.
      g.save()
      g.shadowColor = '#000a'
      g.shadowBlur = 10
      g.strokeStyle = '#4b3324'
      g.lineWidth = 14
      g.strokeRect(x + 7, y + 7, w - 14, h - 14)
      g.lineWidth = 9
      g.beginPath()
      g.moveTo(x + w * 0.36, y + 8)
      g.lineTo(x + w * 0.36, y + h - 8)
      g.moveTo(x + w * 0.68, y + 8)
      g.lineTo(x + w * 0.68, y + h - 8)
      g.stroke()
      g.restore()
      g.strokeStyle = '#8c674a70'
      g.lineWidth = 1.5
      g.strokeRect(x + 14, y + 14, w - 28, h - 28)
      g.strokeRect(x, y, w, h)
    }
  }
  function hud() {
    const [x, y, w] = box().window,
      { phone } = app
    const px = x + (phone ? 12 : 32),
      py = y + (phone ? 22 : 46)
    g.save()
    g.shadowColor = '#02080f'
    g.shadowBlur = 10
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.fillStyle = '#fff4d4'
    g.font = '700 ' + (phone ? 25 : 42) + 'px Title,"IBM Plex Mono",monospace'
    g.fillText(String(Math.round(shown)), px, py)
    g.fillStyle = '#d7e5ea'
    g.font = '600 ' + (phone ? 13 : 17) + 'px Manrope,sans-serif'
    const left = get('toCall')
    const at = daily
      ? 'Hour ' + (get('hour') - dailyFirst + 1) + ' of ' + dailyHours
      : 'Hour ' + get('hour')
    g.fillText(
      at + ' · ' + (left ? left + ' more to call' : 'last calls'),
      px,
      py + (phone ? 25 : 37),
    )
    g.fillText(get('souls') + ' people home', px, py + (phone ? 43 : 61))
    // Life rings: three ships may not be lost.
    for (let i = 0; i < 3; i++) {
      const rx = x + w - (phone ? 22 : 40) - i * (phone ? 27 : 38),
        ry = py - (phone ? 0 : 6),
        r = phone ? 8 : 11,
        on = i >= get('losses')
      g.lineWidth = r * 0.62
      g.strokeStyle = on ? '#fff5e2' : '#33424d'
      g.beginPath()
      g.arc(rx, ry, r, 0, tau)
      g.stroke()
      g.strokeStyle = on ? '#e2512b' : '#232f38'
      for (let q = 0; q < 4; q++) {
        g.beginPath()
        g.arc(rx, ry, r, q * (tau / 4) - 0.3, q * (tau / 4) + 0.3)
        g.stroke()
      }
    }
    g.textAlign = 'right'
    const free = e.freeBoats()
    g.fillStyle = free ? '#ffd98a' : '#a9b6bd'
    g.fillText(
      free + ' of ' + get('fleet') + ' boats free',
      x + w - (phone ? 12 : 30),
      py + (phone ? 25 : 32),
    )
    g.restore()
  }
  function draw(t, dt) {
    const { w, h } = app
    shake.step(dt, t)
    sparks.step(dt)
    floats.step(dt)
    flash = Math.max(0, flash - dt * 1.7)
    red = Math.max(0, red - dt * 0.8)
    banner = Math.max(0, banner - dt)
    shown = chase(shown, get('fame'), 8, dt)
    for (const d of dots) d.left -= dt
    dots = dots.filter(d => d.left > 0)
    // A strike flickers once, then fades.
    const light = calm() ? flash * 0.3 : flash > 0.8 && flash < 0.88 ? 0.2 : flash ** 1.4
    const wood = g.createLinearGradient(0, 0, w, h)
    wood.addColorStop(0, '#4e3426')
    wood.addColorStop(0.5, '#281a13')
    wood.addColorStop(1, '#422f23')
    g.fillStyle = wood
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#0d090726'
    for (let i = 0; i < h; i += 5) {
      g.lineWidth = 0.6 + (1 + Math.cos(i * 1.1)) * 1.6
      g.beginPath()
      g.moveTo(0, i)
      g.lineTo(w, i - 2)
      g.stroke()
    }
    g.save()
    g.translate(shake.x, shake.y)
    windowLight(g, w, h, t, light)
    glass(t)
    radio(t)
    chart(t)
    const [cx, cy, s] = box().chart
    lamplight(g, w, h, t, cx + s * 0.5, cy + s * 0.5, Math.hypot(w, h) * 0.62, '50')
    hud()
    sparks.draw(g)
    floats.draw(g)
    if (banner > 0) {
      g.globalAlpha = Math.max(0, Math.min(1, banner, (2.4 - banner) * 4))
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '700 ' + (app.phone ? 34 : 54) + 'px Title,"IBM Plex Mono",monospace'
      g.lineWidth = 8
      g.lineJoin = 'round'
      g.strokeStyle = '#f7e9c4d0'
      const words = daily ? 'Hour ' + (get('hour') - dailyFirst + 1) : 'Hour ' + get('hour')
      g.strokeText(words, cx + s / 2, cy + s * 0.42)
      g.fillStyle = '#7a2b16'
      g.fillText(words, cx + s / 2, cy + s * 0.42)
    }
    g.restore()
    if (red || light > 0.05) {
      g.fillStyle = red
        ? 'rgba(190,30,16,' + red * 0.32 + ')'
        : 'rgba(190,215,255,' + light * 0.13 + ')'
      g.fillRect(0, 0, w, h)
    }
  }
  function onChart(p) {
    const [cx, cy, s] = box().chart
    const u = (p.x - cx) / s,
      v = (p.y - cy) / s
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [u, v] : null
  }
  start()
  return {
    run,
    offer,
    draw,
    boxes: () => ({ ...box(), spec: spectrum() }),
    reset: start,
    resize() {
      cache = null
    },
    update(dt) {
      const still = run.open || offer.open
      wind.set(still ? 0.02 : 0.05 + 0.02 * Math.sin(acc + get('stormAge') * 0.01), 420)
      if (still) return
      if (get('phase') === 1) {
        if (wait > 0 && (wait -= dt) <= 0) between()
        return
      }
      if (get('phase') === 2) return
      const go = keys.has('ArrowRight') - keys.has('ArrowLeft')
      knob = go ? Math.min(1, knob + dt * 3) : 0
      if (go) e.dialTo(get('khz') + go * dt * (40 + 190 * knob))
      acc += dt
      while (acc >= 1 / 60) {
        acc -= 1 / 60
        e.stormStep()
        if (get('phase') !== 0) break
      }
      hear()
      const k = get('tuned'),
        quiet = k < 0 || get('crackle') > 0
      // The hand of the operator: SOS in long and short tones.
      const beat = Math.floor(get('stormAge') / 7) % 30,
        on = [0, 2, 4, 7, 8, 10, 11, 13, 14, 17, 19, 21].includes(beat)
      tone.set(!quiet && on ? 0.075 : 0, 3000, (get('khz') - 600) * 0.03)
      hiss.set(quiet ? (get('crackle') > 0 ? 0.13 : 0.035) : 0.012, 2600)
    },
    press(p) {
      if (get('phase') === 2) return run.reopen()
      const at = onChart(p)
      mouse = at && p.type !== 'touch' ? at : null
      if (at) return launch(...at)
      const [x, y, w, h] = box().radio
      if (p.x > x && p.x < x + w && p.y > y && p.y < y + h) {
        drag = 1
        tuneTo(p.x)
      }
    },
    move(p) {
      if (drag) tuneTo(p.x)
      mouse = drag ? null : onChart(p)
      app.c.style.cursor = mouse ? 'crosshair' : drag ? 'grabbing' : 'default'
    },
    release() {
      drag = 0
    },
    pause(on) {
      drag = 0
      if (on) for (const b of [hiss, wind, tone]) b.set(0)
    },
    wheel(p, d) {
      e.dialTo(get('khz') + Math.sign(d) * 3)
    },
    key(k) {
      if (get('phase') === 2) return run.reopen()
      // Digits jump to a call, counted from the left. Enter sends a boat.
      const n = /^Digit([1-8])$/.exec(k)
      if (n) {
        const list = [...Array(calls).keys()]
          .filter(i => a['wreck.stage'][i] === 1)
          .sort((i, j) => a['wreck.khz'][i] - a['wreck.khz'][j])
        if (list[n[1] - 1] !== undefined) e.dialTo(a['wreck.khz'][list[n[1] - 1]])
      }
      const now = get('tuned')
      if (k === 'Enter' && now >= 0 && a['wreck.lines'][now] > 1) launch(...crossing(now))
    },
  }
}
