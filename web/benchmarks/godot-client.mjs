import { instantiate } from '../../src/index.mjs'
import { multiplier } from './standings.mjs'

const { data, entries, rows, wasm } = __STUDY__
const $ = id => document.getElementById(id)
const vm = instantiate(Uint8Array.from(atob(wasm), c => c.charCodeAt(0)))
const canvas = $('gd-canvas')
const fmt = (n, d = 2) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const time = n => fmt(n / 1000, 3) + ' µs'
let active = rows.findIndex(r => location.hash === '#' + r.id)
if (active < 0) active = 1
let mode = 2
const factory = (tag, content = '', style = '') => {
  const n = document.createElement(tag)
  n.textContent = content
  n.className = style
  return n
}
function decision(i) {
  const row = rows[i]
  const [low, high] = mode === 2 ? row.checked : row.ci
  const winner = low > 1 ? 'Veyra' : high < 1 ? 'GDScript' : 'Too close'
  const ratio = row.medians[0] / row.medians[mode]
  return { winner, low, high, factor: Math.max(ratio, 1 / ratio) }
}
function draw() {
  const first = rows[0].medians[mode]
  const batch = rows[1].medians[mode]
  $('gd-budget').textContent =
    mode === 2
      ? 'Each call gets a limit of three million execution units. The game checks the budget at function entries and in loops.'
      : 'This build uses trusted code with no execution budget. Array bounds and arithmetic traps still apply.'
  $('gd-outcome').textContent =
    `Calling Veyra 4,096 times took ${time(first)}. One call with the same data already in memory took ${time(batch)}. Both returned ${fmt(data.answers[3][0])}.`
  for (const button of document.querySelectorAll('[data-cost]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.cost) === mode))
  if (!$('gd-table').children.length) {
    for (const [i, [name]] of entries.entries()) {
      const button = factory('button')
      button.type = 'button'
      button.setAttribute('aria-controls', 'gd-case')
      button.append(factory('span', name, 'gd-name'))
      for (let k = 0; k < 2; k++) {
        const cell = factory('span', '', 'gd-time')
        cell.append(factory('small', k ? 'Veyra' : 'GDScript'), factory('b'), factory('i'))
        button.append(cell)
      }
      button.append(factory('span', '', 'gd-fast'))
      button.onclick = () => {
        active = i
        history.replaceState(null, '', '#' + rows[i].id)
        draw()
        $('gd-case').focus({ preventScroll: true })
        $('gd-case').scrollIntoView({ block: 'start' })
      }
      $('gd-table').append(button)
    }
  }
  rows.forEach((row, i) => {
    const button = $('gd-table').children[i]
    button.setAttribute('aria-pressed', String(i === active))
    const times = [row.medians[0], row.medians[mode]]
    const max = Math.max(...times)
    for (const [k, elapsed] of times.entries()) {
      const cell = button.children[k + 1]
      cell.querySelector('b').textContent = time(elapsed)
      cell.querySelector('i').style.width = (elapsed * 100) / max + '%'
    }
    const { winner, factor } = decision(i)
    const result = button.lastElementChild
    result.textContent = winner
    result.className =
      'gd-fast ' + (winner === 'Veyra' ? 'gd-ok' : winner === 'GDScript' ? 'gd-gap' : '')
    if (winner !== 'Too close') result.append(factory('small', multiplier(factor) + ' faster'))
  })
  const { winner, low, high } = decision(active)
  const [title, work] = entries[active]
  $('gd-label').textContent = title
  $('gd-explanation').textContent = work
  $('gd-verdict').textContent =
    (winner === 'Too close' ? 'The lead is uncertain.' : winner + ' took less time.') +
    ' The 95% interval for GDScript time divided by Veyra time was ' +
    fmt(low, 3) +
    ' to ' +
    fmt(high, 3) +
    '.'
  const samples = $('gd-samples')
  samples.replaceChildren()
  data.rows[active].samples.forEach((sample, i) => {
    samples.append(
      factory('strong', data.variants[i] + ' · ' + fmt(sample.batch) + ' tasks per batch'),
    )
    samples.append(factory('p', sample.us.map(v => fmt((v * 1000) / sample.batch, 3)).join('  ')))
  })
  run()
}

function render(index, answer) {
  const { x, y, values } = vm.arrays
  const w = (canvas.width = 960),
    h = (canvas.height = 600)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#19241f'
  ctx.fillRect(0, 0, w, h)
  let caption = ''
  const cold = '#465f55',
    warm = '#fbb774',
    mark = '#a0f1c8'
  if (index === 2) {
    ctx.strokeStyle = mark
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, 140, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 4096; i++) {
      const dx = x[i] - 128,
        dy = y[i] - 128
      ctx.fillStyle = dx * dx + dy * dy < 4900 ? mark : '#77887b'
      ctx.fillRect(w / 2 + dx * 2 - 2, h / 2 + dy * 2 - 2, 4, 4)
    }
    caption = 'The circle encloses ' + fmt(answer) + ' points out of 4,096.'
  } else if (index === 3) {
    let total = 0,
      peak = 0,
      pos = 0
    const history = []
    for (let i = 0; i < 4096; i++) {
      total += x[i] - (i >= 64 ? x[i - 64] : 0)
      history.push(total)
      if (total > peak) {
        peak = total
        pos = i
      }
    }
    const px = i => 30 + (i * 900) / 4095
    const py = n => 560 - (510 * n) / answer
    ctx.strokeStyle = cold
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath()
      ctx.moveTo(30, py((answer * i) / 4))
      ctx.lineTo(930, py((answer * i) / 4))
      ctx.stroke()
    }
    ctx.lineWidth = 2
    ctx.strokeStyle = mark
    ctx.beginPath()
    history.forEach((n, i) => ctx.lineTo(px(i), py(n)))
    ctx.stroke()
    ctx.fillStyle = warm
    ctx.beginPath()
    ctx.arc(px(pos), py(peak), 9, 0, 2 * Math.PI)
    ctx.fill()
    caption = 'The busiest 64 samples end at index ' + fmt(pos) + '.'
    if (peak !== answer) throw Error('The rolling count differs.')
  } else if (index === 4) {
    const score = Array.from({ length: 64 }, (_, i) =>
      x.subarray(0, 64).reduce((sum, n, j) => sum + (n - 128) * (y[64 * i + j] - 128), 0),
    )
    const end = Math.max(...score.map(Math.abs))
    ctx.fillStyle = cold
    ctx.fillRect(32, 299, 896, 2)
    for (let i = 0; i < 64; i++) {
      ctx.fillStyle = i === answer ? warm : mark
      ctx.fillRect(34 + 14 * i, 300, 10, (-score[i] * 256) / end)
    }
    caption = 'Direction ' + answer + ' has the largest score at ' + fmt(score[answer]) + '.'
  } else {
    let cells = values
    if (index < 2) cells = x.map((n, i) => Math.max(0, n - y[i]))
    const peak = Math.max(1, ...cells)
    for (let i = 0; i < cells.length; i++) {
      const t = cells[i] / peak
      ctx.fillStyle = `rgb(${Math.floor(37 + t * 121)},${Math.floor(68 + t * 171)},${Math.floor(58 + t * 134)})`
      ctx.fillRect(224 + (i % 64) * 8, 44 + Math.floor(i / 64) * 8, 8, 8)
    }
    caption =
      index < 2
        ? 'Damage after armour, in input order. Brighter cells took more damage.'
        : 'The 4,096 new positions, with brighter cells for larger values.'
    if (index === 5) {
      let i = 4095,
        cost = 0
      ctx.strokeStyle = '#ffae52'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 6
      ctx.beginPath()
      while (true) {
        cost += x[i] + 1
        ctx.lineTo(228 + (i % 64) * 8, 48 + Math.floor(i / 64) * 8)
        if (!i) break
        i -= i < 64 ? 1 : i % 64 === 0 || values[i - 64] < values[i - 1] ? 64 : 1
      }
      ctx.stroke()
      if (cost !== answer) throw Error('The path does not match the recorded cost.')
      caption = 'One cheapest path runs from the top left to the bottom right.'
    }
  }
  $('gd-caption').textContent = caption
}
function run() {
  const index = Number($('gd-seed').value)
  let seed = data.seeds[index]
  const next = () => (seed = (seed * 48271) % 2147483647) & 255
  const { x, y } = vm.arrays
  for (let i = 0; i < 4096; i++) {
    x[i] = next()
    y[i] = next()
  }
  const task = rows[active].id
  const answer =
    task === 'boundary'
      ? x.reduce((n, v, i) => n + vm.exports.cost(v, y[i]), 0)
      : vm.call(task === 'transfer' ? 'move' : task)
  const expected = data.answers[index][active]
  const result = $('gd-result')
  if (answer !== expected) {
    canvas.hidden = true
    result.textContent = 'The browser returned ' + answer + '. Expected ' + expected + '.'
    $('gd-caption').textContent = ''
    return
  }
  canvas.hidden = false
  render(active, answer)
  result.textContent =
    'Matched Godot. ' +
    entries[active][2].replace(/^./, c => c.toUpperCase()) +
    ' = ' +
    fmt(answer) +
    '.'
  result.dataset.answer = String(answer)
}
$('gd-seed').value = '3'
$('gd-seed').onchange = run
$('gd-run').onclick = run
for (const button of document.querySelectorAll('[data-cost]'))
  button.onclick = () => {
    mode = Number(button.dataset.cost)
    draw()
  }
draw()
if (location.hash === '#' + rows[active].id) $('gd-case').scrollIntoView()
