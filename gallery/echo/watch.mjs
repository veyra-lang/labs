import { circle, ellipse, line, rect, shape, gradient } from '../paint.mjs'

const ink = '#152027',
  navy = '#244251',
  amber = '#ffbe54',
  ivory = '#fff3c9',
  blue = '#509b99'
const soot = '#552c2a'

// Coordinates below are board coordinates. Both the cutting room and the
// live view use the same clipped triangle as the simulation.
export function lantern(g, e, guard, wall, stretch) {
  const { watchX: x, watchY: y, faceX: u, faceY: v, suspicion } = guard
  const end = e.sightReach(),
    w = end * e.sightSpread(),
    threat = suspicion / e.alarmFrames()
  const x1 = x + u * end,
    y1 = y + v * end
  g.save()
  g.scale(1, stretch)
  g.beginPath()
  g.rect(0, 0, wall, 392)
  g.clip()
  const ray = gradient(
    g,
    x,
    y,
    x1,
    y1,
    threat ? '#ef5427ee' : '#ffc23ced',
    threat ? '#ef491282' : '#ffb82071',
  )
  shape(
    g,
    [
      [x, y],
      [x1 - v * w, y1 + u * w],
      [x1 + v * w, y1 - u * w],
    ],
    ray,
    threat ? '#b32c20' : '#975815',
    2.45,
  )
  for (const f of [-0.6, -0.29, 0.29, 0.6])
    line(
      g,
      [
        [x, y],
        [x1 - v * w * f, y1 + u * w * f],
      ],
      '#fff9ce48',
      1.45,
    )
  g.restore()
}

// Paired heel and toe stamps make a replay trail distinguishable from
// the plain movement line. The amber ripple follows the recorded frame.
export function footprint(g, x, y, a, size, shade) {
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.scale(size, size)
  ellipse(g, 0, -3.6, 3.8, 5.5, shade, 0.08)
  ellipse(g, 0, 4.6, 3.5, 2.4, shade)
  g.restore()
}

export function padMark(g, x, y, id, bright, zoom, phone) {
  g.save()
  g.translate(x, y)
  if (phone) g.rotate(Math.PI / 2)
  g.scale(zoom, zoom)
  circle(g, 0, 3, 33, ink)
  circle(g, 0, 0, 32, bright ? amber : '#bb8044', ink, 2.8)
  circle(g, 0, 0, 26, bright ? '#ffe499' : '#edc786', soot, 1.8)
  footprint(g, -7, 4, -0.17, 1.74, ink)
  footprint(g, 8, -4, 0.12, 1.74, ink)
  for (const d of [-1, 1]) circle(g, d * 23, 0, 1.9, soot)
  g.fillStyle = ivory
  circle(g, 23, -23, 13.4, ink)
  g.font = '800 16px Manrope'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = ivory
  g.fillText(id ? 'B' : 'A', 23, -23)
  g.restore()
}

export function watchman(g, e, s, frame, stretch, zoom, reduced = false) {
  const x = s.watchX,
    y = s.watchY * stretch
  const hot = s.suspicion / e.alarmFrames()
  if (s.noteAt >= 0) {
    const age = frame - s.noteAt - 1
    if (age >= 0 && age < 66) {
      g.save()
      g.globalAlpha = 1 - age / 66
      const r = reduced ? 44 : 23 + age * 0.95
      circle(g, s.noiseX, s.noiseY * stretch, r * zoom, null, blue, 4)
      circle(g, s.noiseX, s.noiseY * stretch, (r + 10) * zoom, null, ink, 1.6)
      g.restore()
    }
  }
  if (s.pursuit === 1 || s.pursuit === 3) {
    const gx = s.pursuit === 1 ? s.noiseX : e.patrolPost(),
      gy = s.pursuit === 1 ? s.noiseY : 196
    g.setLineDash([6, 8])
    line(
      g,
      [
        [x, y],
        [gx, gy * stretch],
      ],
      '#774324',
      2.1,
    )
    g.setLineDash([])
  }
  g.save()
  g.translate(x, y)
  g.scale(zoom, zoom)
  circle(g, 0.8, 4, 25, '#1421244d')
  if (hot > 0) {
    circle(g, 0, 0, 30, null, ink, 5.2)
    g.beginPath()
    g.arc(0, 0, 30, -Math.PI / 2, Math.PI * 2 * hot - Math.PI / 2)
    g.strokeStyle = '#ff4b22'
    g.lineWidth = 4
    g.stroke()
  }
  g.rotate(Math.atan2(s.faceY * stretch, s.faceX))
  const stride = (s.pursuit === 1 || s.pursuit === 3) && !reduced ? Math.sin(frame * 0.52) * 5 : 0
  for (const d of [-1, 1]) {
    ellipse(g, -9 + d * stride, d * 10, 12, 5, ink)
    rect(g, -12, d * 19 - 3, 26, 7, navy, 3, ink, 2)
    circle(g, 15, d * 18, 4, amber)
  }
  ellipse(g, 0, 0, 16, 22, navy, 0, ink, 3)
  rect(g, 10, -10, 21, 10, ink, 3)
  rect(g, 29, -13, 7, 16, amber, 2, ink, 1.5)
  ellipse(g, 5, 0, 14, 13, '#c59767', 0, ink, 2)
  ellipse(g, 13, 0, 9, 14, ink)
  circle(g, 1, 0, 15, navy, ink, 2.6)
  line(
    g,
    [
      [10, -10],
      [12, 0],
      [10, 10],
    ],
    amber,
    2.5,
  )
  shape(
    g,
    [
      [6, 0],
      [1, 4],
      [-3, 0],
      [1, -4],
    ],
    ivory,
  )
  g.restore()
}

export function markers(g, a, n, x0, y, w) {
  for (let f = 0; f < n; f++) {
    const strike = a.footsteps[f]
    if (!strike) continue
    const x = x0 + (1 - (f + 1) / 720) * w
    circle(g, x, y + 1.5, 5, strike === 1 ? '#8fdfce' : '#ff9b72', ink, 1.7)
  }
}

export function nightFloor(g, scene, height, open) {
  const tone = scene === 4 ? '#153b59' : scene === 5 ? '#0c4c48' : '#272148'
  g.save()
  g.beginPath()
  g.rect(0, 0, 960, height)
  g.clip()
  rect(g, 0, 0, 960, height, gradient(g, 0, 0, 0, height, tone + 'b7', tone + '73', tone + 'c9'))
  for (let room = 0; room < 2; room++) {
    const origin = room * 480,
      centre = origin + 240
    const light = scene === 5 ? '#c3ffc8' : scene === 4 ? '#99eaff' : '#b9ccff'
    const side = room ? 1 : -1
    const base = room ? height : 0
    const ray = g.createLinearGradient(0, base, 0, base - side * height * 0.9)
    ray.addColorStop(0, light + '95')
    ray.addColorStop(0.71, light + '28')
    ray.addColorStop(1, light + '00')
    for (let i = 0; i < 5; i++) {
      const left = centre - 108 + i * 40
      shape(
        g,
        [
          [left, base],
          [left + 29, base],
          [left + 29 - side * 111, base - side * height * 0.9],
          [left - side * 158, base - side * height * 0.9],
        ],
        ray,
      )
      rect(g, left, base - (room ? 7 : 0), 29, 7, light, 2)
    }
    for (const k of [14, 22])
      rect(
        g,
        origin + k,
        k,
        480 - k * 2,
        height - k * 2,
        null,
        2,
        k === 14 ? '#f0d7a194' : '#fae2ad55',
        1.45,
      )
    for (const d of [0, 1])
      for (const h of [0, 1]) {
        const x = origin + (d ? 438 : 42),
          y = h ? height - 42 : 42
        g.save()
        g.translate(x, y)
        g.rotate(Math.PI * 0.25)
        rect(g, -15, -15, 30, 30, '#123135', 2, '#d7c283', 1.68)
        rect(g, -7, -7, 14, 14, '#dbc380')
        g.restore()
        const pool = g.createRadialGradient(x, y, 2, x, y, 67)
        pool.addColorStop(0, '#ffec9591')
        pool.addColorStop(1, '#ffdd7700')
        rect(g, x - 67, y - 67, 134, 134, pool)
      }
  }
  g.setLineDash([6, 7])
  line(
    g,
    [
      [408, height / 2],
      [480, height / 2],
    ],
    open ? '#d7ffec' : '#652b22',
    2.45,
  )
  g.setLineDash([])
  for (let i = 0; i < 4; i++) {
    const x = 500 + i * 35
    const y = height * 0.5
    line(
      g,
      [
        [x, y - 11],
        [x + 10, y],
        [x, y + 11],
      ],
      open ? '#ffe9a1' : '#192e37a1',
      3.3,
    )
  }
  g.restore()
}
