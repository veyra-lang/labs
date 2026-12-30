// The spirit night: draw anywhere and the guardian answers with the sign. The
// rules are in extension.vey. This file draws the wood, the ink and the spells.
import { instantiate } from '../../src/index.mjs'
import { Floats, Shake, Sparks, calm, chase, ease } from '../juice.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { runFrame, runMode } from '../run.mjs'
import { pitch, tones } from '../tones.mjs'
import { eyes, grove, moon, mouth } from './grove.mjs'
import { looks, spirit } from './spirits.mjs'
import { dailyFirst, dailyNight, dailyWaves, nightMarks } from './vigils.mjs'

const tau = Math.PI * 2,
  host = 16
export const inks = ['#ffe28a', '#6fe9ff', '#ff8a72', '#b8f58c', '#fff6dc']
const names = ['Summit', 'Tide', 'Bolt', 'Vale', 'Ring']
const signs = [
  [
    [-1, 0.62],
    [0, -0.8],
    [1, 0.62],
  ],
  Array.from({ length: 21 }, (_, i) => [i / 10 - 1, 0.58 * Math.sin((tau * i) / 20)]),
  [
    [0.21, -1],
    [-0.59, 0.05],
    [0.54, -0.05],
    [-0.21, 1],
  ],
  [
    [-1, -0.62],
    [0, 0.8],
    [1, -0.62],
  ],
  Array.from({ length: 25 }, (_, i) => [
    0.86 * Math.sin((tau * i) / 24),
    -0.86 * Math.cos((tau * i) / 24),
  ]),
]
const charms = [
  ['M12 20 4 12c-2-5 5-9 8-4 3-5 10-1 8 4z', 'A heart', 'One more spirit may pass.'],
  ['M3 8h11a3 3 0 1 0-3-3M3 13h16a3 3 0 1 1-3 3M3 18h7', 'Slow mist', 'Spirits walk slower.'],
  [
    'M7 12V6a1.500 1.500 0 0 1 3 0V4a1.500 1.500 0 0 1 3 0v2a1.500 1.500 0 0 1 3 0v7c0 5-2 8-5 8s-5-3-6-6l-2-4c1-1 3 0 4 1',
    'Wide hand',
    'A sign strikes five spirits, not three.',
  ],
  [
    'M4 12a8 8 0 0 1 16 0M7 12a5 5 0 0 1 10 0M12 12v8',
    'Echo',
    'A sign also takes the next one if it is the same.',
  ],
  [
    'M12 3v7M8 7c-6 5-5 12-1 12 3 0 4-3 4-7M16 7c6 5 5 12 1 12-3 0-4-3-4-7',
    'Deep breath',
    'The roar is ready after seven spirits.',
  ],
  [
    'M9 3h6M10 3v3M14 3v3M7 8h10l1 9a6 6 0 0 1-12 0zM12 11v5',
    'Lantern',
    'New spirits carry one sign less.',
  ],
  [
    'm12 3 2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z',
    'A tale',
    '150 points now.',
  ],
  ['M12 3a9 9 0 1 0 .01 0M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0', 'Full moon', 'The roar is ready now.'],
]

export function night(app, image) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, g, $ } = app,
    daily = mode === 'daily'
  const lab = instantiate(app.vm.module)
  const twin = { e: lab.exports, a: lab.arrays, get: n => lab.exports[n].value }
  const run = runFrame(app, {
    mode,
    unit: 'points',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' wave' : ' waves') + ' held'),
    mark: n => (daily ? n + ' points' : n + ' waves'),
    marks: nightMarks,
    retry: () => start(),
  })
  if (daily) run.marks = dailyNight(twin, run.seed)
  const offer = offerSheet('charmSheet')
  const wood = grove(app, image)
  const sparks = new Sparks(620),
    floats = new Floats('700 1px Title,serif'),
    shake = new Shake(14)
  $('pause').hidden = false
  let acc = 0,
    seen = 0,
    shown = 0,
    ink = [],
    pen = null,
    echoes = [],
    spells = [],
    hurt = new Float32Array(host),
    place = new Float32Array(host * 2),
    glare = 0,
    red = 0,
    ring = 0,
    banner = 0,
    wait = 0,
    dry = 0,
    learned = new Set(),
    lean = 0

  const paper = () => (app.phone ? Math.min(app.h * 0.6, app.w * 0.98) : app.h)
  function spot(i) {
    const { w, h, phone } = app,
      way = a['spirit.way'][i] / 1000,
      lane = a['spirit.lane'][i],
      boss = a['spirit.kind'][i] === 4
    if (phone) {
      const y0 = h * 0.95,
        y1 = paper() * 0.72
      const x = boss ? w * 0.5 : w * (0.17 + lane * 0.215)
      return [x + Math.sin(way * 9 + i) * 9, y0 + (y1 - y0) * way]
    }
    const x0 = w + 46,
      x1 = w * 0.43
    const y = boss ? h * 0.52 : h * (0.29 + lane * 0.165)
    return [x0 + (x1 - x0) * way, y + Math.sin(way * 11 + i * 2) * 13]
  }
  function start() {
    run.cancel()
    offer.close()
    e.nightStart(run.seed, daily ? dailyFirst : 1)
    acc = seen = shown = glare = red = ring = wait = dry = 0
    ink = []
    pen = null
    echoes = []
    spells = []
    hurt.fill(0)
    sparks.clear()
    floats.clear()
    banner = 2.4
  }
  function finish() {
    offer.close()
    const n = get('bestHit')
    run.finish(daily ? get('fame') : get('waves'), {
      wait: 1500,
      note: daily
        ? get('waves') >= dailyWaves
          ? ''
          : 'Wave ' + (get('waves') + 1) + ' of ' + dailyWaves + ' broke through.'
        : get('fame') + ' points. Best sign: ' + n + ' spirits.',
    })
  }
  function hear() {
    const { w, h } = app
    for (; seen < get('tales'); seen++) {
      const k = seen % 24,
        what = a['told.what'][k],
        who = a['told.who'][k],
        sign = a['told.sign'][k],
        value = a['told.value'][k]
      const px = who >= 0 ? place[who * 2] : 0,
        py = who >= 0 ? place[who * 2 + 1] : 0
      if (what === 1 && who < 0) {
        glare = 1
        const n = get('combo')
        tones.note(pitch(Math.min(15, 3 + n), 57), {
          type: 'triangle',
          dur: 0.4,
          gain: 0.2,
          wet: 0.9,
        })
        if (value >= 90 && echoes.length) echoes.at(-1).text = 'Three at once  +' + value
      } else if (what === 1) {
        hurt[who] = 1
        spells.push({ sign, x: px, y: py, left: 0.5, size: looks[a['spirit.kind'][who]].size })
        sparks.burst(px, py - 24, {
          n: 16,
          speed: 230,
          colors: [inks[sign], '#fff'],
          kind: 'glow',
          size: 3.4,
          life: 0.7,
        })
        if (sign === 2) tones.noise({ dur: 0.18, gain: 0.16, from: 5200, to: 700, q: 0.5 })
        else if (sign === 1)
          tones.noise({ dur: 0.4, gain: 0.12, attack: 0.08, from: 500, to: 1500, q: 0.8 })
        else if (sign === 0) tones.note(98, { dur: 0.3, gain: 0.3, to: 55 })
        else tones.play('whoosh')
      } else if (what === 2) {
        const look = looks[sign]
        sparks.burst(px, py, {
          n: sign === 4 ? 90 : 26,
          speed: sign === 4 ? 420 : 170,
          colors: [look.smoke, look.mask, '#fff'],
          kind: 'glow',
          size: sign === 4 ? 6 : 4,
          life: 1.2,
          gravity: -90,
        })
        sparks.burst(px, py, {
          n: 9,
          speed: 130,
          colors: ['#f6f1e2', '#cfc5b2'],
          kind: 'paper',
          size: 6,
          life: 1.3,
          gravity: 160,
        })
        floats.add(px, py - 30, '+' + value, '#ffe9b4', sign === 4 ? 40 : 19)
        tones.note(pitch(6 + (seen % 5), 69), { dur: 0.5, gain: 0.1, wet: 1 })
        if (sign === 4) {
          shake.add(0.6)
          tones.play('win')
          passport.report('runes', 'feat', { id: 'king' })
        }
      } else if (what === 3) {
        if (echoes.length)
          echoes.at(-1).text =
            sign === 4 ? 'The moon is not full' : 'No spirit shows ' + names[sign]
        tones.play('no')
      } else if (what === 4) {
        red = 1
        shake.add(0.9)
        sparks.burst(px, py, {
          n: 40,
          speed: 320,
          colors: ['#ff5a4a', '#ffd0a8'],
          kind: 'streak',
          size: 3,
        })
        floats.add(px + 40, py - 20, 'A spirit passed', '#ffab94', 25, 1.5)
        tones.play('hurt')
        tones.note(70, { type: 'sawtooth', dur: 0.7, gain: 0.16, to: 44, wet: 0.6 })
      } else if (what === 5) {
        ring = 1
        glare = 1.6
        shake.add(0.85)
        tones.note(82, { type: 'sawtooth', dur: 1.1, gain: 0.3, to: 46, wet: 0.9 })
        tones.noise({ dur: 1, gain: 0.26, attack: 0.05, from: 900, to: 160, q: 0.5 })
      } else if (what === 6) {
        wait = 1.3
        floats.add(
          w * (app.phone ? 0.5 : 0.7),
          h * 0.42,
          'Wave ' + get('wave') + ' held  +' + value,
          '#ffe9b4',
          app.phone ? 26 : 38,
          1.7,
        )
        tones.play('level')
        if (get('waves') === 6) passport.report('runes', 'feat', { id: 'sixwaves' })
      } else if (what === 7) finish()
    }
  }
  function between() {
    if (daily && get('waves') >= dailyWaves) return finish()
    offer.show({
      label: 'Wave ' + get('wave') + ' held · ' + get('fame') + ' points',
      title: 'The guardian offers',
      cards: [...a.tray].map(k => charms[k]),
      pick(i) {
        e.takeCharm(i)
        banner = 2.4
      },
    })
  }
  // The box of the ink, so an answer can stand where the hand drew.
  function cast(sign) {
    let x = 0,
      y = 0
    for (const p of ink) {
      x += p[0] / ink.length
      y += p[1] / ink.length
    }
    echoes.push({ ink, sign, x, y, left: 0.85, text: sign < 0 ? 'Not a sign' : names[sign] })
    if (echoes.length > 4) echoes.shift()
    if (sign >= 0) {
      learned.add(sign)
      const n = e.strike(sign)
      if (n > 1 && sign < 4) echoes.at(-1).text = names[sign] + '  ×' + n
      hear()
    } else tones.play('no')
    ink = []
  }
  function trace(points, colour, width, alpha = 1) {
    if (points.length < 2) return
    g.save()
    g.lineCap = g.lineJoin = 'round'
    const path = () => {
      g.beginPath()
      g.moveTo(...points[0])
      for (let i = 1; i < points.length - 1; i++)
        g.quadraticCurveTo(
          ...points[i],
          (points[i][0] + points[i + 1][0]) / 2,
          (points[i][1] + points[i + 1][1]) / 2,
        )
      g.lineTo(...points.at(-1))
    }
    g.globalCompositeOperation = 'lighter'
    for (const [k, f] of [
      [4.4, 0.13],
      [2.2, 0.26],
      [1, 0.95],
    ]) {
      path()
      g.strokeStyle = colour
      g.globalAlpha = alpha * f
      g.lineWidth = width * k
      g.stroke()
    }
    path()
    g.globalAlpha = alpha
    g.strokeStyle = '#fffdf2'
    g.lineWidth = width * 0.4
    g.stroke()
    g.restore()
  }
  function badge(x, y, sign, size, front) {
    if (front) {
      g.fillStyle = '#061726e6'
      g.strokeStyle = inks[sign]
      g.lineWidth = 2
      g.beginPath()
      g.arc(x, y, size * 1.55, 0, tau)
      g.fill()
      g.stroke()
    }
    g.save()
    if (front) {
      g.shadowColor = inks[sign]
      g.shadowBlur = 12
    }
    g.strokeStyle = inks[sign]
    g.globalAlpha = front ? 1 : 0.92
    g.lineWidth = front ? 3.4 : 2.4
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    signs[sign].forEach(([sx, sy], i) => g[i ? 'lineTo' : 'moveTo'](x + sx * size, y + sy * size))
    g.stroke()
    g.restore()
  }
  function spell(s, t) {
    const f = s.left / 0.5,
      go = 1 - f
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = Math.min(1, f * 1.8)
    g.lineCap = g.lineJoin = 'round'
    const colour = inks[s.sign]
    if (s.sign === 2) {
      const [ex, ey] = wood.at(eyes[s.x % 2 > 1 ? 1 : 0])
      for (const [wide, alpha] of [
        [22, 0.16],
        [10, 0.4],
        [3.4, 1],
      ]) {
        g.strokeStyle = wide > 5 ? colour : '#fff4ea'
        g.globalAlpha = alpha * f
        g.lineWidth = wide
        g.beginPath()
        g.moveTo(ex, ey)
        for (let i = 1; i < 9; i++) {
          const k = i / 9,
            jag = calm() ? 0 : Math.sin(i * 91 + Math.floor(t * 26) * 13) * 24
          g.lineTo(ex + (s.x - ex) * k + jag * 0.4, ey + (s.y - ey) * k + jag)
        }
        g.lineTo(s.x, s.y)
        g.stroke()
      }
    } else if (s.sign === 1) {
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = colour
        g.lineWidth = 7 - k * 2
        g.beginPath()
        const r = s.size * (0.8 + ease.out(go) * 2.1) + k * 9
        for (let i = 0; i <= 20; i++) {
          const an = Math.PI * (0.62 + (i / 20) * 0.76)
          const wob = Math.sin(i * 1.4 + t * 14) * 4
          g[i ? 'lineTo' : 'moveTo'](
            s.x + Math.cos(an) * (r + wob) + s.size,
            s.y + Math.sin(an) * (r + wob),
          )
        }
        g.stroke()
      }
    } else if (s.sign === 0) {
      for (let k = -2; k <= 2; k++) {
        const high = s.size * (2.7 - Math.abs(k) * 0.6) * ease.out(Math.min(1, go * 3))
        const bx = s.x + k * s.size * 0.62,
          by = s.y + s.size * 1.6
        const rock = g.createLinearGradient(0, by - high, 0, by)
        rock.addColorStop(0, '#fff6d0')
        rock.addColorStop(1, '#d08a2a00')
        g.fillStyle = rock
        g.beginPath()
        g.moveTo(bx - s.size * 0.34, by)
        g.lineTo(bx + k * 3, by - high)
        g.lineTo(bx + s.size * 0.34, by)
        g.fill()
      }
    } else {
      for (let k = 0; k < 4; k++) {
        const an = -0.9 + k * 0.6 + go * 1.4,
          r = s.size * (0.9 + go * 1.4 + k * 0.16)
        g.strokeStyle = colour
        g.lineWidth = 6 * f
        g.beginPath()
        g.arc(s.x, s.y, r, an, an + 1.5)
        g.stroke()
      }
    }
    g.restore()
  }
  function draw(t, dt) {
    const { w, h, phone } = app
    shake.step(dt, t)
    sparks.step(dt)
    floats.step(dt)
    glare = Math.max(0, glare - dt * 2.6)
    red = Math.max(0, red - dt * 1.3)
    ring = Math.max(0, ring - dt * 1.1)
    banner = Math.max(0, banner - dt)
    dry = Math.max(0, dry - dt)
    shown = chase(shown, get('fame'), 8, dt)
    for (let i = 0; i < host; i++) hurt[i] = Math.max(0, hurt[i] - dt * 3.4)
    const full = Math.min(1, get('breath') / e.breathFull())
    lean = pen ? (ink.at(-1)?.[0] / w - 0.5) * -8 || 0 : 0
    g.save()
    g.translate(shake.x, shake.y)
    wood.draw(t, {
      glare,
      full,
      dusk: Math.min(0.34, 0.08 + get('wave') * 0.02),
      imgH: paper(),
      lean,
    })
    // The moon's rim shows the roar.
    const [mx, my] = wood.at(moon),
      mr = moon[2] * wood.zoom + 7
    g.lineWidth = 4
    g.strokeStyle = '#0a1c2ba8'
    g.beginPath()
    g.arc(mx, my, mr, 0, tau)
    g.stroke()
    g.strokeStyle = full === 1 ? '#fff6cf' : '#ffcf6b'
    g.save()
    if (full === 1) {
      g.shadowColor = '#ffe9a0'
      g.shadowBlur = 24 + 9 * Math.sin(t * 5)
    }
    g.beginPath()
    g.arc(mx, my, mr, -tau / 4, -tau / 4 + tau * full)
    g.stroke()
    g.restore()
    if (ring) {
      const [rx, ry] = wood.at(mouth)
      g.save()
      g.globalCompositeOperation = 'lighter'
      for (let k = 0; k < 4; k++) {
        const r = (1 - ring) * Math.max(w, h) * 1.1 - k * 46
        if (r < 4) continue
        g.strokeStyle = '#ffefc0'
        g.globalAlpha = ring * (0.5 - k * 0.1)
        g.lineWidth = 20 - k * 4
        g.beginPath()
        g.arc(rx, ry, r, 0, tau)
        g.stroke()
      }
      g.restore()
    }
    const order = []
    for (let i = 0; i < host; i++) {
      if (!a['spirit.alive'][i]) continue
      const [px, py] = spot(i)
      place[i * 2] = px
      place[i * 2 + 1] = py
      order.push(i)
    }
    order.sort((p, q) => place[p * 2 + 1] - place[q * 2 + 1])
    const small = phone ? 0.82 : 1
    for (const i of order) {
      const kind = a['spirit.kind'][i],
        x = place[i * 2],
        y = place[i * 2 + 1]
      const sign = e.shows(i)
      g.save()
      g.translate(x + (hurt[i] ? Math.sin(t * 70) * 5 * hurt[i] : 0), y)
      g.scale(small, small)
      spirit(g, kind, 0, 0, t + i * 1.7, { hurt: hurt[i], hidden: sign < 0 })
      const s = looks[kind].size,
        top = -s * (kind === 2 || kind === 4 ? 2.05 : kind === 1 ? 1.75 : 1.5) - 17
      const left = a['spirit.left'][i],
        chain = a['spirit.chain'][i]
      if (sign < 0) {
        g.fillStyle = '#061726c8'
        g.beginPath()
        g.arc(0, top, 15, 0, tau)
        g.fill()
        g.fillStyle = '#dfe6ea'
        g.font = '700 18px Manrope,sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText('?', 0, top + 1)
      } else {
        const rest = Math.min(left - 1, kind === 4 ? 7 : 6)
        const from = -(rest * 19) / 2
        if (rest > 0) {
          g.fillStyle = '#061726ba'
          g.beginPath()
          g.roundRect(from, top - 12, rest * 19 + 20, 24, 12)
          g.fill()
        }
        for (let k = rest; k > 0; k--)
          badge(from + 9 + k * 19, top, (chain >> (2 * k)) & 3, 6.4, false)
        badge(from - 2, top, sign, 10.5 * (1 + hurt[i] * 0.3), true)
      }
      g.restore()
    }
    for (const s of spells) s.left -= dt
    spells = spells.filter(s => s.left > 0)
    for (const s of spells) spell(s, t)
    if (pen) trace(ink, '#ffd889', 5)
    for (const o of echoes) {
      o.left -= dt
      const f = Math.max(0, o.left / 0.85)
      trace(o.ink, o.sign < 0 ? '#7f95a4' : inks[o.sign], 5 + (1 - f) * 5, f * f)
      g.save()
      g.globalAlpha = Math.min(1, f * 2)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '700 ' + (phone ? 21 : 27) + 'px Title,serif'
      g.lineWidth = 6
      g.strokeStyle = '#051523c8'
      const tx = Math.max(90, Math.min(w - 90, o.x)),
        ty = Math.max(70, o.y - 56 - (1 - f) * 22)
      g.strokeText(o.text, tx, ty)
      g.fillStyle = o.sign < 0 ? '#c8d5dc' : inks[o.sign]
      g.fillText(o.text, tx, ty)
      g.restore()
    }
    echoes = echoes.filter(o => o.left > 0)
    sparks.draw(g)
    floats.draw(g)
    g.restore()
    if (red) {
      const pain = g.createRadialGradient(
        w / 2,
        h / 2,
        h * 0.3,
        w / 2,
        h / 2,
        Math.hypot(w, h) * 0.55,
      )
      pain.addColorStop(0, 'rgba(200,30,20,0)')
      pain.addColorStop(1, 'rgba(200,30,20,' + red * 0.6 + ')')
      g.fillStyle = pain
      g.fillRect(0, 0, w, h)
    }
    hud(t)
  }
  function hud(t) {
    const { w, h, phone } = app
    const right = w - (phone ? 14 : 30)
    g.textBaseline = 'middle'
    g.textAlign = 'right'
    g.save()
    g.shadowColor = '#031321'
    g.shadowBlur = 9
    g.fillStyle = '#fff0cb'
    g.font = '700 ' + (phone ? 27 : 40) + 'px Title,serif'
    g.fillText(String(Math.round(shown)), right, phone ? 26 : 34)
    g.font = '600 ' + (phone ? 13 : 15) + 'px Manrope,sans-serif'
    g.fillStyle = '#e9d6a6'
    const n = daily ? get('wave') - dailyFirst + 1 + ' of ' + dailyWaves : get('wave')
    g.fillText('Wave ' + n, right, phone ? 50 : 66)
    if (get('combo') > 2) g.fillText(get('combo') + ' signs in a row', right, phone ? 68 : 87)
    g.restore()
    const count = Math.max(4, get('life'))
    for (let i = 0; i < count; i++) {
      const x = right - 9 - (count - 1 - i) * 25,
        y = phone ? (get('combo') > 2 ? 90 : 72) : 112
      const on = i < get('life')
      g.save()
      if (on) {
        g.shadowColor = '#ffb84d'
        g.shadowBlur = 11 + 4 * Math.sin(t * 3 + i)
      }
      g.fillStyle = on ? '#ffd98a' : '#33506180'
      g.beginPath()
      g.moveTo(x, y - 10)
      g.quadraticCurveTo(x + 9, y, x, y + 10)
      g.quadraticCurveTo(x - 9, y, x, y - 10)
      g.fill()
      g.restore()
    }
    // The signs in use, small, at the foot.
    const kinds = get('wave') < 3 ? 3 : 4
    const list = [...Array(kinds).keys(), 4]
    const gap = phone ? Math.min(74, (w - 20) / list.length) : 92
    const x0 = (phone ? w / 2 : w * 0.7) - ((list.length - 1) * gap) / 2,
      y0 = h - (phone ? 30 : 40)
    const ready = get('breath') >= e.breathFull()
    for (const [i, sign] of list.entries()) {
      g.save()
      if (sign === 4 && !ready) g.globalAlpha = 0.4
      g.fillStyle = '#051828b8'
      g.beginPath()
      g.roundRect(x0 + i * gap - gap / 2 + 4, y0 - 21, gap - 8, 44, 9)
      g.fill()
      badge(x0 + i * gap, y0 - 6, sign, 8, false)
      g.font = '600 11.5px Manrope,sans-serif'
      g.textAlign = 'center'
      g.fillStyle = sign === 4 && ready ? '#fff2b8' : '#e6dcc4'
      g.fillText(names[sign], x0 + i * gap, y0 + 13)
      g.restore()
    }
    const tip = hint(ready)
    if (tip) {
      g.font = '600 ' + (phone ? 13 : 16) + 'px Manrope,sans-serif'
      g.textAlign = 'center'
      const wide = g.measureText(tip).width + 32,
        x = phone ? w / 2 : w * 0.7,
        y = y0 - (phone ? 44 : 52)
      g.fillStyle = '#051828d8'
      g.beginPath()
      g.roundRect(x - wide / 2, y - 16, wide, 32, 10)
      g.fill()
      g.fillStyle = '#fff1d2'
      g.fillText(tip, x, y + 1)
    }
    if (banner > 0) {
      const boss = get('wave') % 5 === 0
      g.save()
      g.globalAlpha = Math.max(0, Math.min(1, banner, (2.4 - banner) * 4))
      g.textAlign = 'center'
      g.font = '700 ' + (phone ? 36 : 66) + 'px Title,serif'
      g.shadowColor = '#031321'
      g.shadowBlur = 24
      g.fillStyle = boss ? '#ffb09c' : '#fff2d2'
      g.fillText(
        boss ? 'The Drowned King' : 'Wave ' + n,
        phone ? w / 2 : w * 0.7,
        h * (phone ? 0.5 : 0.44),
      )
      g.restore()
    }
  }
  function hint(ready) {
    if (get('phase') !== 0) return ''
    const wave = get('wave')
    if (!learned.size) return 'Draw the sign above a spirit. Anywhere will do.'
    if (wave === 1 && learned.size < 3) return 'One sign strikes up to three spirits that show it.'
    if (ready && !learned.has(4)) return 'The moon is full. Draw a ring to roar.'
    if (wave === 3 && !learned.has(3)) return 'A new sign: Vale is Summit upside down.'
    if (wave === 2) return 'A spirit sent home early pays more.'
    return ''
  }
  start()
  return {
    run,
    offer,
    draw,
    reset: start,
    update(dt) {
      if (run.open || offer.open) return
      const phase = get('phase')
      if (phase === 1) {
        if (wait > 0 && (wait -= dt) <= 0) between()
        return
      }
      if (phase === 2) return
      acc += dt
      while (acc >= 1 / 60) {
        acc -= 1 / 60
        e.nightStep()
        if (get('phase') !== 0) break
      }
      hear()
    },
    press(p) {
      if (get('phase') === 2) return run.reopen()
      if (pen !== null) return
      pen = p.id
      ink = [[p.x, p.y]]
      e.begin()
      e.plot(p.x / 100, p.y / 100)
    },
    move(p) {
      if (p.id !== pen) return
      const last = ink.at(-1)
      if (Math.hypot(p.x - last[0], p.y - last[1]) < 2) return
      ink.push([p.x, p.y])
      e.plot(p.x / 100, p.y / 100)
      if (!calm())
        sparks.burst(p.x, p.y, {
          n: 1,
          speed: 46,
          colors: ['#ffe9b0', '#ffb861'],
          kind: 'glow',
          size: 2.2,
          life: 0.6,
          gravity: 60,
        })
    },
    release(p) {
      if (p.id !== pen) return
      pen = null
      if (p.cancelled || ink.length < 3) {
        ink = []
        return
      }
      cast(e.readSign())
    },
    // Keys for hands that cannot draw. The ink needs a moment to dry.
    key(code) {
      if (get('phase') === 2) return run.reopen()
      const sign = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(code)
      if (sign < 0 || dry > 0 || get('phase') !== 0) return
      dry = 0.95
      const x = app.w * (app.phone ? 0.5 : 0.7),
        y = app.h * 0.5
      ink = signs[sign].map(([sx, sy]) => [x + sx * 60, y + sy * 60])
      cast(sign)
    },
  }
}
