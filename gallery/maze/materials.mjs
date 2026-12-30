import { circle, ellipse, gradient, line, rect, rng, shape, surface } from '../paint.mjs'

// A single, hand-rendered atlas for the entire floor. The tiled wall motif
// is a smaller copy of the four-wing floor plan. No external images.
export const id = {
  wall: 0,
  carpet: 1,
  ceiling: 2,
  light: 3,
  rubber: 4,
  paint: 5,
  brass: 6,
  steel: 7,
  vent: 8,
  exit: 9,
  door: 10,
  panel: 11,
  arrow: 12,
  poster: 13,
  alarm: 14,
  pipe: 15,
  cassette: 16,
  cabinet: 19,
  lit: 20,
  carton: 21,
  clock: 22,
  warning: 23,
  sign: 24,
  letter: 40,
  digit: 56,
  marker: 66,
  beam: 67,
  black: 68,
  cable: 69,
  board: 70,
  switch: 71,
  damaged: 72,
  exitOpen: 73,
  splice: 74,
  master: 75,
  gold: 76,
  static: 77,
  leader: 78,
  ember: 79,
  track: 80,
}
export const stride = 9
export const resolution = 256
export function materials(existing) {
  const size = resolution
  const g = existing ? existing.getContext('2d') : surface(size * stride, size * stride)
  const rand = rng(6132)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  function tile(index, fn) {
    g.save()
    g.translate((index % stride) * size, Math.floor(index / stride) * size)
    g.beginPath()
    g.rect(0, 0, size, size)
    g.clip()
    fn()
    g.restore()
  }
  const field = c => rect(g, 0, 0, 256, 256, c)
  function label(text, x, y, fontSize, color = '#271c14', max = 238, align = 'center') {
    g.textBaseline = 'middle'
    g.textAlign = align
    g.fillStyle = color
    g.font = 'bold ' + fontSize + 'px "Arial Narrow",Arial,sans-serif'
    g.fillText(text, x, y, max)
  }
  function exitSign() {
    field('#183f2c')
    rect(g, 4, 8, 248, 240, null, 2, '#e1ffb7', 5)
    label('LIFT', 128, 130, 113, '#eeffc9', 201)
  }
  function posterTitle() {
    rect(g, 0, 0, size, 42, '#ded6a9')
    label('FLOOR PLAN', 128, 23, 23, '#632f22')
  }
  if (existing) {
    // Update two signs in place. Keep the current floor and all other tiles.
    tile(id.exit, exitSign)
    tile(id.poster, posterTitle)
    return existing
  }
  function noise(amount, ink = '#2e251659', bright = '#fffbd952', area = 1) {
    for (let i = 0; i < amount; i++) {
      g.fillStyle = rand() < 0.5 ? ink : bright
      g.fillRect(rand() * 256, rand() * 256, 0.5 + rand() * 1.35 * area, 0.3 + rand() * 1.4 * area)
    }
  }
  function wear(intensity = 1) {
    for (let i = 0; i < 60 * intensity; i++) {
      const radius = rand() * 37 + 3,
        x = rand() * 256,
        y = rand() * 256
      const stain = g.createRadialGradient(x, y, 0, x, y, radius)
      stain.addColorStop(0, '#61441224')
      stain.addColorStop(1, '#674c1900')
      rect(g, x - radius, y - radius, radius * 2, radius * 2, stain)
    }
    for (let i = 0; i < 11 * intensity; i++) {
      const x = rand() * 256,
        y = rand() * 256
      line(
        g,
        [
          [x, y],
          [x + rand() * 3, y + rand() * 38],
        ],
        '#66410d2b',
        0.5 + rand() * 1.2,
      )
    }
    noise(1550, '#44240041', '#fff8c125')
  }
  function wallpaper(old = false) {
    field(gradient(g, 0, 0, 0, 256, '#9b8a52', '#d2ba77', '#dbc579', '#bda568'))
    for (let column = -1; column < 16; column++) {
      const start = column * 17
      for (let j = 0; j < 17; j++) {
        const x = start + (j % 2 ? 8.5 : 0),
          y = j * 16
        const hue = '#70461a44'
        line(
          g,
          [
            [x - 7, y],
            [x - 3, y - 3],
            [x - 3, y - 6],
            [x, y - 8],
            [x + 3, y - 6],
            [x + 3, y - 3],
            [x + 7, y],
          ],
          hue,
          0.9,
        )
        line(
          g,
          [
            [x - 6, y + 1],
            [x - 2, y + 5],
            [x, y + 4],
            [x + 2, y + 5],
            [x + 6, y + 1],
          ],
          hue,
          0.8,
        )
        line(
          g,
          [
            [x - 1.6, y - 2],
            [x, y + 2],
            [x + 1.6, y - 2],
          ],
          '#7c4c1e6a',
          1,
        )
        if (rand() < 0.4) circle(g, x, y, 1, '#fff6b342')
      }
    }
    for (let i = 0; i < 256; i += 32) {
      rect(g, i, 0, 0.8, 256, '#533a1930')
      rect(g, i + 1, 0, 0.9, 256, '#f9e58e46')
      for (let k = 0; k < 12; k++) rect(g, i + rand() * 31, 0, rand(), 256, '#5d31100d')
    }
    if (old) {
      for (let n = 0; n < 28; n++) {
        const x = rand() * 256,
          y = rand() * 37
        const radius = rand() * 32
        ellipse(g, x, y, radius * 0.68, radius, '#55411c2d')
        rect(g, x - 2, y, rand() * 5, rand() ** 3 * 89, '#6f552324')
      }
      for (let j = 0; j < 7; j++) {
        const x = rand() * 246,
          y = rand() * 256
        shape(
          g,
          [
            [x, y],
            [x + rand() * 18, y + rand() * 4],
            [x + 6, y + rand() * 28],
            [x, y + 17],
            [x - 3, y + 22],
          ],
          '#71502851',
          '#eddb9594',
          1.8,
        )
      }
    }
    wear(old ? 2 : 1)
    field(
      gradient(g, 0, 0, 0, 256, '#301e125c', [0.1, '#230d0000'], [0.76, '#51311b00'], '#25150779'),
    )
  }
  tile(id.wall, () => wallpaper())
  tile(id.damaged, () => wallpaper(true))
  tile(id.carpet, () => {
    field('#867442')
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const x = i * 64,
          y = j * 64
        rect(g, x, y, 64, 64, rand() < 0.5 ? '#8f7748' : '#897244')
        for (let k = 0; k < 64; k += 2) {
          if ((i + j) % 2) rect(g, x + k, y, 0.85, 64, '#3e2d1028')
          else rect(g, x, y + k, 64, 0.85, '#2d240f2d')
        }
        rect(g, x + 0.5, y + 0.5, 63, 63, null, 0, '#25160e25', 0.8)
      }
    noise(55000, '#3726115b', '#ffd69245', 1.4)
    for (let i = 0; i < 50; i++)
      ellipse(g, rand() * 256, rand() * 256, 20 * rand(), 24 * rand(), '#4c39191b')
    wear(1.7)
  })
  tile(id.ceiling, () => {
    field('#524f3e')
    const s = 256 / 6
    for (let x = 0; x < 6; x++)
      for (let y = 0; y < 6; y++) {
        rect(g, x * s, y * s, s - 0.7, s - 0.7, rand() < 0.9 ? '#b8b59b' : '#9d957d')
        rect(
          g,
          x * s + 1,
          y * s + 1,
          s - 2,
          s - 2,
          rand() < 0.95 ? '#dbd9bc' : '#c3c0a3',
          0,
          '#695f4a',
          0.6,
        )
      }
    noise(9200, '#301c1329', '#ffffff1c')
    wear(0.65)
  })
  tile(id.light, () => {
    field('#473e2b')
    rect(g, 5, 8, 246, 240, '#c7c5aa', 2)
    for (let j = 0; j < 2; j++) {
      rect(g, 9, 13 + j * 118, 238, 111, '#5d604d')
      rect(
        g,
        14,
        18 + j * 118,
        228,
        100,
        gradient(
          g,
          0,
          18 + j * 118,
          0,
          118 + j * 118,
          '#aba981',
          '#fcffcb',
          '#ffffff',
          '#fffef0',
          '#989169',
        ),
      )
      for (let i = 0; i < 23; i++) rect(g, 16 + 10 * i, 18 + j * 118, 1, 100, '#928f694f')
    }
  })
  tile(id.rubber, () => {
    field(gradient(g, 0, 0, 0, 256, '#61472c', '#301e16', '#443122', '#2c221b'))
    noise(4700)
  })
  tile(id.paint, () => {
    field('#b6a36a')
    noise(11300, '#3b1a1025', '#ffefcc20')
    wear(0.43)
  })
  tile(id.brass, () => {
    field(gradient(g, 0, 0, 256, 12, '#64412a', '#b48a50', '#d6b87f', '#775031'))
    wear(0.53)
  })
  tile(id.steel, () => {
    field(gradient(g, 0, 0, 256, 0, '#635d4c', '#918a73', '#aaa690', '#7f735b'))
    for (let i = 0; i < 1000; i++)
      rect(
        g,
        rand() * 256,
        rand() * 256,
        rand() * 54,
        0.45,
        rand() < 0.5 ? '#fffbd638' : '#3e2d124a',
      )
    wear(0.42)
  })
  tile(id.vent, () => {
    field('#685f4a')
    rect(g, 3, 3, 250, 250, '#bea976', 3)
    rect(g, 12, 12, 232, 232, '#1c1b15')
    for (let i = 0; i < 16; i++) {
      rect(g, 15, 16 + i * 14, 226, 9, '#817967')
      rect(g, 15, 16 + i * 14, 226, 2, '#d7c89c')
    }
    for (const x of [6, 249]) for (const y of [6, 249]) circle(g, x, y, 2, '#382816')
    wear(0.7)
  })
  tile(id.exit, exitSign)
  tile(id.door, () => {
    field('#675946')
    for (let side = 0; side < 2; side++) {
      const x = side * 128
      rect(
        g,
        x + 1,
        0,
        126,
        256,
        gradient(g, x, 0, x + 128, 0, '#746a52', '#9d987b', '#81785e', '#655b41'),
      )
      rect(g, x + 6, 3, 116, 249, null, 1, '#d2c49b4f', 1.8)
      for (let i = 0; i < 152; i++)
        rect(g, x + rand() * 128, rand() * 256, 0.5, rand() * 65, '#2018132e')
    }
    wear(1.2)
    rect(g, 126, 0, 4, 256, '#16160e')
  })
  tile(id.panel, () => {
    field('#3b392b')
    rect(g, 10, 5, 236, 246, '#b4a57c')
    rect(g, 22, 12, 212, 80, '#21211d')
    label('−1', 128, 51, 70, '#ffb34e')
    for (const y of [140, 211]) {
      ellipse(g, 128, y, 56, 28, '#242419')
      ellipse(g, 128, y, 46, 22, '#bbad7b')
      const d = y === 140 ? 1 : -1
      shape(
        g,
        [
          [107, y + 8 * d],
          [128, y - 9 * d],
          [149, y + 8 * d],
        ],
        '#2a2519',
      )
    }
  })
  tile(id.arrow, () => {
    field('#242822')
    shape(
      g,
      [
        [21, 111],
        [158, 111],
        [158, 59],
        [234, 130],
        [158, 199],
        [158, 145],
        [21, 145],
      ],
      '#f6e5ad',
    )
  })
  tile(id.poster, () => {
    field('#ded6a9')
    posterTitle()
    rect(g, 9, 43, 238, 160, null, 0, '#4e4934', 2)
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 10; i++) {
        const x = 17 + i * 22,
          y = 51 + j * 21
        line(
          g,
          [
            [x, y],
            [x + 19, y],
            [x + 19, y + 13],
          ],
          '#424c33',
          1.6,
        )
        if (rand() < 0.6)
          line(
            g,
            [
              [x, y],
              [x, y + 16],
              [x + 8, y + 16],
            ],
            '#424c33',
            1.4,
          )
      }
    line(
      g,
      [
        [28, 178],
        [80, 178],
        [80, 89],
        [159, 89],
        [159, 144],
        [213, 144],
      ],
      '#9c3720',
      3,
    )
    circle(g, 28, 178, 5, '#912f15')
    for (let i = 0; i < 5; i++) rect(g, 13, 210 + i * 8, rand() * 110 + 110, 2, '#6f654a')
    wear(0.9)
  })
  tile(id.alarm, () => {
    field('#89261b')
    rect(g, 5, 4, 246, 248, null, 1, '#df9f78', 3)
    label('01', 128, 119, 127, '#fcebb4')
    rect(g, 30, 203, 49, 12, '#451811')
    wear(0.7)
  })
  tile(id.pipe, () => {
    field(gradient(g, 0, 0, 0, 256, '#3c2717', '#b58259', '#b6623a', '#6e361e', '#2f170c'))
    noise(3200)
  })
  for (let i = 0; i < 3; i++)
    tile(id.cassette + i, () => {
      field('#171a18')
      rect(g, 4, 4, 248, 248, '#30332e', 12, '#181917', 6)
      rect(g, 9, 8, 238, 31, '#151512', 4)
      rect(g, 14, 48, 228, 123, '#10100f', 8)
      for (const x of [51, 205]) {
        ellipse(g, x, 106, 32, 49, '#555344')
        ellipse(g, x, 106, 24, 39, '#dedec0')
        ellipse(g, x, 106, 12, 19, '#302e25')
      }
      rect(g, 85, 54, 86, 109, '#f6edd2')
      rect(g, 85, 121, 86, 42, ['#f5722c', '#56dacf', '#fcec64'][i])
      label('0' + (i + 1), 128, 90, 54)
      label('VHS', 128, 142, 24, '#1e211a')
      for (let j = 0; j < 4; j++) rect(g, 15, 190 + j * 12, 221, 6, '#131412')
      for (const x of [19, 237]) for (const y of [19, 236]) ellipse(g, x, y, 4, 7, '#898b7d')
    })
  tile(id.cabinet, () => {
    field('#74694b')
    for (let i = 0; i < 4; i++) {
      rect(g, 3, 2 + i * 64, 250, 59, '#a1956f', 2)
      rect(g, 90, 9 + i * 64, 76, 15, '#d9d3b6', 1, '#7d795e', 3)
      rect(g, 84, 30 + i * 64, 88, 10, '#534e3b', 2)
      rect(g, 84, 29 + i * 64, 88, 5, '#c9bb8f', 2)
    }
    wear(0.55)
  })
  tile(id.lit, () => field('#fff6c1'))
  tile(id.carton, () => {
    field('#9e7447')
    rect(g, 93, 0, 54, 256, '#d2a968')
    rect(g, 158, 150, 84, 77, '#e6d3ad')
    for (let j = 0; j < 5; j++) rect(g, 166, 159 + j * 8, 42 + rand() * 20, 4, '#291c13')
    label('↑ ↑', 47, 40, 39)
    wear(0.5)
  })
  tile(id.clock, () => {
    circle(g, 128, 128, 126, '#3e3524')
    circle(g, 128, 128, 114, '#d8ceac')
    g.save()
    g.translate(128, 128)
    for (let i = 0; i < 60; i++) {
      g.rotate(Math.PI / 30)
      rect(g, -2, -108, 4, i % 5 === 0 ? 18 : 8, '#433322')
    }
    line(
      g,
      [
        [-53, -35],
        [0, 0],
        [79, 14],
      ],
      '#171510',
      7,
    )
    line(
      g,
      [
        [-12, -90],
        [0, 0],
        [4, 21],
      ],
      '#ab472c',
      2,
    )
    g.restore()
  })
  tile(id.warning, () => {
    field('#eacc7d')
    for (let i = -256; i < 512; i += 64)
      shape(
        g,
        [
          [i, 0],
          [i + 32, 0],
          [i - 32, 256],
          [i - 64, 256],
        ],
        '#31210e',
      )
  })
  for (let i = 0; i < 16; i++)
    tile(id.sign + i, () => {
      field('#39291a')
      rect(g, 7, 9, 242, 238, null, 1, '#ddb275', 3)
      label(String(i + 1).padStart(2, '0'), 128, 128, 145, '#f6e9b9', 179)
      for (const x of [16, 240]) circle(g, x, 127, 4, '#c59f63')
    })
  for (let i = 0; i < 16; i++)
    tile(id.letter + i, () => {
      label(String.fromCharCode(65 + i), 126, 138, 238, '#88472b', 217)
      for (let k = 0; k < 3100; k++)
        g.clearRect(rand() * 256, rand() * 256, rand() * 3 + 1, rand() * 2)
    })
  for (let i = 0; i < 10; i++)
    tile(id.digit + i, () => {
      label(String(i), 128, 126, 222, '#fffae8', 207)
      for (let k = 0; k < 750; k++) g.clearRect(rand() * 256, rand() * 256, rand() * 5, rand() * 4)
    })
  tile(id.marker, () => {
    for (let i = 0; i < 16; i++) {
      const k = () => rand() * 14 - 7
      line(
        g,
        [
          [126 + k(), 212 + k()],
          [126 + k(), 34 + k()],
        ],
        '#ffddce',
        5,
      )
      line(
        g,
        [
          [54 + k(), 113 + k()],
          [126 + k(), 34 + k()],
          [203 + k(), 113 + k()],
        ],
        '#ffead8',
        6,
      )
      line(
        g,
        [
          [56 + k(), 188 + k()],
          [24 + k(), 150 + k()],
          [18 + k(), 98 + k()],
          [40 + k(), 43 + k()],
          [105 + k(), 19 + k()],
          [173 + k(), 31 + k()],
          [218 + k(), 79 + k()],
          [222 + k(), 153 + k()],
          [191 + k(), 199 + k()],
          [145 + k(), 214 + k()],
        ],
        '#ff9d81',
        2.4,
      )
    }
    for (let i = 0; i < 1300; i++) g.clearRect(rand() * 256, rand() * 256, rand() * 4, rand() * 3)
  })
  tile(id.beam, () => {
    const halo = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    halo.addColorStop(0, '#fffabaef')
    halo.addColorStop(0.4, '#ffae5377')
    halo.addColorStop(1, '#eb401300')
    field(halo)
  })
  tile(id.black, () => field('#181510'))
  tile(id.cable, () => field('#3e3528'))
  tile(id.board, () => {
    field('#79572e')
    for (let j = 0; j < 60; j++) rect(g, 0, rand() * 256, 256, rand() * 2, '#c4965928')
    wear(0.8)
  })
  tile(id.switch, () => {
    field('#bfb492')
    rect(g, 13, 12, 230, 232, '#d8caa6', 7, '#7a674c', 3)
    for (const x of [70, 185]) {
      circle(g, x, 128, 48, '#493f2d')
      circle(g, x, 128, 38, '#a39776')
      for (const d of [-13, 13]) circle(g, x + d, 128, 9, '#1a150d')
    }
  })
  tile(id.exitOpen, () => field('#f9ffdc'))
  // Seven unused atlas slots carry all of Side B, including the moving
  // dropout. Reuse the same texture on the ray caster.
  tile(id.splice, () => {
    field('#153834')
    for (let i = 0; i < 8; i++) {
      const x = i * 32
      rect(g, x + 3, 8, 19, 31, '#70f6b9')
      rect(g, x + 3, 217, 19, 31, '#70f6b9')
    }
    for (let i = -1; i < 6; i++)
      line(
        g,
        [
          [i * 54, 192],
          [i * 54 + 42, 64],
        ],
        '#59d79f',
        21,
      )
    wear(0.36)
  })
  tile(id.master, () => {
    field('#e49c2b')
    rect(g, 7, 9, 242, 238, '#36261e', 14, '#ffec92', 6)
    rect(g, 19, 29, 218, 162, '#ffe68a', 13)
    for (const x of [18, 238]) for (const y of [19, 234]) circle(g, x, y, 5, '#a79c76')
    label('MASTER', 128, 61, 42, '#171510')
    rect(g, 29, 95, 198, 79, '#433329', 22)
    for (const x of [73, 183]) {
      circle(g, x, 134, 31, '#180f0d', '#d5aa45', 3)
      circle(g, x, 134, 18, '#fff6b8')
      for (let n = 0; n < 6; n++)
        circle(
          g,
          x + Math.cos((n * Math.PI) / 3) * 14,
          134 + Math.sin((n * Math.PI) / 3) * 14,
          4.7,
          '#47342a',
        )
    }
    label('DO NOT ERASE', 128, 217, 22, '#ffda79')
  })
  tile(id.gold, () => field('#ffbf43'))
  tile(id.ember, () => field('#e74739'))
  tile(id.static, () => {
    field('#130e11')
    for (let i = 0; i < 2000; i++) {
      const y = rand() * 256
      rect(
        g,
        rand() * 256,
        y,
        rand() * 79 + 1,
        rand() * 1.7 + 0.3,
        rand() > 0.42 ? '#63272f6b' : '#120e17cc',
      )
    }
    // A receding frame inside each frame, as if the hall were losing
    // alignment with the camcorder.
    for (let k = 0; k < 8; k++) {
      const d = (1 - Math.pow(0.71, k)) * 127
      rect(
        g,
        d,
        d,
        256 - 2 * d,
        256 - 2 * d,
        '#150c1444',
        0,
        k < 4 ? '#b63c3788' : '#8c252c66',
        1.8,
      )
    }
    rect(g, 63, 88, 130, 38, '#201017', 2, '#df5f51', 1.9)
    label('ERASED', 128, 108, 24, '#fc8c68', 116)
    for (let n = 0; n < 19; n++) rect(g, 0, rand() * 256, 256, rand() * 1.1, '#e3493c45')
  })
  tile(id.leader, () => {
    field('#221717')
    for (let n = -2; n < 10; n++)
      line(
        g,
        [
          [n * 33, 256],
          [n * 33 + 48, 0],
        ],
        '#cc4831',
        14,
      )
    wear(0.6)
  })
  tile(id.track, () => {
    field('#33141a')
    for (let i = 0; i < 8; i++) {
      const z = 4 + i * 32
      for (const x of [7, 211]) rect(g, x, z, 38, 12, '#dc644a')
    }
    rect(g, 109, 0, 38, 256, '#af3028')
  })
  return g.canvas
}
