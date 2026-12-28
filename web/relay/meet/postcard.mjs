// Original landscape sketches. The same painter supplies the lobby preview
// and an optional camera-free MediaStream, with no imported image assets.
const width = 960,
  height = 600
const tau = Math.PI * 2
const palettes = [
  [
    '#8c83bf',
    '#f6a89b',
    '#ffe3ab',
    '#ffe7b0',
    '#d58889',
    '#7a6191',
    '#453b68',
    '#332b52',
    '#268391',
    '#102f40',
  ],
  [
    '#639da4',
    '#d6e5bb',
    '#f9d490',
    '#fffad5',
    '#a5bba0',
    '#547e78',
    '#285e5d',
    '#144e4b',
    '#298379',
    '#133737',
  ],
  [
    '#37305d',
    '#a05e8c',
    '#fa9b76',
    '#ffce90',
    '#d2676e',
    '#aa4757',
    '#6a3558',
    '#512f54',
    '#8b4262',
    '#271c39',
  ],
]
function painter(canvas) {
  const c = canvas.getContext('2d', { alpha: false })
  function gradient(y, end, colors) {
    const fill = c.createLinearGradient(0, y, 0, end)
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color))
    return fill
  }
  function box(x, y, w, h, fill) {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  function oval(x, y, rx, ry, fill) {
    c.fillStyle = fill
    c.beginPath()
    c.ellipse(x, y, rx, ry, 0, 0, tau)
    c.fill()
  }
  function path(d, fill) {
    c.fillStyle = fill
    c.fill(new Path2D(d))
  }
  function line(x, y, a, b, w, stroke) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(a, b)
    c.lineWidth = w
    c.strokeStyle = stroke
    c.stroke()
  }
  return { c, gradient, box, oval, path, line }
}
function background(variant) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const { c, gradient, box, oval, path, line } = painter(canvas)
  const p = palettes[variant]
  let seed = 381 + variant
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const sunX = [643, 365, 680][variant],
    sunY = [218, 156, 217][variant]
  const horizon = 353
  box(0, 0, width, height, gradient(0, horizon, [p[0], p[1], p[2]]))
  const glow = c.createRadialGradient(sunX, sunY, 56, sunX, sunY, 375)
  glow.addColorStop(0, '#ffecaa88')
  glow.addColorStop(1, '#ffcf9700')
  box(0, 0, width, 560, glow)
  if (variant === 2)
    for (let i = 0; i < 110; i++)
      oval(rand() * width, rand() * 160, rand() * 1.5, rand() * 1.3, '#ffffffaa')
  oval(sunX, sunY, variant === 2 ? 85 : 73, variant === 2 ? 85 : 73, p[3])
  for (let i = 0; i < 20; i++) {
    const x = rand() * width,
      y = 65 + rand() * 218,
      w = rand() * 180 + 60
    oval(x, y, w, rand() * 5 + 1, '#ffe8c039')
    oval(x + 42, y - 4, w * 0.7, rand() * 3 + 1, '#ffe8c02b')
  }
  function hill(base, amp, color, salt) {
    let d = 'M-10 650'
    for (let i = -1; i <= 200; i++) {
      const x = i * 5
      const y =
        base +
        amp *
          (Math.sin(i * 0.05 + salt) * 0.56 +
            Math.cos(i * 0.13 - salt) * 0.21 +
            Math.sin(i * 0.38 + salt) * 0.05)
      d += ' L' + x + ' ' + (y + rand() * 3)
    }
    path(d + ' L1000 650Z', color)
  }
  function tree(x, y, h, color) {
    c.save()
    c.translate(x, y)
    c.scale(h / 100, h / 100)
    path(
      'M0 -100 L-12 -67 L-7 -69 L-19 -47 L-11 -50 L-25 -22 L-13 -26 L-26 -9 L-3 -14 L-2 0 L2 0 L3 -14 L24 -9 L13 -25 L23 -22 L11 -50 L19 -47 L7 -68 L12 -67Z',
      color,
    )
    c.restore()
  }
  if (variant === 0) {
    hill(305, 48, p[4], 2)
    path('M0 233Q138 245 206 277T390 307L440 323L495 341L536 355H0Z', p[5])
    path('M960 170L905 188L874 218L855 216L819 262L776 275L732 320L656 343L613 356H960Z', p[5])
    path('M960 218L914 280L872 294L844 324L756 354H960Z', p[6])
    path('M0 164Q91 227 154 236L186 267L221 272L262 315L303 326L347 355H0Z', p[6])
    for (let i = 0; i < 30; i++) {
      const x = 60 + rand() * 170,
        y = 278 + rand() * 48
      box(x, y, 8 + rand() * 7, 4 + rand() * 10, '#edc399')
      box(x, y, 9 + rand() * 4, 2, '#bb5d60')
    }
  } else if (variant === 1) {
    hill(240, 64, p[4], 4)
    path(
      'M0 230L120 136L144 156L210 121L344 271L427 209L450 225L574 108L606 147L628 129L768 243L834 189L960 236V390H0Z',
      p[5],
    )
    path(
      'M407 252L574 108L606 147L628 129L712 195L641 163L631 181L592 153L573 181L562 145L525 205L510 187L488 220Z',
      '#f0efcf',
    )
    path(
      'M74 178L120 136L144 156L210 121L267 185L217 157L197 176L196 153L160 179L117 156Z',
      '#d4e4cc',
    )
    hill(306, 50, p[6], 1.1)
    for (let i = 0; i < 225; i++) {
      const x = rand() * width
      tree(x, 365, rand() * 56 + Math.abs(x - 480) * 0.12, p[7])
    }
  } else {
    hill(289, 47, p[4], 1)
    path('M0 260L60 249L81 208L181 208L191 236L207 239L230 291L318 320L397 352H0Z', p[5])
    path('M960 242L858 243L847 219L806 217L790 288L755 332L656 353H960Z', p[5])
    hill(334, 34, p[6], 0.3)
  }
  if (variant !== 2) {
    box(
      0,
      horizon,
      width,
      height - horizon,
      gradient(horizon, 610, [variant ? '#85bb9f' : '#e2a795', p[8], p[9]]),
    )
    for (let i = 0; i < 1000; i++) {
      const y = rand() * 245
      const x = rand() * width,
        w = rand() * (16 + y * 0.14)
      line(x, horizon + y, x + w, horizon + y, 1 + rand() * 1.5, i % 2 ? p[3] + '45' : p[7] + '47')
    }
    for (let i = 0; i < 185; i++) {
      const y = rand() * 191
      const x = sunX + (rand() - 0.5) * (45 + y * 0.75)
      oval(x, horizon + y, rand() * 18 + 1, rand() * 1.7 + 0.3, p[3] + 'b2')
    }
    if (!variant) {
      path('M0 290Q114 297 178 351L215 371L262 374L293 386H0Z', p[7])
      path('M960 294L888 352L814 379L792 397H960Z', p[7])
    } else {
      path('M960 282Q884 303 777 379L669 402L692 412H960Z', p[7])
      for (let i = 0; i < 60; i++) {
        const x = 735 + rand() * 250
        tree(x, 408 - (x - 735) * 0.28, rand() * 102 + 16, p[7])
      }
    }
  } else {
    path('M0 320Q224 450 553 359T960 317V640H0Z', p[7])
    path('M0 410Q312 322 609 436T960 411V640H0Z', '#c46265')
    path('M0 384Q312 366 609 448T960 411V640H0Z', p[8])
    path('M0 502Q112 553 545 433T960 392V640H0Z', p[7])
  }
  const shade = p[9]
  path('M0 447Q135 444 222 537T530 594L570 620H0Z', shade)
  path('M960 476Q910 473 842 526T511 606L960 622Z', shade)
  if (variant === 1) {
    for (let i = 0; i < 30; i++) {
      const x = rand() * 245
      tree(x, 463 + x * 0.45, rand() * 175 + 75, shade)
    }
    for (let i = 0; i < 17; i++) tree(823 + rand() * 160, 574, rand() * 190 + 65, shade)
  } else {
    for (let i = 0; i < 90; i++) {
      const left = i % 2 === 0
      const offset = rand() * 242
      const x = left ? offset : 960 - offset
      const y = (left ? 469 : 496) + offset * 0.42 + rand() * 55
      const h = 12 + rand() * (45 + (242 - offset) * 0.35)
      c.save()
      c.translate(x, y)
      c.rotate(rand() * 1.25 - 0.625)
      c.scale(h / 100, h / 100)
      path('M0 0Q-16 -57 0 -100Q12 -56 0 0Z', shade)
      if (i % 4 === 0) {
        oval(0, -95, 5, 11, '#eb8163')
        oval(-6, -86, 4, 10, '#ce5656')
      }
      c.restore()
    }
  }
  for (let i = 0; i < 24000; i++) {
    const x = rand() * width,
      y = rand() * height
    box(x, y, 1, 1, i % 2 ? '#ffffff19' : '#15173013')
  }
  return canvas
}

function boat(c, x, y, scale, body) {
  const { path, line } = body
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  line(0, 0, 0, -103, 2, '#302b47')
  path('M-3 -99Q-53 -44 -42 -13L-3 -13Z', '#fff2c9')
  path('M4 -85L38 -13L4 -17Z', '#ff8664')
  path('M-49 -7L43 -7L29 3H-35Z', '#252b46')
  path(
    'M-46 6L34 7L-29 11L31 16L-12 20L19 25L-31 28L-3 33L-28 37L15 34L-4 30L23 26L0 22L37 19L-5 12L49 7Z',
    '#f8c39378',
  )
  c.restore()
}
function balloon(c, x, y, scale, body) {
  const { path, line, box } = body
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  path('M-12 4C-19 -15 -63 -34 -63 -83A63 63 0 0 1 63 -83C63 -35 20 -15 12 4Z', '#ffe0a2')
  path('M-9 4C-15 -25 -34 -49 -34 -85Q-34 -139 0 -146Q34 -139 34 -85C34 -49 13 -25 9 4Z', '#c95351')
  path('M-3 4Q-15 -102 0 -146Q15 -102 3 4Z', '#f78e62')
  line(-9, 2, -6, 16, 2, '#35253f')
  line(9, 2, 6, 16, 2, '#35253f')
  box(-9, 15, 18, 10, '#35253f')
  c.restore()
}

export function paint(canvas, variant) {
  canvas.width = width
  canvas.height = height
  const layer = background(variant)
  const body = painter(canvas)
  const { c } = body
  function frame(t) {
    c.drawImage(layer, 0, 0)
    if (variant === 2) {
      balloon(c, 325 + Math.sin(t * 0.12) * 14, 250 + Math.sin(t * 0.48) * 7, 0.9, body)
      balloon(c, 467 + Math.cos(t * 0.18) * 19, 282 + Math.cos(t * 0.54) * 4, 0.41, body)
    } else {
      boat(c, 505 + Math.sin(t * 0.13) * 52, 463 + Math.sin(t * 1.6) * 2, 1.08, body)
      boat(c, 371 + Math.cos(t * 0.15) * 33, 404 + Math.cos(t * 1.8) * 1.5, 0.51, body)
      for (let i = 0; i < 80; i++) {
        const x = ((i * 167.4 + Math.sin(i + t) * 7) % 900) + 30
        const y = 368 + ((i * 101.3) % 128)
        c.globalAlpha = Math.max(0, Math.sin(t * 2 + i * 31)) * 0.7
        body.oval(x, y, 2 + (i % 8), 1, '#ffefb0')
      }
      c.globalAlpha = 1
    }
    for (let i = 0; i < 6; i++) {
      const x = (variant === 1 ? 555 : 236) + 44 * i + ((t * 9) % 138)
      const y = (variant === 1 ? 86 : 151) + Math.sin(i * 2.7) * 31 - Math.sin(t * 0.48 + i) * 7
      c.save()
      c.translate(x, y)
      c.scale(0.65 + (i % 3) * 0.17, 1)
      const wing = -7 + Math.sin(t * 2.4 + i * 3) * 4
      c.strokeStyle = variant === 2 ? '#ffe9c3' : '#392f4b'
      c.lineWidth = 2.4
      c.beginPath()
      c.moveTo(-14, wing)
      c.quadraticCurveTo(-4, wing, 0, 2)
      c.quadraticCurveTo(4, wing, 14, wing)
      c.stroke()
      c.restore()
    }
  }
  frame(0)
  return frame
}

export function virtualCamera(variant) {
  const canvas = document.createElement('canvas')
  const frame = paint(canvas, variant)
  if (!canvas.captureStream) throw Error('capture')
  const stream = canvas.captureStream(12)
  const [track] = stream.getVideoTracks()
  if (track && 'contentHint' in track) track.contentHint = 'detail'
  const start = performance.now()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const timer = setInterval(
    () => frame(reduced ? 0 : (performance.now() - start) / 1000),
    1000 / 12,
  )
  return {
    stream,
    stop() {
      clearInterval(timer)
      for (const track of stream.getTracks()) track.stop()
    },
  }
}
