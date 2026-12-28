import { roster } from './lab.mjs'

const size = 720,
  centre = 360,
  tau = Math.PI * 2
const radius = lane => 205 + lane * 0.86
const theta = angle => (angle / 5760) * tau - Math.PI / 2
const ink = '#111629'
const line = (g, color, width) => {
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke()
}
function disc(g, x, y, r, color) {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.fillStyle = color
  g.fill()
}
function oval(g, x, y, rx, ry, color) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, 0, 0, tau)
  g.fillStyle = color
  g.fill()
}
function ring(g, r, color, width, a = 0, b = tau) {
  g.beginPath()
  g.arc(0, 0, r, a, b)
  line(g, color, width)
}
function shape(g, d, color, stroke, width = 2) {
  const path = new Path2D(d)
  if (color) {
    g.fillStyle = color
    g.fill(path)
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = width
    g.stroke(path)
  }
}
function glow(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, color)
  grad.addColorStop(1, color.slice(0, 7) + '00')
  disc(g, x, y, r, grad)
}
function star(g, x, y, r, color) {
  g.save()
  g.translate(x, y)
  g.scale(r, r)
  shape(g, 'M0 -1.32 Q.2 -.24 .9 0 Q.2 .24 0 1.32 Q-.2 .24 -.9 0 Q-.2 -.24 0 -1.32Z', color)
  g.restore()
}
function lacquer(g) {
  let salt = 81521
  const rand = () => (salt = (Math.imul(salt, 1664525) + 1013904223) >>> 0) / 4294967296
  const background = g.createRadialGradient(0, 10, 75, 0, 10, 355)
  background.addColorStop(0, '#513346')
  background.addColorStop(0.33, '#202940')
  background.addColorStop(0.83, '#131d35')
  background.addColorStop(1, '#0e142800')
  disc(g, 0, 0, 355, background)
  for (let i = 0; i < 305; i++) {
    const a = rand() * tau,
      d = 120 + 214 * rand()
    if (i % 19 === 0) star(g, Math.cos(a) * d, Math.sin(a) * d, 2 + rand() * 2, '#ffe9b680')
    else disc(g, Math.cos(a) * d, Math.sin(a) * d, 0.6 + rand() * 1.35, '#c7e4ff37')
  }
  ring(g, 321, '#e1cd993a', 1)
  ring(g, 157, '#efca8555', 1)
  for (let i = 0; i < 96; i++) {
    g.save()
    g.rotate((tau * i) / 96)
    const length = i % 12 === 0 ? 10 : i % 3 === 0 ? 6 : 3
    g.fillStyle = i % 12 === 0 ? '#ead9b58e' : '#ffe6b442'
    g.fillRect(-0.9, 321, 1.8, length)
    if (i % 12 === 0) {
      star(g, 0, 337, 5, '#edd19e')
      ring(g, 245, '#91bacb43', 1, i % 24 === 0 ? -0.18 : -0.14, 0.14)
    }
    g.restore()
  }
  for (const distance of [radius(0), radius(100)]) {
    ring(g, distance, '#080e20', 46)
    ring(g, distance, '#334961', 42)
    ring(g, distance, '#1b2b48', 36)
    ring(g, distance - 18, '#8bacc388', 1.8)
    ring(g, distance + 18, '#8bacc388', 1.8)
    g.setLineDash([2, 10])
    ring(g, distance, '#aec7dc72', 2)
    g.setLineDash([])
    for (let i = 0; i < 12; i++) {
      g.save()
      g.rotate((i * tau) / 12 - 0.07)
      g.translate(distance, 0)
      shape(g, 'M-6 -5 L0 0 L6 -5', null, '#c1d9e266', 2.4)
      g.restore()
    }
  }
  // The fluted paper shell is drawn in two layers so the numeral remains
  // dark and readable on the illuminated centre.
  glow(g, 0, 0, 195, '#ff934855')
  g.save()
  for (let i = 0; i < 16; i++) {
    g.rotate(tau / 16)
    shape(g, 'M-8 -129 Q0 -149 8 -129', null, '#edc16e80', 2)
    if (i % 2 === 0) star(g, 0, -147, 4, '#ffdb95')
  }
  g.restore()
  shape(g, 'M-28 -99 C-32 -150 32 -150 28 -99', null, '#cDA46d', 5)
  shape(g, 'M-36 93 L-23 119 L23 119 L36 93Z', '#c37c4a', ink, 4)
  g.fillStyle = '#ffae57'
  g.fillRect(-22, 115, 44, 5)
  for (let i = -2; i <= 2; i++) {
    g.beginPath()
    g.moveTo(i * 4, 120)
    g.quadraticCurveTo(i * 3 + 5, 135, i * 5, 151 - i * i * 2)
    line(g, i % 2 ? '#ed5343' : '#ffa94e', 3.3)
  }
  const lamp = g.createRadialGradient(-12, -14, 24, 0, 0, 120)
  lamp.addColorStop(0, '#fff6b8')
  lamp.addColorStop(0.62, '#ffc45d')
  lamp.addColorStop(0.88, '#ed783b')
  lamp.addColorStop(1, '#822b28')
  oval(g, 0, 0, 110, 110, lamp)
  for (const w of [35, 74, 96, 109]) {
    g.beginPath()
    g.ellipse(0, 0, w, 109, 0, 0, tau)
    line(g, '#76342780', 3)
  }
  for (let y = -85; y <= 85; y += 17) {
    const x = Math.sqrt(109 * 109 - y * y)
    g.beginPath()
    g.moveTo(-x, y)
    g.quadraticCurveTo(0, y * 1.25, x, y)
    line(g, '#8a392c60', 2)
  }
  shape(g, 'M-45 -95 L-39 -115 H39 L45 -95 Q0 -87 -45 -95Z', '#aa6933', ink, 3)
  g.fillStyle = '#f7c568'
  g.fillRect(-39, -113, 78, 6)
  disc(g, 0, 0, 82, '#a94e31')
  disc(g, 0, 0, 78, '#ffe596')
  ring(g, 70, '#bd682b99', 2)
  for (const k of [-1, 1]) star(g, k * 64, 0, 5, '#9b532f')
  for (let i = 0; i < 750; i++) {
    const a = rand() * tau,
      d = 106 * Math.sqrt(rand())
    disc(g, Math.cos(a) * d, Math.sin(a) * d, rand() * 1.4, '#85492814')
  }
}

const wings = [
  'M1 3 Q7 -26 18 -34 C31 -46 39 -36 32 -23 Q23 -2 5 5Z',
  'M1 4 Q10 -33 36 -39 L29 -18 Q25 -4 5 5Z',
  'M1 4 C8 -34 39 -48 35 -26 L31 -11 L20 -8 Q11 3 2 6Z',
  'M1 4 C7 -24 13 -24 13 -39 C34 -34 46 -20 29 -12 L16 0Z',
].map(d => new Path2D(d))
const tails = [
  'M2 0 Q29 -10 28 11 Q25 26 9 20 L2 12Z',
  'M2 0 L26 -7 Q23 19 34 31 Q18 18 10 18 L2 12Z',
  'M2 0 Q31 -13 26 16 L17 13 L14 24 L6 18Z',
  'M2 0 Q20 -7 25 7 Q35 27 9 18 L5 23Z',
].map(d => new Path2D(d))

function moth(g, id, tick, ghost = false) {
  const palette = roster[id]
  const wave = Math.cos(tick * 0.225 + id * 2.7)
  const span = 0.84 + 0.14 * wave
  for (const k of [-1, 1]) {
    g.save()
    g.scale(k * span, 1)
    g.fillStyle = palette.dark
    g.fill(tails[id])
    g.strokeStyle = ink
    g.lineWidth = 3.5
    g.stroke(tails[id])
    shape(g, 'M5 8 Q15 5 23 10 L15 15Z', palette.tint)
    g.fillStyle = palette.tint
    g.strokeStyle = ink
    g.lineWidth = 4
    g.fill(wings[id])
    g.stroke(wings[id])
    shape(g, 'M7 -3 Q17 -23 30 -28 Q21 -13 7 -3Z', palette.light)
    shape(g, 'M9 0 Q19 -3 25 -15 Q16 -8 9 0Z', palette.dark)
    if (id === 1) shape(g, 'M15 -17 L24 -28 L22 -15Z', palette.dark)
    else if (id === 2) shape(g, 'M12 -15 L20 -28 L25 -21 L19 -12Z', palette.dark)
    else disc(g, 20, -21, 6, palette.dark)
    disc(g, 20, -21, 2.4, palette.light)
    shape(g, 'M1 -14 Q4 -25 10 -24', null, palette.light, 2.4)
    disc(g, 10, -24, 2.5, palette.light)
    g.restore()
  }
  oval(g, 0, 3, 7, 21, ink)
  oval(g, 0, 2, 4.5, 17, palette.dark)
  disc(g, 0, -12, 6, palette.light)
  g.fillStyle = palette.tint
  g.fillRect(-4, 0, 8, 3)
  g.fillRect(-3, 7, 6, 3)
  if (ghost) ring(g, 36, palette.light, 1.8)
}
const position = (s, i) => {
  const a = theta(s.fields['moth.angle'][i])
  const lane = s.fields['moth.lane'][i]
  const r = radius(lane)
  return { x: r * Math.cos(a), y: r * Math.sin(a), a, r }
}
export function board(canvas) {
  const g = canvas.getContext('2d', { alpha: true })
  const base = document.createElement('canvas')
  let pixels = 0
  function redraw(s, { seat = 0, ghost, fade = 0, lesson = false } = {}) {
    const w = canvas.clientWidth
    if (!w || !s) return
    const width = Math.min(1536, Math.round(w * Math.min(devicePixelRatio || 1, 2)))
    if (width !== pixels) {
      pixels = width
      canvas.width = width
      canvas.height = lesson ? Math.round((width * 320) / 390) : width
      base.width = base.height = Math.max(size, width)
      const bg = base.getContext('2d')
      bg.setTransform(base.width / size, 0, 0, base.height / size, base.width / 2, base.height / 2)
      lacquer(bg)
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, pixels, pixels)
    const scale = lesson ? pixels / 390 : pixels / size
    g.setTransform(
      scale,
      0,
      0,
      scale,
      lesson ? scale * 40 : pixels / 2,
      lesson ? scale * 360 : pixels / 2,
    )
    g.drawImage(base, -centre, -centre, size, size)
    g.lineJoin = 'round'
    g.lineCap = 'round'
    const t = s.tick,
      f = s.fields
    const count = s.values.pilots
    const seconds = Math.max(0, Math.ceil((1200 - t) / 60))
    g.fillStyle = '#532527'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '800 ' + (lesson ? '58' : '76') + 'px system-ui'
    g.fillText(String(lesson ? t : seconds), 0, -10)
    g.font = '700 18px system-ui'
    g.fillText(
      lesson
        ? document.documentElement.lang === 'ru'
          ? 'ШАГ'
          : 'TICK'
        : document.documentElement.lang === 'ru'
          ? 'СЕК'
          : 'SEC',
      0,
      37,
    )
    const spots = Array.from({ length: count }, (_, i) => position(s, i))
    // Two moths can share an exact contact point. Separate their wings
    // tangentially during the overlap while the orbit itself stays fixed.
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) {
        const left = spots[i],
          right = spots[j]
        const distance = Math.hypot(left.x - right.x, left.y - right.y)
        if (distance >= 60) continue
        const x = -Math.sin(left.a),
          y = Math.cos(left.a)
        const direction = (right.x - left.x) * x + (right.y - left.y) * y >= 0 ? 1 : -1
        const gap = (60 - distance) * 0.45 * direction
        left.x -= gap * x
        left.y -= gap * y
        right.x += gap * x
        right.y += gap * y
      }
    if (ghost && fade > 0) {
      const i = ghost.report.seat,
        old = position(ghost.before, i),
        now = position(ghost.after, i)
      g.save()
      g.globalAlpha = fade * 0.6
      g.setLineDash([6, 7])
      g.beginPath()
      g.moveTo(old.x, old.y)
      g.quadraticCurveTo((old.x + now.x) * 0.59, (old.y + now.y) * 0.59, now.x, now.y)
      line(g, roster[i].tint, 5)
      g.translate(old.x, old.y)
      g.rotate(old.a + Math.PI)
      moth(g, i, t, true)
      g.restore()
    }
    for (let i = 0; i < 8; i++) {
      const sleep = f['spark.sleep'][i],
        a = theta(f['spark.angle'][i]),
        r = radius(f['spark.lane'][i])
      g.save()
      g.rotate(a)
      if (!sleep) {
        g.translate(r, 0)
        g.rotate(-a)
        const pulse = Math.sin(t * 0.1 + i)
        glow(g, 0, 0, 34 + pulse * 3, '#ffbb36ad')
        star(g, 0, 0, 15 + pulse, '#ffd164')
        star(g, 0, 0, 9, '#fffce7')
      } else if (sleep >= 97) {
        const age = 116 - sleep
        g.translate(r, 0)
        g.globalAlpha = 1 - age / 20
        for (let k = 0; k < 6; k++) {
          g.rotate(tau / 6)
          star(g, 13 + age * 2, 0, 5.5, '#ffe575')
        }
      } else if (sleep <= 25) {
        g.translate(radius(100 - f['spark.lane'][i]), 0)
        ring(g, 12, '#ffc65ea8', 2, -Math.PI / 2, -Math.PI / 2 + tau * (1 - sleep / 26))
      }
      g.restore()
    }
    const labels = []
    for (let j = 0; j < count; j++) {
      const i = (seat + j + 1) % count,
        p = spots[i],
        color = roster[i]
      const dash = f['moth.dash'][i] > 0,
        flash = f['moth.flash'][i],
        shield = f['moth.shield'][i]
      const boost = dash ? 1 : 0.27
      for (let k = 1; k <= 5; k++)
        ring(
          g,
          p.r,
          color.tint +
            Math.round((115 * boost) / k)
              .toString(16)
              .padStart(2, '0'),
          dash ? 12 : 5,
          p.a - 0.087 * k,
          p.a - 0.087 * (k - 1),
        )
      g.save()
      g.translate(p.x, p.y)
      g.rotate(p.a + Math.PI)
      if (flash > 0) glow(g, 0, 0, 52, color.tint + 'bb')
      if (i === seat) {
        ring(g, 40, '#fff3c1cf', 2.8)
        ring(g, 45, '#ffffe763', 1.4)
      }
      if (shield > 0) {
        g.setLineDash([8, 7])
        ring(g, 47, '#d7f0ffb3', 3)
        g.setLineDash([])
      }
      moth(g, i, t)
      g.restore()
      // Keep participant numbers apart even when two moths cross.
      const outward = p.r > 246
      let x = 0,
        y = 0
      for (let k = 0; k < 12; k++) {
        const a = p.a + (k === 0 ? 0 : ((k + 1) >> 1) * (k % 2 ? 1 : -1) * 0.15)
        const r = outward ? 338 : 161
        x = r * Math.cos(a)
        y = r * Math.sin(a)
        if (labels.every(q => (q.x - x) ** 2 + (q.y - y) ** 2 >= 42 ** 2)) break
      }
      labels.push({ i, x, y, p, color })
    }
    for (const { i, x, y, p, color } of labels) {
      g.beginPath()
      g.moveTo(p.x, p.y)
      g.lineTo(x, y)
      line(g, color.tint + '90', 2)
      disc(g, x, y, 20, ink)
      disc(g, x, y, 16.5, color.tint)
      g.fillStyle = ink
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '800 24px system-ui'
      g.fillText(String(i + 1), x, y + 1)
    }
  }
  return {
    draw: redraw,
    clear() {
      canvas.width = canvas.height = base.width = base.height = pixels = 0
    },
  }
}
