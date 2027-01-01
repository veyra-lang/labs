// Small orthographic illustrations use the game's own breakable vocabulary.
// No second WebGL context or offscreen game scene just to populate the tray.
const white = '#fffdf1',
  charcoal = '#151d25',
  yellow = '#ffcf19',
  orange = '#fa5d1e',
  wood = '#cf9352',
  dark = '#88502c',
  green = '#4d9a50'
export function thumbnail(canvas, kind, w, h, ratio) {
  const ctx = canvas.getContext('2d')
  canvas.width = w * ratio
  canvas.height = h * ratio
  const k = Math.min(w / 82, h / 49) * ratio
  ctx.setTransform(k, 0, 0, k, (w * ratio) / 2, (h * ratio) / 2 + 5 * k)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const poly = (color, ...pts) => {
    ctx.beginPath()
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  const disc = (x, y, a, b, color) => {
    ctx.beginPath()
    ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  const rect = (x, y, ww, hh, c) => {
    ctx.fillStyle = c
    ctx.fillRect(x, y, ww, hh)
  }
  const box = (x, y, ww, hh, c, top, side, d = 3) => {
    rect(x, y, ww, hh, c)
    poly(top, x, y, x + d * 2, y - d, x + ww + d * 2, y - d, x + ww, y)
    poly(side, x + ww, y, x + ww + 2 * d, y - d, x + ww + 2 * d, y + hh - d, x + ww, y + hh)
  }
  const ball = (x, y, r, shade, top) => {
    disc(x, y, r, r, shade)
    disc(x - r * 0.18, y - r * 0.2, r * 0.79, r * 0.77, top)
  }
  const parcel = (x, y, ww, hh, gift = false) => {
    box(
      x,
      y,
      ww,
      hh,
      gift ? '#d73144' : wood,
      gift ? '#ff5458' : '#f2ba73',
      gift ? '#8e2533' : dark,
    )
    rect(x + ww * 0.42, y, ww * 0.17, hh, gift ? yellow : '#f3daac')
    poly(
      gift ? '#ffef86' : '#fff3b8',
      x + ww * 0.42,
      y,
      x + ww * 0.42 + 6,
      y - 3,
      x + ww * 0.59 + 6,
      y - 3,
      x + ww * 0.59,
      y,
    )
    if (gift) rect(x, y + hh * 0.42, ww, 3, yellow)
    else rect(x + ww - 7, y + hh * 0.45, 5, 4, white)
  }
  const arrow = (x, flip) => {
    ctx.save()
    ctx.translate(x, -10)
    if (flip) ctx.scale(-1, 1)
    poly(charcoal, -7, -6, 0, -6, 7, 0, 0, 6, -7, 6, 0, 0)
    ctx.restore()
  }
  disc(1, 13, 28, 4.5, '#020b1566')
  switch (kind) {
    case 'pad':
      box(-24, -6, 39, 19, charcoal, '#354350', '#0a1419', 6)
      for (const y of [1, 9])
        poly('#ebff00', -21, y, -4, y - 6, 13, y, 13, y + 4, -4, y - 2, -21, y + 4)
      break
    case 'cone':
      box(-19, 7, 28, 4, '#b82f0b', '#e34413', '#872811', 6)
      poly(orange, -12, 6, -2, -21, 3, -21, 12, 6)
      disc(0, 6, 12, 3, orange)
      poly(white, -8, -4, -6, -10, 7, -10, 9, -4)
      disc(0, -4, 8.5, 2, white)
      disc(0.5, -21, 2.4, 1, '#a3310d')
      break
    case 'bin':
    case 'drum': {
      const bin = kind === 'bin',
        base = bin ? '#8696aa' : orange,
        shade = bin ? '#536873' : '#bf3c18'
      disc(0, 9, 13, 4, shade)
      rect(-13, -17, 26, 26, base)
      rect(4, -17, 9, 26, shade)
      for (const y of [-12, 0]) {
        rect(-13, y, 26, 5, bin ? '#abbcc7' : white)
        rect(4, y, 9, 5, bin ? '#748591' : '#c5d2dc')
      }
      disc(0, -17, 13 + (bin ? 2 : 0), 4, bin ? '#cbd6e2' : '#ff9963')
      if (bin) box(-4, -21, 6, 3, '#536873', '#9cabb7', '#394751', 1)
      break
    }
    case 'sign':
    case 'signLeft':
    case 'barrier': {
      const sign = kind !== 'barrier'
      for (const x of [-19, 17]) {
        box(x - 4, 10, 10, 3, charcoal, '#4b5662', '#202a36', 2)
        rect(x, -9, 3, 20, sign ? '#acb7c3' : '#dbd7bd')
      }
      box(-28, sign ? -18 : -11, 52, sign ? 17 : 12, sign ? yellow : white, '#fff0b2', '#977232', 2)
      if (sign) for (const x of [-18, -2, 14]) arrow(x, kind === 'signLeft')
      else
        for (const x of [-27, -15, -3, 9]) poly('#fa4224', x, -11, x + 7, -11, x + 13, 1, x + 6, 1)
      break
    }
    case 'flag':
      box(-8, 10, 14, 3, charcoal, '#555f64', '#0d1820', 2)
      rect(-6, -22, 2.5, 33, white)
      poly('#fa370d', -4, -21, 9, -24, 26, -21, 26, -6, 8, -9, -4, -6)
      poly('#ff901b', -4, -21, 9, -24, 9, -9, -4, -6)
      rect(9, -16, 17, 3, white)
      break
    case 'lantern':
      box(-9, 10, 12, 3, charcoal, '#667485', '#0c131c', 3)
      rect(-4, -8, 5, 19, '#111b22')
      rect(-11, -18, 19, 12, yellow)
      rect(-9, -18, 15, 9, '#fff5a0')
      for (const x of [-12, -3, 6]) rect(x, -19, 2.5, 13, charcoal)
      rect(-12, -7, 21, 3, charcoal)
      poly('#495766', -16, -18, -4, -25, 11, -18)
      rect(-16, -19, 27, 2, charcoal)
      disc(-2, -24, 2, 2, yellow)
      break
    case 'gifts':
    case 'parcels':
      parcel(-4, -16, 21, 24, kind === 'gifts')
      parcel(-23, -4, 24, 16, kind === 'gifts')
      parcel(7, 0, 12, 13, kind === 'gifts')
      break
    case 'crate':
      box(-19, -14, 29, 27, wood, '#f8bb7b', dark, 5)
      rect(-16, -11, 23, 21, '#a56637')
      poly('#eaae69', -17, 8, 5, -12, 8, -9, -14, 11)
      poly('#eaae69', -16, -12, 8, 8, 6, 11, -18, -9)
      break
    case 'fruit':
    case 'planter':
      box(-25, 0, 44, 13, wood, '#f1b969', dark, 4)
      rect(-24, 5, 42, 2, dark)
      for (const x of [-22, 13]) rect(x, 0, 4, 12, '#e8ac6d')
      for (let i = 0; i < 6; i++) {
        const fruit = kind === 'fruit',
          red = i % 2
        ball(
          i * 7.2 - 19,
          i % 2 ? -3 : -6,
          fruit ? 5 : 8,
          fruit ? (red ? '#b72921' : '#c65d17') : '#294c34',
          fruit ? (red ? '#fd5342' : '#ffb326') : red ? '#76b955' : '#519747',
        )
      }
      break
    case 'pallet':
    case 'fence':
      for (const y of [-10, 5]) box(-27, y, 52, 4, dark, wood, '#773c1e', 1)
      for (let i = 0; i < 6; i++) {
        const x = i * 9 - 26
        box(x, -12, 6, 25, wood, '#ffcd8f', '#9d673c', 0.8)
        if (kind === 'fence') poly('#f8b96c', x, -12, x + 3, -18, x + 6, -12)
        for (const y of [-8, 7]) disc(x + 3, y, 1, 1, dark)
      }
      if (kind === 'pallet') for (const y of [-10, 5]) rect(-28, y, 56, 5, '#dea164')
      break
    case 'hay':
      box(-22, -9, 35, 20, '#e3a62a', '#ffdb62', '#bb701d', 5)
      for (const x of [-14, 3]) {
        rect(x, -9, 4, 20, '#895632')
        poly('#b87c34', x, -9, x + 10, -14, x + 14, -14, x + 4, -9)
      }
      break
    case 'sandbags':
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 3 - row; i++) {
          const x = i * 17 - 18 + row * 8.5,
            y = 9 - row * 10
          disc(x, y, 10, 6, '#947856')
          disc(x, y - 2, 9, 5, i % 2 ? '#e0c492' : '#c1a679')
        }
      break
    case 'tree':
      rect(-4, -10, 8, 23, dark)
      for (const [y, r] of [
        [9, 18],
        [-1, 14],
        [-10, 10],
      ]) {
        poly('#286346', -r, y, 0, y - 17, r, y)
        poly('#66ab54', -r, y, 0, y - 17, -2, y)
      }
      break
    case 'bush':
      for (const [x, y, r] of [
        [-12, 5, 9],
        [10, 2, 12],
        [-4, -6, 12],
        [-2, 6, 9],
      ])
        ball(x, y, r, '#235d33', x > 0 ? '#76bd53' : green)
      break
    case 'leaves':
      for (let i = 0; i < 28; i++) {
        const y = 12 - i * 0.62,
          x = Math.sin(i * 1.77) * (22 - i * 0.5)
        poly([orange, '#c54d27', '#ffa300', yellow][i % 4], x, y - 5, x + 5, y, x, y + 3, x - 5, y)
      }
      break
    case 'snowman':
      ball(0, 3, 11, '#9cc7d9', white)
      ball(0, -11, 8, '#a3cedc', white)
      rect(-10, -19, 19, 3, charcoal)
      rect(-6, -25, 11, 7, charcoal)
      rect(-9, -6, 18, 3, orange)
      rect(5, -5, 4, 10, orange)
      disc(-4, -12, 1.3, 1.3, charcoal)
      disc(2, -12, 1.3, 1.3, charcoal)
      poly(orange, -1, -11, -1, -8, -9, -9)
      break
    case 'icicles':
      for (const [x, y] of [
        [-15, -9],
        [0, -24],
        [13, -14],
      ]) {
        poly('#69b1d9', x - 8, 12, x, y, x + 8, 12)
        poly('#ddf7fe', x - 8, 12, x, y, x - 1, 12)
      }
      break
    case 'snow':
      for (const [x, y] of [
        [-15, 5],
        [12, 2],
        [-4, -3],
      ])
        ball(x, y, 11, '#96c8e3', white)
      break
  }
}
