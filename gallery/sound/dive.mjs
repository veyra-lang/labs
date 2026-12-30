// The listening dive: songs drift past the hydrophone and you keep one band
// on them. The rules are in extension.vey. This file draws and plays them.
import { instantiate } from '../../src/index.mjs'
import { Floats, Shake, Sparks, calm, chase, ease } from '../juice.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { runFrame, runMode } from '../run.mjs'
import { tones } from '../tones.mjs'
import { singers, snow, water, waters, whale } from './sea.mjs'
import { dailyDive, dailyLegs, songbook, watchMarks } from './watch.mjs'

const icons = [
  'M3 8c3-3 6 3 9 0s6 3 9 0M3 14c3-3 6 3 9 0s6 3 9 0M7 20h10',
  'M3 4h4l3 14h4l3-14h4M12 9v3',
  'M2 7l6 5-6 5M22 7l-6 5 6 5M12 4v16',
  'M12 2v20M3.500 7l17 10M20.500 7l-17 10',
  'M13 2 6 13h5l-2 9 9-13h-6z',
]
const notes = [
  'Humpbacks and orcas. One ship.',
  'Blue and sperm whales. No ships.',
  'Orcas and narwhals. Three ships.',
  'Belugas and narwhals. One ship.',
  'Humpbacks and sperm whales. Two ships.',
]
const marksText = ['Lost', 'Faint', 'Good', 'Clean']
const hertz = p => 90 * 2 ** (p / 270)

export function dive(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, g, $, keys } = app,
    daily = mode === 'daily'
  const lab = instantiate(app.vm.module)
  const twin = { e: lab.exports, a: lab.arrays, get: n => lab.exports[n].value }
  const run = runFrame(app, {
    mode,
    unit: 'points',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' water' : ' waters') + ' heard'),
    mark: n => (daily ? n + ' points' : n + ' waters'),
    marks: watchMarks,
    retry: () => start(),
  })
  if (daily) run.marks = dailyDive(twin, run.seed)
  const offer = offerSheet('waterSheet')
  const book = songbook()
  $('pause').hidden = false
  const sparks = new Sparks(460),
    floats = new Floats('700 1px Plex,monospace'),
    shake = new Shake(8)
  const voice = tones.bed('song', { wave: 'sine', hz: 4000, pitch: 220 }),
    breath = tones.bed('songair', { wave: 'triangle', hz: 2600, pitch: 110 }),
    engine = tones.bed('ship', { wave: 'sawtooth', hz: 300, pitch: 52 }),
    deep = tones.bed('abyss', { hz: 190, rate: 0.35 })
  let acc = 0,
    seen = 0,
    target = 500,
    held = false,
    focus = false,
    half = 74,
    trails = [],
    guests = [],
    shown = 0,
    wait = 0,
    glow = 0,
    lit = Array(8).fill(0),
    here = Array(8).fill(0),
    banner = 0,
    place = 0,
    fade = 0,
    hold = null

  const layout = () => {
    const { w, h, phone } = app
    const top = phone ? 92 : 78,
      bottom = h - (phone ? 124 : 88)
    return {
      w,
      h,
      phone,
      top,
      bottom,
      tall: bottom - top,
      head: phone ? 92 : w * 0.25,
      pace: phone ? 1.35 : 2.75,
    }
  }
  const y = (p, L) => L.bottom - (p / 1000) * L.tall
  const x = (t, L) => L.head + (t - get('moment') - acc * 60) * L.pace
  function begin() {
    trails = Array.from({ length: get('songs') }, () => new Uint8Array(500))
    place = get('sea')
    banner = 2.4
  }
  function start() {
    run.cancel()
    offer.close()
    e.diveStart(run.seed)
    acc = seen = shown = wait = glow = 0
    target = 500
    held = focus = false
    guests = []
    lit.fill(0)
    here.fill(0)
    sparks.clear()
    floats.clear()
    begin()
  }
  function current() {
    for (let i = 0; i < get('songs'); i++) if (a['call.stage'][i] === 1) return i
    return -1
  }
  function finish() {
    const n = get('spotless')
    const note = n + (n === 1 ? ' clean song.' : ' clean songs.')
    offer.close()
    run.finish(daily ? get('score') : get('legs'), {
      wait: 1300,
      note: daily ? note : get('score') + ' points. ' + note,
    })
  }
  function between() {
    if (daily && get('legs') >= dailyLegs) return finish()
    if (get('legs') === 4) passport.report('sound', 'feat', { id: 'fourwaters' })
    if (daily) {
      e.diveTo(0)
      begin()
      return
    }
    offer.show({
      label: 'Water ' + get('legs') + ' done · ' + get('score') + ' points',
      title: 'Where next?',
      cards: [...a.waters].map(k => [icons[k], waters[k].name, notes[k]]),
      pick(i) {
        e.diveTo(i)
        begin()
      },
    })
  }
  function hear() {
    const L = layout()
    for (; seen < get('entries'); seen++) {
      const k = seen % 16,
        what = a['ledger.what'][k],
        kind = a['ledger.kind'][k],
        mark = a['ledger.mark'][k],
        value = a['ledger.value'][k]
      const at = y(get('band'), L)
      if (what === 1) {
        const ink = singers[kind].ink
        floats.add(
          L.head + (L.phone ? 70 : 90),
          at - 34,
          marksText[mark] + (value ? '  +' + value : ''),
          mark ? ink : '#c0cede',
          mark === 3 ? 28 : 20,
          1.5,
        )
        if (mark === 3) {
          glow = 1
          lit[kind] = 1
          here[kind]++
          sparks.burst(L.head, at, {
            n: 40,
            speed: 300,
            colors: [ink, '#ffffff', '#ffe9a8'],
            kind: 'glow',
            size: 4.5,
            life: 1.2,
            gravity: -60,
          })
          tones.chain(get('run') + 3, { root: 55 })
          if (book.add(kind))
            floats.add(
              L.w / 2,
              L.h * 0.3,
              singers[kind].name + ' · new page',
              '#ffe9a8',
              L.phone ? 22 : 34,
              2.4,
            )
          if (get('run') === 5) passport.report('sound', 'feat', { id: 'fivesongs' })
        } else if (mark === 0) tones.play('no')
        else tones.play('coin')
        const guest = guests.find(o => o.kind === kind && !o.done)
        if (guest) Object.assign(guest, { done: true, mark })
      } else if (what === 2) {
        wait = 1.4
        tones.play('level')
        floats.add(
          L.w / 2,
          L.h * 0.42,
          'Water ' + kind + ' done',
          '#fff4cf',
          L.phone ? 26 : 40,
          1.6,
        )
      } else if (what === 3) {
        tones.noise({ dur: 0.9, gain: 0.2, from: 2400, to: 90, q: 0.4 })
        shake.add(0.5)
        finish()
      }
    }
  }
  function ribbon(i, t, L) {
    const from = a['call.from'][i],
      span = a['call.span'][i],
      kind = a['call.kind'][i]
    const left = x(from, L),
      right = x(from + span, L)
    if (right < -30 || left > L.w + 30) return
    const ink = singers[kind].ink,
      now = get('moment')
    const points = []
    for (let s = 0; s <= span; s += 4) {
      const px = x(from + s, L)
      if (px < -20 || px > L.w + 24) continue
      points.push([px, y(e.songAt(i, s / span), L), s])
    }
    if (points.length < 2) return
    const path = (list, lift = 0) => {
      g.beginPath()
      list.forEach(([px, py], k) => {
        // A jump in the song leaves a gap in the light.
        if (k && Math.abs(py - list[k - 1][1]) < L.tall * 0.09) g.lineTo(px, py + lift)
        else g.moveTo(px, py + lift)
      })
    }
    const ahead = points.filter(p => from + p[2] >= now - 4),
      past = points.filter(p => from + p[2] <= now)
    g.save()
    g.lineCap = g.lineJoin = 'round'
    g.globalCompositeOperation = 'lighter'
    const dim = a['call.kind'][i] === 7 ? 0.55 : 1
    for (const [wide, alpha] of [
      [34, 0.07],
      [18, 0.15],
      [7, 0.55],
    ]) {
      path(ahead)
      g.strokeStyle = ink
      g.globalAlpha = alpha * dim
      g.lineWidth = wide * (L.phone ? 0.7 : 1)
      g.stroke()
    }
    path(ahead)
    g.strokeStyle = '#ffffff'
    g.globalAlpha = 0.85 * dim
    g.lineWidth = 2
    g.stroke()
    // Two overtones, as a spectrogram shows them.
    for (const n of [1, 2]) {
      path(ahead, -n * L.tall * 0.075)
      g.strokeStyle = ink
      g.globalAlpha = (0.2 / n) * dim
      g.lineWidth = 4 - n
      g.stroke()
    }
    if (past.length > 1) {
      // One stroke for each stretch that was recorded or missed.
      const got = trails[i]
      const tone = ([, , s]) => got[s] || got[Math.max(0, s - 2)]
      let from = 0
      for (let k = 1; k <= past.length; k++) {
        const jump = k < past.length && Math.abs(past[k][1] - past[k - 1][1]) > L.tall * 0.09
        if (k < past.length && !jump && tone(past[k]) === tone(past[k - 1])) continue
        const part = past.slice(from, jump ? k : k + 1),
          on = tone(past[k - 1])
        from = k
        if (part.length < 2) continue
        path(part)
        g.strokeStyle = on === 2 ? '#fff0ad' : on ? '#ffc54d' : '#7f93ad'
        for (const [wide, alpha] of on
          ? [
              [20, 0.12],
              [4.5, 0.9],
            ]
          : [[2, 0.35]]) {
          g.globalAlpha = alpha
          g.lineWidth = wide
          g.stroke()
        }
      }
    }
    g.restore()
  }
  function ships(t, L) {
    const now = get('moment')
    for (let i = 0; i < 6; i++) {
      const from = a['hum.from'][i],
        until = a['hum.until'][i]
      if (until <= from || now > until + 200) continue
      const x0 = Math.max(-10, x(from, L)),
        x1 = Math.min(L.w + 10, x(until, L))
      if (x1 < 0 || x0 > L.w) continue
      const mid = y(a['hum.pitch'][i], L),
        tall = (a['hum.half'][i] / 1000) * L.tall
      g.save()
      const band = g.createLinearGradient(0, mid - tall * 1.5, 0, mid + tall * 1.5)
      band.addColorStop(0, '#ff5c6c00')
      band.addColorStop(0.3, '#ff5c6c3d')
      band.addColorStop(0.5, '#ff7a6c80')
      band.addColorStop(0.7, '#ff5c6c3d')
      band.addColorStop(1, '#ff5c6c00')
      g.fillStyle = band
      g.fillRect(x0, mid - tall * 1.5, x1 - x0, tall * 3)
      g.globalCompositeOperation = 'lighter'
      g.lineWidth = 1.6
      for (let k = -2; k <= 2; k++) {
        g.strokeStyle = k ? '#ff7d74' : '#ffd0b8'
        g.globalAlpha = k ? 0.35 : 0.8
        g.beginPath()
        const ry = mid + (k * tall) / 2.6
        for (let px = x0; px <= x1; px += 7) {
          const jag = calm()
            ? 0
            : Math.sin(px * 0.9 + t * 30 + k * 4) * Math.sin(px * 0.13 - t * 9) * 3.4
          px === x0 ? g.moveTo(px, ry + jag) : g.lineTo(px, ry + jag)
        }
        g.stroke()
      }
      g.restore()
      // The ship itself, dark against the surface.
      const sx = (x0 + x1) / 2,
        sw = L.phone ? 100 : 170,
        sy = L.top + 4
      g.fillStyle = '#04101ddd'
      g.beginPath()
      g.moveTo(sx - sw / 2, sy - 6)
      g.lineTo(sx + sw / 2 + 14, sy - 6)
      g.quadraticCurveTo(sx + sw / 2 - 2, sy + 15, sx + sw / 2 - 26, sy + 16)
      g.lineTo(sx - sw / 2 + 12, sy + 16)
      g.quadraticCurveTo(sx - sw / 2, sy + 10, sx - sw / 2, sy - 6)
      g.fill()
      g.fillStyle = '#ff8d7c'
      const spin = Math.abs(Math.sin(t * 17)) * 9
      g.fillRect(sx - sw / 2 - 4, sy + 9 - spin / 2, 3, spin)
    }
  }
  function recorder(t, L) {
    const by = y(get('band') + 0, L),
      tall = (half / 1000) * L.tall
    const i = current()
    const on = i >= 0 && hold
    // The cable, the lamp and the band.
    g.strokeStyle = '#cfe9ff70'
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(L.head, 0)
    g.lineTo(L.head, L.bottom + 10)
    g.stroke()
    g.save()
    g.globalCompositeOperation = 'lighter'
    const ink = on ? '#ffdf8a' : get('static') > 0.3 ? '#ff7868' : '#8fe9ff'
    const beam = g.createLinearGradient(L.head, 0, L.head + (L.phone ? 90 : 230), 0)
    beam.addColorStop(0, ink + '70')
    beam.addColorStop(1, ink + '00')
    g.fillStyle = beam
    g.beginPath()
    g.moveTo(L.head, by - tall)
    g.lineTo(L.head + (L.phone ? 90 : 230), by - tall * 1.25)
    g.lineTo(L.head + (L.phone ? 90 : 230), by + tall * 1.25)
    g.lineTo(L.head, by + tall)
    g.fill()
    const halo = g.createRadialGradient(L.head, by, 4, L.head, by, 90)
    halo.addColorStop(0, ink + (on ? '80' : '60'))
    halo.addColorStop(0.3, ink + (on ? '30' : '20'))
    halo.addColorStop(1, ink + '00')
    g.fillStyle = halo
    g.fillRect(L.head - 90, by - 90, 180, 180)
    g.restore()
    g.strokeStyle = ink
    g.lineWidth = focus ? 4 : 3
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(L.head - 13, by + s * tall)
      g.lineTo(L.head + 13, by + s * tall)
      g.stroke()
    }
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(L.head, by - tall)
    g.lineTo(L.head, by + tall)
    g.stroke()
    const body = g.createLinearGradient(L.head - 13, 0, L.head + 13, 0)
    body.addColorStop(0, '#54718c')
    body.addColorStop(0.4, '#e9f6ff')
    body.addColorStop(1, '#2b4258')
    g.fillStyle = body
    g.beginPath()
    g.roundRect(L.head - 9, by - 17, 18, 34, 9)
    g.fill()
    g.fillStyle = ink
    g.beginPath()
    g.arc(L.head, by, on ? 6 + Math.sin(t * 22) * 1.5 : 4.5, 0, 7)
    g.fill()
  }
  function animals(t, dt, L) {
    const i = current()
    const now = get('moment')
    for (let k = 0; k < get('songs'); k++)
      if (a['call.stage'][k] === 1 && !guests.some(o => o.id === k + get('leg') * 50)) {
        const kind = a['call.kind'][k]
        const long = [1.05, 0.95, 0.8, 0.5, 0.42, 0.46, 0.85, 0.9][kind] * (L.phone ? 330 : 560)
        guests.push({
          id: k + get('leg') * 50,
          kind,
          long,
          born: t,
          k,
          x: L.w + 30,
          y: L.top + L.tall * (0.24 + 0.5 * ((k * 0.37) % 1)),
          light: 0,
          done: false,
          mark: 0,
        })
      }
    for (const o of guests) {
      const away = o.done ? 70 : 150
      o.x -= dt * away * (L.phone ? 0.6 : 1)
      const part = o.done
        ? o.mark / 3
        : a['call.got'][o.k] / Math.max(30, now - a['call.from'][o.k])
      o.light = chase(o.light, 0.2 + 0.72 * Math.min(1, part), 2.2, dt)
      whale(g, o.kind, o.x, o.y + Math.sin(t * 0.8 + o.id) * 9, o.long, t + o.id, o.light)
    }
    guests = guests.filter(o => o.x > -o.long * 1.2)
    return i
  }
  function shelf(t, L) {
    const n = 8,
      wide = Math.min(L.phone ? L.w - 16 : 720, L.w - 20),
      cell = wide / n,
      tall = L.phone ? 40 : 56,
      left = (L.w - wide) / 2,
      top = L.h - tall - (L.phone ? 10 : 14)
    for (let k = 0; k < n; k++) {
      const known = book.page[k] > 0
      lit[k] = Math.max(0, lit[k] - 1 / 90)
      g.fillStyle = here[k] ? singers[k].ink + '30' : '#02101fa0'
      g.beginPath()
      g.roundRect(left + k * cell + 3, top, cell - 6, tall, 7)
      g.fill()
      g.strokeStyle = here[k] ? singers[k].ink : '#9fc8e63a'
      g.lineWidth = here[k] ? 1.6 : 1
      g.stroke()
      g.save()
      g.beginPath()
      g.roundRect(left + k * cell + 3, top, cell - 6, tall, 7)
      g.clip()
      if (!known) g.filter = 'brightness(0)'
      whale(
        g,
        k,
        left + k * cell + cell * (k === 5 ? 0.26 : 0.14),
        top + tall * 0.47,
        cell * (k === 5 ? 0.6 : 0.68),
        known ? t * 0.6 : 0,
        known ? 1 : 0.5,
      )
      g.filter = 'none'
      if (lit[k] > 0) {
        g.fillStyle = 'rgba(255,240,190,' + lit[k] * 0.7 + ')'
        g.fillRect(left + k * cell, top, cell, tall)
      }
      g.restore()
      if (here[k] > 1) {
        g.fillStyle = '#fff'
        g.font = '600 11px Plex,monospace'
        g.textAlign = 'right'
        g.textBaseline = 'alphabetic'
        g.fillText('×' + here[k], left + (k + 1) * cell - 8, top + tall - 6)
      }
    }
  }
  function hud(t, L) {
    const pad = L.phone ? 12 : 26,
      top = L.phone ? 20 : 26
    const part = get('tape') / 2700,
      low = part < 0.22
    const wide = L.phone ? 170 : 300
    // Two reels: tape moves from the left one to the right one.
    for (const s of [0, 1]) {
      const cx = pad + 15 + s * 40,
        r = 6 + 9 * (s ? 1 - part : part)
      g.fillStyle = '#02101fb0'
      g.beginPath()
      g.arc(cx, top + 6, 17, 0, 7)
      g.fill()
      g.fillStyle = low ? '#ff8d72' : '#ffd98a'
      g.beginPath()
      g.arc(cx, top + 6, r, 0, 7)
      g.fill()
      g.strokeStyle = '#132338'
      g.lineWidth = 2.4
      for (let k = 0; k < 3; k++) {
        const turn = t * (2 + get('static') * 9) + (k * Math.PI) / 1.5
        g.beginPath()
        g.moveTo(cx, top + 6)
        g.lineTo(cx + Math.cos(turn) * 5.5, top + 6 + Math.sin(turn) * 5.5)
        g.stroke()
      }
    }
    const bx = pad + 84
    g.fillStyle = '#02101fb0'
    g.beginPath()
    g.roundRect(bx - 3, top - 2, wide - 78, 16, 8)
    g.fill()
    g.fillStyle = low ? (Math.sin(t * 9) > 0 ? '#ff8d72' : '#ffd0bd') : '#ffd98a'
    g.beginPath()
    g.roundRect(bx, top + 1, Math.max(6, (wide - 84) * part), 10, 5)
    g.fill()
    g.font = '500 13px Plex,monospace'
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.fillStyle = '#eaf6ff'
    const leg = daily ? get('leg') + 1 + ' of ' + dailyLegs : get('leg') + 1
    g.fillText(
      'Water ' + leg + '  ·  ' + get('heard') + ' / ' + get('songs') + ' songs',
      L.phone ? pad : bx,
      top + 30,
    )
    g.textAlign = 'right'
    g.fillStyle = '#fff1c4'
    g.font = '500 ' + (L.phone ? 24 : 34) + 'px Plex,monospace'
    g.fillText(String(Math.round(shown)), L.w - pad, top + 5)
    if (get('run') > 1) {
      g.font = '700 ' + (L.phone ? 15 : 19) + 'px Plex,monospace'
      g.fillStyle = '#ffd36b'
      g.fillText(get('run') + ' in a row', L.w - pad, top + 32)
    }
    if (banner > 0) {
      const k = Math.max(0, Math.min(1, banner, (2.4 - banner) * 4))
      g.save()
      g.globalAlpha = k
      g.textAlign = 'center'
      g.fillStyle = '#f7fcff'
      g.font = '700 ' + (L.phone ? 34 : 62) + 'px Title,sans-serif'
      g.shadowColor = '#02101f'
      g.shadowBlur = 22
      g.fillText(waters[place].name, L.w / 2 + (L.phone ? 0 : 80), L.top + L.tall * 0.4)
      g.restore()
    }
    const tip =
      get('leg') === 0 && get('heard') < 2
        ? L.phone
          ? 'Drag up and down. Stay on the song.'
          : 'Move up and down. Stay on the song.'
        : get('leg') === 0 && get('heard') < 4
          ? L.phone
            ? 'Hold Focus on steady parts. It pays three times as much.'
            : 'Hold the mouse or Space to focus. It pays three times as much.'
          : get('static') > 0.45
            ? 'Engine noise eats the tape. Focus or move away.'
            : ''
    if (tip) {
      g.font = '600 ' + (L.phone ? 12.5 : 16) + 'px Manrope,sans-serif'
      g.textAlign = 'center'
      const wide = g.measureText(tip).width + 30,
        ty = L.phone ? L.h - 112 : L.bottom + 2
      const tx = L.phone ? Math.min(L.w / 2, L.w - 82 - wide / 2) : L.w / 2
      g.fillStyle = '#02101fd0'
      g.beginPath()
      g.roundRect(Math.max(4, tx - wide / 2), ty - 15, wide, 30, 9)
      g.fill()
      g.fillStyle = '#eef9ff'
      g.fillText(tip, Math.max(4 + wide / 2, tx), ty + 1)
    }
    if (L.phone) {
      const b = button(L)
      g.fillStyle = focus ? '#ffdf8a' : '#0b2a44d8'
      g.strokeStyle = '#ffdf8a'
      g.lineWidth = 2
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, 7)
      g.fill()
      g.stroke()
      g.fillStyle = focus ? '#1c1a10' : '#ffefc2'
      g.font = '700 13px Manrope,sans-serif'
      g.textAlign = 'center'
      g.fillText('Focus', b.x, b.y + 1)
    }
  }
  const button = L => ({ x: L.w - 48, y: L.h - 104, r: 34 })
  start()
  let finger = null,
    thumb = null
  return {
    run,
    offer,
    update(dt) {
      if (run.open || offer.open) {
        for (const bed of [voice, breath, engine]) bed.set(0)
        return
      }
      const mood = get('mood')
      if (mood === 1) {
        voice.set(0)
        breath.set(0)
        if (wait > 0 && (wait -= dt) <= 0) between()
        return
      }
      if (mood === 2) return
      const up =
        Number(keys.has('ArrowUp') || keys.has('KeyW')) -
        Number(keys.has('ArrowDown') || keys.has('KeyS'))
      target = Math.max(40, Math.min(960, target + up * dt * 780))
      focus = held || thumb !== null || keys.has('Space') || keys.has('ShiftLeft')
      acc += dt
      while (acc >= 1 / 60) {
        acc -= 1 / 60
        const i = current()
        const before = i < 0 ? 0 : a['call.got'][i]
        e.listenStep(Math.round(target), focus)
        hold = i >= 0 && a['call.got'][i] > before
        if (hold) trails[i][Math.min(499, get('moment') - a['call.from'][i])] = focus ? 2 : 1
        if (get('mood') !== 0) break
      }
      hear()
      const i = current(),
        L = layout()
      if (i >= 0) {
        const u = (get('moment') - a['call.from'][i]) / a['call.span'][i]
        const hz = hertz(e.songAt(i, u))
        voice.set(hold ? 0.17 : 0.025, hold ? 5000 : 500, hz)
        breath.set(hold ? 0.06 : 0.01, 2600, hz / 2)
        if (hold && !calm() && Math.random() < 0.4)
          sparks.burst(L.head + 4, y(get('band'), L), {
            n: 1,
            speed: 110,
            colors: [singers[a['call.kind'][i]].ink, '#ffe9a8'],
            kind: 'glow',
            size: 2.6,
            life: 0.8,
            gravity: -70,
            around: 12,
          })
      } else {
        voice.set(0)
        breath.set(0)
      }
      engine.set(get('static') * 0.15, 260 + get('static') * 500)
      deep.set(0.05)
    },
    draw(t, dt) {
      const L = layout()
      shake.step(dt, t)
      sparks.step(dt)
      floats.step(dt)
      shown = chase(shown, get('score'), 8, dt)
      half = chase(half, e.halfBand(focus), 16, dt)
      glow = Math.max(0, glow - dt * 0.8)
      banner = Math.max(0, banner - dt)
      g.save()
      g.translate(shake.x, shake.y)
      water(g, L.w, L.h, t, { place: waters[place], shade: 1 + glow })
      if (glow) {
        g.save()
        g.globalCompositeOperation = 'lighter'
        const dawn = g.createRadialGradient(L.head, L.h * 0.4, 10, L.head, L.h * 0.4, L.w * 0.7)
        dawn.addColorStop(0, 'rgba(255,225,150,' + ease.inOut(glow) * 0.34 + ')')
        dawn.addColorStop(1, 'rgba(255,225,150,0)')
        g.fillStyle = dawn
        g.fillRect(0, 0, L.w, L.h)
        g.restore()
      }
      animals(t, dt, L)
      snow(g, L.w, L.h, t, 34)
      ships(t, L)
      for (let i = 0; i < get('songs'); i++) ribbon(i, t, L)
      recorder(t, L)
      sparks.draw(g)
      floats.draw(g)
      g.restore()
      shelf(t, L)
      hud(t, L)
      fade = Math.max(0, fade - dt)
    },
    reset: start,
    pause(on) {
      if (on) for (const bed of [voice, breath, engine, deep]) bed.set(0)
    },
    key(code) {
      if (get('mood') === 2 && (code === 'Enter' || code === 'Space')) run.reopen()
    },
    press(p) {
      const L = layout()
      if (get('mood') === 2) return run.reopen()
      if (L.phone) {
        const b = button(L)
        if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + 14) {
          thumb = p.id
          return
        }
      } else held = true
      finger = p.id
      target = ((L.bottom - p.y) / L.tall) * 1000
    },
    move(p) {
      const L = layout()
      if (p.id === thumb) return
      if (L.phone && p.id !== finger) return
      target = ((L.bottom - p.y) / L.tall) * 1000
    },
    release(p) {
      if (p.id === thumb) thumb = null
      if (p.id === finger) {
        finger = null
        held = false
      }
    },
  }
}
