import {
  circle,
  gradient,
  glow,
  line,
  mono,
  rect,
  rng,
  shape,
  surface,
  tau,
  title,
} from '../paint.mjs'

// Nine medallions surround six smaller gems. Each new chime chamber lights
// one gem, so the exported image records both parts of the journey.
export function fresco(stage, cleared, mastered) {
  const g = surface(1120, 1300),
    rand = rng(3911)
  const lead = '#120e21',
    gold = '#ecce86'
  const panes = [
    '#d96741',
    '#4e86cb',
    '#bb458d',
    '#5fbd99',
    '#f7d598',
    '#db6b93',
    '#68bdd5',
    '#bc82ce',
    '#f7e5a7',
  ]
  const active = Array.from({ length: 9 }, (_, i) => !!(cleared & (1 << i)))
  rect(g, 0, 0, 1120, 1300, gradient(g, 0, 0, 0, 1300, '#1c112e', '#0f1935', '#13132a'))
  for (let y = -80; y < 1300; y += 98) {
    for (let x = -80; x < 1200; x += 98) {
      const p = [x + 49, y + 49]
      const rim = [
        [x, y],
        [x + 98, y],
        [x + 98, y + 98],
        [x, y + 98],
      ]
      for (let i = 0; i < 4; i++)
        shape(
          g,
          [p, rim[i], rim[(i + 1) % 4]],
          ['#28384d', '#172849', '#362046', '#392341'][Math.floor(rand() * 4)],
          lead,
          3,
        )
    }
  }
  rect(g, 26, 26, 1068, 1248, null, 30, gold, 2.4)
  rect(g, 39, 39, 1042, 1222, null, 22, '#ae805e', 1.8)
  glow(g, 560, 550, 573, '#ffc471bb')
  g.save()
  g.translate(560, 550)
  const r = (angle, radius) => [Math.cos(angle) * radius, Math.sin(angle) * radius]
  const diamond = (cx, cy, w, h, c) => {
    shape(
      g,
      [
        [cx, cy - h],
        [cx + w, cy],
        [cx, cy + h],
        [cx - w, cy],
      ],
      c,
      lead,
      4,
    )
    shape(
      g,
      [
        [cx, cy - h + 4],
        [cx + w - 3, cy],
        [cx, cy + h - 4],
      ],
      '#fff9e42d',
    )
  }
  function petal(radius, width, from, to) {
    const fill = gradient(g, 0, -radius * 0.2, 0, -radius, from, to)
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(-width * 0.94, -radius * 0.31, -width, -radius * 0.66, 0, -radius)
    g.bezierCurveTo(width, -radius * 0.66, width * 0.94, -radius * 0.31, 0, 0)
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 7
    g.strokeStyle = lead
    g.stroke()
    line(
      g,
      [
        [0, -10],
        [-width * 0.5, -radius * 0.52],
        [0, -radius * 0.84],
        [width * 0.5, -radius * 0.52],
        [0, -10],
      ],
      lead,
      4.4,
    )
  }
  for (const [radius, colour] of [
    [504, lead],
    [498, gold],
    [490, lead],
    [482, '#214c74'],
    [457, lead],
  ])
    circle(g, 0, 0, radius, colour)
  for (let i = 0; i < 108; i++) {
    g.rotate(tau / 108)
    diamond(0, -470, 7.5, 12, i % 3 ? panes[(i / 12) | 0] : gold)
  }
  for (let i = 0; i < 9; i++) {
    g.save()
    g.rotate((i * tau) / 9)
    const col = active[i] ? panes[i] : '#394569'
    petal(453, 152, '#233c70', col)
    circle(g, 0, -363, 73, lead)
    circle(g, 0, -363, 66, col, gold, 2.5)
    g.save()
    g.translate(0, -363)
    if (i === stage) glow(g, 0, 0, 85, '#fffada8b')
    for (let j = 0; j < 8; j++) {
      g.rotate(tau / 8)
      diamond(0, -40, 14, 24, active[i] ? (i === stage ? '#ffdd9b' : '#ebf2da') : '#6d7391')
    }
    circle(g, 0, 0, 23, mastered & (1 << i) ? '#fff5bc' : '#161936', lead, 3)
    circle(g, 0, 0, 11, active[i] ? col : '#192443', gold, 2)
    g.restore()
    g.rotate(tau / 18)
    diamond(0, -360, 34, 91, active[i] ? panes[(i + 5) % 9] : '#39537b')
    diamond(0, -360, 17, 50, '#d7b667')
    g.restore()
  }
  circle(g, 0, 0, 273, '#131d3c', gold, 3)
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18,
      b = ((i + 1) * tau) / 18
    shape(
      g,
      [r(a, 92), r(a, 270), r((a + b) * 0.5, 194), r(b, 270), r(b, 92)],
      i % 2 ? '#2865ac' : '#963e75',
      lead,
      5,
    )
  }
  for (let i = 0; i < 18; i++) {
    g.save()
    g.rotate((i * tau) / 18)
    petal(229, 53, i % 2 ? '#c73c60' : '#5cb9df', panes[Math.floor(i / 2)])
    diamond(0, -161, 13, 38, '#fff7b2')
    g.restore()
  }
  circle(g, 0, 0, 101, '#d49243', lead, 7)
  for (let i = 0; i < 12; i++) {
    g.rotate(tau / 12)
    diamond(0, -53, 18, 42, i % 2 ? '#f97648' : '#ffef9a')
  }
  circle(g, 0, 0, 32, '#fff8c4', lead, 4)
  glow(g, 0, 0, 183, '#fff4b15d')
  if (stage >= 9 || cleared >> 9) {
    for (let i = 9; i < 15; i++) {
      const col = cleared & (1 << i) ? panes[i - 9] : '#384563'
      g.rotate(tau / 6)
      circle(g, 0, -104, 35, lead)
      circle(g, 0, -104, 29, col, gold, 3)
      if (stage === i) glow(g, 0, -104, 61, '#fff8cfe1')
      diamond(0, -104, 14, 21, mastered & (1 << i) ? '#fff6b8' : col)
    }
  }
  g.restore()
  for (let i = 0; i < 32000; i++)
    rect(
      g,
      rand() * 1120,
      rand() * 1300,
      1 + rand() * 2.2,
      1.3,
      rand() < 0.5 ? '#e7f2ff24' : '#09083122',
    )
  rect(g, 47, 1071, 1026, 173, '#141327f5', 14, gold, 2)
  title(g, 'Prism Abbey', 560, 1128, 54, '#ffe7b0', 'center')
  const count = active.filter(Boolean).length
  const gems = (cleared >> 9).toString(2).split('1').length - 1
  const line2 =
    'MEDALLIONS  ' + count + ' / 9' + (stage >= 9 || gems ? '    GEMS  ' + gems + ' / 6' : '')
  mono(g, line2, 560, 1200, 43, '#c1d9fa', 'center')
  return g.canvas
}
