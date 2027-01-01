// Original screen prints using the real game rig and game fonts.
// Run on a local lab server. These images are baked into the wall in bay.py.
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { firstDrive } from '../rover-start.mjs'
import { preview } from '../rover-preview.mjs'
import { KINDS, livery } from '../../web/rover-pack/kinds.mjs'
import { plain } from '../../web/rover-pack/upgrades.mjs'

// Each piece on the wall stars the stock No. 07. Miniature mode separately
// captures every model for the selector, in its own factory colour.
const series = [
  ['quay', 0.07],
  ['alpine', -0.29],
  ['comic', 0.32],
  ['dust', 0.63],
  ['blueprint', 0.9],
  ['wave', -1.385],
  ['neon', -0.12],
  ['arcade', 0.23],
  ['orbit', 0.12],
  ['meadow', -0.98],
]

function render({ print, kit, number, previous, thumbs }) {
  const [piece, yaw] = print
  const { stage, profile } = rally
  profile.settings.quality = 3
  profile.settings.reduced = true
  const view = document.getElementById('view')
  stage.dimensions()
  stage.pit({ ...profile.kit, ...kit }, null, 'garage')
  stage.changeYaw(thumbs ? 0 : yaw - previous, 0)
  stage.idle(1, 0.016)
  const shot = document.createElement('canvas')
  const sw = (shot.width = view.width),
    sh = (shot.height = view.height)
  const s = shot.getContext('2d', { willReadFrequently: true })
  s.drawImage(view, 0, 0)
  const pixels = s.getImageData(0, 0, sw, sh).data
  let x0 = sw,
    x1 = 0,
    y0 = sh,
    y1 = 0
  for (let y = 0; y < sh; y += 2)
    for (let x = 0; x < sw; x += 2)
      if (pixels[(y * sw + x) * 4 + 3] > 213) {
        x0 = Math.min(x, x0)
        y0 = Math.min(y, y0)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
  if (x0 >= x1 || y0 >= y1) throw Error('No rover render')
  const canvas = document.createElement('canvas')
  if (thumbs) {
    const x = Math.max(0, x0 - 8),
      y = Math.max(0, y0 - 8),
      w = x1 - x + 16,
      h = y1 - y + 16
    const scale = Math.min(258 / w, 232 / h)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(shot, x, y, w, h, 0, 0, canvas.width, canvas.height)
    const shotData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < shotData.data.length; i += 4) {
      const alpha = shotData.data[i]
      if (alpha < 201) shotData.data[i] = Math.max(0, (alpha - 112) * 2.25)
    }
    ctx.putImageData(shotData, 0, 0)
    return canvas.toDataURL('image/webp', 0.86).split(',')[1]
  }
  const w = (canvas.width = 800),
    h = (canvas.height = 1060)
  const c = canvas.getContext('2d')
  c.imageSmoothingQuality = 'high'
  const ink = '#101626',
    paper = '#fff0cf',
    red = '#ff4c32',
    acid = '#eafe10'
  let state = 23979
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const rect = (x, y, w, h, fill) => {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  const circle = (x, y, r, fill) => {
    c.fillStyle = fill
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const poly = (points, fill, line = null, size = 1) => {
    c.beginPath()
    for (const [i, [x, y]] of points.entries()) i ? c.lineTo(x, y) : c.moveTo(x, y)
    if (fill) {
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    if (line) {
      c.lineWidth = size
      c.strokeStyle = line
      c.stroke()
    }
  }
  const stroke = (a, b, c1, d, fill, size) =>
    poly(
      [
        [a, b],
        [c1, d],
      ],
      null,
      fill,
      size,
    )
  const label = (
    x,
    y,
    text,
    size,
    colour,
    width = 720,
    face = 'Sprint',
    align = 'center',
    edge = null,
  ) => {
    c.font = (face === 'Sprint' ? 'italic 800 ' : 'bold ') + size + 'px ' + face + ', sans-serif'
    c.textAlign = align
    if (edge) {
      c.strokeStyle = edge
      c.lineWidth = size * 0.095
      c.strokeText(text, x, y, width)
    }
    c.fillStyle = colour
    c.fillText(text, x, y, width)
  }
  const gradient = (a, b, y = 0, z = h) => {
    const g = c.createLinearGradient(0, y, 0, z)
    g.addColorStop(0, a)
    g.addColorStop(1, b)
    return g
  }
  const star = (x, y, r, col) =>
    poly(
      [
        [x, y - r],
        [x + r * 0.22, y - r * 0.18],
        [x + r * 0.76, y],
        [x + r * 0.21, y + r * 0.17],
        [x, y + r],
        [x - r * 0.2, y + r * 0.16],
        [x - r * 0.77, y],
        [x - r * 0.2, y - r * 0.16],
      ],
      col,
    )
  const hill = (base, amp, offset, col, rough = 5) => {
    const points = [[0, h]]
    for (let x = 0; x <= 800; x += 8)
      points.push([
        x,
        base +
          amp * (Math.sin(x * 0.012 + offset) + 0.48 * Math.cos(x * 0.021 + offset)) +
          (random() - 0.5) * rough,
      ])
    poly([...points, [800, h]], col)
  }
  const tree = (x, y, r, col) => {
    rect(x - r * 0.037, y - 0.69 * r, r * 0.074, r * 0.69, col)
    for (let n = 0; n < 4; n++) {
      const w = r * (0.128 + 0.056 * n),
        z = y - r * (1 - n * 0.171)
      poly(
        [
          [x, z],
          [x + w, z + r * 0.437],
          [x - w, z + r * 0.437],
        ],
        col,
      )
    }
  }
  const check = (y, d, a, b) => {
    for (let i = 0; i < w / d; i++)
      for (let k = 0; k < 2; k++) rect(i * d, y + k * d, d, d, (k + i) % 2 ? a : b)
  }
  const car = (x, y, size, angle = 0, style = 'studio', shadow = true) => {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    const sx = x0 - 8,
      sy = y0 - 8,
      dx = x1 - x0 + 16,
      dy = y1 - y0 + 16
    const width = Math.min(750, (size * dx) / dy),
      height = (width * dy) / dx
    const raw = document.createElement('canvas')
    raw.width = style === 'pixel' ? 47 : dx
    raw.height = Math.round((dy * raw.width) / dx)
    const b = raw.getContext('2d')
    b.drawImage(shot, sx, sy, dx, dy, 0, 0, raw.width, raw.height)
    const frame = b.getImageData(0, 0, raw.width, raw.height)
    const v = frame.data
    const color = {
      print: [
        [22, 28, 49],
        [66, 73, 82],
        [147, 146, 123],
        [248, 232, 204],
        [252, 255, 242],
        [255, 206, 35],
      ],
      ink: [
        [21, 49, 64],
        [48, 73, 91],
        [97, 130, 139],
        [233, 208, 165],
        [255, 244, 201],
        [216, 66, 32],
      ],
      comic: [
        [18, 15, 42],
        [53, 42, 86],
        [128, 92, 153],
        [211, 212, 255],
        [255, 255, 255],
        [255, 231, 0],
      ],
      pixel: [
        [32, 23, 57],
        [73, 76, 122],
        [152, 149, 177],
        [222, 213, 183],
        [255, 255, 252],
        [240, 249, 25],
      ],
    }[style]
    for (let i = 0; i < v.length; i += 4) {
      if (v[i + 3] < 155) {
        v[i + 3] = 0
        continue
      }
      if (!color) continue
      const k = v[i] + v[i + 1] + v[i + 2]
      const t =
        v[i + 1] - v[i + 2] > 70 ? 5 : k < 134 ? 0 : k < 252 ? 1 : k < 410 ? 2 : k < 625 ? 3 : 4
      v[i] = color[t][0]
      v[i + 1] = color[t][1]
      v[i + 2] = color[t][2]
    }
    b.putImageData(frame, 0, 0)
    if (shadow) {
      c.fillStyle = '#060a17ab'
      c.beginPath()
      c.ellipse(1, -width * 0.063, width * 0.512, width * 0.091, 0, 0, Math.PI * 2)
      c.fill()
    }
    if (style === 'neon') {
      c.shadowBlur = 30
      c.shadowColor = '#fa41d5'
    }
    if (style === 'pixel') c.imageSmoothingEnabled = false
    if (style === 'comic') {
      c.shadowBlur = 0
      c.shadowColor = paper
      for (let i = 0; i < 12; i++) {
        c.shadowOffsetX = 8 * Math.sin(i * 0.524)
        c.shadowOffsetY = 8 * Math.cos(i * 0.524)
        c.drawImage(raw, -width * 0.5, -height, width, height)
      }
    }
    c.drawImage(raw, -width * 0.5, -height, width, height)
    c.restore()
  }
  c.save()
  rect(0, 0, w, h, paper)
  c.beginPath()
  c.rect(18, 18, w - 36, h - 36)
  c.clip()

  if (piece === 'quay') {
    rect(0, 0, w, h, red)
    circle(530, 415, 278, '#ffc934')
    for (let i = 0; i < 11; i++) {
      const x = i * 79 - 6,
        y = 350 + 125 * Math.sin(5 * i) + 77 * Math.sin(0.26 * i)
      rect(x, y, 75, 520, ink)
      for (let k = 0; k < 27; k++)
        if ((5 * i + k) % 3 !== 2)
          rect(x + 9 + (k % 3) * 17, y + 13 + Math.floor(k / 3) * 26, 11, 17, k % 2 ? red : paper)
    }
    poly(
      [
        [0, 667],
        [800, 577],
        [800, 1060],
        [0, 1060],
      ],
      ink,
    )
    for (let i = 0; i < 3; i++)
      stroke(-8, 754 + i * 24, 802, 646 + i * 24, i === 1 ? red : paper, 14)
    car(398, 788, 606, -0.087, 'print')
    label(400, 172, 'COURIER', 196, ink)
    label(400, 948, 'GARDEN QUAY', 137, paper)
    label(400, 1003, '0 7     /     E V E N I N G     G R A N D    P R I X', 30, red, 680, 'Barlow')
  } else if (piece === 'alpine') {
    rect(0, 0, w, h, '#93d9e4')
    circle(584, 279, 147, '#fc6339')
    poly(
      [
        [-2, 424],
        [109, 293],
        [188, 337],
        [376, 119],
        [585, 368],
        [695, 270],
        [803, 349],
        [800, 706],
        [0, 706],
      ],
      '#264760',
    )
    poly(
      [
        [209, 319],
        [376, 119],
        [482, 246],
        [401, 202],
        [418, 254],
        [351, 205],
        [313, 297],
        [307, 237],
      ],
      '#fff6dd',
    )
    poly(
      [
        [640, 322],
        [695, 270],
        [783, 345],
        [682, 299],
      ],
      paper,
    )
    for (let i = 0; i < 36; i++) tree(i * 24, 674, 160 + random() * 268, '#113348')
    hill(727, 118, 6, paper)
    hill(830, 62, 2, '#a4c7c9')
    stroke(-5, 961, 724, 706, '#ebf6e1', 22)
    stroke(39, 990, 730, 714, '#406079', 5)
    car(426, 778, 568, -0.081, 'print')
    label(398, 947, 'NORTH FACE', 126, '#102f49', 682, 'Impact')
    label(395, 1003, 'C O U R I E R     •     W I N T E R    C U P', 25, '#153455', 666, 'Barlow')
    for (let j = 0; j < 160; j++)
      circle(24 + random() * 752, random() * 768, random() * 4, '#fff9e9c7')
  } else if (piece === 'comic') {
    rect(0, 0, w, h, '#f95f75')
    for (let k = 0; k < 16; k++) {
      let a = (k * Math.PI) / 8
      poly(
        [
          [400, 596],
          [400 + 869 * Math.sin(a), 596 + 869 * Math.cos(a)],
          [400 + 869 * Math.sin(a + 0.215), 596 + 869 * Math.cos(a + 0.215)],
        ],
        '#ffb62d',
      )
    }
    for (let j = 0; j < 73; j++)
      for (let i = 0; i < 58; i++)
        circle(i * 14, j * 14, (Math.sin(i * 0.081) + 1.1) * 2.33, '#a72f516b')
    const burst = Array.from({ length: 30 }, (_, i) => {
      const a = (i * Math.PI) / 15,
        r = i % 2 ? 257 : 371
      return [400 + r * Math.sin(a), 566 + r * Math.cos(a)]
    })
    poly(burst, '#6ad3ff', ink, 11)
    car(416, 813, 622, 0.131, 'comic', false)
    c.save()
    c.translate(412, 218)
    c.rotate(-0.133)
    label(0, 0, 'ZOOM!', 185, ink, 648, 'Sprint', 'center', ink)
    label(0, -14, 'ZOOM!', 185, '#fff14e', 648, 'Sprint', 'center', ink)
    c.restore()
    rect(41, 926, 718, 74, ink)
    label(400, 983, 'EXPRESS DELIVERY!', 64, paper, 687)
  } else if (piece === 'dust') {
    rect(0, 0, w, h, '#f9ce80')
    label(360, 545, '07', 725, '#dc4618', 773)
    for (let k = 0; k < 5; k++)
      hill(
        545 + k * 92,
        64,
        k * 0.87,
        ['#c7743d', '#ffb739', '#ac582c', '#ff8b17', '#642e1c'][k],
        11,
      )
    for (let i = 0; i < 380; i++)
      circle(random() * 790, 746 + random() * 188, 24 * random(), '#ffcb75a6')
    car(416, 785, 562, -0.165, 'studio')
    c.save()
    c.translate(367, 947)
    c.rotate(-0.16)
    label(0, 0, 'DUST RUN', 149, ink, 642)
    c.restore()
    rect(56, 56, 242, 50, paper)
    label(66, 93, 'S A N D B A R', 36, ink, 216, 'Barlow', 'left')
  } else if (piece === 'blueprint') {
    const ice = '#d8faff'
    rect(0, 0, w, h, '#104895')
    for (let j = 0; j < 83; j++) {
      stroke(j * 16, 0, j * 16, h, '#9cdfeb47', j % 5 === 0 ? 2 : 0.8)
      stroke(0, j * 16, w, j * 16, '#9cdfeb47', j % 5 === 0 ? 2 : 0.8)
    }
    const box = (x, y, w, h, stroke = 3, rad = 6) => {
      c.beginPath()
      c.roundRect(x, y, w, h, rad)
      c.strokeStyle = ice
      c.lineWidth = stroke
      c.stroke()
    }
    box(36, 36, 728, 988, 2, 0)
    label(70, 128, 'COURIER', 83, ice, 520, 'Impact', 'left')
    label(727, 123, '07', 84, acid, 147, 'Sprint', 'right')
    stroke(36, 152, 764, 152, ice, 3)
    box(126, 396, 542, 257, 6, 40)
    box(158, 354, 492, 42, 5, 11)
    box(131, 399, 98, 242, 6, 35)
    box(144, 449, 30, 118, 3, 13)
    box(188, 449, 18, 118, 3, 9)
    box(199, 307, 103, 49, 6, 10)
    box(202, 319, 97, 11, 3, 3)
    box(583, 219, 6, 183, 3, 1)
    poly(
      [
        [590, 220],
        [649, 237],
        [649, 284],
        [590, 272],
      ],
      acid,
    )
    box(271, 438, 357, 156, 3, 18)
    label(541, 566, '07', 154, acid)
    for (let n = 0; n < 4; n++) stroke(315 + n * 29, 556, 350 + n * 29, 469, ice, 12)
    for (const x of [208, 396, 585]) {
      for (const r of [74, 65, 43, 15]) {
        circle(x, 668, r, ice)
        circle(x, 668, r - 4, '#154592')
      }
      for (let k = 0; k < 6; k++)
        circle(x + Math.cos(k * 1.047) * 31, 668 + Math.sin(k * 1.047) * 31, 3, ice)
    }
    for (const x of [126, 668]) stroke(x, 691, x, 862, ice, 2)
    stroke(126, 817, 668, 817, ice, 2)
    for (const x of [126, 668]) stroke(x - 12, 832, x + 12, 802, ice, 5)
    rect(319, 790, 168, 52, '#104895')
    label(403, 833, '783 mm', 37, ice, 162, 'monospace')
    stroke(36, 896, 764, 896, ice, 2)
    label(70, 961, 'SIDE ELEVATION', 39, paper, 531, 'monospace', 'left')
    label(694, 959, '1:5', 29, ice, 88, 'monospace')
  } else if (piece === 'wave' || piece === 'meadow') {
    const warm = piece === 'wave'
    rect(0, 0, w, h, gradient(warm ? '#97bebe' : '#bbdcd8', paper, 0, 483))
    circle(warm ? 238 : 518, 260, warm ? 161 : 104, warm ? '#db3f22' : '#ffcd6c')
    for (let i = 0; i < 5; i++)
      hill(398 + i * 59, 64, i * 0.67, ['#aabcd0', '#76989b', '#427983', '#16495a', '#24506b'][i])
    if (warm) {
      for (let n = 0; n < 3; n++) {
        hill(582 + n * 127, 60, n * 0.67, ['#10647d', '#0a395c', '#0c7990'][n])
        for (let i = 0; i < 165; i++) {
          const x = random() * 800,
            y = 620 + n * 127 + random() * 49 + 57 * Math.sin(x * 0.012 + n * 0.67)
          stroke(x, y, x + 35, y - 3, paper, 1.3 + random())
        }
      }
      for (const x of [64, 115, 168, 645, 703, 750]) tree(x, 684, 172 + random() * 251, '#0e3841')
      poly(
        [
          [0, 978],
          [800, 716],
          [800, 1070],
          [0, 1070],
        ],
        '#155359',
      )
      stroke(0, 1007, 810, 741, paper, 11)
      car(389, 859, 538, -0.26, 'ink')
      rect(611, 51, 92, 268, '#b63227')
      label(659, 129, '0', 71, paper)
      label(659, 203, '7', 71, paper)
      label(654, 288, 'RR', 55, paper)
    } else {
      for (let j = 0; j < 55; j++)
        tree(
          random() * 820,
          624 + random() * 48,
          96 + random() * 206,
          ['#214652', '#3f7461', '#17515b'][j % 3],
        )
      hill(651, 59, 2, '#85a05a')
      hill(768, 33, -2, '#456652')
      for (let j = 0; j < 4000; j++) {
        const x = 830 * random(),
          y = 615 + random() * 440
        stroke(
          x,
          y,
          x + random() * 21,
          y - random() * 33,
          ['#d7b153', '#84b077', '#547d66', '#ddb981', '#445b44', '#ff6555'][j % 6],
          2 + random() * 6,
        )
      }
      car(460, 847, 583, 0.052, 'print')
      for (let j = 0; j < 26000; j++) {
        const x = w * random(),
          y = h * random()
        stroke(
          x,
          y,
          x + random() * 8,
          y - random() * 6,
          random() > 0.5 ? '#ffebcb22' : '#19444f28',
          2.1,
        )
      }
    }
  } else if (piece === 'neon') {
    rect(0, 0, w, h, gradient('#0e1237', '#a3309b', 0, 572))
    circle(400, 425, 278, gradient('#ffdb57', '#ff1788', 131, 697))
    for (let k = 0; k < 12; k++) rect(0, 303 + k * 32, w, 3 + k * 1.25, '#5a2375')
    for (let i = 0; i < 41; i++) {
      const z = 410 + random() * 141
      rect(i * 20, z, 26, 206, '#250e4f')
      rect(i * 20, z, 26, 2, '#28f3ff')
    }
    rect(0, 610, 800, 450, '#13072c')
    for (let i = -16; i < 17; i++) stroke(400 + i * 19, 610, 400 + i * 154, 1060, '#f126bd', 2)
    for (let i = 0; i < 11; i++) rect(0, 610 + i ** 2 * 4.7, 800, 2, '#a25bff')
    car(406, 832, 636, -0.086, 'neon')
    label(404, 961, 'AFTER HOURS', 132, '#fa4dff', 697)
    label(398, 953, 'AFTER HOURS', 132, '#adffff', 697)
    label(400, 96, 'C O U R I E R     /     0 7', 40, '#ffa0cb', 662, 'Barlow')
  } else if (piece === 'arcade') {
    rect(0, 0, w, h, '#47bafa')
    for (let k = 0; k < 5; k++) {
      const x = -65 + random() * 824,
        y = 165 + random() * 135
      rect(x, y, 217, 53, '#fffcf2')
      rect(x + 53, y - 40, 107, 46, '#fffcf2')
    }
    for (let i = 0; i < 45; i++) {
      const x = 20 * i,
        y = 395 + Math.round(Math.cos(i * 0.42) * 5) * 16
      rect(x, y, 20, 311, '#0d977b')
      rect(x, y, 20, 20, '#82f383')
    }
    rect(0, 536, 800, 531, '#ffd041')
    poly(
      [
        [286, 536],
        [520, 536],
        [990, 1090],
        [-125, 1090],
      ],
      '#414375',
    )
    check(855, 46, ink, '#fefdd8')
    car(371, 852, 599, -0.031, 'pixel')
    for (const x of [642, 705]) {
      rect(x - 21, 249, 42, 90, '#ea772d')
      rect(x - 12, 239, 24, 105, '#fbbd2e')
      rect(x - 6, 255, 12, 60, paper)
    }
    label(400, 139, '1UP', 111, '#fff369', 500, 'monospace', 'center', ink)
    rect(0, 946, 800, 100, ink)
    label(400, 1013, 'INSERT COIN', 60, '#fff93d', 660, 'monospace')
  } else if (piece === 'orbit') {
    rect(0, 0, w, h, gradient('#111539', '#443eb4'))
    for (let i = 0; i < 250; i++) {
      const x = random() * 800,
        y = random() * 1000
      if (i % 17) circle(x, y, random() * 2.2, '#b7f5ff')
      else star(x, y, 13 + random() * 19, '#d8ffef')
    }
    c.save()
    c.translate(475, 572)
    c.rotate(-0.45)
    circle(0, 0, 274, gradient('#fc6c87', '#fdc26d', -300, 260))
    c.beginPath()
    c.ellipse(0, 0, 492, 48, 0, 0, Math.PI * 2)
    c.lineWidth = 12
    c.strokeStyle = paper
    c.stroke()
    c.restore()
    car(270, 821, 590, 0.366, 'studio', false)
    label(396, 204, 'ORBIT', 184, paper, 706, 'Impact')
    label(400, 983, 'S P E C I A L    D E L I V E R Y', 31, paper, 730, 'Barlow')
  }
  // Fine, deterministic paper texture.
  for (let i = 0; i < 63000; i++)
    rect(random() * w, random() * h, 1.7, 1.7, i % 2 ? '#15173815' : '#fff7df24')
  c.restore()
  return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
}

const get = name =>
  process.argv
    .find(s => s.startsWith('--' + name + '='))
    ?.split('=')
    .slice(1)
    .join('=')
const thumbs = process.argv.includes('--thumbs')
const prints = thumbs ? KINDS.map(k => [k.id, 0]) : series
const output = path.resolve(get('out') || '.tmp/bay/prints')
await mkdir(output, { recursive: true })
const server = await preview({ site: get('from') || process.env.VEYRA_SITE, lab: true })
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1824, height: 1280 } })
  await p.goto(server.url)
  await firstDrive(p)
  await p.waitForFunction(() => window.rally?.screen === 'home')
  await p.evaluate(() => document.fonts.ready)
  for (const [n, print] of prints.entries()) {
    const kind = thumbs ? print[0] : 'courier'
    const kit = { kind, skin: livery(kind), build: plain(), ...(thumbs ? {} : { plate: '07' }) }
    const data = await p.evaluate(render, {
      print,
      kit,
      thumbs,
      previous: prints[n - 1]?.[1] ?? 0,
      number: String(n + 1).padStart(2, '0'),
    })
    await writeFile(
      path.join(output, thumbs ? 'rover-' + kind + '.webp' : print[0] + '.jpg'),
      Buffer.from(data, 'base64'),
    )
  }
  console.log(prints.length + ' prints in ' + output)
} finally {
  await browser.close()
  await server.close()
}
