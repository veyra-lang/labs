// The night descent: one order after another, less air with every metre. The
// rules are in extension.vey. This file draws the orders, the prints and the
// alarm over the same sea as the free dive.
import { instantiate } from '../../src/index.mjs'
import { Floats, Shake, Sparks, calm, chase, ease } from '../juice.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { clamp, saveCanvas, surface } from '../paint.mjs'
import { runFrame, runMode } from '../run.mjs'
import { pitch, tones } from '../tones.mjs'
import { dailyMarks, dailyRoll, descentMarks, zoneAt, zones } from './rolls.mjs'

const tau = Math.PI * 2
const kinds = ['Moon veil', 'Coral bell', 'Phantom'],
  inks = ['#66effc', '#ff9a78', '#cfaeff']
const waters = [
  [1, 1, 1],
  [0.72, 0.86, 1.02],
  [0.74, 0.62, 1.16],
  [0.5, 0.94, 0.72],
  [1.15, 0.56, 0.6],
]
const gear = [
  [
    'M8 6h8v13a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM10 6V3h4v3M8 11h8',
    'Big tank',
    'Twenty more seconds of air, now and at the top.',
  ],
  [
    'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6M4 4l16 16',
    'Red filter',
    'The Watcher needs much longer to see your lamp.',
  ],
  [
    'M7 21V9a2 2 0 0 1 4 0V5a2 2 0 0 1 4 0v5a2 2 0 0 1 3 2v3c0 4-2 6-5 6z',
    'Steady grip',
    'Portraits may be six points weaker.',
  ],
  [
    'M8 4c-4 1-5 6-4 14 3 2 6 0 6-4V7M16 4c4 1 5 6 4 14-3 2-6 0-6-4V7M10 8h4',
    'Rebreather',
    'Air lasts a tenth longer.',
  ],
  [
    'M5 5h14v14H5zM9 5v14M14 5v14M5 10h14M5 15h14',
    'Cage',
    'The next strike of the Watcher does no harm.',
  ],
  ['M3 7h18v10H3zM7 7v10M17 7v10', 'Wide film', 'A crowd may have one bell less.'],
]

export function descent(app, water) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, c, $, extra, keys } = app,
    daily = mode === 'daily'
  const lab = instantiate(app.vm.module)
  const twin = { e: lab.exports, a: lab.arrays, get: n => lab.exports[n].value }
  const run = runFrame(app, {
    mode,
    unit: 'points',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' order' : ' orders') + ' filled'),
    mark: n => (daily ? n + ' points' : n + ' orders'),
    marks: descentMarks,
    retry: () => {
      done = false
      start()
    },
  })
  if (daily) run.marks = dailyMarks(twin, run.seed)
  const offer = offerSheet('gearSheet')
  $('pause').hidden = false
  const over = document.createElement('canvas')
  over.id = 'visor'
  const flash = document.createElement('div')
  flash.id = 'flash'
  extra.append(over, flash)
  const g = over.getContext('2d')
  const sparks = new Sparks(360),
    floats = new Floats('700 1px Title,sans-serif'),
    shake = new Shake(12)
  const breath = tones.bed('breath', { hz: 900, rate: 0.7 }),
    dread = tones.bed('dread', { wave: 'sawtooth', hz: 180, pitch: 41 })
  let seen = 0,
    shown = 0,
    prints = [],
    roll = [],
    red = 0,
    wait = 0,
    banner = 0,
    title = '',
    drag = null,
    fresh = 0,
    beat = 0,
    tint = [...waters[0]],
    ghost = 0,
    learned = 0,
    pinch = null,
    done = false
  const fingers = new Map()

  const shutter = app.button('shoot', 'Shutter', snap, 'action')
  const lamp = app.button('lamp', 'Lamp on', light)
  const pulse = app.button('strobe', 'Pulse', () => send())
  const zoom = app.range(
    'lens',
    'Lens',
    1,
    3,
    1,
    0.05,
    z => setZoom(z),
    v => Number(v).toFixed(2) + '×',
  )
  const sheet = app.button('contactsheet', 'Save roll', save)
  sheet.disabled = true
  app.hint('Drag to aim. Space takes the picture.')

  function start() {
    run.cancel()
    offer.close()
    e.descend(run.seed)
    seen = shown = red = wait = fresh = beat = ghost = learned = 0
    prints = []
    roll = []
    sheet.disabled = true
    sparks.clear()
    floats.clear()
    title = zones[0]
    banner = 2.6
    setZoom(1)
    e.descentStep(0, app.w / app.h, water.focal)
  }
  function wish() {
    const kind = get('orderKind'),
      name = kinds[get('orderSpecies')],
      need = get('orderNeed')
    return [
      ['Portrait', name, 'Hold it steady in the middle.'],
      ['Two together', name, 'Bring both near the middle.'],
      ['Light wave', need + ' glowing bells', 'Lamp off, then Pulse.'],
      ['Close-up', name, 'Fill the frame. Use the lens.'],
      ['A crowd', need + ' bells at once', 'Zoom out.'],
    ][kind]
  }
  const dark = () => get('orderKind') === 2 || (get('orderKind') !== 4 && get('orderSpecies') === 2)
  function light() {
    e.switchLight()
    lamp.blur()
    tones.play('tap')
  }
  function setZoom(z) {
    const value = clamp(z, 1, 3)
    zoom.update(value)
    e.lens(value)
  }
  function send() {
    pulse.blur()
    const n = e.strobe(0.1)
    if (n < 0) {
      floats.add(
        app.w / 2,
        app.h * 0.62,
        n === -1 ? 'Wait for the dark' : 'Aim at a Phantom',
        '#d5e8f2',
        17,
        1,
      )
      tones.play('no')
    } else tones.note(620, { dur: 0.9, gain: 0.2, to: 1240, wet: 1 })
  }
  // The print is the real picture, cut square around the middle.
  function print(good) {
    water.draw()
    const g2 = surface(420, 420),
      size = Math.min(c.width, c.height) * 0.86
    g2.drawImage(c, (c.width - size) / 2, (c.height - size) / 2, size, size, 0, 0, 420, 420)
    prints.push({ canvas: g2.canvas, age: 0, good, tilt: (Math.random() - 0.5) * 0.16 })
    if (prints.length > 6) prints.shift()
    if (good) {
      roll.push(g2.canvas)
      if (roll.length > 24) roll.shift()
      sheet.disabled = false
    }
  }
  function snap() {
    shutter.blur()
    if (get('descent') !== 1) return
    const result = e.takePicture()
    if (!result) return
    print(result > 0)
    if (!calm())
      flash.animate([{ opacity: result > 0 ? 0.5 : 0.18 }, { opacity: 0 }], { duration: 320 })
    tones.noise({ dur: 0.05, gain: 0.2, from: 4200, to: 2400, q: 0.8 })
    hear()
  }
  function save() {
    sheet.blur()
    const across = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(roll.length)))),
      down = Math.ceil(roll.length / across)
    const g2 = surface(80 + across * 330, 190 + down * 330)
    g2.fillStyle = '#04111c'
    g2.fillRect(0, 0, g2.canvas.width, g2.canvas.height)
    g2.fillStyle = '#eefcff'
    g2.font = '700 46px Title'
    g2.fillText('Below the Blue', 48, 82)
    g2.font = '500 25px Plex'
    g2.fillStyle = '#8fc6d6'
    g2.fillText(run.label + ' · ' + get('rung') * 40 + ' m · ' + get('fame') + ' points', 48, 126)
    roll.forEach((img, i) =>
      g2.drawImage(img, 48 + (i % across) * 330, 160 + Math.floor(i / across) * 330, 314, 314),
    )
    saveCanvas(g2.canvas, 'below-the-blue-roll')
  }
  function hear() {
    const { w, h } = app
    for (; seen < get('memos'); seen++) {
      const k = seen % 12,
        what = a['memo.what'][k],
        value = a['memo.value'][k],
        extra2 = a['memo.extra'][k]
      if (what === 1) {
        const n = get('rung')
        learned++
        fresh = 0
        floats.add(w / 2, h * 0.4, '+' + value, '#eafff8', Math.min(46, 25 + value / 9), 1.2)
        sparks.burst(w / 2, h / 2, {
          n: 34,
          speed: 330,
          colors: ['#aef9ff', '#fff', '#ffe5a6'],
          kind: 'glow',
          size: 4,
          life: 0.8,
        })
        tones.chain(Math.min(8, get('chain')))
        if (n % 6 === 0) {
          title = zones[zoneAt(n)]
          banner = 2.6
          tones.play('level')
        }
        if (n === 18) passport.report('deep', 'feat', { id: 'abyss' })
        if (daily && n >= dailyRoll) finish()
      } else if (what === 2) {
        shake.add(0.25)
        floats.add(
          w / 2,
          h * 0.42,
          'Not the picture they asked for',
          '#ffc2a8',
          app.phone ? 16 : 20,
          1.3,
        )
        tones.play('no')
      } else if (what === 3) {
        ghost = 1
        tones.note(58, { type: 'sawtooth', dur: 1.9, gain: 0.26, to: 39, wet: 0.9 })
      } else if (what === 4) {
        red = 1
        shake.add(1)
        floats.add(
          w / 2,
          h * 0.42,
          'The Watcher took ' + value + ' seconds',
          '#ffab98',
          app.phone ? 18 : 26,
          1.8,
        )
        tones.play('hurt')
        tones.noise({ dur: 0.9, gain: 0.3, from: 700, to: 90, q: 0.5 })
      } else if (what === 5) {
        floats.add(w / 2, h * 0.36, 'The Watcher! +' + value, '#ffe08a', app.phone ? 26 : 38, 1.9)
        sparks.burst(w / 2, h / 2, {
          n: 80,
          speed: 480,
          colors: ['#ffcf62', '#fff', '#8dffe0'],
          kind: 'glow',
          size: 5,
          life: 1.2,
        })
        tones.play('win')
        passport.report('deep', 'feat', { id: 'watcher' })
      } else if (what === 6) {
        floats.add(w / 2, h * 0.36, 'Golden bell +' + value, '#ffe08a', app.phone ? 26 : 36, 1.7)
        sparks.burst(w / 2, h / 2, {
          n: 60,
          speed: 380,
          colors: ['#ffd34e', '#fff3c0'],
          kind: 'star',
          size: 6,
          life: 1.2,
        })
        for (let i = 0; i < 4; i++)
          tones.note(pitch(4 + i * 2, 69), { delay: i * 0.07, dur: 0.5, gain: 0.13, wet: 1 })
      } else if (what === 7) finish()
      else if (what === 8 && !extra2) ghost = 0
    }
  }
  function finish() {
    if (done) return
    done = true
    offer.close()
    const n = get('rung')
    run.finish(daily ? get('fame') : n, {
      wait: 1500,
      note: daily
        ? n >= dailyRoll
          ? Math.ceil(get('air')) + ' seconds of air left.'
          : 'The roll ended at picture ' + (n + 1) + ' of ' + dailyRoll + '.'
        : n * 40 + ' metres and ' + get('fame') + ' points.',
    })
  }
  const live = () => !run.open && !offer.open && !done
  function between() {
    offer.show({
      label: get('rung') * 40 + ' metres · ' + zones[zoneAt(get('rung'))],
      title: 'The boat sends gear',
      cards: [...a.kit].map(k => gear[k]),
      pick(i) {
        e.takeGear(i)
        fresh = 0
      },
    })
  }
  function resize() {
    water.resize()
    over.width = Math.round(app.w * app.ratio)
    over.height = Math.round(app.h * app.ratio)
  }
  // Where the camera must turn, for a bell outside the frame.
  function bearing(i) {
    const { w, h } = app
    const x = a['bell.x'][i],
      y = a['bell.y'][i],
      z = a['bell.z'][i]
    const du = Math.atan2(x, -z) - get('yaw'),
      dv = Math.atan2(y, Math.hypot(x, z)) - get('pitch')
    const len = Math.hypot(du, dv) || 1
    return [
      w / 2 + (du / len) * Math.min(w * 0.4, h * 0.36),
      h / 2 - (dv / len) * h * 0.3,
      Math.atan2(-dv, du),
    ]
  }
  function target() {
    const kind = get('orderKind'),
      species = get('orderSpecies')
    if (kind === 4) return -1
    let best = -1,
      near = 1e9
    for (let i = species; i < 9; i += 3) {
      const x = a['bell.x'][i],
        z = a['bell.z'][i]
      if (Math.abs(Math.atan2(x, -z)) > 1.3) continue
      // The big one of each kind comes first.
      const d = Math.hypot(x, a['bell.y'][i], z) - (i < 3 ? 6 : 0)
      if (d < near) [best, near] = [i, d]
    }
    return best >= 0 && e.inFrame(best) ? -1 : best
  }
  function step(dt) {
    if (!live() || get('descent') === 2) return
    if (get('descent') === 3) {
      if ((wait -= dt) <= 0 && !offer.open) between()
      return
    }
    wait = 0.75
    e.aim(
      (keys.has('ArrowRight') - keys.has('ArrowLeft')) * dt * 0.62,
      (keys.has('ArrowUp') - keys.has('ArrowDown')) * dt * 0.48,
    )
    e.descentStep(dt, app.w / app.h, water.focal)
    fresh += dt
    hear()
    const near = get('watcher') === 1 ? 1 : get('alarm') ** 3 * 0.7
    dread.set(near * 0.12, 160 + near * 160)
    const air = get('air')
    beat -= dt
    if (air < 12 && beat <= 0) {
      beat = 0.35 + air * 0.05
      tones.note(54, { dur: 0.22, gain: 0.34, to: 38 })
    }
    breath.set(0.035 + 0.03 * Math.sin(get('time') * 1.7), 600 + 500 * Math.sin(get('time') * 1.7))
  }
  function draw(t, dt) {
    const { w, h, phone, ratio } = app
    shake.step(dt, t)
    sparks.step(dt)
    floats.step(dt)
    red = Math.max(0, red - dt * 1.1)
    banner = Math.max(0, banner - dt)
    shown = chase(shown, get('fame'), 9, dt)
    const goal = waters[zoneAt(get('rung'))]
    tint = tint.map((v, i) => chase(v, goal[i], 1.2, dt))
    water.floor.water.value.set(...tint)
    water.floor.startle.value = chase(water.floor.startle.value, get('watcher') ? 1 : 0, 2.4, dt)
    water.floor.watcher(e.watcherAngle(), get('watcherSide'), get('watcherAge'), get('watcher'))
    water.gold = get('golden')
    water.draw()
    lamp.textContent = get('lamp') ? 'Lamp on' : 'Lamp off'
    lamp.setAttribute('aria-pressed', String(!!get('lamp')))
    shutter.disabled = get('cooldown') > 0 || get('scattering') > 0
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.clearRect(0, 0, w, h)
    g.save()
    g.translate(shake.x, shake.y)
    visor(t)
    order(t)
    gauges(t)
    film(dt)
    sparks.draw(g)
    floats.draw(g)
    g.restore()
    if (red) {
      const pain = g.createRadialGradient(
        w / 2,
        h / 2,
        h * 0.2,
        w / 2,
        h / 2,
        Math.hypot(w, h) * 0.55,
      )
      pain.addColorStop(0, 'rgba(160,20,20,0)')
      pain.addColorStop(1, 'rgba(180,24,20,' + red * 0.75 + ')')
      g.fillStyle = pain
      g.fillRect(0, 0, w, h)
    }
    if (banner > 0) {
      g.save()
      g.globalAlpha = clamp(Math.min(banner, (2.6 - banner) * 4), 0, 1)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.shadowColor = '#00131f'
      g.shadowBlur = 24
      g.fillStyle = '#f0fdff'
      g.font = '700 ' + (phone ? 32 : 58) + 'px Title,sans-serif'
      g.fillText(title, w / 2, h * 0.3)
      g.font = '600 ' + (phone ? 14 : 18) + 'px Plex,monospace'
      g.fillStyle = '#a9dfee'
      g.fillText(get('rung') * 40 + ' m', w / 2, h * 0.3 + (phone ? 30 : 48))
      g.restore()
    }
  }
  function visor(t) {
    const { w, h, phone } = app
    const value = e.reading(),
      need = get('orderNeed'),
      ready = value >= need && get('scattering') <= 0,
      big = phone ? w * 0.36 : h * 0.29
    const x = w / 2,
      y = h / 2
    const near = e.watcherInFrame() && !get('watcherShot') && get('watcher') !== 2
    const shot = ready || near
    g.save()
    g.strokeStyle = near ? '#ffcf62' : ready ? '#9dffd9' : '#d9f6ff8a'
    g.lineWidth = shot ? 3.5 : 2
    if (shot) {
      g.shadowColor = g.strokeStyle
      g.shadowBlur = 16
    }
    const s = big * (shot ? 0.94 + 0.02 * Math.sin(t * 9) : 1),
      arm = s * 0.24
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      g.beginPath()
      g.moveTo(x + sx * s, y + sy * (s - arm))
      g.lineTo(x + sx * s, y + sy * s)
      g.lineTo(x + sx * (s - arm), y + sy * s)
      g.stroke()
    }
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(x - 9, y)
    g.lineTo(x + 9, y)
    g.moveTo(x, y - 9)
    g.lineTo(x, y + 9)
    g.stroke()
    g.restore()
    // The meter reads the order, so the frame says when to press.
    const count = get('orderKind') === 1 || get('orderKind') === 2 || get('orderKind') === 4
    const wide = big * 1.3,
      top = y + big + 17
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (count) {
      for (let i = 0; i < need; i++) {
        g.beginPath()
        g.arc(x + (i - (need - 1) / 2) * 25, top, 8, 0, tau)
        g.fillStyle = i < value ? '#9dffd9' : '#02182699'
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = '#c9f6ffb0'
        g.stroke()
      }
    } else {
      g.fillStyle = '#021826b0'
      g.beginPath()
      g.roundRect(x - wide / 2, top - 6, wide, 12, 6)
      g.fill()
      g.fillStyle = ready ? '#9dffd9' : '#77cfe6'
      g.beginPath()
      g.roundRect(x - wide / 2, top - 6, Math.max(12, (wide * Math.min(100, value)) / 100), 12, 6)
      g.fill()
      g.fillStyle = '#fff'
      g.fillRect(x - wide / 2 + (wide * need) / 100 - 1.5, top - 11, 3, 22)
    }
    const words = near
      ? 'Shoot the Watcher!'
      : ready
        ? 'Now!'
        : dark() && get('lamp')
          ? 'Phantoms show only in the dark. Lamp off.'
          : !dark() && !get('lamp') && get('watcher') === 0
            ? get('alarm') > 0.35
              ? 'Wait in the dark, then lamp on.'
              : 'Lamp on for this one.'
            : get('orderKind') === 2 && get('dark') > 0.81 && get('wave') < 0
              ? 'Aim at a Phantom and press Pulse.'
              : get('orderKind') === 3 && get('zoom') < 2 && fresh > 2
                ? 'Closer. Use the lens.'
                : ''
    if (words) {
      g.save()
      g.font = '700 ' + (phone ? 14 : 17) + 'px Manrope,sans-serif'
      g.shadowColor = '#00131f'
      g.shadowBlur = 8
      g.fillStyle = near ? '#ffe08a' : ready ? '#c9ffe9' : '#e3f5fb'
      g.fillText(words, x, top + 27)
      g.restore()
    }
    const lost = target()
    if (lost >= 0 && !near && get('watcher') === 0) {
      const [ax, ay, turn] = bearing(lost)
      const ink = inks[get('orderSpecies')]
      g.save()
      g.translate(ax, ay)
      g.fillStyle = '#021522d6'
      g.beginPath()
      g.arc(0, 0, 25, 0, tau)
      g.fill()
      g.rotate(turn)
      g.translate(4 * Math.sin(t * 5), 0)
      g.fillStyle = ink
      g.shadowColor = ink
      g.shadowBlur = 14
      g.beginPath()
      g.moveTo(17, 0)
      g.lineTo(-8, -13)
      g.lineTo(-2, 0)
      g.lineTo(-8, 13)
      g.fill()
      g.restore()
    }
  }
  function bellIcon(x, y, s, ink) {
    g.strokeStyle = ink
    g.fillStyle = ink + '55'
    g.lineWidth = 2
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(x - s, y)
    g.bezierCurveTo(x - s, y - s * 1.35, x + s, y - s * 1.35, x + s, y)
    g.quadraticCurveTo(x + s / 2, y + s * 0.3, x, y)
    g.quadraticCurveTo(x - s / 2, y + s * 0.3, x - s, y)
    g.fill()
    g.stroke()
    g.beginPath()
    for (const k of [-0.55, 0, 0.55]) {
      g.moveTo(x + k * s, y + s * 0.25)
      g.quadraticCurveTo(x + k * s + s * 0.3, y + s * 0.7, x + k * s, y + s * 1.15)
    }
    g.stroke()
  }
  function order(t) {
    const { phone } = app
    const kind = get('orderKind')
    const [what, whom, how] = wish()
    const slide = ease.out(Math.min(1, fresh * 3.4))
    const wide = phone ? 214 : 338,
      high = phone ? 68 : 104,
      x = (phone ? 9 : 26) - (1 - slide) * (wide + 40),
      y = phone ? 9 : 22
    const ink = kind === 4 ? '#e8fbff' : kind === 2 ? inks[2] : inks[get('orderSpecies')]
    g.fillStyle = '#021522d6'
    g.strokeStyle = ink + '99'
    g.lineWidth = 1.5
    g.beginPath()
    g.roundRect(x, y, wide, high, 12)
    g.fill()
    g.stroke()
    const s = phone ? 13 : 20,
      cx = x + (phone ? 30 : 46),
      cy = y + high / 2 - s * 0.1
    if (kind === 0 || kind === 3) bellIcon(cx, cy, s * (kind === 3 ? 1.25 : 1), ink)
    else if (kind === 4)
      for (let i = 0; i < 3; i++)
        bellIcon(cx + (i - 1) * s * 0.95, cy + (i % 2) * s * 0.7 - s * 0.3, s * 0.52, inks[i])
    else for (const k of [-1, 1]) bellIcon(cx + k * s * 0.62, cy + k * s * 0.2, s * 0.62, ink)
    if (kind === 2) {
      g.globalAlpha = 0.5 + 0.4 * Math.sin(t * 5)
      g.beginPath()
      g.arc(cx, cy + 3, s * 1.55, 0, tau)
      g.stroke()
      g.globalAlpha = 1
    }
    const tx = x + (phone ? 60 : 92)
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillStyle = '#9fc9d6'
    g.font = '600 ' + (phone ? 11.5 : 15.5) + 'px Manrope,sans-serif'
    g.fillText(
      (daily ? get('rung') + 1 + ' of ' + dailyRoll : 'Order ' + (get('rung') + 1)) + ' · ' + what,
      tx,
      y + high * 0.24,
    )
    g.fillStyle = '#f4feff'
    g.font = '700 ' + (phone ? 16 : 25) + 'px Title,sans-serif'
    g.fillText(whom, tx, y + high * 0.52)
    g.fillStyle = '#c3e2ea'
    g.font = '500 ' + (phone ? 11.5 : 15) + 'px Manrope,sans-serif'
    g.fillText(how, tx, y + high * 0.8, wide - (tx - x) - 8)
  }
  function gauges(t) {
    const { w, h, phone } = app
    const right = w - (phone ? 10 : 26)
    g.save()
    g.shadowColor = '#00131f'
    g.shadowBlur = 8
    g.textAlign = 'right'
    g.textBaseline = 'middle'
    g.fillStyle = '#f4feff'
    g.font = '700 ' + (phone ? 21 : 36) + 'px Title,sans-serif'
    g.fillText(String(Math.round(shown)), right, phone ? 22 : 42)
    g.fillStyle = '#a9dfee'
    g.font = '500 ' + (phone ? 12 : 15) + 'px Plex,monospace'
    g.fillText(get('rung') * 40 + ' m', right, phone ? 43 : 72)
    if (get('chain') > 1) {
      g.fillStyle = '#ffe5a6'
      g.fillText(get('chain') + ' in a row', right, phone ? 60 : 94)
    }
    g.restore()
    // Air on the left edge as a tank. The eye beside it opens with the alarm.
    const air = get('air'),
      full = get('airFull'),
      tall = phone ? h * 0.27 : h * 0.42,
      wide = phone ? 17 : 24,
      x = phone ? 13 : 32,
      y = h * 0.92 - tall
    const low = air < 12,
      ink = low ? '#ff8f7a' : air < 25 ? '#ffd98a' : '#7df0ff'
    g.fillStyle = '#021522c8'
    g.strokeStyle = low ? '#ff8f7a' : '#a9dfee80'
    g.lineWidth = 2
    g.beginPath()
    g.roundRect(x, y, wide, tall, wide / 2)
    g.fill()
    g.stroke()
    const fill = Math.max(0, (tall - 8) * Math.min(1, air / full))
    g.save()
    g.beginPath()
    g.roundRect(x + 4, y + 4, wide - 8, tall - 8, (wide - 8) / 2)
    g.clip()
    const tank = g.createLinearGradient(x, 0, x + wide, 0)
    tank.addColorStop(0, ink)
    tank.addColorStop(0.45, '#f4feff')
    tank.addColorStop(1, ink)
    g.globalAlpha = low ? 0.7 + 0.3 * Math.sin(t * 11) : 0.9
    g.fillStyle = tank
    g.fillRect(x, y + tall - 4 - fill, wide, fill)
    g.restore()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = ink
    g.font = '700 ' + (phone ? 14 : 19) + 'px Plex,monospace'
    g.fillText(String(Math.ceil(air)), x + wide / 2, y - 14)
    g.fillStyle = '#c3e2ea'
    g.font = '600 12px Manrope,sans-serif'
    g.fillText('Air', x + wide / 2, y + tall + 13)
    const watch = get('watcher') ? 1 : get('alarm'),
      ex = phone ? x + 49 : x + 74,
      ey = y + tall - (phone ? 16 : 22),
      r = phone ? 15 : 22
    g.save()
    g.translate(ex, ey)
    g.fillStyle = '#021522c8'
    g.beginPath()
    g.arc(0, 0, r + 6, 0, tau)
    g.fill()
    const lid = Math.max(0.06, watch)
    g.beginPath()
    g.moveTo(-r, 0)
    g.quadraticCurveTo(0, -r * 1.5 * lid, r, 0)
    g.quadraticCurveTo(0, r * 1.5 * lid, -r, 0)
    g.fillStyle = watch > 0.75 ? '#ffb03a' : '#93702f'
    g.fill()
    g.clip()
    g.fillStyle = '#150a02'
    g.beginPath()
    g.ellipse(0, 0, r * 0.18, r * 0.62, 0, 0, tau)
    g.fill()
    g.restore()
    g.strokeStyle = watch > 0.75 ? '#ffb03a' : '#c99a4a90'
    g.lineWidth = 3
    g.beginPath()
    g.arc(ex, ey, r + 6, -tau / 4, -tau / 4 + tau * watch)
    g.stroke()
    if (watch > 0.7 && get('lamp')) {
      g.save()
      g.textAlign = 'left'
      g.font = '700 ' + (phone ? 12.5 : 15) + 'px Manrope,sans-serif'
      g.fillStyle = '#ffd59a'
      g.shadowColor = '#00131f'
      g.shadowBlur = 6
      g.fillText(get('watcher') === 1 ? 'Lamp off!' : 'It sees the lamp', ex + r + 13, ey)
      g.restore()
    }
  }
  function film(dt) {
    const { w, h, phone } = app
    const size = phone ? 46 : 78
    prints.forEach(p => (p.age += dt))
    const good = prints.filter(p => p.good || p.age < 1.1).slice(-(phone ? 3 : 4))
    good.forEach((p, i) => {
      const go = ease.out(clamp((p.age - 0.28) * 2.2, 0, 1))
      const home = [
        w - (phone ? 34 : 68),
        h * (phone ? 0.24 : 0.27) + (good.length - 1 - i) * (size + 12) + size / 2,
      ]
      const x = w / 2 + (home[0] - w / 2) * go,
        y = h / 2 + (home[1] - h / 2) * go,
        s = size + (Math.min(w, h) * 0.56 - size) * (1 - go)
      g.save()
      g.translate(x, y)
      g.rotate(p.tilt * (0.4 + go * 0.6))
      if (!p.good) g.globalAlpha = Math.max(0, 1 - p.age)
      g.shadowColor = '#000b'
      g.shadowBlur = 12
      g.fillStyle = p.good ? '#f3f8f6' : '#c3b3ad'
      const rim = s * 0.05
      g.fillRect(-s / 2 - rim, -s / 2 - rim, s + rim * 2, s + rim * 3.4)
      g.shadowBlur = 0
      g.drawImage(p.canvas, -s / 2, -s / 2, s, s)
      g.restore()
    })
  }
  start()
  return {
    run,
    offer,
    draw,
    resize,
    reset() {
      done = false
      start()
    },
    update: step,
    press(p) {
      if (get('descent') === 2 || done) return run.reopen()
      fingers.set(p.id, p)
      if (fingers.size === 2) {
        const [m, n] = [...fingers.values()]
        pinch = { gap: Math.hypot(m.x - n.x, m.y - n.y), zoom: get('zoom') }
        drag = null
      } else drag = { ...p, startX: p.x, startY: p.y }
    },
    move(p) {
      if (fingers.has(p.id)) fingers.set(p.id, p)
      if (pinch && fingers.size === 2) {
        const [m, n] = [...fingers.values()]
        setZoom((pinch.zoom * Math.hypot(m.x - n.x, m.y - n.y)) / Math.max(20, pinch.gap))
        return
      }
      if (!drag || p.id !== drag.id || !live()) return
      const k = 2 / app.h / water.focal
      e.aim((drag.x - p.x) * k, (p.y - drag.y) * k)
      drag = { ...drag, x: p.x, y: p.y }
    },
    release(p) {
      fingers.delete(p.id)
      if (pinch) {
        if (!fingers.size) pinch = null
        return
      }
      if (!drag || drag.id !== p.id) return
      // A tap turns the camera to that place.
      if (Math.hypot(p.x - drag.startX, p.y - drag.startY) < 6 && live()) {
        const k = 2 / app.h / water.focal
        e.aim((p.x - app.w / 2) * k, (app.h / 2 - p.y) * k)
      }
      drag = null
    },
    wheel(p, dy) {
      setZoom(get('zoom') * Math.exp(-dy * 0.0011))
    },
    pause(on) {
      drag = null
      fingers.clear()
      pinch = null
      if (on) {
        breath.set(0)
        dread.set(0)
      }
    },
    key(k) {
      if (get('descent') === 2 || done) return run.reopen()
      if (k === 'Space') snap()
      if (k === 'KeyL') light()
      if (k === 'KeyF') send()
      if (k === 'Equal') setZoom(get('zoom') + 0.2)
      if (k === 'Minus') setZoom(get('zoom') - 0.2)
    },
  }
}
