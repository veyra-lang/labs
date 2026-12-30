import { circle, clamp, glow, line, mix, rect, shape, tau } from '../paint.mjs'
import { valley } from './valley.mjs'
import { train } from './train.mjs'
import { breeze } from './breeze.mjs'

const ink = '#1c3440',
  paper = '#fff6d8',
  fold = '#ffd86d',
  ribbon = '#f06346',
  danger = '#e9472d'
const at = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)]
const range = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

function flatSpan(g, a, b, u, stress, split, rail) {
  const length = range(a, b)
  if (length < 0.1) return
  g.save()
  g.translate(...a)
  g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]))
  const height = Math.max(3, (rail ? 0.125 : 0.102) * u)
  const edge = Math.max(0.85, u * 0.016)
  const y = rail ? -u * 0.044 : -height * 0.5
  const top = stress > 0.92 ? danger : stress > 0.72 ? '#ff9654' : rail ? '#fff0c1' : fold
  const base = stress > 0.92 ? '#9c3328' : rail ? '#a8784f' : '#bd6c30'
  const runs = split
    ? [
        [0, Math.min(length * 0.4, u * 0.43), 1],
        [length - Math.min(length * 0.4, u * 0.43), length, -1],
      ]
    : [[0, length, 0]]
  for (const [x, end, tear] of runs) {
    const w = end - x
    rect(g, x, y + height * 0.31, w, height, '#08162248')
    rect(g, x, y, w, height, base, 0, ink, edge)
    shape(
      g,
      [
        [x, y],
        [end, y],
        [end, y + height * 0.49],
        [x, y + height * 0.57],
      ],
      top,
    )
    line(
      g,
      [
        [x, y],
        [end, y],
      ],
      paper,
      edge * 0.65,
    )
    if (rail) {
      const ties = Math.max(1, Math.floor(w / (u * 0.125)))
      for (let j = 0; j < ties; j++) {
        const s = x + (w * (j + 0.5)) / ties
        line(
          g,
          [
            [s, y + height * 0.54],
            [s + u * 0.012, y + height],
          ],
          ink,
          edge * 0.78,
        )
      }
      rect(g, x, y - height * 0.23, w, height * 0.24, ink)
    } else {
      line(
        g,
        [
          [x, y + height * 0.59],
          [end, y + height * 0.47],
        ],
        '#fbc875',
        edge * 0.5,
      )
    }
    if (tear) {
      const cut = tear > 0 ? end : x
      shape(
        g,
        [
          [cut, y],
          [cut + tear * 0.055 * u, y + height * 0.3],
          [cut, y + height * 0.56],
          [cut + tear * 0.075 * u, y + height],
          [cut, y + height],
        ],
        paper,
      )
      line(
        g,
        [
          [cut, y],
          [cut, y + height],
        ],
        danger,
        edge,
      )
    }
  }
  g.restore()
}

function band(g, a, b, u, stress, broken, slack) {
  const tone = stress > 0.76 ? '#ff9637' : ribbon
  const width = Math.max(3, u * 0.061)
  for (const [from, to] of broken
    ? [
        [a, at(a, b, 0.37)],
        [b, at(a, b, 0.64)],
      ]
    : [[a, b]]) {
    const center = at(from, to, 0.5)
    center[1] += broken ? u * 0.2 : Math.min(u * 0.32, Math.max(0, slack))
    const path = new Path2D()
    path.moveTo(...from)
    path.quadraticCurveTo(...center, ...to)
    g.lineWidth = width + Math.max(1.7, u * 0.023)
    g.strokeStyle = ink
    g.stroke(path)
    g.lineWidth = width
    g.strokeStyle = tone
    g.stroke(path)
    g.setLineDash([u * 0.055, u * 0.045])
    g.lineWidth = Math.max(0.8, width * 0.23)
    g.strokeStyle = '#ffedc5'
    g.stroke(path)
    g.setLineDash([])
  }
}

function burst(g, position, radius, t) {
  const r = radius * (0.75 + 0.25 * Math.sin(t * 4.4))
  glow(g, ...position, r * 2.7, '#ffb047bc')
  circle(g, ...position, r, null, ink, 4)
  circle(g, ...position, r, null, '#fff5b0', 2.2)
  for (let i = 0; i < 8; i++) {
    const c = Math.cos((tau * i) / 8),
      s = Math.sin((tau * i) / 8)
    line(
      g,
      [
        [position[0] + c * (r + 5), position[1] + s * (r + 5)],
        [position[0] + c * (r + 10), position[1] + s * (r + 10)],
      ],
      paper,
      2.4,
    )
  }
}

function inspect(g, layout, point, details) {
  const { w, h, unit: u } = layout
  if (h < 292) return
  const radius = Math.min(w * 0.135, h * 0.115, 74)
  const x = point[0] > w / 2 ? radius + 18 : w - radius - 18
  const y = Math.max(radius + 66, h * 0.29)
  const zoom = radius / (u * 0.47)
  circle(g, x, y + 4, radius + 4, '#10282c55')
  g.save()
  g.beginPath()
  g.arc(x, y, radius, 0, tau)
  g.clip()
  g.translate(x, y)
  g.scale(zoom, zoom)
  g.translate(-point[0], -point[1])
  details()
  g.restore()
  circle(g, x, y, radius, null, ink, 6)
  circle(g, x, y, radius, null, paper, 3)
}

export function theatre(app) {
  const { a, get, g } = app
  let layout,
    world,
    pan = 0
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches

  function resize(close = false) {
    const { px: w, py: h, ratio } = app
    const level = get('valley'),
      twin = !!get('paired'),
      spans = get('spans'),
      nodes = get('nodes'),
      cars = get('cars')
    const unit = close
      ? Math.min(w / (spans + 1.31), Math.max(1, h - 112) / 3.52)
      : twin
        ? Math.min(w / (spans + (cars === 2 ? 5.8 : 3.85)), h / 6.55)
        : Math.min(w / (spans + (cars === 2 ? 3.73 : 3.34)), h / 5.45)
    const left = (w - spans * unit) * 0.5
    const maxPan = twin || close ? 0 : Math.max(0, (cars === 2 ? 2.71 : 1.75) * unit - left)
    const y = h * (twin ? 0.555 : w < h ? 0.535 : 0.51)
    const water = Math.min(h * 0.88, Math.max(y + 1.62 * unit, h * 0.674))
    layout = { w, h, ratio, unit, left, y, water, maxPan, spans, cars, level, nodes }
    world = valley(app, layout)
    pan = maxPan
    return layout
  }
  const pos = (x, y) => [layout.left + pan + x * layout.unit, layout.y - y * layout.unit]
  const peg = i => pos(a['peg.x'][i], a['peg.y'][i])
  const point = i => pos(a['p2Point.x'][i], a['p2Point.y'][i])
  const dot = i => (get('status') === 0 ? peg(i) : point(i))
  const pair = i => [dot(a['beam.a'][i]), dot(a['beam.b'][i])]
  function nearest(x, y) {
    let best = -1,
      limit = Math.min(25, layout.unit * 0.49)
    for (let i = 0; i < get('nodes'); i++) {
      const d = range([x, y], peg(i))
      if (d < limit) {
        best = i
        limit = d
      }
    }
    return best
  }
  function member(x, y) {
    let limit = Math.min(13, Math.max(8, layout.unit * 0.117)),
      best = -1
    for (let i = 0; i < get('beams'); i++) {
      const [[a, b], [c, d]] = pair(i)
      const dx = c - a,
        dy = d - b
      const t = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy))
      const dist = Math.hypot(x - a - dx * t, y - b - dy * t)
      if (dist < limit) {
        limit = dist
        best = i
      }
    }
    return best
  }

  function braces(running) {
    const u = layout.unit
    for (let i = 0; i < get('beams'); i++) {
      const [a0, end] = pair(i)
      const b0 = running ? end : at(a0, end, wind.grow(i, app.time))
      const k = a['beam.joint'][i]
      const stress = running ? a['p2Link.stress'][k] : 0
      const cut = running && !a['p2Link.active'][k]
      if (a['beam.kind'][i] === 2) {
        const slack = running ? Math.max(0, a['p2Link.rest'][k] * u - range(a0, b0)) : 0
        band(g, a0, b0, u, stress, cut, Math.sqrt(slack * u))
      } else flatSpan(g, a0, b0, u, stress, cut, false)
    }
  }
  function rails(running, far = false) {
    const { unit: u, spans } = layout
    const bank = get('paired') ? Math.ceil(layout.w / u) : 7
    flatSpan(g, pos(-bank, 0), pos(0, 0), u, 0, false, true)
    flatSpan(g, pos(spans, 0), pos(spans + bank, 0), u, 0, false, true)
    for (let i = 0; i < spans; i++) {
      const stress = running ? a['p2Link.stress'][i] : 0
      flatSpan(g, dot(i), dot(i + 1), u, stress, running && !a['p2Link.active'][i], true)
    }
    if (running && !far) {
      for (let i = 0; i < get('nodes'); i++) {
        if (!a['peg.connected'][i] && !a['peg.fixed'][i]) continue
        const fixed = !!a['peg.fixed'][i]
        const radius = Math.max(2.4, u * (fixed ? 0.083 : 0.057))
        circle(g, ...point(i), radius, fixed ? paper : '#edb450', ink, Math.max(1, 0.012 * u))
        circle(g, ...point(i), radius * 0.35, ink)
      }
    }
  }
  // The two tracks sit side by side. A fixed oblique projection offsets
  // the far lane. Both sets of wheels follow the same deflecting deck.
  function farLane(running, t) {
    const { w, unit: u, spans, level } = layout
    const dx = -0.1 * u,
      dy = -0.985 * u
    const sent = !!get('sent')
    g.save()
    // Stiff approaches carry the rear track over the waiting platforms.
    for (const side of [-1, 1]) {
      const [edge, y] = pos(side < 0 ? 0 : spans, 0)
      for (let d = 0; d < w * 0.5 + u; d += 2.25 * u) {
        const x = edge + side * d
        const base = x + dx
        rect(g, base - 0.043 * u, y + dy, 0.086 * u, -dy, '#6a4d3e', 0, ink, 0.015 * u)
        for (const slope of [-1, 1])
          line(
            g,
            [
              [base, y + dy * 0.48],
              [base + slope * u * 0.42, y + dy],
            ],
            '#69493a',
            u * 0.057,
          )
        rect(g, base - 0.12 * u, y + dy, 0.24 * u, u * 0.14, '#dcac6e', 0, ink, 0.02 * u)
      }
    }
    for (let k = 0; k <= spans; k++) {
      const [x, y] = dot(k)
      line(
        g,
        [
          [x, y],
          [x + dx, y + dy],
        ],
        '#162e3996',
        Math.max(1.7, u * 0.052),
      )
      line(
        g,
        [
          [x, y],
          [x + dx, y + dy],
        ],
        '#e4b66e',
        Math.max(0.7, u * 0.018),
      )
    }
    g.translate(dx, dy)
    rails(running, true)
    const points = Array.from({ length: 2 * get('returnCars') }, (_, i) => {
      const [x, y] = sent ? point(a.returnAxle[i]) : pos(spans + 0.48 + i * 0.63, 0.2)
      return [w - x, y]
    })
    const rotation = sent ? (spans + 0.48 - a['p2Point.x'][a.returnAxle[0]]) / 0.155 : 0
    g.save()
    g.translate(w, 0)
    g.scale(-1, 1)
    train(g, points, u, rotation, level, t, sent && !get('blueClear'), !!get('failure'), true)
    g.restore()
    const [post, lineY] = pos(spans + 0.18, 0)
    const top = lineY - 0.8 * u
    rect(g, post - 0.034 * u, top, 0.068 * u, 0.8 * u, ink)
    rect(g, post - 0.115 * u, top - 0.12 * u, 0.23 * u, 0.33 * u, ink, 0.07 * u)
    const light = sent ? '#91f7ad' : '#ff623f'
    glow(g, post, top + 0.036 * u, u * 0.26, light + 'bb')
    circle(g, post, top + 0.035 * u, Math.max(2.4, 0.076 * u), light)
    g.restore()
  }
  function indication(from, to, kind, bad, clock) {
    if (!to) return
    const u = layout.unit
    const c = bad ? '#ff6d60' : kind === 1 ? fold : '#ff8e74'
    g.save()
    line(g, [from, to], '#12232b9b', Math.max(5, u * 0.1))
    g.lineDashOffset = still ? 0 : -clock * 22
    g.setLineDash([9, 7])
    line(g, [from, to], c, Math.max(3, u * 0.052))
    g.restore()
  }
  function highlight(state, clock) {
    if (state.hoverBeam >= 0) {
      const [a0, b0] = pair(state.hoverBeam)
      line(g, [a0, b0], '#fff4c977', Math.max(6, layout.unit * 0.13))
    }
    if (state.guide && state.selected === -1) {
      const { from, to, kind, remove } = state.guide
      indication(peg(from), peg(to), kind, remove, clock)
    }
    if (state.selected < 0) return
    let finish = state.pointer
    const start = peg(state.selected)
    if (state.target >= 0 && state.target !== state.selected) finish = peg(state.target)
    if (finish && range(start, finish) > 9)
      indication(start, finish, state.kind, state.invalid, clock)
  }
  function mission(t) {
    const { w, h } = layout
    for (let i = 0; i < 50; i++) {
      const k = Math.min(1, t / 2.5)
      const x = w * ((Math.sin(i * 31.12) + 1) * 0.5) + Math.cos(t * 7 + i) * 13
      const y = h * (1.63 * k * k - ((i * 33.3) % 1) * 0.45)
      g.save()
      g.translate(x, y)
      g.rotate(i + t * 2.6)
      rect(g, -4, -1.7, 8, 3.4, [ribbon, fold, paper, '#24605e'][i % 4])
      g.restore()
    }
  }
  const wind = breeze(app, {
    get layout() {
      return layout
    },
    pair,
    point,
  })
  function draw(clock, state) {
    if (!layout) return
    const { w, h, ratio, unit: u, level, maxPan, spans, cars } = layout
    const running = get('status') !== 0
    const tick = get('p2Tick')
    const progress = running
      ? clamp((a['p2Point.x'][a.axle[0]] + 0.48) / (spans + 0.81 + (cars * 2 - 1) * 0.63))
      : 0
    pan = maxPan * (1 - progress * 2)
    // The valley keeps its own time. The trains follow the recording.
    const t = running ? tick / 120 : still ? 0 : clock
    const breath = still ? 0 : clock
    wind.frame(clock, state)
    g.save()
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.translate(wind.shake.x, wind.shake.y)
    world.paint(g, pan, breath)
    g.lineJoin = 'round'
    g.lineCap = 'round'
    braces(running)
    if (get('paired')) farLane(running, t)
    rails(running)
    const wheels = Array.from({ length: cars * 2 }, (_, i) =>
      running ? point(a.axle[i]) : pos(-0.48 - i * 0.63, 0.2),
    )
    const spin = running ? (a['p2Point.x'][a.axle[0]] + 0.48) / 0.155 : 0
    train(g, wheels, u, spin, level, t, running && !get('redClear'), !!get('failure'))
    if (!running) highlight(state, clock)
    let focus
    if (running) {
      const tear = get('firstBreak'),
        bend = get('firstBend')
      if (tear > 0 && tick >= tear && tick < tear + 50) {
        const k = get('breakJoint')
        focus = at(point(a['p2Link.a'][k]), point(a['p2Link.b'][k]), 0.5)
      } else if (bend > 0 && tick >= bend && tick < bend + 38) {
        focus = point(get('bendNode'))
      }
      if (focus) {
        burst(g, focus, Math.max(13, u * 0.235), still ? 0 : clock)
        if (!state.rolling)
          inspect(g, layout, focus, () => {
            rect(g, 0, 0, w, h, '#264e53')
            g.save()
            g.setLineDash([u * 0.055, u * 0.035])
            line(
              g,
              [
                [0, layout.y],
                [w, layout.y],
              ],
              '#ffeea6',
              u * 0.012,
            )
            g.restore()
            braces(true)
            rails(true)
            if (tick === bend && tick !== tear) {
              const rest = peg(get('bendNode'))
              line(g, [rest, focus], paper, u * 0.012)
              circle(g, ...rest, u * 0.045, null, paper, u * 0.009)
            }
          })
      }
    }
    if (!still && get('status') === 3 && clock - state.wonAt < 2.5) mission(clock - state.wonAt)
    world.finish(g, breath)
    g.restore()
  }
  return {
    resize,
    peg,
    nearest,
    member,
    draw,
    get quiet() {
      return still && wind.quiet
    },
    get layout() {
      return layout
    },
  }
}
