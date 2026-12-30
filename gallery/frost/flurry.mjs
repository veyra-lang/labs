// What a shot, a hit and a theft look like. This file compares two frames of
// the simulation, so the classic waves, the campaign and the long winter all
// get the same arrows, snow and sound. It never writes to the game.
import { Sparks, Floats, Shake } from '../juice.mjs'
import { tones, pitch } from '../tones.mjs'

const gold = '#ffce62',
  snow = ['#ffffff', '#dff2ff', '#b9dcf4']

export function flurry(app, point, spot) {
  const { a, get } = app
  const sparks = new Sparks(360, 23),
    floats = new Floats('700 1px Title,Manrope'),
    shake = new Shake(5)
  let shots = [],
    rings = [],
    before = null,
    lastBow = 0,
    alarm = 0,
    clock = 0
  const wind = tones.bed('winter', { hz: 380, q: 0.9, rate: 0.6 })
  function read() {
    return {
      life: a['thief.life'].slice(),
      x: a['thief.x'].slice(),
      y: a['thief.y'].slice(),
      enemy: a['thief.enemy'].slice(),
      ice: a['thief.ice'].slice(),
      flash: a['post.flash'].slice(),
      kind: a['post.kind'].slice(),
      level: a['post.level'].slice(),
      coins: get('coins'),
      stolen: get('stolen'),
      lost: get('lost'),
      letters: get('letters'),
      rescued: get('rescued'),
      wave: get('wave'),
      phase: get('phase'),
      elapsed: get('elapsed'),
    }
  }
  function poof(x, y, n, colors, speed = 60) {
    sparks.burst(x, y, {
      n,
      speed,
      life: 0.6,
      size: 2.6,
      colors,
      kind: 'square',
      gravity: 90,
      around: 3,
    })
  }
  function land(shot) {
    const { u, v, kind } = shot
    if (kind === 3) {
      shake.add(0.22)
      rings.push({ x: u, y: v, r: 27, t: 0, life: 0.34, color: '#ffb04d' })
      poof(u, v, 16, ['#ffd98a', '#ff8a3a', '#70445c', '#ffffff'], 110)
      tones.note(105, { dur: 0.2, gain: 0.16, to: 44, wet: 0.2 })
      tones.noise({ dur: 0.12, gain: 0.07, from: 700, to: 180 })
    } else if (kind === 2) {
      rings.push({ x: u, y: v, r: 11, t: 0, life: 0.3, color: '#dffaff' })
      poof(u, v, 5, ['#6effff', '#ffffff'], 46)
    } else poof(u, v, 3, ['#fff3c4', '#ffb439'], 50)
  }
  function observe(dt) {
    clock += dt
    const now = read()
    const old = before
    before = now
    wind.set(app.running === false ? 0 : 0.045, 340 + 120 * Math.sin(clock * 0.4))
    if (!old || now.wave < old.wave || now.elapsed < old.elapsed) {
      if (old) reset()
      return
    }
    for (let i = 0; i < 10; i++) {
      const [x, y] = point('post', i)
      if (now.kind[i] && now.flash[i] > old.flash[i]) {
        const [u, v] = spot(a['post.hitX'][i], a['post.hitY'][i])
        const kind = now.kind[i]
        shots.push({ x, y: y - 9, u, v, kind, t: 0, life: [0, 0.09, 0.12, 0.26][kind] })
        if (kind === 1 && clock - lastBow > 0.07) {
          lastBow = clock
          tones.note(1250, { type: 'triangle', dur: 0.04, gain: 0.045, to: 520, wet: 0.1 })
        }
        if (kind === 2 && clock - lastBow > 0.05)
          tones.note(pitch(8 + (i % 5), 72), { dur: 0.14, gain: 0.04, wet: 0.5 })
      }
      if (now.level[i] > old.level[i]) {
        rings.push({ x, y, r: 16, t: 0, life: 0.4, color: gold })
        poof(x, y + 3, 18, [...snow, '#c89a78'], 90)
        tones.note(320, { type: 'triangle', dur: 0.08, gain: 0.2, to: 220, wet: 0.2 })
        tones.note(420, { type: 'triangle', dur: 0.1, gain: 0.2, to: 300, after: 0.09, wet: 0.3 })
      } else if (old.kind[i] && !now.kind[i]) poof(x, y, 12, snow)
    }
    let shown = 0
    for (let i = 0; i < 36; i++) {
      if (old.life[i] <= 0 || now.life[i] > 0) continue
      const [x, y] = spot(old.x[i], old.y[i])
      if (now.lost > old.lost && old.x[i] < 0.6) continue
      const big = old.enemy[i] === 3
      poof(
        x,
        y - 3,
        big ? 46 : 13,
        big ? [gold, '#ff6b52', ...snow] : [...snow, '#8f7f9a'],
        big ? 150 : 74,
      )
      if (big) {
        shake.add(0.5)
        tones.play('thud')
      }
      if (shown++ < 3) {
        floats.add(
          x,
          y - 12,
          '+' + [5, 5, 8, 48][old.enemy[i]],
          gold,
          big ? 15 : 9,
          big ? 1.3 : 0.75,
        )
        tones.note(pitch(5 + ((get('caught') + shown) % 6), 67), {
          type: 'triangle',
          dur: 0.12,
          gain: 0.09,
        })
      }
    }
    const [hx, hy] = point('stop', 8)
    if (now.stolen > old.stolen && now.letters < old.letters) {
      floats.add(hx, hy - 34, 'Mail stolen', '#ff9b84', 10, 1.4)
      shake.add(0.35)
      alarm = 1
      tones.note(440, { type: 'square', dur: 0.12, gain: 0.07, to: 330 })
      tones.note(440, { type: 'square', dur: 0.16, gain: 0.07, to: 280, after: 0.16 })
    }
    if (now.lost > old.lost) {
      const [u, v] = point('stop', 0)
      floats.add(Math.max(34, Math.min(app.w - 34, u)), v - 10, 'Lost', '#ff8a73', 11, 1.4)
      tones.play('hurt')
    }
    if (now.rescued > old.rescued) {
      floats.add(hx, hy - 34, 'Letter home', '#d9ffd0', 10, 1.2)
      poof(hx, hy - 14, 14, [gold, '#ffffff'], 80)
      tones.play('coin')
    }
  }
  function reset() {
    shots = []
    rings = []
    sparks.clear()
    floats.clear()
    before = null
    alarm = 0
  }
  return {
    reset,
    shake,
    get alarm() {
      return alarm
    },
    frame(dt) {
      dt = Math.min(0.05, Math.max(0, dt))
      observe(dt)
      alarm = Math.max(0, alarm - dt * 1.3)
      for (const s of shots) {
        s.t += dt
        if (s.t >= s.life) land(s)
      }
      shots = shots.filter(s => s.t < s.life)
      for (const r of rings) r.t += dt
      rings = rings.filter(r => r.t < r.life)
      sparks.step(dt)
      floats.step(dt)
      shake.step(dt, clock)
    },
    paint(g, box, disk) {
      for (const s of shots) {
        const k = s.t / s.life,
          x = s.x + (s.u - s.x) * k,
          arc =
            s.kind === 3
              ? 34 * Math.sin(k * Math.PI)
              : s.kind === 1
                ? 3 * Math.sin(k * Math.PI)
                : 0,
          y = s.y + (s.v - s.y) * k - arc
        if (s.kind === 3) {
          box(x - 3, s.y + 10 + (s.v - s.y - 10) * k, 6, 2, '#26365a66')
          disk(x, y, 3, '#2e2847')
          box(x - 1, y - 2, 2, 2, '#ff8a3a')
          sparks.burst(x, y, {
            n: 1,
            speed: 8,
            life: 0.25,
            size: 2,
            colors: ['#ffd98a'],
            kind: 'square',
          })
        } else {
          const n = Math.hypot(s.u - s.x, s.v - s.y) || 1,
            dx = (s.u - s.x) / n,
            dy = (s.v - s.y) / n
          for (let j = 0; j < 8; j++)
            box(
              x - dx * j,
              y - dy * j,
              j < 2 ? 2 : 1,
              j < 2 ? 2 : 1,
              s.kind === 2 ? (j < 3 ? '#ffffff' : '#6effff') : j < 2 ? '#ffffff' : '#ffce62',
            )
        }
      }
      for (const r of rings) {
        const k = r.t / r.life
        g.globalAlpha = 1 - k
        g.strokeStyle = r.color
        g.lineWidth = 2.4 * (1 - k) + 0.6
        g.beginPath()
        g.arc(r.x, r.y, r.r * (1 - (1 - k) ** 3), 0, 7)
        g.stroke()
      }
      g.globalAlpha = 1
      sparks.draw(g)
      floats.draw(g)
    },
    // Lamps, windows and tower fires. dark runs from 0 at noon to 1 at night.
    lights(g, dark, t, homes) {
      if (dark <= 0) return
      g.save()
      g.globalCompositeOperation = 'lighter'
      const glow = (x, y, r, color, power) => {
        const f = g.createRadialGradient(x, y, 0, x, y, r)
        f.addColorStop(0, color)
        f.addColorStop(1, '#0000')
        g.globalAlpha = power * dark
        g.fillStyle = f
        g.fillRect(x - r, y - r, r * 2, r * 2)
      }
      for (const [i, [x, y]] of homes.entries())
        glow(x, y - 5, 17, '#ff9d3a', 0.42 + 0.08 * Math.sin(t * 3 + i * 1.9))
      for (let i = 0; i < 10; i++)
        if (a['post.kind'][i]) {
          const [x, y] = point('post', i)
          glow(x, y - 6, 26, ['', '#ffb439', '#44cef7', '#f1704a'][a['post.kind'][i]], 0.5)
        }
      const [x, y] = point('stop', 8)
      glow(x, y - 8, 46, '#ffb45a', 0.75)
      g.restore()
    },
  }
}

// Green light over a clear night.
export function aurora(g, w, h, t) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let band = 0; band < 2; band++)
    for (let x = 0; x < w; x += 3) {
      const u = x / w,
        y = h * (0.05 + band * 0.1) + Math.sin(u * 7 + t * 0.35 + band * 2) * h * 0.05,
        tall = h * (0.16 + 0.09 * Math.sin(u * 13 - t * 0.6 + band)),
        k = 0.1 + 0.09 * Math.sin(u * 21 + t * 0.9 + band * 3)
      if (k <= 0) continue
      g.globalAlpha = k
      g.fillStyle = band ? '#7a6bff' : '#4dffb8'
      g.fillRect(x, y, 3, tall)
      g.globalAlpha = k * 0.6
      g.fillRect(x, y + tall, 3, tall * 0.7)
    }
  g.restore()
}
