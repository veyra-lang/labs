import { clamp, surface } from '../paint.mjs'

const spectrum = [
  [12, 16, 30],
  [24, 27, 51],
  [57, 46, 99],
  [128, 82, 169],
  [218, 114, 141],
  [255, 168, 91],
  [255, 246, 170],
]
const before = '#ffae74',
  after = '#8fe4cb',
  purple = '#c0b1fd'
const frequency = f => (360 - f) / 340
function canvas(node, ratio) {
  const w = Math.max(1, node.clientWidth),
    h = Math.max(1, node.clientHeight)
  node.width = Math.round(w * ratio)
  node.height = Math.round(h * ratio)
  const g = node.getContext('2d')
  g.scale(ratio, ratio)
  return { g, w, h }
}

export function meters(app, offset = () => 0) {
  const { a, get, $, tr } = app
  const chart = surface(192, 171)

  function prepare() {
    const map = chart.createImageData(192, 171)
    for (const [j, db] of a.water.entries()) {
      const x = Math.floor(j / 171),
        y = 170 - (j % 171)
      const value = clamp((db + 76) / 63) * (spectrum.length - 1)
      const lo = Math.floor(value),
        hi = Math.min(spectrum.length - 1, lo + 1),
        weight = value - lo
      const pixel = 4 * (x + y * 192)
      for (let c = 0; c < 3; c++)
        map.data[pixel + c] = spectrum[lo][c] * (1 - weight) + spectrum[hi][c] * weight
      map.data[pixel + 3] = 255
    }
    chart.putImageData(map, 0, 0)
  }

  function record() {
    const { g, w, h } = canvas($('waterline'), app.ratio)
    g.drawImage(chart.canvas, 0, 0, w, h)
    g.fillStyle = '#cec2f01f'
    for (const f of [60, 120, 180, 240, 300]) g.fillRect(0, h * frequency(f), w, 1)
    for (let i = 1; i < 8; i++) g.fillRect((w * i) / 8, 0, 1, h)
    ticks()
  }
  function ticks() {
    const ticks = $('timeTicks')
    for (let i = 0; i <= 4; i++) {
      const label = ticks.children[i] ?? document.createElement('span')
      label.textContent =
        String(+(offset() + (i * get('length')) / 96000).toFixed(offset() >= 100 ? 0 : 2)) +
        (i === 4 ? tr(' с', ' s') : '')
      if (!label.parentNode) ticks.append(label)
    }
  }

  function patch(region, hover) {
    const { g, w, h } = canvas($('brushPaint'), app.ratio)
    const n = get('length')
    const lo = region?.lo ?? get('first'),
      hi = region?.hi ?? get('last')
    const x = (lo * w) / n,
      right = (hi * w) / n
    const focus = region?.center ?? get('hz')
    const band = region?.band ?? get('width')
    const color = region ? '#ffebc1' : after
    g.fillStyle = '#090b1655'
    g.fillRect(0, 0, x, h)
    g.fillRect(right, 0, w - right, h)
    for (let k = 1; k <= get('harmonics'); k++) {
      if (focus * k > 360) continue
      const b = Math.max(5, (h * band) / 340)
      const y = frequency(focus * k) * h
      const top = y - b * 0.5
      g.fillStyle = region ? '#fff4c530' : '#76ffe71e'
      g.fillRect(x, top, right - x, b)
      g.strokeStyle = k === 1 ? color : color + '9c'
      g.lineWidth = k === 1 ? 1.5 : 1
      g.setLineDash(k === 1 ? [] : [4, 3])
      g.strokeRect(x, top, right - x, b)
      if (k === 1) {
        for (const pos of [x, right]) {
          g.fillStyle = color
          g.fillRect(clamp(pos - 2, 0, w - 4), y - 6, 4, 12)
        }
      }
    }
    g.setLineDash([])
    g.fillStyle = color + '77'
    for (const px of [x, right]) g.fillRect(px, 0, 1, h)
    if (hover) {
      const y = frequency(hover.hz) * h,
        x = (hover.frame * w) / n
      g.fillStyle = '#fffb'
      g.fillRect(x, 0, 1, h)
      g.fillRect(0, y, w, 1)
      const tag =
        (offset() + hover.frame / 24000).toFixed(2) +
        tr(' с  ', ' s  ') +
        hover.hz +
        tr(' Гц', ' Hz')
      g.font = '500 11px Plex,monospace'
      const label = g.measureText(tag).width + 14
      const left = clamp(x + 9, 0, w - label),
        top = clamp(y - 31, 0, h - 19)
      g.fillStyle = '#15172cf0'
      g.fillRect(left, top, label, 19)
      g.fillStyle = '#fff3dd'
      g.fillText(tag, left + 7, top + 14)
    }
  }

  function levels() {
    const { g, w, h } = canvas($('bands'), app.ratio)
    const small = h < 148
    const left = 27,
      right = w - 12,
      top = 6,
      bottom = h - 17
    const X = f => left + ((right - left) * (f - 20)) / 340
    const Y = db => top + clamp((-db - 5) / 90) * (bottom - top)
    g.fillStyle = '#121525'
    g.fillRect(0, 0, w, h)
    g.font = '500 ' + (small ? 10 : 11) + 'px Plex,monospace'
    g.textBaseline = 'middle'
    g.textAlign = 'right'
    for (const db of small ? [-15, -50, -85] : [-15, -30, -45, -60, -75, -90]) {
      g.fillStyle = '#c2b9e425'
      g.fillRect(left, Y(db), right - left, 1)
      g.fillStyle = '#c3bed8'
      g.fillText(db, left - 4, Y(db))
    }
    g.textAlign = 'center'
    for (const f of [20, 60, 120, 180, 240, 300, 360]) {
      const x = X(f)
      g.fillStyle = '#c2b9e417'
      g.fillRect(x, top, 1, bottom - top)
      g.fillStyle = '#c3bed8'
      g.fillText(f, x, h - 7)
    }
    const focus = get('hz')
    for (let j = 1; j <= get('harmonics'); j++) {
      const f = focus * j
      if (f > 360) continue
      const x = X(f),
        b = Math.max(3, ((right - left) * get('width')) / 340)
      g.fillStyle = '#dbcbff27'
      g.fillRect(x - b / 2, top, b, bottom - top)
    }
    for (const [key, color, weight] of [
      ['bin.before', before, 2],
      ['bin.after', after, 1.3],
    ]) {
      const data = a[key]
      g.beginPath()
      for (let i = 0; i < data.length; i++) g.lineTo(X(20 + i), Y(data[i]))
      g.lineWidth = weight
      g.lineJoin = 'round'
      g.strokeStyle = color
      g.stroke()
      g.fillStyle = color
      g.beginPath()
      g.arc(X(focus), Y(data[focus - 20]), small ? 2 : 3.5, 0, 2 * Math.PI)
      g.fill()
    }
  }

  function waveform(mode) {
    const { g, w, h } = canvas($('previewShape'), app.ratio)
    const [key, color] =
      mode === 'input'
        ? ['wave.before', before]
        : mode === 'clean'
          ? ['wave.after', after]
          : ['wave.residual', purple]
    const n = get('length')
    g.fillStyle = '#0f1221'
    g.fillRect(0, 0, w, h)
    g.fillStyle = color + '0d'
    g.fillRect((get('first') / n) * w, 0, ((get('last') - get('first')) / n) * w, h)
    const data = a[key]
    const scale = Math.max(0.15, ...a['wave.before'], ...data)
    g.fillStyle = color
    for (let j = 0; j < data.length; j++) {
      const y = (0.44 * h * data[j]) / scale
      g.fillRect((j * w) / data.length, h * 0.5 - y, Math.max(1, w / data.length), 2 * y + 1)
    }
  }
  function clear() {
    for (const surface of [
      chart.canvas,
      $('waterline'),
      $('brushPaint'),
      $('bands'),
      $('previewShape'),
    ]) {
      const g = surface.getContext('2d')
      g.save()
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, surface.width, surface.height)
      g.restore()
    }
  }
  return { prepare, record, ticks, patch, levels, waveform, clear }
}
