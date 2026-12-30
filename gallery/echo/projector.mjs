// The room around the picture: turning reels, a beam full of dust, grain on
// the print, and the sounds of the set. It reads the scene and changes nothing.
import { circle, gradient, line, mono, rect, tau } from '../paint.mjs'
import { calm, ease, sheet, Shake } from '../juice.mjs'
import { tones } from '../tones.mjs'

export function projector(app) {
  const { a, e, get } = app
  const still = calm(),
    air = sheet(app),
    shake = new Shake(7)
  const purr = tones.bed('projector', { type: 'bandpass', hz: 1700, q: 1.6, rate: 0.42 }),
    dread = tones.bed('dread', { wave: 'triangle', pitch: 71, hz: 300 })
  let map = null,
    last = 0,
    turn = 0,
    clap = 9,
    label = '',
    was = null,
    click = 0,
    step = 0
  const look = () => ({
    scene: get('booking') + ':' + get('stage'),
    take: get('take'),
    tick: get('tick'),
    owner: get('owner'),
    won: get('won'),
    failed: get('failed'),
    exchange: get('exchange'),
    heard: get('heard'),
    steps: get('stepCount'),
    alarm: get('alarmAt'),
    punched: get('punched'),
    doors: [...a['plate.open']].slice(0, get('gates')),
    sus: get('suspicion'),
  })
  const at = (x, y) => map(x, y)
  const spray = (x, y, o) => {
    if (!map) return
    air.sparks.burst(...at(x, y), o)
  }
  function listen(now) {
    const old = was
    was = now
    if (!old || old.scene !== now.scene) return
    if (now.take > old.take) {
      clap = 0
      label = 'Take ' + (now.take + 1)
      tones.noise({ dur: 0.05, gain: 0.42, from: 2600, to: 900, q: 0.5, wet: 0.7 })
      tones.note(210, { type: 'square', dur: 0.05, gain: 0.12, to: 90 })
      return
    }
    if (now.take < old.take || now.tick < old.tick) {
      tones.noise({ dur: 0.3, gain: 0.12, from: 700, to: 3600, q: 2 })
      return
    }
    now.doors.forEach((open, i) => {
      if (open === old.doors[i]) return
      const x = a['plate.wall'][i],
        y = a['plate.gap'][i]
      tones.note(open ? 96 : 130, { type: 'sawtooth', dur: 0.24, gain: 0.09, to: open ? 170 : 60 })
      tones.noise({ dur: 0.22, gain: 0.16, from: 380, to: open ? 900 : 160 })
      for (const d of [-50, 50])
        spray(x, y + d, {
          n: 9,
          speed: 90,
          life: 0.55,
          size: 3.2,
          colors: open ? ['#ffc751', '#fff0c4'] : ['#7c705a', '#3a352c'],
          gravity: 90,
        })
      if (!open) shake.add(0.22)
    })
    if (now.steps > old.steps || now.heard > old.heard) {
      const pad = get('lastBell'),
        replay = now.heard > old.heard
      tones.note(pad ? 392 : 523, {
        type: 'triangle',
        dur: 0.5,
        gain: replay ? 0.26 : 0.18,
        wet: 0.9,
      })
      tones.note((pad ? 392 : 523) * 2.76, { dur: 0.2, gain: 0.05, wet: 0.9 })
      if (replay) tones.note(180, { type: 'square', dur: 0.12, gain: 0.06, to: 260, after: 0.2 })
      spray(get('noiseX'), get('noiseY'), {
        n: 12,
        speed: 130,
        life: 0.5,
        size: 3,
        colors: ['#ffe499', '#8fdfce'],
      })
    }
    if (now.owner >= 0 && old.owner < 0) {
      tones.play('coin')
      spray(get('lootX'), get('lootY'), {
        n: 26,
        speed: 210,
        life: 0.8,
        size: 3.6,
        colors: ['#ffc751', '#fff9eb', '#ffe08a'],
        kind: 'glow',
      })
    }
    if (now.exchange >= 0 && old.exchange < 0) {
      tones.play('level')
      spray(get('meetX'), get('meetY'), {
        n: 22,
        speed: 170,
        life: 0.8,
        colors: ['#44c4ae', '#ffc751', '#fff9eb'],
      })
    }
    if (now.punched && !old.punched) {
      tones.noise({ dur: 0.04, gain: 0.3, from: 1500, q: 0.6 })
      spray(get('permitX'), get('permitY'), {
        n: 12,
        speed: 120,
        colors: ['#ae3722', '#fff0d4'],
        kind: 'paper',
        gravity: 160,
      })
    }
    if (now.failed && !old.failed) {
      shake.add(now.alarm >= 0 ? 0.9 : 0.4)
      tones.play(now.alarm >= 0 ? 'hurt' : 'no')
      if (now.alarm >= 0)
        for (const k of [0, 0.22, 0.44])
          tones.note(640, { type: 'square', dur: 0.16, gain: 0.09, to: 480, after: k })
    }
    if (now.won && !old.won)
      spray(480, 196, {
        n: 60,
        speed: 420,
        life: 1.5,
        size: 5,
        colors: ['#ffc751', '#c44726', '#a2cde1', '#fff9eb'],
        kind: 'paper',
        gravity: 260,
        around: 60,
      })
  }
  function reel(g, x, y, r, amount) {
    circle(g, x + 3, y + 5, r, '#0007')
    circle(g, x, y, r, '#2a2822', '#6d6350', 1.6)
    circle(g, x, y, r * (0.34 + 0.56 * amount), '#120f0c', '#4b3b28', 1.4)
    for (let i = 1; i < 5; i++)
      circle(g, x, y, r * (0.34 + 0.56 * amount * (i / 5)), null, '#5b452b55', 1)
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    for (let i = 0; i < 3; i++) {
      g.rotate(tau / 3)
      rect(g, r * 0.2, -r * 0.075, r * 0.75, r * 0.15, '#857a63', 2)
      circle(g, r * 0.56, 0, r * 0.05, '#2a2822')
    }
    circle(g, 0, 0, r * 0.24, '#a2957a', '#2a2822', 2)
    circle(g, 0, 0, r * 0.08, '#2a2822')
    g.restore()
  }
  return {
    air,
    shake,
    place: next => (map = next),
    // The dark room, behind the picture.
    room(g, t, box, w, h) {
      const dt = Math.min(0.05, Math.max(0, t - last))
      last = t
      const running = get('recording') && !get('won') && !get('failed')
      if (!still) turn += dt * (running ? 3.4 : 0.25)
      listen(look())
      clap += dt
      shake.step(dt, t)
      purr.set(running ? 0.05 : 0.008, running ? 1700 : 900)
      dread.set(get('suspicion') ? 0.05 + 0.012 * get('suspicion') : 0)
      if (running && !still) {
        click -= dt
        if (click <= 0) {
          click = 0.125
          tones.noise({ dur: 0.02, gain: 0.025, from: 2600, q: 2, wet: 0.1 })
        }
      }
      if (get('moving') || step < 0) step += dt
      if (get('moving') && step > 0.19) {
        step = 0
        tones.noise({ dur: 0.04, gain: 0.06, from: 460, to: 240, wet: 0.4 })
      }
      const cx = box.x + box.w / 2,
        cy = box.y + box.h / 2
      const halo = g.createRadialGradient(cx, cy, box.h * 0.3, cx, cy, Math.max(w, h) * 0.66)
      const pulse = still ? 0 : 0.5 + 0.5 * Math.sin(t * 11) * Math.sin(t * 6.3)
      halo.addColorStop(0, e.night() ? '#2f6a6a' : '#7a5a2c')
      halo.addColorStop(0.6, e.night() ? '#14262a' : '#2b2318')
      halo.addColorStop(1, '#0f0e0c')
      g.globalAlpha = 0.8 + 0.06 * pulse
      rect(g, 0, 0, w, h, halo)
      g.globalAlpha = 1
      if (box.x > 62) {
        const r = Math.min(46, box.x * 0.4),
          part = get('tick') / 720
        reel(g, box.x * 0.46, box.y + r + 6, r, 1 - part)
        reel(g, w - box.x * 0.46, box.y + r + 6, r, 0.08 + part)
        const drop = box.y + box.h - r * 0.9
        reel(g, box.x * 0.46, drop, r * 0.72, 0.4)
        reel(g, w - box.x * 0.46, drop, r * 0.72, 0.55)
        for (const x of [box.x * 0.46 - r * 0.9, w - box.x * 0.46 + r * 0.9])
          line(
            g,
            [
              [x, box.y + r],
              [x, drop],
            ],
            '#5b452b',
            3,
          )
      }
    },
    // Light on the print. Coordinates are those of the page.
    print(g, t, box, phone) {
      g.save()
      g.beginPath()
      g.rect(box.x, box.y, box.w, box.h)
      g.clip()
      const cx = box.x + box.w / 2,
        cy = box.y + box.h / 2
      if (!still) {
        const n = Math.floor(t * 14),
          hash = k => {
            const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453
            return v - Math.floor(v)
          }
        rect(g, box.x, box.y, box.w, box.h, hash(1) > 0.5 ? '#fff4d808' : '#1a0f0610')
        if (hash(2) > 0.55) {
          const x = box.x + box.w * hash(3)
          line(
            g,
            [
              [x, box.y],
              [x + 3 * (hash(4) - 0.5), box.y + box.h],
            ],
            '#fff7dd50',
            0.8,
          )
        }
        for (let i = 0; i < 5; i++) {
          if (hash(10 + i) < 0.5) continue
          const x = box.x + box.w * hash(20 + i),
            y = box.y + box.h * hash(30 + i),
            d = 1 + 3 * hash(40 + i)
          line(
            g,
            [
              [x, y],
              [x + d, y + d * (hash(50 + i) - 0.5) * 3],
            ],
            hash(60 + i) > 0.4 ? '#1c140c90' : '#fffbe6a0',
            1.2,
          )
        }
        // The projectionist's mark: the reel is about to end.
        if (get('tick') > 600 && n % 4 < 2)
          circle(g, box.x + box.w - 22, box.y + 22, 9, '#2a1408cc', '#ffc751', 2)
        for (let i = 0; i < 22; i++) {
          const u = (i * 0.618 + t * 0.006 * (1 + (i % 3))) % 1,
            v = (i * 0.377 - t * 0.012 * (1 + (i % 4) * 0.4) + 40) % 1
          g.globalAlpha = 0.12 + 0.25 * Math.max(0, Math.sin(t * 0.9 + i))
          circle(g, box.x + u * box.w, box.y + v * box.h, 1 + (i % 3) * 0.5, '#fff3cf')
        }
        g.globalAlpha = 1
      }
      if (clap < 0.62) {
        // Splice tape crosses the picture and the next take is called.
        const k = clap / 0.62,
          slide = ease.out(Math.min(1, k * 2.4)),
          out = Math.max(0, (k - 0.62) / 0.38)
        g.globalAlpha = 1 - out
        rect(g, box.x, box.y, box.w, box.h, '#fff6dc' + (k < 0.12 ? 'c0' : '00'))
        const bar = phone ? 58 : 78
        rect(g, box.x, cy - bar / 2, box.w * slide, bar, '#171714ee')
        for (let x = 0; x < box.w * slide; x += 22) {
          rect(g, box.x + x + 6, cy - bar / 2 + 5, 11, 6, '#f0e2c6', 1)
          rect(g, box.x + x + 6, cy + bar / 2 - 11, 11, 6, '#f0e2c6', 1)
        }
        if (k > 0.14) mono(g, label.toUpperCase(), cx, cy, phone ? 24 : 36, '#ffc751', 'center')
        g.globalAlpha = 1
      }
      g.restore()
      air.frame(Math.min(0.05, 1 / 60))
    },
    // Dark corners and a lamp above the actor. All marks stay on top of it.
    floor(g, t, height, stretch) {
      const edge = g.createRadialGradient(480, height / 2, height * 0.5, 480, height / 2, 620)
      edge.addColorStop(0, '#0000')
      edge.addColorStop(1, e.night() ? '#04161dd8' : '#3a1f0cb0')
      rect(g, 0, 0, 960, height, edge)
      const pool = (x, y, r, color) => {
        const light = g.createRadialGradient(x, y, 4, x, y, r)
        light.addColorStop(0, color)
        light.addColorStop(1, '#0000')
        rect(g, x - r, y - r, r * 2, r * 2, light)
      }
      g.save()
      g.globalCompositeOperation = 'lighter'
      const k = get('take')
      pool(a['actor.x'][k], a['actor.y'][k] * stretch, 150, '#ffe3a088')
      if (get('owner') < 0)
        pool(
          get('lootX'),
          get('lootY') * stretch,
          120 + (still ? 0 : 8 * Math.sin(t * 3)),
          '#ffc75199',
        )
      g.restore()
    },
    tint: (g, height, n) => {
      const tones = ['#c2542c4a', '#2f86804d', '#b5801c4a', '#5255a052']
      for (let i = 0; i <= n; i++) {
        const room = 960 / (n + 1)
        rect(g, room * i, 0, room, height, gradient(g, 0, 0, 0, height, tones[i], tones[i]))
      }
    },
  }
}
