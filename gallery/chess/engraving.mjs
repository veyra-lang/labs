import { candle } from './candle.mjs'
import { circle, ellipse, gradient, line, rect, rng, shape, surface } from '../paint.mjs'

// Hand-drawn profiles share a turned foot. The bevel and the enamel are
// separate passes so both armies stay readable on either tile colour.
export function makePiece(piece) {
  const size = 256
  const g = surface(size, size)
  const white = piece > 0
  g.scale(size / 100, size / 100)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const outline = white ? '#382412' : '#121b1b'
  const etch = white ? '#725236' : '#efc581'
  const glint = white ? '#fffae5' : '#818b84'
  const ivory = white
    ? ['#96754b', '#f2d594', '#fff9de', '#fffff1', '#f5e1bc', '#b2945e']
    : ['#070e12', '#233535', '#46554f', '#233336', '#101c20', '#040e0e']
  const shell = gradient(g, 18, 35, 79, 49, ...ivory)
  const rim = gradient(g, 16, 30, 79, 51, '#8a5827', '#ffdb91', '#fff0b8', '#d99843', '#683817')
  function profile(data, fill = shell, stroke = outline, w = 3.1) {
    const path = new Path2D(data)
    if (fill) {
      g.fillStyle = fill
      g.fill(path)
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = w
      g.stroke(path)
    }
  }
  const engraving = (data, w = 2) => profile(data, null, etch, w)
  const light = (data, w = 1.6) => profile(data, null, glint, w)
  function ball(x, y, r, metal = false) {
    const glow = g.createRadialGradient(x - 0.32 * r, y - 0.5 * r, r * 0.12, x, y, r)
    glow.addColorStop(0, metal ? '#fff5cf' : glint)
    glow.addColorStop(0.52, metal ? '#eebe6d' : ivory[3])
    glow.addColorStop(1, metal ? '#986023' : ivory[0])
    circle(g, x, y, r, glow, outline, 2.9)
  }
  function foot() {
    profile(
      'M26 73 Q50 69 74 73 C80 74 81 80 82 82 L84 85 Q85 89 80 90 Q50 94 20 90 Q15 89 16 85 L18 82 C19 80 20 74 26 73Z',
    )
    profile('M20 81 Q50 84 80 81 L82 85 Q50 89 18 85Z', rim, outline, 1.3)
    light('M24 77 Q33 76 41 77')
    engraving('M22 89 Q50 92 78 89', 1.25)
  }
  function stem() {
    profile('M36 42 Q50 39 64 42 C61 57 66 66 73 70 L73 74 Q50 77 27 74 L27 70 C34 65 39 57 36 42Z')
    light('M42 49 C44 59 39 68 35 70')
    engraving('M58 50 C58 61 61 65 65 69', 1.5)
    profile('M32 40 Q50 42 68 40 L69 46 Q50 50 31 46Z', rim, outline, 2.3)
  }
  switch (Math.abs(piece)) {
    case 1:
      g.translate(7, 7)
      g.scale(0.86, 0.92)
      profile('M38 52 Q50 47 62 52 C60 60 66 66 72 71 L72 76 H28 V71 C34 66 40 60 38 52Z')
      ball(50, 34, 18)
      profile('M35 48 Q50 51 65 48 Q70 50 66 55 Q50 58 34 55 Q30 50 35 48Z', rim, outline, 2.7)
      light('M44 59 Q42 65 36 69', 2)
      break
    case 2:
      profile(
        'M24 71 C26 62 40 56 41 44 L32 49 L24 56 Q17 56 12 49 L14 42 L23 30 L27 21 L35 17 L35 8 Q42 9 47 15 C69 15 83 35 80 72 Q58 80 24 74Z',
      )
      profile(
        'M52 17 C75 24 80 44 77 70 L67 69 C68 50 57 34 47 30Z',
        white ? '#d5af74' : '#142629',
        outline,
        2,
      )
      engraving(
        'M56 23 Q66 33 67 37 M61 37 Q69 42 70 48 M66 52 L73 61 M42 45 Q50 41 52 35 M35 68 Q49 58 49 51',
      )
      light('M20 43 L30 30 L34 24 M55 44 Q57 55 48 65')
      profile('M28 34 L34 29 L39 30 L35 35Z', white ? outline : rim, outline, 1.8)
      circle(g, 21, 47, 1.8, etch)
      engraving('M24 51 L28 49', 1.5)
      profile('M26 70 Q44 67 74 70 L76 74 H24Z', rim, outline, 1.4)
      break
    case 3:
      stem()
      profile('M50 11 C64 20 71 30 63 42 Q50 45 37 42 C29 31 36 21 50 11Z')
      ball(50, 10, 4.2, true)
      profile('M59 19 L48 33', null, outline, 5)
      light('M43 24 Q37 32 41 37')
      engraving('M60 32 Q61 38 56 40', 1.55)
      break
    case 4:
      profile('M32 35 L68 35 Q64 54 72 71 L72 74 H28 V71 Q36 54 32 35Z')
      profile('M25 14 H35 V24 H43 V14 H57 V24 H65 V14 H75 V31 L68 39 H32 L25 31Z')
      profile('M29 36 Q49 38 71 36 V43 Q49 45 29 43Z', rim, outline, 2.3)
      profile('M46 63 L46 53 Q50 45 54 53 V63Z', white ? outline : rim, outline, 1.5)
      light('M38 47 L36 65')
      engraving('M31 70 H69', 1.6)
      break
    case 5:
      stem()
      profile(
        'M32 43 L18 21 L36 30 L34 13 L45 27 L50 10 L55 27 L66 13 L64 30 L82 21 L68 43 Q50 48 32 43Z',
      )
      for (const [x, y] of [
        [18, 20],
        [34, 13],
        [50, 9],
        [66, 13],
        [82, 20],
      ])
        ball(x, y, 4.35, true)
      profile('M31 38 Q50 42 69 38 L68 44 Q50 48 32 44Z', rim, outline, 1.7)
      shape(
        g,
        [
          [50, 27],
          [54, 33],
          [50, 38],
          [46, 33],
        ],
        white ? '#1f584b' : '#f3bf67',
        outline,
        1.55,
      )
      break
    case 6:
      stem()
      profile('M46 24 V17 H39 V10 H46 V4 H54 V10 H61 V17 H54 V24Z', rim, outline, 2.6)
      profile('M34 43 C18 30 25 17 42 22 L50 29 L58 22 C75 17 82 30 66 43 Q50 46 34 43Z')
      profile('M33 39 Q50 43 67 39 L69 45 Q50 49 31 45Z', rim, outline, 1.7)
      light('M32 29 Q33 24 40 27')
      engraving('M50 29 V39 M62 26 Q66 29 64 34', 1.8)
      break
  }
  foot()
  return g.canvas
}

function inlay(g, size, frame) {
  const u = size / 8
  const rand = rng(24541)
  const b = frame + size
  rect(
    g,
    0,
    0,
    size + 2 * frame,
    size + 2 * frame,
    gradient(g, 0, 0, b, b, '#614725', '#fad78d', '#976337', '#b48743', '#4f2914'),
    4,
    '#1c130a',
    2,
  )
  rect(g, 3, 3, size + 2 * frame - 6, size + 2 * frame - 6, '#1f2c26', 3, '#493219', 2)
  rect(g, 6, 6, size + 2 * frame - 12, size + 2 * frame - 12, null, 1, '#ce9e5e', 1)
  rect(g, frame - 3, frame - 3, size + 6, size + 6, '#b5864e', 0, '#1b140c', 2)
  g.save()
  g.translate(frame, frame)
  for (let row = 0; row < 8; row++)
    for (let file = 0; file < 8; file++) {
      const x = file * u,
        y = row * u
      const light = (row + file) % 2 === 0
      const color = light ? ['#ffe9bd', '#e7cda1', '#f4e3bf'] : ['#468474', '#347566', '#285d54']
      const bg = gradient(g, x, y, x + u * (0.65 + rand()), y + u, ...color)
      rect(g, x, y, u, u, bg)
      // Short, irregular strokes evoke grain without competing with the pieces.
      for (let i = 0; i < 185; i++) {
        const left = x + rand() * u,
          top = y + rand() * u
        const len = Math.min(x + u - left, rand() ** 3 * u * 0.45)
        g.fillStyle = rand() < 0.52 ? '#ffe9bf12' : '#1632260d'
        g.fillRect(left, top, len + 0.4, 0.6 + rand())
      }
      rect(g, x + 0.5, y + 0.5, u - 1, u - 1, null, 0, '#381a0f26', 1)
    }
  const fall = g.createRadialGradient(
    size * 0.4,
    size * 0.32,
    size * 0.14,
    size * 0.42,
    size * 0.35,
    size * 0.88,
  )
  fall.addColorStop(0, '#fff9e50a')
  fall.addColorStop(1, '#2a110a38')
  rect(g, 0, 0, size, size, fall)
  g.restore()
  // Four engraved brass ferrules, mirrored around the centre.
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]) {
    g.save()
    g.translate(x * (b + frame), y * (b + frame))
    g.scale(x ? -1 : 1, y ? -1 : 1)
    g.scale(frame / 34, frame / 34)
    line(
      g,
      [
        [12, 64],
        [12, 31],
        [31, 12],
        [64, 12],
      ],
      '#ba975b',
      1.55,
    )
    line(
      g,
      [
        [18, 56],
        [18, 33],
        [33, 18],
        [56, 18],
      ],
      '#9c774b',
      1.1,
    )
    shape(
      g,
      [
        [11, 15],
        [15, 11],
        [19, 15],
        [15, 19],
      ],
      '#ffd18b',
    )
    g.restore()
  }
}

export function engraving(app) {
  const { g } = app
  const icons = new Map()
  for (let i = 1; i <= 6; i++) {
    icons.set(i, makePiece(i))
    icons.set(-i, makePiece(-i))
  }
  const frame = surface(1488, 1488)
  inlay(frame, 1392, 48)
  const cloth = surface(256, 256),
    grain = rng(1241)
  rect(cloth, 0, 0, 256, 256, '#12312d')
  for (let j = 0; j < 39000; j++) {
    cloth.fillStyle = grain() < 0.46 ? '#15302830' : '#f3f5b808'
    cloth.fillRect(grain() * 256, grain() * 256, 1, 1 + grain())
  }
  for (let j = -256; j < 512; j += 64) {
    line(
      cloth,
      [
        [j, 0],
        [j + 256, 256],
      ],
      '#92b9970c',
      1,
    )
    line(
      cloth,
      [
        [j, 0],
        [j - 256, 256],
      ],
      '#92b9970c',
      1,
    )
  }
  const felt = g.createPattern(cloth.canvas, 'repeat')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const flame = candle(app)
  let dirty = true,
    animation = null,
    place = null
  function move(motion) {
    animation = reduced ? null : { ...motion, start: app.time }
    if (place) flame.play(motion, place.at, place.u)
    dirty = true
  }
  function paint(state) {
    if (!dirty && !animation) return
    dirty = false
    const { size, x, y, flip, tiles, selected, focus, attempt, over, last, check, drag, hint } =
      state
    const u = size / 8,
      border = size * (48 / 1392)
    const p = s => [
      x + (flip ? 7.5 - (s % 8) : (s % 8) + 0.5) * u,
      y + (flip ? Math.floor(s / 8) + 0.5 : 7.5 - Math.floor(s / 8)) * u,
    ]
    g.setTransform(app.ratio, 0, 0, app.ratio, 0, 0)
    rect(g, 0, 0, app.px, app.py, felt)
    const light = g.createRadialGradient(
      x + size * 0.22,
      y + size * 0.08,
      0,
      x + size * 0.25,
      y + size * 0.22,
      Math.max(app.px, app.py),
    )
    light.addColorStop(0, '#c7e59924')
    light.addColorStop(0.68, '#0912112e')
    light.addColorStop(1, '#040f0ed4')
    rect(g, 0, 0, app.px, app.py, light)
    g.save()
    g.shadowColor = '#030807c2'
    g.shadowBlur = 28
    g.shadowOffsetY = 10
    g.drawImage(frame.canvas, x - border, y - border, size + 2 * border, size + 2 * border)
    g.restore()
    g.font = '500 ' + Math.max(9, Math.round(border * 0.65)) + 'px Plex, monospace'
    g.fillStyle = '#ffdda5'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (let i = 0; i < 8; i++) {
      const [cx, cy] = p(i * 9)
      g.fillText('abcdefgh'[i], cx, y + size + border * 0.55)
      g.fillText(String(i + 1), x - border * 0.55, cy)
      if (size > 400) {
        g.fillText('abcdefgh'[i], cx, y - border * 0.48)
        g.fillText(String(i + 1), x + size + border * 0.5, cy)
      }
    }
    place = { at: p, u }
    function square(s, fill, stroke = '', weight = 2) {
      if (s == null || s < 0) return
      const [cx, cy] = p(s)
      rect(
        g,
        cx - u * 0.5 + weight * 0.5,
        cy - u * 0.5 + weight * 0.5,
        u - weight,
        u - weight,
        fill,
        0,
        stroke,
        weight,
      )
    }
    for (const s of last) square(s, '#eec54261')
    if (check >= 0) square(check, '#be3d25cf', '#ffcb88', 3)
    if (hint) {
      square(hint.from, '#ffb1446b', '#ffdf8a', 3)
      square(hint.to, '#ffb1446b', '#ffdf8a', 3)
    }
    if (state.mark >= 0) square(state.mark, '#fbc44b66', '#ffe8a3', 4)
    if (state.net) {
      for (let i = 0; i < 64; i++) {
        const owner = state.net[i]
        if (owner > 0) square(i, '#daa53250', '#ffce67', Math.max(2, u / 24))
        if (owner < 0) square(i, '#65d4e051', '#78e1ed', Math.max(2, u / 24))
      }
    }
    square(selected, '#f3b530a9', '#fff1ac', 3)
    square(over, '#fafae431', '#f8eabdcc', 2)
    square(focus, null, '#ed5f24', 3)
    if (attempt) {
      square(attempt.to, '#ea422969', '#b83421', 2)
      square(attempt.obstacle, '#ff6c4899', '#ad2d1f', 3)
      square(attempt.danger, null, '#f95128', 4)
      square(attempt.exposed, null, '#ff6839', 3)
    }
    function piece(token, cx, cy, scale = 1) {
      const w = u * scale
      ellipse(
        g,
        cx + w * 0.018,
        cy + w * 0.394,
        w * (Math.abs(token) === 1 ? 0.276 : 0.338),
        w * 0.085,
        '#120d0c57',
      )
      g.drawImage(icons.get(token), cx - w * 0.5, cy - w * 0.5, w, w)
    }
    const units = state.board || app.a.board
    for (let s = 0; s < 64; s++) {
      if (!units[s] || drag?.from === s || animation?.to === s) continue
      piece(units[s], ...p(s))
    }
    for (const s of tiles) {
      const [cx, cy] = p(s)
      if (units[s]) {
        circle(g, cx, cy, u * 0.435, null, '#fadd7b', u * 0.08)
        circle(g, cx, cy, u * 0.435, null, '#743616', u * 0.036)
      } else {
        circle(g, cx, cy, u * 0.129, '#1a4637c9', '#ffedba', 1.5)
        circle(g, cx, cy, u * 0.06, '#ffdd8f')
      }
    }
    if (animation) {
      const { from, to, start } = animation
      const [ax, ay] = p(from),
        [bx, by] = p(to)
      const t = Math.min(1, (app.time - start) / 0.19)
      const k = 1 - (1 - t) ** 3
      if (units[to])
        piece(units[to], ax + (bx - ax) * k, ay + (by - ay) * k - Math.sin(t * Math.PI) * u * 0.2)
      if (t >= 1) animation = null
    }
    function arrow(from, to, colour) {
      const [ax, ay] = p(from),
        [bx, by] = p(to)
      const d = Math.hypot(ax - bx, ay - by)
      g.save()
      g.translate(ax, ay)
      g.rotate(Math.atan2(by - ay, bx - ax))
      const len = d - u * 0.23
      shape(
        g,
        [
          [0.17 * u, -0.05 * u],
          [len - 0.19 * u, -0.05 * u],
          [len - 0.19 * u, -0.16 * u],
          [len + 0.04 * u, 0],
          [len - 0.19 * u, 0.16 * u],
          [len - 0.19 * u, 0.05 * u],
          [0.17 * u, 0.05 * u],
        ],
        colour,
        '#fff2ca',
        1.3,
      )
      g.restore()
    }
    if (state.net) {
      for (let i = 0; i < 64; i++) {
        const tag = state.net[i]
        if (!tag) continue
        const [cx, cy] = p(i)
        const xx = cx + 0.31 * u,
          yy = cy - 0.32 * u,
          r = u * 0.105
        circle(g, xx, yy, r * 1.24, '#132f2b', tag < 0 ? '#78e1ed' : '#ffe08d', 1)
        if (tag < 0) {
          line(
            g,
            [
              [xx - r * 0.55, yy],
              [xx + r * 0.55, yy],
            ],
            '#78e1ed',
            Math.max(1.7, r * 0.35),
          )
        } else {
          line(
            g,
            [
              [xx - r * 0.56, yy - r * 0.56],
              [xx + r * 0.56, yy + r * 0.56],
            ],
            '#ffe08d',
            Math.max(1.6, r * 0.35),
          )
          line(
            g,
            [
              [xx - r * 0.56, yy + r * 0.56],
              [xx + r * 0.56, yy - r * 0.56],
            ],
            '#ffe08d',
            Math.max(1.6, r * 0.35),
          )
        }
      }
    }
    if (hint) arrow(hint.from, hint.to, '#d78919eb')
    if (attempt?.danger >= 0 && attempt?.exposed >= 0)
      arrow(attempt.danger, attempt.exposed, '#c1311eea')
    if (drag) piece(units[drag.from], drag.x, drag.y, 1.11)
  }
  return {
    paint,
    move,
    icons,
    light: (t, state) => flame.draw(t, state),
    burst: (...o) => flame.air.sparks.burst(...o),
    invalidate() {
      dirty = true
    },
    stop() {
      flame.learn()
      animation = null
      dirty = true
    },
  }
}
