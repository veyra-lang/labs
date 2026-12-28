import { loomPanel } from './draft.mjs'
import {
  surface,
  rng,
  download,
  rect,
  txt,
  title,
  mono,
  line,
  saveCanvas,
  within,
} from '../paint.mjs'
const palettes = [
  ['#a4233a', '#fae6b8'],
  ['#182b4b', '#bad8e6'],
  ['#21211d', '#d5d335'],
  ['#33453a', '#f69660'],
]
const dark = '#342028',
  paper = '#f7efdf'
const bit = (a, i) => (a[i >> 5] >>> (i & 31)) & 1
export default function make(app) {
  document.body.classList.add('loom')
  const { a, e, get, tr, g } = app
  let colors = 0,
    preset = 0,
    mirror = false,
    size = 20,
    x = 0,
    y = 0,
    rev = -1,
    dirty = true,
    painting = false,
    value = 1,
    last = -1,
    unit = 24
  let tex,
    history = []
  const swatch = surface(1536, 1536)
  function motif() {
    const pair = palettes[colors]
    const p = surface(unit * 16, unit * 16)
    const v = p.createImageData(p.canvas.width, p.canvas.height),
      r = rng(7847)
    const yarn = pair.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)))
    const yarnAt = (i, j) => bit(a.warp, (j & 15) * 16 + (i & 15))
    const row = p.canvas.width
    for (let j = 0; j < row; j++)
      for (let i = 0; i < row; i++) {
        const tx = (i + 0.5) / unit,
          ty = (j + 0.5) / unit,
          bx = tx | 0,
          by = ty | 0
        const up = yarnAt(bx, by)
        const u = up ? tx : ty,
          vary = up ? ty : tx
        const center = u - Math.floor(u) - 0.5
        const along = vary - Math.floor(vary)
        const edge = along > 0.5 ? 1 : -1
        const over = yarnAt(bx + (up ? 0 : edge), by + (up ? edge : 0)) === up
        const side = over ? 1 : 1 - 0.39 * (Math.abs(along - 0.5) * 2) ** 2
        const twist =
          0.075 * Math.cos(21.3 * (vary + u) + 4 * Math.sin(u * 2.7)) +
          0.04 * Math.cos(94 * (u + 0.23 * vary))
        const weight =
          (Math.sqrt(Math.max(0, 1.02 - 3.98 * center * center)) * 0.69 +
            0.36 +
            twist +
            r() * 0.13 -
            0.05) *
          side
        const pixel = (j * row + i) * 4
        for (let k = 0; k < 3; k++) v.data[pixel + k] = yarn[1 - up][k] * weight
        v.data[pixel + 3] = 255
      }
    p.putImageData(v, 0, 0)
    tex = p.canvas
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) swatch.drawImage(tex, j * 384, i * 384)
  }
  function csv() {
    const lines = Array.from({ length: 16 }, (_, j) =>
      Array.from({ length: 16 }, (_, i) => bit(a.warp, j * 16 + i)).join(','),
    )
    download(lines.join('\r\n') + '\r\n', 'drawdown.csv', 'text/csv')
  }
  function remember() {
    if (history.length >= 80) history.shift()
    history.push({
      warp: a.warp.slice(),
      preset,
      shafts: get('shafts'),
      automatic: get('automatic'),
      threading: a.threading.slice(),
    })
    undo.disabled = false
  }
  const choices = (ru, en) => {
    const labels = app.labels(ru, en)
    return labels.map((_, i) => [i, () => labels[i]])
  }
  const choice = app.select(
    'pattern',
    choices(
      ['Ромбы', 'Саржа', 'Рогожка', 'Сатин', 'Полотно', 'Крест'],
      ['Diamonds', 'Twill', 'Basket', 'Satin', 'Plain', 'Cross'],
    ),
    v => {
      remember()
      preset = +v
      e.pattern(preset)
    },
  )
  const custom = new Option('', -1)
  app.localize(() => {
    custom.textContent = tr('Свой узор', 'Custom')
  })
  custom.disabled = true
  choice.add(custom)
  const customize = () => {
    preset = -1
    choice.value = '-1'
  }
  const dye = app.select(
    'dye',
    choices(['Марена', 'Индиго', 'Лайм', 'Глина'], ['Madder', 'Indigo', 'Lime', 'Clay']),
    v => {
      colors = +v
      dirty = true
    },
  )
  const symmetry = app.button(
    'mirror',
    () => tr('Зеркало', 'Mirror'),
    b => {
      mirror = !mirror
      b.classList.toggle('active', mirror)
      b.setAttribute('aria-pressed', String(mirror))
    },
  )
  app.localize(() => {
    choice.setAttribute('aria-label', tr('Узор', 'Pattern'))
  })
  app.localize(() => {
    dye.setAttribute('aria-label', tr('Цвета нитей', 'Thread colours'))
  })
  const zoom = app.select(
    'zoom-grid',
    choices(
      ['Вся сетка', 'Верх слева', 'Верх справа', 'Низ слева', 'Низ справа'],
      ['Full grid', 'Top left', 'Top right', 'Lower left', 'Lower right'],
    ),
    () => {
      painting = false
      dirty = true
    },
  )
  app.localize(() => {
    zoom.setAttribute('aria-label', tr('Увеличить часть узора', 'Zoom into pattern'))
  })
  // The editing window only changes the mapping from touches to the draft.
  // Mirroring and all exports always operate on all 256 crossings.
  const side = () => (zoom.value === '0' ? 16 : 8)
  const left = () => (Number(zoom.value) > 0 && +zoom.value % 2 === 0 ? 8 : 0)
  const top = () => (+zoom.value > 2 ? 8 : 0)
  app.button(
    'invert',
    () => tr('Инверсия', 'Invert'),
    () => {
      remember()
      e.invert()
      customize()
    },
  )
  const undo = app.button(
    'undo',
    () => tr('Назад', 'Undo'),
    () => {
      if (!history.length) return
      const before = history.pop()
      preset = before.preset
      choice.value = preset
      a.warp.set(before.warp)
      a.threading.set(before.threading)
      e.shafts.value = before.shafts
      e.automatic.value = before.automatic
      undo.disabled = !history.length
      e.inspect()
    },
  )
  const limit = app.range(
    'limit',
    () => tr('Протяжка', 'Float limit'),
    2,
    12,
    5,
    1,
    v => {
      e.limit.value = v
      e.inspect()
    },
  )
  app.button(
    'draft-open',
    () => tr('План станка', 'Lift plan'),
    loomPanel(app, { remember, customize, palette: () => palettes[colors] }),
    'action',
  )
  app.button('csv', 'CSV ↓', csv)
  app.button('png', 'PNG ↓', () => {
    draw()
    saveCanvas(swatch.canvas, 'handloom')
  })
  function reset() {
    colors = 0
    preset = 0
    e.loom(4)
    mirror = false
    history = []
    undo.disabled = true
    dirty = true
    choice.value = dye.value = zoom.value = '0'
    limit.update(5)
    e.limit.value = 5
    symmetry.classList.remove('active')
    symmetry.setAttribute('aria-pressed', 'false')
    e.pattern(0)
  }
  function draw() {
    if (!dirty && get('revision') === rev) return
    dirty = false
    rev = get('revision')
    motif()
    const { w, h, phone } = app
    const palette = palettes[colors]
    rect(g, 0, 0, w, h, paper)
    const width = phone ? Math.min(w - 78, (h - 138) * 0.81) : Math.min(h - 186, (w - 211) * 0.5)
    const count = side()
    size = width / count
    x = phone ? (w - width) / 2 : w * 0.5 - width - 71
    y = phone ? 57 : (h - width) / 2
    const mx = phone ? x : w * 0.5 + 49,
      my = phone ? y + width + 64 : y
    const sw = phone ? width : width + 20,
      sh = phone ? h - my - 53 : width
    title(
      g,
      count === 16 ? tr('Переплетение', 'Drawdown') : tr('Часть 8 × 8', 'Detail 8 × 8'),
      x,
      y - (phone ? 28 : 51),
      phone ? 21 : 34,
      dark,
    )
    const capacity = get('required') + ' / ' + get('shafts')
    const status = get('clashes') ? '   × ' + get('clashes') : ''
    mono(
      g,
      tr('Рам ', 'Shafts ') + capacity + status,
      x + width,
      y - (phone ? 25 : 50),
      phone ? 14 : 15,
      get('clashes') ? '#9c2440' : dark,
      'right',
    )
    title(g, tr('Образец', 'Cloth'), mx, my - (phone ? 29 : 51), phone ? 22 : 34, dark)
    for (let j = 0; j < 2; j++)
      rect(g, mx + sw - 54 + 28 * j, my - (phone ? 40 : 63), 23, 23, palette[j], 12, '#48302266')
    for (let j = 0; j < count; j++) {
      if (j % 2 === 0 || count === 8)
        mono(g, top() + j + 1, x - 10, y + (j + 0.5) * size, phone ? 14 : 12, dark, 'right')
      for (let i = 0; i < count; i++) {
        const u = x + i * size,
          v = y + j * size
        const k = 16 * (top() + j) + left() + i
        rect(g, u, v, size - 1, size - 1, palette[1 - bit(a.warp, k)], 0, '#2c201933', 0.64)
        if (bit(a.amended, k)) {
          line(
            g,
            [
              [u + 2, v + 2],
              [u + size - 3, v + size - 3],
            ],
            '#ee7d1e',
            2.2,
          )
          line(
            g,
            [
              [u + size - 3, v + 2],
              [u + 2, v + size - 3],
            ],
            '#ee7d1e',
            2.2,
          )
        }
        if (bit(a.warnings, k))
          rect(
            g,
            u + size * 0.315,
            v + size * 0.315,
            size * 0.37,
            size * 0.37,
            '#02b3cc',
            2,
            dark,
            1,
          )
      }
    }
    rect(g, x - 2, y - 2, width + 3, width + 3, null, 0, dark, 1)
    g.save()
    g.shadowColor = '#210d103b'
    g.shadowBlur = 15
    g.shadowOffsetY = 6
    rect(g, mx, my, sw, sh, dark)
    g.restore()
    g.save()
    g.beginPath()
    g.rect(mx, my, sw, sh)
    g.clip()
    g.drawImage(swatch.canvas, mx, my, sw, sw)
    for (let offset = sw; offset < sh; offset += sw)
      g.drawImage(swatch.canvas, mx, my + offset, sw, sw)
    g.restore()
    for (let i = 0; i < 64; i++) {
      const u = mx + ((i + 0.5) * sw) / 64
      line(
        g,
        [
          [u, my + sh],
          [u + 2 * Math.sin(i), my + sh + 6 + 3 * Math.sin(i * 7.7)],
        ],
        palette[0],
        Math.max(1, sw / 114),
      )
    }
    const warn = get('full')
      ? tr('Нить без зацепления', 'Unbound thread')
      : get('broken')
        ? get('broken') + tr(' пересечений в зоне риска', ' flagged crossings')
        : tr('В пределах лимита', 'Within limit')
    const report =
      tr('Макс. протяжка ', 'Longest float ') + get('longest') + (get('full') ? '+' : '')
    if (phone) mono(g, report + ' · ' + warn, w / 2, h - 21, 14, dark, 'center')
    else {
      txt(
        g,
        tr(
          get('clashes')
            ? '× Исправь заправку в плане станка.'
            : 'Рисуй по сетке. Тёмная клетка поднимает нить.',
          get('clashes')
            ? '× Open Lift plan to resolve the threading.'
            : 'Click or drag. A dark square lifts the warp.',
        ),
        x,
        y + width + 50,
        15,
        dark,
      )
      mono(g, report + '    /    ' + warn, mx, my + sh + 50, 14, get('broken') ? '#9c2440' : dark)
    }
  }
  function move(p) {
    const count = side()
    app.c.style.cursor = within(p, x, y, size * count, size * count) ? 'crosshair' : 'default'
    if (!painting) return
    const i = Math.floor((p.x - x) / size) + left(),
      j = Math.floor((p.y - y) / size) + top()
    if (i < left() || i >= left() + count || j < top() || j >= top() + count || last === i + j * 16)
      return
    const u = last < 0 ? i : last % 16
    const v = last < 0 ? j : Math.floor(last / 16)
    const steps = Math.max(1, Math.abs(i - u), Math.abs(j - v))
    for (let k = 1; k <= steps; k++) {
      e.flip(
        Math.round(u + ((i - u) * k) / steps),
        Math.round(v + ((j - v) * k) / steps),
        value,
        mirror,
      )
    }
    last = i + j * 16
  }
  reset()
  return {
    language() {
      dirty = true
    },
    draw,
    reset,
    get grid() {
      return { x, y, size, count: side(), left: left(), top: top() }
    },
    resize() {
      dirty = true
    },
    press(p) {
      if (!within(p, x, y, size * side() - 0.001, size * side() - 0.001)) return
      remember()
      customize()
      last = -1
      painting = true
      value = !bit(
        a.warp,
        left() + Math.floor((p.x - x) / size) + 16 * (top() + Math.floor((p.y - y) / size)),
      )
      move(p)
    },
    move,
    release() {
      painting = false
    },
  }
}
