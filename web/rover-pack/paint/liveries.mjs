// The eight liveries. Each one is a single drawing around the whole shell: the
// sides, the back wall, the lid, and a little on the black nose.
import { belt, digits, disc, onPanel, poly, shape } from './draw.mjs'
import { SIX } from './shell.mjs'

const INK = '#09090c'
const ACID = '#edff00'
// The nose and the two dark covers have the same black plastic.
const COAL = '#28282b'

const SEAM = -154 // where the shell meets the nose, in the belt
/** Black plastic: the nose, the cover of the rear sensors, the front cover. */
function plastic(ctx, s) {
  if (s.shell !== SIX) {
    // Another kind of rover says itself what stays black.
    for (const [side, x0, y0, x1, y1] of s.shell.dark)
      onPanel(ctx, side, s, () => {
        const [a, b, c, d] = SIX.face[side].map(v => v * 1000)
        ctx.fillStyle = COAL
        ctx.fillRect(a + (b - a) * x0, -d + (d - c) * y0, (b - a) * (x1 - x0), (d - c) * (y1 - y0))
      })
    return
  }
  for (const side of ['left', 'right'])
    onPanel(ctx, side, s, () => {
      ctx.fillStyle = COAL
      if (side === 'left') ctx.fillRect(-420, -640, 420 + SEAM, 500)
      else ctx.fillRect(-SEAM, -640, 420 + SEAM, 500)
    })
  onPanel(ctx, 'front', s, () => {
    ctx.fillStyle = COAL
    ctx.fillRect(-300, -640, 600, 500)
  })
  onPanel(ctx, 'lid', s, () => {
    ctx.fillStyle = COAL
    ctx.fillRect(-300, -420, 600, 420 + SEAM + 0.5)
  })
}
/** The dark cover of the rear sensors: it hides the wall behind it. */
export function cover(ctx, s) {
  onPanel(ctx, 'back', s, () => {
    ctx.fillStyle = COAL
    ctx.fillRect(-198, -316.5, 396, 160)
  })
}
const fill = (ctx, s, colour) => {
  for (const side of ['left', 'right', 'lid', 'back', 'front'])
    onPanel(ctx, side, s, () => {
      ctx.fillStyle = colour
      ctx.fillRect(-500, -700, 1000, 1200)
    })
}
const top = (ctx, s, fn) => onPanel(ctx, 'lid', s, fn)
const back = (ctx, s, fn) => onPanel(ctx, 'back', s, fn)

/** The colour of the shell and the black parts, without a drawing. */
export function plain(ctx, s, colour) {
  fill(ctx, s, colour)
  plastic(ctx, s)
  cover(ctx, s)
}

/**
 * Where a number `h` high at `x` fits on the flat part of the side. Bodies with round
 * corners say with `free` where that is. First it gets smaller, to 80 % at most, and
 * keeps its inner edge; then it moves inwards.
 */
export function fitNumber({ free, face }, x, h, length = 2) {
  if (!free) return { x, h }
  const [z0, z1] = face.left
  const [lo, hi] = free.map(z => ((z - z0) / (z1 - z0)) * 758 - 379)
  const wide = (length * 66 - 6) / 100 + 0.2 // with the slant
  const over = x + (wide * h) / 2 > hi ? 1 : x - (wide * h) / 2 < lo ? -1 : 0
  if (!over) return { x, h }
  const inner = x - (over * wide * h) / 2
  const room = over > 0 ? hi - inner : inner - lo
  const size = Math.min(h, (hi - lo) / wide, Math.max(h * 0.8, room / wide))
  const half = (wide * size) / 2
  return { x: Math.min(hi - half, Math.max(lo + half, inner + over * half)), h: size }
}
/** `ground`: an edge in this colour when the number had to leave its place in the drawing. */
function sideNumber(c, s, n, x, y, h, fill, turn, ground) {
  const at = fitNumber(s.shell, x, h, n.length)
  const edge = at.x === x ? undefined : ground
  digits(c, n, at.x, y, at.h, fill, { slant: 0.2 * turn, turn, edge, line: 34 })
}

// The number on the dark cover below the wall.
const COVER = [
  '#edff00',
  '#ffffff',
  '#ffffff',
  '#edff00',
  '#fff2d6',
  '#ffb84c',
  '#ff942f',
  '#ff9921',
]
const WALL = [0, 1, 3] // liveries that leave room for it on the wall of the first body

/**
 * Where the number stands at the back: { wall, x, y, h, colour, edge }, or null. A turbine
 * hides the middle, so the number moves beside it; two and more leave no room.
 * The first body has cameras on its cover: beside a turbine only the wall is free there.
 * Other bodies have their brake strip lower on the wall: there the cover is the place,
 * and its upper part, for on some of them the shell ends early or carries a vent.
 */
export function rearNumber({ shell }, n, jets = 0) {
  if (jets > 1) return null
  const free = WALL.includes(n)
  const first = shell === SIX
  const wall = first && (free || jets > 0)
  return {
    wall,
    x: jets ? (first ? -132 : -120) : 0,
    y: wall ? (n ? -382 : -381) : first ? -240 : -266,
    h: jets ? (first ? 80 : 74) : wall ? (n ? 98 : 96) : first ? 92 : 78,
    colour: !wall ? COVER[n] : free ? INK : n === 2 ? '#ffffff' : '#fff2d6',
    edge: wall && !free ? INK : undefined,
  }
}
/** The sides of the wall that carry stripes: the number beside a turbine needs the left one. */
const flanks = ({ shell }, jets) => (shell === SIX && jets === 1 ? [1] : [-1, 1])

const draw = [
  // Signal: a yellow flash that grows to the tail and fills it.
  (ctx, s, n, jets) => {
    fill(ctx, s, '#ffffff')
    plastic(ctx, s)
    belt(ctx, s, (c, turn) => {
      poly(
        c,
        ACID,
        SEAM,
        -430,
        60,
        -430,
        104,
        -520,
        620,
        -520,
        620,
        -150,
        40,
        -196,
        84,
        -290,
        SEAM,
        -352,
      )
      for (let i = 0; i < 4; i++) {
        const x = SEAM + 18 + i * 44
        poly(c, INK, x, -358 + i * 13, x + 26, -350 + i * 13, x + 58, -430, x + 32, -430)
      }
      // The same bars, quiet, on the black nose.
      poly(c, ACID, -640, -224, SEAM, -224, SEAM, -212, -640, -212)
      sideNumber(c, s, n, 226, -356, 178, INK, turn)
    })
    back(ctx, s, c => {
      for (const m of flanks(s, jets))
        for (let i = 0; i < 3; i++) {
          const x = 108 + i * 34
          poly(c, INK, m * x, -330, m * (x + 18), -330, m * (x + 58), -440, m * (x + 40), -440)
        }
    })
    top(ctx, s, c => {
      poly(c, ACID, 84, -400, 150, -400, 150, 200, 190, 400, 110, 400, 84, 260)
      poly(c, INK, 160, -400, 172, -400, 172, 192, 214, 400, 200, 400, 160, 205)
      for (let i = 0; i < 4; i++)
        poly(c, INK, 84, 20 + i * 34, 150, 0 + i * 34, 150, 16 + i * 34, 84, 36 + i * 34)
    })
  },
  // Redline: a white arrow around the car, its point at the nose.
  (ctx, s, n, jets) => {
    fill(ctx, s, '#d5060b')
    plastic(ctx, s)
    belt(ctx, s, (c, turn) => {
      poly(c, '#fffdf5', -146, -372, 60, -540, 34, -452, 700, -452, 700, -322, 34, -300, 72, -196)
      poly(c, '#7d0206', 34, -300, 700, -322, 700, -300, 40, -279)
      poly(
        c,
        '#d5060b',
        -640,
        -500,
        -200,
        -500,
        -160,
        -372,
        -200,
        -240,
        -640,
        -240,
        -640,
        -252,
        -208,
        -252,
        -174,
        -372,
        -208,
        -488,
        -640,
        -488,
      )
      sideNumber(c, s, n, 236, -379, 118, INK, turn)
    })
    back(ctx, s, c => {
      for (const m of flanks(s, jets))
        for (let i = 0; i < 3; i++) {
          const x = 100 + i * 30
          poly(
            c,
            '#d5060b',
            m * x,
            -388,
            m * (x + 34),
            -446,
            m * (x + 50),
            -446,
            m * (x + 16),
            -388,
            m * (x + 50),
            -328,
            m * (x + 34),
            -328,
          )
        }
    })
    top(ctx, s, c => {
      poly(c, '#fffdf5', -36, 400, -36, -20, 0, -110, 36, -20, 36, 400)
      poly(c, '#d5060b', -6, 400, -6, -60, 6, -60, 6, 400)
      for (const m of [-1, 1]) {
        poly(c, '#fffdf5', m * 58, 400, m * 58, 60, m * 70, 40, m * 70, 400)
        poly(c, '#d5060b', m * 110, -380, m * 150, -380, m * 124, SEAM, m * 96, SEAM)
      }
    })
  },
  // Checkmate: a chequered flag in the wind.
  (ctx, s, n) => {
    const [blue, white] = ['#1436bf', '#ffffff']
    fill(ctx, s, blue)
    plastic(ctx, s)
    belt(ctx, s, (c, turn) => {
      const at = (i, j) => {
        const x = 10 + i * 66 + j * 14
        const lift = Math.sin(i * 0.72 + 0.4) * 22 * Math.min(1, Math.max(0, (560 - x) / 200))
        const grow = Math.min(1, 0.42 + i * 0.1)
        return [x, -386 + (j - 2) * 58 * grow + lift]
      }
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 4; j++)
          if ((i + j) % 2 === 0)
            poly(c, white, ...at(i, j), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1))
      sideNumber(c, s, n, -52, -388, 128, white, turn, blue)
      for (let i = 0; i < 24; i++)
        for (let j = 0; j < 2; j++)
          if ((i + j) % 2)
            poly(
              c,
              white,
              -640 + i * 20,
              -232 + j * 20,
              -620 + i * 20,
              -232 + j * 20,
              -620 + i * 20,
              -212 + j * 20,
              -640 + i * 20,
              -212 + j * 20,
            )
    })
    back(ctx, s, c => void c)
    top(ctx, s, c => {
      for (let i = 0; i < 14; i++)
        for (let j = 0; j < 9; j++) {
          const r = 40 * Math.min(1, Math.max(0, (j + 1.2) / 6))
          if ((i + j) % 2 || j < 1) continue
          const x = -260 + i * 40 + 20
          const y = 400 - (8 - j) * 40
          poly(
            c,
            white,
            x - r / 2,
            y - r / 2,
            x + r / 2,
            y - r / 2,
            x + r / 2,
            y + r / 2,
            x - r / 2,
            y + r / 2,
          )
        }
      for (const m of [-1, 1])
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 2; j++)
            if ((i + j) % 2) {
              const [x, y] = [m * (118 + j * 24), SEAM - 26 - i * 24]
              poly(c, white, x, y, x + m * 24, y, x + m * 24, y + 24, x, y + 24)
            }
    })
  },
  // Contour: the lines of a map, the same hills on every side.
  (ctx, s, n, jets) => {
    const acid = '#e9fb01'
    fill(ctx, s, acid)
    plastic(ctx, s)
    contours(ctx, s)
    belt(ctx, s, (c, turn) => {
      halo(c, 238, -372, 205, 1.25, acid)
      sideNumber(c, s, n, 238, -368, 190, INK, turn)
    })
    const rear = rearNumber(s, 3, jets)
    if (rear?.wall) back(ctx, s, c => halo(c, rear.x, rear.y - 2, rear.h, 1.5, acid))
  },
  // Kingfisher: black wings on a blue back, the tail feathers on the wall.
  (ctx, s, n) => {
    const [teal, cream, rust] = ['#0576a1', '#fff2d6', '#f58a1f']
    fill(ctx, s, teal)
    plastic(ctx, s)
    belt(ctx, s, (c, turn) => {
      poly(c, cream, SEAM, -150, SEAM, -330, 60, -300, 300, -150)
      poly(c, rust, SEAM, -150, SEAM, -286, 10, -262, 190, -150)
      for (let i = 0; i < 9; i++) {
        const [x, y] = [330 - i * 30, -520 + i * 34]
        const [tx, ty] = [SEAM - 60 + i * 26, -590 + i * 47 + 6]
        feather(c, i % 2 ? '#0c111a' : '#061724', 470, -560 + i * 26, x, y, tx, ty, 40)
      }
      poly(c, '#0c111a', 700, -600, 330, -600, 300, -330, 470, -300, 700, -420)
      poly(c, rust, -640, -224, -180, -224, SEAM, -212, SEAM, -200, -640, -212)
      sideNumber(c, s, n, 268, -366, 132, cream, turn)
    })
    back(ctx, s, c => {
      poly(c, teal, -300, -600, 300, -600, 300, -100, -300, -100)
      const list = [5, 4, 3, 2, 1, 0]
      for (const i of list)
        for (const m of i ? [-1, 1] : [1]) {
          const a = m * i * 0.27
          feather(
            c,
            i % 2 ? '#061724' : '#0c111a',
            0,
            -560,
            Math.sin(a) * 90,
            -560 + Math.cos(a) * 90,
            Math.sin(a) * 300,
            -560 + Math.cos(a) * 262,
            56,
          )
          tip(c, i % 2 ? rust : cream, Math.sin(a) * 300, -560 + Math.cos(a) * 262, a)
        }
    })
    top(ctx, s, c => {
      for (const m of [-1, 1]) {
        for (let i = 6; i >= 0; i--)
          feather(
            c,
            i % 2 ? '#061724' : '#0c111a',
            m * 260,
            -170 + i * 20,
            m * (200 - i * 4),
            -60 + i * 40,
            m * (150 - i * 20),
            120 + i * 52,
            46,
          )
        poly(c, cream, m * 104, SEAM, m * 260, SEAM, m * 260, -210, m * 150, -250)
        poly(c, rust, m * 128, SEAM, m * 260, SEAM, m * 260, -186)
      }
    })
  },
  // Sunset: the sun goes down behind the rover.
  (ctx, s, n) => {
    const [plum, deep] = ['#672f94', '#43186d']
    fill(ctx, s, plum)
    plastic(ctx, s)
    const warm = (c, y0, y1) => {
      const g = c.createLinearGradient(0, y0, 0, y1)
      g.addColorStop(0, '#ffd45e')
      g.addColorStop(0.45, '#ff9a3c')
      g.addColorStop(1, '#ff4f4f')
      return g
    }
    belt(ctx, s, (c, turn) => {
      poly(c, deep, SEAM, -260, 640, -300, 640, -150, SEAM, -150)
      c.save()
      c.beginPath()
      c.rect(-154, -700, 900, 400)
      c.clip()
      disc(c, warm(c, -500, -300), 10, -300, 158)
      c.restore()
      const sun = warm(c, -500, -190)
      for (let i = 0; i < 6; i++) {
        const y = -318 + i * 21
        const x = [-60, 120, 10, 190, 70, 230][i]
        poly(c, i ? sun : plum, x, y, 660, y - 8, 660, y - 8 + 13 - i, x - 26, y + 14 - i)
      }
      poly(c, '#ff9a3c', -640, -226, SEAM, -226, SEAM, -219, -640, -219)
      poly(c, '#ff4f4f', -640, -212, SEAM, -212, SEAM, -207, -640, -207)
      sideNumber(c, s, n, 272, -412, 132, '#fff1de', turn)
    })
    back(ctx, s, c => {
      poly(c, plum, -300, -600, 300, -600, 300, -100, -300, -100)
      poly(c, deep, -300, -338, 300, -338, 300, -100, -300, -100)
      c.save()
      c.beginPath()
      c.rect(-300, -600, 600, 262)
      c.clip()
      disc(c, warm(c, -500, -338), 0, -338, 164)
      c.restore()
      for (let i = 0; i < 4; i++) {
        const y = -352 - i * 24
        poly(c, plum, -300, y - 9 + i * 1.6, 300, y - 9 + i * 1.6, 300, y, -300, y)
      }
      for (const m of [-1, 1])
        for (let i = 0; i < 2; i++)
          poly(
            c,
            warm(c, -340, -200),
            m * (176 + i * 10),
            -330 + i * 22,
            m * 300,
            -330 + i * 22,
            m * 300,
            -320 + i * 22,
            m * (182 + i * 10),
            -320 + i * 22,
          )
    })
    top(ctx, s, c => {
      const g = c.createLinearGradient(0, SEAM, 0, 390)
      g.addColorStop(0, deep)
      g.addColorStop(1, plum)
      c.fillStyle = g
      c.fillRect(-300, SEAM, 600, 700)
      for (let i = 0; i < 26; i++) {
        const [a, b] = [Math.sin(i * 12.9898) * 43758.5453, Math.sin(i * 78.233) * 24634.6345]
        disc(
          c,
          '#ffe2b8',
          (a - Math.floor(a) - 0.5) * 430,
          SEAM + 20 + (b - Math.floor(b)) * 300,
          1.6 + (i % 4) * 0.9,
        )
      }
      for (let i = 0; i < 5; i++) {
        const y = 372 - i * i * 7 - i * 16
        poly(
          c,
          ['#ff4f4f', '#ff7a44', '#ff9a3c', '#ffb84c', '#ffd45e'][i],
          -300,
          y,
          300,
          y,
          300,
          y - 9 + i,
          -300,
          y - 9 + i,
        )
      }
      for (const m of [-1, 1]) {
        poly(c, '#ff9a3c', m * 112, -400, m * 126, -400, m * 126, SEAM, m * 112, SEAM)
        poly(c, '#ff4f4f', m * 136, -400, m * 144, -400, m * 144, SEAM, m * 136, SEAM)
      }
    })
  },
  // Pine: an evening forest.
  (ctx, s, n) => {
    const [sky, dark, far, glow] = ['#ff942f', '#04372d', '#c2571b', '#ffd38a']
    fill(ctx, s, sky)
    plastic(ctx, s)
    const wood = (c, list, colour) => list.forEach(([x, y, h]) => pine(c, colour, x, y, h))
    belt(ctx, s, (c, turn) => {
      disc(c, glow, 66, -440, 78)
      wood(
        c,
        [
          [-120, -270, 170],
          [-40, -262, 140],
          [60, -268, 176],
          [150, -262, 130],
          [240, -266, 150],
          [330, -262, 190],
          [420, -262, 150],
          [505, -262, 175],
          [590, -262, 140],
        ],
        far,
      )
      poly(c, dark, SEAM, -238, 40, -262, 300, -240, 700, -268, 700, -100, SEAM, -100)
      wood(
        c,
        [
          [-96, -226, 268],
          [8, -214, 190],
          [420, -214, 268],
          [496, -240, 172],
        ],
        dark,
      )
      sideNumber(c, s, n, 224, -398, 146, dark, turn)
      for (let i = 0; i < 9; i++) pine(c, '#0e5a48', -590 + i * 50, -204, 46 + (i % 3) * 16)
      poly(c, '#0e5a48', -640, -206, SEAM, -206, SEAM, -196, -640, -196)
    })
    back(ctx, s, c => {
      c.fillStyle = sky
      c.fillRect(-300, -600, 600, 500)
      disc(c, glow, 78, -430, 62)
      wood(
        c,
        [
          [-168, -300, 150],
          [-112, -300, 128],
          [-46, -300, 150],
          [20, -300, 118],
          [70, -300, 150],
          [128, -300, 126],
          [182, -300, 146],
        ],
        far,
      )
      wood(
        c,
        [
          [-206, -290, 190],
          [-140, -290, 122],
          [-78, -290, 92],
          [-8, -290, 80],
          [104, -290, 88],
          [160, -290, 128],
          [214, -290, 186],
        ],
        dark,
      )
      poly(c, dark, -300, -334, 300, -334, 300, -100, -300, -100)
    })
    top(ctx, s, c => {
      const g = c.createLinearGradient(0, SEAM, 0, 380)
      g.addColorStop(0, '#ff7a1c')
      g.addColorStop(1, sky)
      c.fillStyle = g
      c.fillRect(-300, SEAM, 600, 700)
      for (const [x, y, w] of [
        [-140, 10, 34],
        [-92, 48, 26],
        [-160, 74, 22],
        [130, 150, 30],
        [168, 184, 22],
      ])
        bird(c, dark, x, y, w)
      for (const m of [-1, 1])
        for (let i = 0; i < 3; i++) pine(c, '#0e5a48', m * (122 + i * 30), SEAM - 12, 120 - i * 26)
    })
  },
  // Ember: sparks from below, and three quick strokes.
  (ctx, s, n) => {
    const [coal, fire, cream] = ['#211f21', '#ff9921', '#fff2dc']
    fill(ctx, s, coal)
    plastic(ctx, s)
    const dots = (c, size, x0, x1, y0, y1) => {
      for (let j = 0, y = y0; y < y1; j++, y += 8.5)
        for (let x = x0 + (j % 2) * 5; x < x1; x += 10) {
          const r = size(x, y)
          if (r > 0.5) disc(c, fire, x, y, Math.min(5.6, r))
        }
    }
    belt(ctx, s, (c, turn) => {
      dots(
        c,
        (x, y) => 6.4 * ((x - 60) / 560) + 5.4 * ((y + 420) / 230) - 1.2,
        SEAM,
        640,
        -600,
        -160,
      )
      for (let i = 0; i < 2; i++)
        poly(
          c,
          cream,
          -110 + i * 84,
          -196,
          44 + i * 84,
          -560,
          100 + i * 84,
          -560,
          -54 + i * 84,
          -196,
        )
      sideNumber(c, s, n, 256, -424, 138, cream, turn)
      poly(c, fire, -640, -224, SEAM, -224, SEAM, -215, -640, -215)
    })
    back(ctx, s, c => {
      c.fillStyle = coal
      c.fillRect(-300, -600, 600, 500)
      dots(
        c,
        (x, y) => 5.8 * ((y + 470) / 130) + 3.4 * (Math.abs(x) / 220) ** 2 - 0.9,
        -300,
        300,
        -600,
        -160,
      )
    })
    top(ctx, s, c => {
      dots(c, (x, y) => 6 * ((y - 90) / 290) + 2.6 * (Math.abs(x) / 220) ** 2, -300, 300, SEAM, 420)
      for (let i = 0; i < 2; i++)
        poly(
          c,
          cream,
          -210 + i * 62,
          60,
          -110 + i * 62,
          SEAM,
          -70 + i * 62,
          SEAM,
          -170 + i * 62,
          60,
        )
      for (const m of [-1, 1])
        poly(c, fire, m * 116, -400, m * 126, -400, m * 126, SEAM, m * 116, SEAM)
    })
  },
]

function feather(c, fill, x0, y0, x1, y1, x2, y2, w) {
  const [dx, dy] = [x2 - x1, y2 - y1]
  const l = Math.hypot(dx, dy) || 1
  const [nx, ny] = [(-dy / l) * w * 0.5, (dx / l) * w * 0.5]
  c.fillStyle = fill
  c.beginPath()
  c.moveTo(x0 + nx, y0 + ny)
  c.quadraticCurveTo(x1 + nx, y1 + ny, x2 + nx * 0.5, y2 + ny * 0.5)
  c.quadraticCurveTo(x2 + (dx / l) * w * 0.4, y2 + (dy / l) * w * 0.4, x2 - nx * 0.7, y2 - ny * 0.7)
  c.quadraticCurveTo(x1 - nx, y1 - ny, x0 - nx, y0 - ny)
  c.fill()
}
function tip(c, fill, x, y, a) {
  c.save()
  c.translate(x, y)
  c.rotate(-a)
  shape(c, fill, 'M-15 -26Q0 -14 15 -26L12 -8Q0 4 -12 -8Z')
  c.restore()
}
function pine(c, fill, x, y, h) {
  c.fillStyle = fill
  c.beginPath()
  c.moveTo(x, y - h)
  const steps = 4
  for (let i = 1; i <= steps; i++) {
    const w = h * (0.07 + i * 0.058)
    const at = y - h + (h * 0.94 * i) / steps
    c.lineTo(x + w, at)
    c.lineTo(x + w * 0.45, at - h * 0.03)
  }
  for (let i = steps; i > 0; i--) {
    const w = h * (0.07 + i * 0.058)
    const at = y - h + (h * 0.94 * i) / steps
    c.lineTo(x - w * 0.45, at - h * 0.03)
    c.lineTo(x - w, at)
  }
  c.fill()
  c.fillRect(x - h * 0.03, y - h * 0.1, h * 0.06, h * 0.1)
}
function bird(c, fill, x, y, w) {
  c.save()
  c.translate(x, y)
  c.scale(w / 20, w / 20)
  shape(c, fill, 'M0 0Q-6 -9 -20 -6Q-9 -4 0 6Q9 -4 20 -6Q6 -9 0 0Z')
  c.restore()
}
function halo(c, x, y, h, wide, colour) {
  c.save()
  c.translate(x, y)
  c.scale(wide, 1)
  const g = c.createRadialGradient(0, 0, h * 0.5, 0, 0, h * 0.86)
  g.addColorStop(0, colour)
  g.addColorStop(1, colour + '00')
  c.fillStyle = g
  c.fillRect(-h, -h, h * 2, h * 2)
  c.restore()
}

// Height lines of one hilly country in space, so they meet at the edges.
const hill = (x, y, z) => {
  const { sin, cos } = Math
  const [l, h, k] = [x / 58 + z / 66, y / 52, z / 74 - x / 90]
  return (
    2.4 * cos(l + 0.8 * cos(h)) +
    1.6 * sin(h * 1.34 + 0.9 * sin(k * 1.6)) +
    1.2 * cos(2 * k - h + 0.3 * cos(l * 2)) +
    0.25 * sin(l * 4 + h * 3.1)
  )
}
function contours(ctx, s) {
  const where = {
    left: (u, v) => [-235, v, u],
    right: (u, v) => [235, v, -u],
    back: (u, v) => [u, v, 418],
    front: (u, v) => [-u, v, -418],
    lid: (u, v) => [u, 640, -v],
  }
  const step = 6
  for (const side of Object.keys(where))
    onPanel(ctx, side, s, c => {
      const at = where[side]
      const [x0, y0, w, h] = side === 'lid' ? [-258, -390, 86, 134] : [-414, -642, 138, 82]
      const f = []
      for (let j = 0; j <= h; j++)
        for (let i = 0; i <= w; i++) f.push(hill(...at(x0 + i * step, -(y0 + j * step))))
      const dark = new Path2D()
      const thick = new Path2D()
      for (let a = -6, k = 0; a <= 6; a += 0.8, k++) {
        const pen = k % 4 ? dark : thick
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const q = j * (w + 1) + i
            const [p0, p1, p2, p3] = [f[q], f[q + 1], f[q + w + 2], f[q + w + 1]]
            const cut = []
            if (p0 < a !== p1 < a) cut.push([(a - p0) / (p1 - p0), 0])
            if (p1 < a !== p2 < a) cut.push([1, (a - p1) / (p2 - p1)])
            if (p3 < a !== p2 < a) cut.push([(a - p3) / (p2 - p3), 1])
            if (p0 < a !== p3 < a) cut.push([0, (a - p0) / (p3 - p0)])
            for (let m = 0; m + 1 < cut.length; m += 2) {
              pen.moveTo(x0 + (i + cut[m][0]) * step, y0 + (j + cut[m][1]) * step)
              pen.lineTo(x0 + (i + cut[m + 1][0]) * step, y0 + (j + cut[m + 1][1]) * step)
            }
          }
      }
      const paint = colour => {
        c.strokeStyle = colour
        c.lineCap = 'round'
        c.lineWidth = 1.5
        c.stroke(dark)
        c.lineWidth = 3
        c.stroke(thick)
      }
      paint('#191f0c')
      // On the black nose the same lines glow.
      c.save()
      c.beginPath()
      if (side === 'left') c.rect(-500, -700, 500 + SEAM, 700)
      else if (side === 'right') c.rect(-SEAM, -700, 500, 700)
      else if (side === 'lid') c.rect(-300, -500, 600, 500 + SEAM)
      else if (side === 'front') c.rect(-300, -700, 600, 700)
      else c.rect(0, 0, 0, 0)
      c.clip()
      paint('#b9c70b')
      c.restore()
    })
}

/** Draws livery `n` with the number `text`, for a rover with `jets` turbines at its back. */
export function livery(ctx, board, n, text, jets = 0) {
  const which = draw[n] ? n : 0
  draw[which](ctx, board, text, jets)
  cover(ctx, board)
  const rear = rearNumber(board, which, jets)
  if (rear)
    back(ctx, board, c =>
      digits(c, text, rear.x, rear.y, rear.h, rear.colour, {
        slant: 0.12,
        edge: rear.edge,
        line: 22,
      }),
    )
}
