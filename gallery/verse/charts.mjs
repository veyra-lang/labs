import { context } from './corpus.mjs'

const size = 396,
  origin = 32,
  span = 352
const gold = '#f9cc7c',
  blue = '#89ddd3',
  cream = '#fff5e0'
export function glyph(value) {
  if (value === ' ') return '·'
  if (value === '\n') return '↵'
  if (value === '\t') return '⇥'
  return value || '�'
}
function mix(from, to, amount) {
  const rgb = from.map((v, i) => Math.round(v + (to[i] - v) * amount))
  return 'rgb(' + rgb.join(',') + ')'
}
export function lookup(event, canvas, count) {
  const bounds = canvas.getBoundingClientRect()
  const x = ((event.clientX - bounds.left) / bounds.width) * size
  const y = ((event.clientY - bounds.top) / bounds.height) * size
  const row = Math.floor(((y - origin) / span) * count)
  const column = Math.floor(((x - origin) / span) * count)
  if (row < 0 || column < 0 || row >= count || column > row) return null
  return { row, column }
}

export function paintMatrix(canvas, vm, { alphabet, head, gradient, row, column, tr }) {
  const n = vm.exports.seen.value
  const c = canvas.getContext('2d')
  const step = span / n
  const weights = gradient ? vm.arrays.attentionGrad : vm.arrays.alignment
  const index = (y, x) => (head * context + y) * context + x
  const symbol = i => glyph(alphabet[vm.arrays.tokens[i]])
  let high = gradient ? 1e-14 : 1
  if (gradient)
    for (let y = 0; y < n; y++)
      for (let x = 0; x <= y; x++) high = Math.max(high, Math.abs(weights[index(y, x)]))
  let picked = column
  if (picked < 0 || picked > row) {
    picked = 0
    for (let i = 1; i <= row; i++)
      if (Math.abs(weights[index(row, i)]) > Math.abs(weights[index(row, picked)])) picked = i
  }
  c.setTransform(canvas.width / size, 0, 0, canvas.height / size, 0, 0)
  c.clearRect(0, 0, size, size)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '500 14px Plex,monospace'
  for (let i = 0; i < n; i++) {
    const at = origin + (i + 0.5) * step
    c.fillStyle = i === picked ? gold : '#c3bfd1'
    c.fillText(symbol(i), at, 14, step - 1)
    c.fillStyle = i === row ? gold : '#c3bfd1'
    c.fillText(symbol(i), 14, at, step - 1)
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const left = origin + x * step,
        top = origin + y * step
      if (x > y) {
        c.fillStyle = '#484254'
        c.beginPath()
        c.arc(left + step / 2, top + step / 2, 1.15, 0, Math.PI * 2)
        c.fill()
        continue
      }
      const value = weights[index(y, x)]
      const amount = Math.sqrt(Math.min(1, Math.abs(value) / high))
      const vivid = gradient ? (value >= 0 ? [255, 145, 88] : [115, 213, 245]) : [255, 209, 127]
      c.fillStyle = mix([60, 55, 83], vivid, amount)
      c.beginPath()
      c.roundRect(left + 1.6, top + 1.6, step - 3.2, step - 3.2, Math.min(5, step * 0.24))
      c.fill()
    }
  if (n >= 12) {
    const x = origin + span * 0.73,
      y = origin + span * 0.23
    c.fillStyle = '#2b2737'
    c.fillRect(x - 73, y - 41, 146, 82)
    c.fillStyle = '#b4afc4'
    c.font = '600 12px Manrope,sans-serif'
    c.fillText(
      gradient ? tr('Градиент связи', 'Score gradient') : tr('Вес связи', 'Attention weight'),
      x,
      y - 19,
    )
    const value = weights[index(row, picked)]
    c.font = '700 21px Title,serif'
    c.fillStyle = gradient ? (value >= 0 ? '#ffad84' : '#85d5f7') : gold
    c.fillText(gradient ? value.toExponential(2) : (100 * value).toFixed(1) + '%', x, y + 11)
  }
  c.lineWidth = 1.1
  c.strokeStyle = '#fff5e098'
  c.beginPath()
  c.roundRect(origin - 0.3, origin + row * step - 0.3, (row + 1) * step + 0.6, step + 0.6, 5)
  c.stroke()
  c.strokeStyle = cream
  c.lineWidth = 2
  c.beginPath()
  c.roundRect(origin + picked * step + 0.7, origin + row * step + 0.7, step - 1.4, step - 1.4, 5)
  c.stroke()
  return { picked, value: weights[index(row, picked)], from: symbol(row), to: symbol(picked) }
}

export function paintLoss(canvas, history, tr) {
  const c = canvas.getContext('2d')
  const w = 540,
    h = 112,
    left = 35,
    right = 7,
    top = 10,
    bottom = 20
  const width = w - left - right,
    height = h - top - bottom
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  c.clearRect(0, 0, w, h)
  c.font = '500 10px Plex,monospace'
  c.textBaseline = 'middle'
  c.textAlign = 'right'
  if (!history.length) {
    c.fillStyle = '#c9c4d2'
    c.textAlign = 'center'
    c.font = '600 15px Manrope,sans-serif'
    c.fillText(
      tr('Откройте исходный текст для оценки', 'Open the original text to evaluate'),
      w * 0.5,
      h * 0.5,
    )
    return
  }
  const maxY = Math.max(
    1,
    Math.ceil(Math.max(...history.map(row => Math.max(row.train, row.held))) * 1.02),
  )
  const first = history[0].step,
    last = history.at(-1).step
  const X = value => left + (width * (value - first)) / Math.max(1, last - first)
  const Y = value => top + height * (1 - value / maxY)
  for (let i = 0; i <= 4; i++) {
    const y = top + (height * i) / 4
    c.fillStyle = '#4a4556'
    c.fillRect(left, y, width, 0.7)
    if (i % 2 === 0) {
      c.fillStyle = '#beb8ce'
      c.fillText(String(maxY * (1 - i / 4)), left - 9, y)
    }
  }
  c.textAlign = 'left'
  c.fillStyle = '#beb8ce'
  c.fillText(String(first), left, h - 7)
  if (last !== first) {
    c.textAlign = 'right'
    c.fillText(String(last), w - right, h - 7)
  } else {
    c.textAlign = 'center'
    c.font = '600 15px Manrope,sans-serif'
    c.fillStyle = '#ded9e9'
    c.fillText(
      tr('Запустите обучение, чтобы увидеть кривые', 'Start training to see both curves'),
      w / 2,
      h / 2,
    )
  }
  for (const [key, stroke] of [
    ['train', gold],
    ['held', blue],
  ]) {
    c.lineJoin = c.lineCap = 'round'
    c.lineWidth = 2
    c.strokeStyle = stroke
    c.beginPath()
    for (const entry of history) c.lineTo(X(entry.step), Y(entry[key]))
    c.stroke()
    c.fillStyle = stroke
    c.beginPath()
    c.arc(X(last), Y(history.at(-1)[key]), 3.2, 0, Math.PI * 2)
    c.fill()
  }
}
