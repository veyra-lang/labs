import { campaign } from '../fable-campaign.mjs'
import { weaveBook, stretchMask } from './weave.mjs'
import { records, gusts, fork, rescue, ribbon } from './forks.mjs'
import { longRoad, helpFor } from './road.mjs'
import * as world from './ink.mjs'
import { Sparks, Floats, Shake, chase } from '../juice.mjs'
import { tones, pitch } from '../tones.mjs'
import { Timeline } from '../../src/index.mjs'
import {
  rect,
  circle,
  ellipse,
  line,
  shape,
  title,
  txt,
  mono,
  clamp,
  tau,
  rng,
  surface,
  gradient,
} from '../paint.mjs'
const ink = '#1c2726',
  vermilion = '#c43220',
  paper = '#f2e7cb'
function pine(g, x, y, w, k, shade, rand) {
  g.save()
  g.translate(x, y)
  g.scale(w, w)
  g.rotate(k)
  const knots = [
    [0, 0],
    [4, -23],
    [-4, -55],
    [4, -75],
    [1, -100],
  ]
  for (let i = 1; i < knots.length; i++) line(g, [knots[i - 1], knots[i]], shade, 9 - i * 1.65)
  for (let j = 0; j < 7; j++) {
    const side = j % 2 ? 1 : -1,
      r = 44 - j * 4
    const px = side * r * (0.61 + rand() * 0.28),
      py = -34 - j * 10
    line(
      g,
      [
        [1, py + 13],
        [px * 0.65, py + 8],
        [px, py - 2],
      ],
      shade,
      Math.max(1, 4 - j * 0.42),
    )
    for (let i = 0; i < 13; i++) {
      const n = (rand() - 0.5) * r
      ellipse(
        g,
        px + n,
        py - rand() * 8 - 0.13 * n,
        rand() * 8 + 4,
        rand() * 4 + 2,
        shade,
        rand() * 0.32 - 0.2,
      )
    }
  }
  g.restore()
}
function mountains(w, h, idx) {
  const g = surface(w, h),
    rand = rng(282 + idx * 177),
    shade = ['#889389', '#627672', '#354d48'][idx]
  for (let i = 0; i < 13; i++) {
    const x = rand() * w,
      base = h * (0.84 + 0.07 * idx),
      ht = h * (0.2 + 0.49 * rand()) * (1 - idx * 0.1),
      wide = w * (0.12 + 0.13 * rand())
    const pts = []
    for (let j = -54; j <= 54; j++) {
      const t = j / 54
      const m = Math.exp(-4.2 * Math.abs(t) ** 1.39)
      pts.push([x + t * wide, base - ht * m + Math.sin(j * 0.6) * 4 + rand() * 12])
    }
    shape(g, pts, gradient(g, 0, base - ht, 0, base, shade + '98', shade + '10', paper + '00'))
    for (let j = 0; j < 120; j++) {
      const p = pts[Math.floor(rand() * pts.length)]
      line(g, [p, [p[0] + rand() * 15 - 7, p[1] + rand() * 66]], shade + '18', 0.6 + rand() * 2)
    }
    for (let j = 0; j < 9; j++) {
      const [x, y] = pts[40 + Math.floor(rand() * 25)]
      pine(g, x, y, 0.048 + rand() * 0.12, rand() * 0.5 - 0.25, shade + '86', rand)
    }
  }
  return world.seamless(g.canvas, 180)
}
function runner(g, x, y, angle, time, flying) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(1.09, 1.09)
  const s = flying ? Math.sin(time * 7) * 4 : 0
  line(
    g,
    [
      [0, 1],
      [-6, 10 + s],
      [-18, 14 + s],
    ],
    ink,
    5,
  )
  line(
    g,
    [
      [0, 1],
      [9, 9 - s],
      [5, 18],
    ],
    ink,
    5,
  )
  shape(
    g,
    [
      [-5, -14],
      [4, -12],
      [5, -3],
      [12, 7],
      [-13, 4],
      [-7, -1],
    ],
    ink,
  )
  line(
    g,
    [
      [1, -11],
      [8, -13],
      [17, flying ? -23 : -7],
    ],
    ink,
    4,
  )
  line(
    g,
    [
      [-3, -11],
      [-12, -7],
      [-20, -1],
    ],
    ink,
    3.8,
  )
  circle(g, 2, -19, 6, ink)
  shape(
    g,
    [
      [-12, -21],
      [3, -31],
      [17, -19],
    ],
    ink,
  )
  line(
    g,
    [
      [-6, -14],
      [6, -12],
    ],
    vermilion,
    4,
  )
  g.restore()
}
export default function make(app) {
  document.body.classList.add('thread')
  const { e, a, g, get } = app,
    history = new Timeline(app.vm, { steps: 480 })
  const trip = longRoad(app)
  const layers = [0, 1, 2].map(i => mountains(1610, 790, i))
  const trees = [0, 1, 2, 3, 4, 5].map(i => world.treeSprite(pine, 1302 + i * 77, ink))
  const sparks = new Sparks(260, 19),
    floats = new Floats('700 1px Title,Manrope,sans-serif'),
    shake = new Shake(13),
    breeze = tones.bed('breeze', { hz: 420, q: 0.8, rate: 0.7 })
  let cameraZoom = 1,
    heard = null,
    after = 0,
    good = ''
  const tex = surface(730, 610),
    rand = rng(741)
  for (let i = 0; i < 49000; i++) {
    tex.fillStyle = '#77562f18'
    tex.fillRect(rand() * 730, rand() * 610, rand() * 2.9, 0.4 + rand() * 0.85)
  }
  const grain = g.createPattern(tex.canvas, 'repeat')
  let weaving = 0,
    previousMode = 0
  let difficulty = 0,
    auto = false,
    pressed = false,
    carry = 0,
    rewind = false,
    slower = true
  let rewindSteps = 0,
    activePointer = null,
    signature = ''
  const scene = app.select(
    'course',
    [
      [0, () => 'Valley'],
      [1, () => 'High pass'],
      [2, () => 'Wind forks'],
    ],
    v => {
      difficulty = +v
      reset()
    },
  )
  scene.setAttribute('aria-label', 'Course')
  scene.hidden = !!trip

  const journal = records()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let finished = false
  const road = document.createElement('button')
  road.id = 'silkRoad'
  road.type = 'button'
  road.title = 'Switch the next fork · Arrow up or down'
  road.onclick = () => {
    if (!auto && e.path(!get('highRoad'))) sync()
    road.blur()
  }
  app.extra.append(road)

  const swing = app.button(
    'swing',
    '',
    () => {
      if (auto) {
        reset()
        return
      }
      if (get('phase') === -1 || get('phase') === 2) {
        if (!trip) reset()
        return
      }
      if (get('attached') >= 0) letGo()
      else hook()
      sync()
    },
    'action',
  )
  const assist = app.button('watch', '', () => reset(!auto))
  const slow = app.button('slow', 'Slow cues', () => {
    slower = !slower
    sync()
  })
  const rewindButton = app.button('reverse', 'Rewind', (_, ev) => {
    if (!ev.detail) rewindBy(75)
  })
  if (trip) {
    assist.hidden = slow.hidden = rewindButton.hidden = true
    document.body.classList.add('longRoad')
    trip.retry = () => reset()
  }
  const signal = document.createElement('div')
  signal.id = 'silkSignal'
  signal.setAttribute('role', 'status')
  app.extra.append(signal)
  app.hint('Hold the scene or tap Hook.')
  function sync() {
    const cue = e.cue(),
      end = get('phase') === 2 || get('phase') === -1
    const key = [
      cue,
      end,
      auto,
      pressed,
      slower,
      !!history.length,
      get('wrapped'),
      get('wraps'),
      get('launch'),
      get('attached'),
      get('course'),
      get('highRoad'),
      get('reserve'),
      get('ribbons'),
      get('woven'),
      get('fault'),
      weaving,
      get('recoveries'),
      e.forkAhead(),
      get('netFlash') > 0,
      get('ribbonFlash') > 0,
      trip && [get('roadThreads'), get('roadChain'), get('roadLit'), trip.over],
    ].join()
    if (key === signature) return
    signature = key
    const action = auto
      ? 'Play'
      : trip && end
        ? cue < 0
          ? 'Fall'
          : 'Across'
        : end
          ? 'Again'
          : cue === 0 || cue === 3
            ? 'Hook'
            : cue === 2
              ? 'Release'
              : cue === 1
                ? 'Hold'
                : cue === 4
                  ? 'Landing'
                  : 'Glide'
    if (swing.textContent !== action) swing.textContent = action
    swing.disabled = !auto && (trip || !end) && ![0, 2, 3].includes(cue)
    swing.setAttribute('aria-pressed', String(get('attached') >= 0))
    swing.classList.toggle('release', cue === 2)
    assist.textContent = auto ? 'Take control' : 'Watch rhythm'
    assist.classList.toggle('active', auto)
    assist.setAttribute('aria-pressed', String(auto))
    slow.setAttribute('aria-pressed', String(slower))
    slow.classList.toggle('active', slower)
    slow.disabled = auto
    rewindButton.disabled = !history.length || auto
    app.c.style.cursor = auto || end ? 'pointer' : pressed ? 'grabbing' : 'grab'
    const forks = get('course') === 2
    road.hidden = !forks || end || auto
    if (forks) {
      road.disabled = e.forkAhead() < 0
      road.setAttribute('aria-pressed', String(!!get('highRoad')))
      road.textContent = road.disabled ? 'Path set' : get('highRoad') ? '↑ High path' : '↓ Low path'
      if (cue === 5 && !finished) {
        if (!trip && !weaving && !auto && !rewindSteps)
          journal.finish(get('ribbons'), get('elapsed'))
        finished = true
      }
    }
    const text = forks
      ? get('netFlash') > 0
        ? 'Silk catch'
        : get('ribbonFlash') > 0
          ? 'Ribbon won'
          : get('ribbons') + ' / 3 ribbons' + (get('reserve') ? ' · Net' : '')
      : cue === 5
        ? get('course') === 1
          ? 'Over the pass'
          : 'Across the valley'
        : cue < 0
          ? 'Fall'
          : get('launch')
            ? 'Spring jump'
            : get('wrapped')
              ? 'Pivot shifted'
              : 'Pivots ' + get('wraps') + ' / 4'
    if (trip) {
      signal.innerHTML =
        '<span class="spools" role="img" aria-label="' +
        get('roadThreads') +
        ' threads left">' +
        [0, 1, 2]
          .map(i => '<i class="' + (i < get('roadThreads') ? '' : 'cut') + '"></i>')
          .join('') +
        '</span><span>Lamps ' +
        get('roadLit') +
        ' / ' +
        get('roadLamps') +
        '</span><b>×' +
        e.roadRate() +
        '</b>'
      return
    }
    const status = weaving ? stretchMask(e, a, get) : text
    if (signal.textContent !== status) signal.textContent = status
  }
  const root = () => [57, 59, 62, 55, 52, 64, 60][((trip?.valley ?? weaving) || 0) % 7]
  function hook() {
    if (!e.grab()) return
    const i = get('attached')
    if (i < 0) return
    const x = get('anchorX'),
      y = get('anchorY')
    sparks.burst(x, y, {
      n: 9,
      speed: 90,
      life: 0.5,
      size: 3.4,
      colors: [vermilion, '#e0764f', ink],
      gravity: 260,
    })
    // A plucked string: one bright partial and one that dies at once.
    const hz = pitch(get('catches') - 1, root() - 12)
    tones.note(hz, { type: 'triangle', dur: 0.62, gain: 0.26, wet: 0.7 })
    tones.note(hz * 3.01, { dur: 0.13, gain: 0.09, wet: 0.5 })
  }
  function letGo() {
    if (get('attached') < 0) return
    const x = get('x'),
      y = get('y'),
      timed = !!get('timing')
    if (trip) e.roadRelease()
    else e.release()
    if (!timed) {
      tones.note(170, { type: 'triangle', dur: 0.16, gain: 0.12, to: 110 })
      return
    }
    const chain = trip ? get('roadChain') : get('catches')
    tones.noise({ dur: 0.3, gain: 0.13, attack: 0.05, from: 500, to: 2600, q: 0.7 })
    tones.chain(chain + 4, { root: root(), gain: 0.13, dur: 0.4 })
    sparks.burst(x - 6, y, {
      n: 15,
      speed: 210,
      spread: 1.1,
      angle: Math.PI - 0.3,
      life: 0.55,
      size: 3,
      colors: [vermilion, ink, '#a4773e'],
      kind: 'streak',
    })
    if (trip && chain > 2 && chain % 3 === 0)
      floats.add(x + 20, y - 62, 'Lamps ×' + e.roadRate(), '#ffd98a', 30, 1.3)
    if (get('launch') && heard && !heard.launch) shake.add(0.25)
  }
  function reset(demo = false) {
    heard = null
    sparks.clear()
    floats.clear()
    if (trip) trip.open()
    else if (weaving) e.loomRun(weaving)
    else e.reset(difficulty)
    finished = false
    auto = demo === true
    pressed = false
    rewind = false
    activePointer = null
    carry = 0
    rewindSteps = 0
    history.clear()
    sync()
  }
  function rewindBy(n) {
    if (!history.length || auto) return
    const actual = history.rewind(n)
    rewindSteps += actual
    pressSteps += actual
    pressed = false
    carry = 0
    sync()
  }
  let pressSteps = 0
  rewindButton.onpointerdown = ev => {
    rewindButton.setPointerCapture(ev.pointerId)
    rewind = true
    pressSteps = 0
  }
  rewindButton.onpointerup = () => {
    if (pressSteps < 36) rewindBy(75 - pressSteps)
    rewind = false
  }
  rewindButton.onlostpointercapture = rewindButton.onpointercancel = () => {
    rewind = false
  }
  reset()
  function down(p) {
    if (auto) {
      reset()
      return
    }
    if (activePointer != null && p?.id !== activePointer) return
    if (get('phase') === -1 || get('phase') === 2) {
      if (trip) return
      reset()
    }
    if (trip?.moving) return
    activePointer = p?.id ?? null
    pressed = true
    hook()
    sync()
  }
  function up(p) {
    if (activePointer != null && p?.id !== activePointer) return
    if (!pressed) return
    activePointer = null
    pressed = false
    if (!auto) letGo()
    sync()
  }
  // Compare two moments and answer with ink and sound.
  function listen(dt) {
    const now = {
      phase: get('phase'),
      wrapped: get('wrapped'),
      net: get('netFlash') > 0,
      ribbon: get('ribbons'),
      launch: get('launch'),
      attached: get('attached'),
    }
    const x = get('x'),
      y = get('y'),
      speed = Math.hypot(get('vx'), get('vy'))
    breeze.set(now.phase === 1 ? Math.min(0.2, 0.02 + speed / 3400) : 0.012, 260 + speed * 1.5)
    if (heard) {
      if (now.wrapped && !heard.wrapped) {
        tones.note(940, { type: 'triangle', dur: 0.07, gain: 0.2, to: 620 })
        sparks.burst(get('anchorX'), get('anchorY'), {
          n: 8,
          speed: 130,
          life: 0.4,
          colors: ['#b49362', vermilion],
        })
      }
      if (now.ribbon > heard.ribbon) tones.play('coin')
      if (now.net && !heard.net) {
        tones.note(150, { dur: 0.4, gain: 0.34, to: 330, wet: 0.5 })
        shake.add(0.4)
        sparks.burst(x, 455, {
          n: 16,
          speed: 190,
          life: 0.7,
          colors: ['#08645c', '#5aa79a'],
          gravity: 420,
        })
      }
      if (now.phase === 2 && heard.phase === 1) {
        shake.add(0.35)
        tones.note(120, { dur: 0.2, gain: 0.3, to: 60 })
        sparks.burst(x, e.ledge(), {
          n: 26,
          speed: 230,
          spread: 2.7,
          life: 1.1,
          size: 5,
          colors: [vermilion, '#e0a04a', '#fff3d0'],
          kind: 'paper',
          gravity: 300,
        })
      }
      if (now.phase === -1 && heard.phase === 1) {
        shake.add(0.7)
        const wall = get('wallHit')
        sparks.burst(x, Math.min(y, 560), {
          n: 34,
          speed: 300,
          spread: wall ? 2.4 : 1.9,
          angle: wall ? Math.PI : -Math.PI / 2,
          life: 0.9,
          size: 6,
          colors: [ink, '#33413d', vermilion],
          gravity: 700,
        })
      }
    }
    heard = now
    sparks.step(dt)
    floats.step(dt)
    shake.step(dt, app.time)
    cameraZoom = chase(
      cameraZoom,
      now.phase === 1 ? 1.035 - Math.min(0.085, speed / 5200) : 1.05,
      2.2,
      dt,
    )
    if (now.phase === 1 && speed > 300 && !auto)
      sparks.burst(x - 12, y - 4, {
        n: 1,
        speed: 24,
        angle: Math.PI,
        life: 0.5,
        size: 2.4,
        colors: [vermilion, '#7a463488'],
        gravity: 40,
      })
  }
  function arrive(news) {
    const x = get('x'),
      y = get('y')
    if (news & 1) {
      const lit = get('roadLit')
      tones.chain(lit, { root: root() + 12, gain: 0.17 })
      const i = get('lampFlash')
      const [u, v] = i < 0 ? [x, y] : trip.lamp(i)
      sparks.burst(u, v, {
        n: 16,
        speed: 170,
        life: 0.75,
        size: 3.4,
        colors: ['#ffce5c', '#ff8a3a', '#e8502a'],
      })
      floats.add(u, v - 30, '+' + 10 * e.roadRate(), '#ffe09a', 24)
    }
    if (news & 4) {
      const whole = get('roadLit') === get('roadLamps')
      good = get('roadBack')
        ? 'Every lamp. A thread is back.'
        : whole
          ? 'Every lamp lit. +100'
          : 'Valley ' + trip.valley + ' crossed.'
      tones.play(whole ? 'level' : 'win')
      after = 1.15
      trip.end(true)
    }
    if (news & 8) {
      tones.play('hurt')
      good = get('roadThreads') > 0 ? 'The thread holds. Try again.' : 'The last thread.'
      after = 0.85
      trip.end(false)
    }
  }
  function update(dt) {
    listen(dt)
    if (trip) {
      after = Math.max(0, after - dt)
      if (trip.tick(dt, after)) {
        carry = 0
        pressed = false
        activePointer = null
        finished = false
        heard = null
        sparks.clear()
        floats.clear()
        good = ''
        sync()
      }
    }
    if (!auto && (rewind || app.keys.has('KeyR'))) {
      if (dt > 0) rewindBy(Math.max(1, Math.round(dt * 240)))
      return
    }
    const cue = e.cue()
    const lit = cue === 2 || cue === 3
    const factor = !lit || auto ? 1 : trip ? helpFor(trip.valley) : slower ? 0.26 : 1
    carry += dt * 120 * factor
    while (carry >= 1) {
      carry--
      if (auto) {
        if (get('phase') === 0) hook()
        if (e.cue() === 2 && get('x') - get('anchorX') > 78) letGo()
        if (e.cue() === 3) hook()
      } else if (pressed && get('attached') < 0 && e.cue() === 3) hook()
      if (trip) {
        const news = e.roadStep()
        if (news) arrive(news)
      } else if (get('phase') === 1) {
        history.save()
        e.step()
      }
    }
    sync()
  }
  function draw(t) {
    const { w, h, phone } = app
    const winds = get('course') === 2
    const clock = reduced ? 0 : get('elapsed')
    const x = get('x'),
      y = get('y'),
      state = get('phase'),
      b = get('attached')
    const s = phone ? Math.min(h / 760, w / 670) : Math.min(h / 671, w / 1140)
    const sc = w / s,
      horizon = phone ? h * (winds && h < 730 ? 0.264 : 0.34) : h * 0.13
    const look = world.skyFor(get('course'), weaving, trip?.valley ?? 0)
    const far = x + 3600 * Math.max(0, (trip?.valley ?? 1) - 1)
    const time = reduced ? 0 : t
    const sun = phone ? w * 0.68 : w * 0.72
    world.backdrop(g, w, h, look, sun, phone ? 68 : 97, time)
    g.save()
    for (let j = 0; j < 3; j++) {
      const len = Math.max(1300, w),
        offset = (far * (0.065 + j * 0.11)) % len
      g.globalAlpha = (look.deep ?? [0.6, 0.76, 0.95])[j]
      const dy = h * 0.1 + j * h * 0.143
      for (let k = 0; k <= 1; k++) g.drawImage(layers[j], -offset + k * len, dy, len, h * 0.87)
      g.globalAlpha = 1
      if (j === 0) world.cranes(g, w, h, time, ink)
      world.mist(g, w, h, far, time, look.mist, j)
    }
    g.restore()
    if (look.wash) rect(g, 0, 0, w, h, look.wash)
    if (look.snow) world.snowfall(g, w, h, time)
    if (winds) gusts(g, clock, w, h)
    g.save()
    g.translate(w * 0.285, horizon + 330 * s)
    g.scale(cameraZoom, cameraZoom)
    g.translate(-x * s + shake.x, -330 * s + shake.y)
    g.scale(s, s)
    for (let j = -1; j < 12; j++) {
      const left = j === -1 ? -83 : j === 11 ? 3720 : a['branch.x'][j]
      const grip = j === -1 ? 305 + e.foot() : j === 11 ? e.ledge() : a['branch.y'][j]
      const forked = winds && a['branch.fork'][j]
      const top = forked ? Math.min(grip, a['branch.otherY'][j]) : grip
      if (left < x - 0.4 * sc - 200 || left > x + sc + 200) continue
      const side = j % 2 === 0 ? 1 : -1
      if (j < 0 || j === 11) {
        const edge = j < 0 ? 14 : e.edge()
        const base = j < 0 ? -sc : Math.max(4400, x + sc)
        shape(
          g,
          [
            [base, top],
            [edge, top],
            [edge - 12 * side, top + 84],
            [edge - 27 * side, top + 115],
            [edge, 1010],
            [base, 1010],
          ],
          ink,
        )
        trees[0](g, j < 0 ? -145 : 4010, top, 1.8, side * -0.18 + Math.sin(time * 0.9) * 0.01)
        if (j === 11) {
          line(
            g,
            [
              [edge + 35, top],
              [edge + 35, top - 97],
            ],
            ink,
            3.8,
          )
          shape(
            g,
            [
              [edge + 35, top - 97],
              [edge + 92, top - 88],
              [edge + 35, top - 68],
            ],
            vermilion,
          )
        }
        continue
      }
      // A living cantilever reaches in from the top of the scroll.
      const ax = left + side * 90
      line(
        g,
        [
          [ax - 16 * side, -510],
          [ax, top - 125],
          [ax + 6 * side, top - 50],
          [left + 43 * side, top - 13],
          [left, top - 7],
        ],
        ink,
        10,
      )
      const bend = Math.sin(time * 1.1 + j) * 0.022 + (b === j ? 0.03 * side : 0)
      trees[j % 6](g, ax, top - 53, 0.86, 0.27 * side + bend)
      trees[(j + 3) % 6](g, left + 41 * side, top - 16, 0.46, -side * 0.41 + bend * 2)
      line(
        g,
        [
          [left, top - 8],
          [left, top + 28],
        ],
        vermilion,
        2.1,
      )
      const active = get('next') === j || b === j
      if (forked) {
        fork(
          g,
          left,
          grip,
          a['branch.otherY'][j],
          !!a['branch.high'][j],
          active,
          !!a['branch.used'][j],
          clock,
          side,
        )
        if (weaving && !a['branch.used'][j]) {
          const up = e.highGrip(j)
          const yy = (up ? Math.min : Math.max)(grip, a['branch.otherY'][j])
          const color = up ? vermilion : '#065853'
          circle(g, left - 30, yy, 15, paper, color, 2)
          mono(g, up ? '↑' : '↓', left - 30, yy, 20, color, 'center')
        }
      } else {
        circle(g, left, top, active ? 12 : 8, vermilion)
        circle(g, left, top, 4, paper)
        if (active) circle(g, left, top, 18 + 3 * Math.sin(t * 5), null, vermilion, 2)
      }
      if (a['branch.peg'][j]) {
        const py = top + a['branch.drop'][j]
        // A shorter pivot sits on the end of the spring spar. Ink wash
        // places its support in the background, clear of the runner.
        line(
          g,
          [
            [left + side * 90, top - 54],
            [left + side * 108, py - 44],
            [left + side * 66, py - 7],
            [left, py],
          ],
          '#263b3483',
          8,
        )
        line(
          g,
          [
            [left + side * 13, py],
            [left + side * 56, py - 6],
          ],
          ink,
          7,
        )
        line(
          g,
          [
            [left + side * 61, py - 9],
            [left + side * 93, py - 34],
          ],
          ink,
          4,
        )
        const caught = b === j && get('wrapped')
        circle(g, left, py, 12, ink)
        circle(g, left, py, 8, caught || j === 10 ? vermilion : '#b49362')
        circle(g, left, py, 3, paper)
        if (caught) circle(g, left, py, 16 + 18 * get('rebound'), null, vermilion, 2.1)
        if (j === 10)
          shape(
            g,
            [
              [left + 8, py - 6],
              [left + 35, py - 10],
              [left + 28, py + 27],
              [left + 16, py + 17],
              [left + 8, py + 30],
            ],
            vermilion,
          )
      }
      if (b === j) {
        const route = [[left, grip]]
        if (get('wrapped')) route.push([get('anchorX'), get('anchorY')])
        route.push([x, y])
        line(g, route, vermilion, 3.5)
      }
    }
    if (trip)
      for (let i = 0; i < trip.lamps.all; i++) {
        const [u, v, on] = trip.lamp(i)
        if (u < x - 0.4 * sc - 60 || u > x + sc) continue
        if (on) world.ember(g, u, v)
        else world.lantern(g, u, v, time, i, look.night)
      }
    // Before the first catch the page shows what a hold does.
    if (state === 0 && !auto) {
      const to = [a['branch.x'][0], a['branch.y'][0]],
        k = (time * 0.75) % 1
      g.save()
      g.setLineDash([3, 11])
      g.lineCap = 'round'
      line(g, [[x, y], to], vermilion + 'a0', 3)
      g.restore()
      circle(g, x + (to[0] - x) * k, y + (to[1] - y) * k, 5, vermilion)
      circle(g, to[0], to[1], 20 + 26 * k, null, vermilion, 2.4 * (1 - k))
    }
    if (winds) {
      rescue(g, get, x)
      if (!reduced) ribbon(g, x, y, get('ribbonFlash'))
    }
    for (let j = 20; j >= 1; j--) {
      const i = j - 1
      const pts = [j, i].map(k => [
        a['silk.x'][k],
        a['silk.y'][k] + Math.sin(0.36 * k + t * 4) * Math.min(5, k),
      ])
      const rate = trip ? e.roadRate() - 1 : 0
      line(
        g,
        pts,
        rate > 1 ? ['#c43220', '#d9502a', '#e8842f', '#f2b648'][rate - 1] : vermilion,
        6.1 + rate - j * 0.22,
      )
    }
    sparks.draw(g)
    if (state !== -1 || get('wallHit') || y < 590)
      runner(g, x, y, clamp(get('vy') * 0.00085, -0.37, 0.48), t, state === 1)
    for (let j = 0; j < 41; j++) {
      const dx =
        ((((j * 713 + 3000 - t * 32 - x * 0.33) % (sc + 250)) + (sc + 250)) % (sc + 250)) -
        0.285 * sc
      const dy = ((j * 361 + t * 20) % 660) - 90
      ellipse(g, x + dx, dy, 5, 1.6, j % 4 === 0 ? '#b3281da3' : '#7a463444', j + t * 1.44)
    }
    floats.draw(g)
    g.restore()
    if (!phone) world.bamboo(g, w, h, x, time, ink)
    rect(g, 0, 0, w, h, grain)
    rect(g, 0, 0, w, 118, gradient(g, 0, 0, 0, 118, paper, [0.63, paper + 'fa'], paper + '00'))
    const m = phone ? 18 : 48
    const caption = (size, min) => (weaving ? Math.max(size, min / app.scale) : size)
    title(
      g,
      weaving
        ? 'Red Thread · ' + weaving
        : trip
          ? 'Valley ' + trip.valley + (trip.daily ? ' / 4' : '')
          : 'Red Thread',
      m,
      phone ? 54 : 51,
      caption(phone ? 34 : 54, 16),
      ink,
    )
    mono(
      g,
      trip ? get('roadPoints') + ' pt' : Math.floor(clamp(x, 0, e.finish()) / 10) + ' / 360 m',
      w - m,
      49,
      caption(phone ? 13 : 18, 11),
      ink,
      'right',
    )
    rect(g, w - m - (phone ? 125 : 230), 71, phone ? 125 : 230, 2, '#beaf8e')
    rect(
      g,
      w - m - (phone ? 125 : 230),
      71,
      (phone ? 125 : 230) * clamp(x / e.finish()),
      3,
      vermilion,
    )
    const cue = e.cue()
    const label =
      trip && good
        ? state === 2
          ? 'Across!'
          : 'Fallen'
        : state === 2
          ? winds
            ? 'Across the forks'
            : 'Branches ' + get('catches') + ' / 11'
          : state < 0
            ? get('wallHit')
              ? 'Too low'
              : 'Try again'
            : state === 0
              ? 'Catch the pine'
              : cue === 2
                ? 'Release!'
                : b >= 0
                  ? 'Hold…'
                  : cue === 3
                    ? 'Hook now!'
                    : cue === 4
                      ? 'To the ledge'
                      : 'Glide…'
    const tip = trip
      ? good ||
        (state === 0
          ? trip.valley === 1
            ? 'Hold to swing. Let go on the upswing. Follow the lanterns.'
            : 'Hold when you are ready.'
          : e.forkAhead() >= 0
            ? 'Fork ahead: ' + (get('highRoad') ? 'high ↑ ribbon' : 'low ↓ net')
            : 'Follow the lanterns')
      : weaving
        ? get('fault') >= 0
          ? 'A fork was missed. Rewind and switch paths.'
          : e.forkAhead() >= 0
            ? 'Set the next fork ' +
              (e.highGrip(e.forkAhead()) ? 'high ↑' : 'low ↓') +
              ' before you hook it.'
            : 'Release from the last spring spar.'
        : winds && get('netFlash') > 0 && state === 1
          ? 'Net used. Catch the next pine.'
          : winds && state === 0
            ? journal.label()
            : winds && state === 2
              ? get('ribbons') +
                ' / 3 ribbons · ' +
                get('elapsed').toFixed(2) +
                ' s' +
                (auto ? ' · Demo' : rewindSteps ? ' · Rewind used' : '')
              : winds && state === 1 && b >= 0 && a['branch.fork'][b]
                ? a['branch.high'][b]
                  ? 'Release on cue for a ribbon.'
                  : 'A silk net will catch your next fall.'
                : state === 2
                  ? get('elapsed').toFixed(2) + ' s · Tap to restart'
                  : state < 0
                    ? 'Rewind and release on the upswing'
                    : auto
                      ? 'Watch the rhythm. Tap to play.'
                      : state === 0
                        ? 'Hold the scene or use the button'
                        : get('wrapped')
                          ? 'The scarf wraps the peg. The arc is shorter.'
                          : cue === 4
                            ? 'Land on top of the ledge.'
                            : 'Let go on the upswing to gain height'
    rect(g, 0, h - 140, w, 140, gradient(g, 0, h - 140, 0, h, '#f3e8cd00', paper, paper))
    title(
      g,
      label,
      w / 2,
      h - 68,
      caption(phone ? 34 : 43, 16),
      cue === 2 || cue === 3 ? vermilion : ink,
      'center',
    )
    txt(g, tip, w / 2, h - 25, caption(phone ? 14 : 15, 11), '#655446', 'center')
    if (trip) world.wipe(g, w, h, trip.wipe, ink)
  }
  const player = {
    draw,
    update,
    reset,
    result: () =>
      auto || trip ? null : get('phase') === 2 ? ['won'] : get('phase') === -1 ? ['lost'] : null,
    press: down,
    release: up,
    key(k) {
      if (k === 'Space') down()
      if (!auto && (k === 'ArrowUp' || k === 'ArrowDown') && e.path(k === 'ArrowUp')) sync()
    },
    up(k) {
      if (k === 'Space') up()
    },
    pause(b) {
      if (b) {
        pressed = false
        activePointer = null
        rewind = false
      }
      road.inert = b
      app.bar.inert = b
    },
  }

  if (trip) return player
  return campaign(
    app,
    player,
    weaveBook(app, {
      start(n) {
        if (!weaving) previousMode = difficulty
        weaving = n
        reset()
      },
      leave() {
        weaving = 0
        difficulty = previousMode
        scene.value = String(difficulty)
        reset()
      },
      outcome() {
        const value = e.weaveResult()
        return rewindSteps > 0 && value === 3 ? 2 : value
      },
    }),
  )
}
