import { campaign } from '../fable-campaign.mjs'
import { weaveBook, stretchMask, scenery } from './weave.mjs'
import { records, gusts, fork, rescue, ribbon } from './forks.mjs'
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
  return g.canvas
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
  const layers = [0, 1, 2].map(i => mountains(1430, 790, i))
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
        reset()
        return
      }
      if (get('attached') >= 0) e.release()
      else e.grab()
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
    ].join()
    if (key === signature) return
    signature = key
    const action = auto
      ? 'Play'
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
    swing.disabled = !auto && !end && ![0, 2, 3].includes(cue)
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
        if (!weaving && !auto && !rewindSteps) journal.finish(get('ribbons'), get('elapsed'))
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
    const status = weaving ? stretchMask(e, a, get) : text
    if (signal.textContent !== status) signal.textContent = status
  }
  function reset(demo = false) {
    if (weaving) e.loomRun(weaving)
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
    if (get('phase') === -1 || get('phase') === 2) reset()
    activePointer = p?.id ?? null
    pressed = true
    e.grab()
    sync()
  }
  function up(p) {
    if (activePointer != null && p?.id !== activePointer) return
    if (!pressed) return
    activePointer = null
    pressed = false
    if (!auto) e.release()
    sync()
  }
  function update(dt) {
    if (!auto && (rewind || app.keys.has('KeyR'))) {
      if (dt > 0) rewindBy(Math.max(1, Math.round(dt * 240)))
      return
    }
    const cue = e.cue()
    const factor = !auto && slower && (cue === 2 || cue === 3) ? 0.26 : 1
    carry += dt * 120 * factor
    while (carry >= 1) {
      carry--
      if (auto) {
        if (get('phase') === 0) e.grab()
        if (e.cue() === 2 && get('x') - get('anchorX') > 78) e.release()
        if (e.cue() === 3) e.grab()
      } else if (pressed && get('attached') < 0 && e.cue() === 3) e.grab()
      if (get('phase') === 1) {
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
    rect(g, 0, 0, w, h, gradient(g, 0, 0, 0, h, '#f3e7c9', '#efe2c3', '#f9f0d7'))
    if (winds) {
      rect(
        g,
        0,
        0,
        w,
        h,
        gradient(g, 0, 0, 0, h, ...scenery[Math.floor(Math.max(0, weaving - 1) / 10)]),
      )
      gusts(g, clock, w, h)
    }
    const sun = phone ? w * 0.68 : w * 0.72
    circle(g, sun, h * 0.286, phone ? 68 : 97, '#c7462b')
    g.save()
    for (let j = 0; j < 3; j++) {
      const len = Math.max(1300, w),
        offset = (x * (0.065 + j * 0.11)) % len
      g.globalAlpha = [0.53, 0.61, 0.8][j]
      const dy = h * 0.1 + j * h * 0.143
      for (let k = -1; k <= 1; k++) g.drawImage(layers[j], -offset + k * len, dy, len, h * 0.87)
    }
    g.restore()
    for (let j = 0; j < 8; j++) {
      const xx = sun - 119 + j * 23 + Math.sin(t * 0.3 + j) * 12,
        yy = h * 0.24 + Math.sin(j * 0.88 + t * 0.5) * 14
      line(
        g,
        [
          [xx - 7, yy - 3 - Math.cos(t * 3 + j) * 3],
          [xx, yy],
          [xx + 6, yy - 4 - Math.cos(t * 3 + j) * 2],
        ],
        '#47463b',
        1.4,
      )
    }
    g.save()
    g.translate(w * 0.285 - x * s, horizon)
    g.scale(s, s)
    const random = rng(1302)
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
        pine(g, j < 0 ? -145 : 4010, top, 1.8, side * -0.5, ink, random)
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
      pine(g, ax, top - 53, 0.86, 0.27 * side, ink, random)
      pine(g, left + 41 * side, top - 16, 0.46, -side * 0.41, ink, random)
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
      line(g, pts, vermilion, 6.1 - j * 0.22)
    }
    runner(g, x, y, clamp(get('vy') * 0.00085, -0.37, 0.48), t, state === 1)
    for (let j = 0; j < 41; j++) {
      const dx =
        ((((j * 713 + 3000 - t * 32 - x * 0.33) % (sc + 250)) + (sc + 250)) % (sc + 250)) -
        0.285 * sc
      const dy = ((j * 361 + t * 20) % 660) - 90
      ellipse(g, dx, dy, 5, 1.6, j % 4 === 0 ? '#b3281da3' : '#7a463444', j + t * 1.44)
    }
    g.restore()
    rect(g, 0, 0, w, h, grain)
    rect(g, 0, 0, w, 118, gradient(g, 0, 0, 0, 118, paper, [0.63, paper + 'fa'], paper + '00'))
    const m = phone ? 18 : 48
    const caption = (size, min) => (weaving ? Math.max(size, min / app.scale) : size)
    title(
      g,
      weaving ? 'Red Thread · ' + weaving : 'Red Thread',
      m,
      phone ? 54 : 51,
      caption(phone ? 34 : 54, 16),
      ink,
    )
    mono(
      g,
      Math.floor(clamp(x, 0, e.finish()) / 10) + ' / 360 m',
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
      state === 2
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
    const tip = weaving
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
  }
  const player = {
    draw,
    update,
    reset,
    result: () =>
      auto ? null : get('phase') === 2 ? ['won'] : get('phase') === -1 ? ['lost'] : null,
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
