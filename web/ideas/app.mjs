import { compact, frameReader } from './frame.mjs'
import { paint, clamp } from './ink.mjs'
import { scenes } from './scenes.mjs'
const ideas = __EXPERIMENTS__
const $ = id => document.getElementById(id)
const links = [...document.querySelectorAll('#idea-index a')]
const set = (key, v) => ($(key).textContent = v)
const svg = (kind, attrs) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', kind)
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, String(v))
  return s
}
let item, read, frame, scene, lo, hi
let runner = 0
const model = $('model')
const picker = $('picker')
const library = $('catalog')
const narrow = matchMedia('(max-width: 840px)')
const inputs = $('control')
const axisX = n => 4 + ((n - item.min) / (item.max - item.min)) * 632
const axisY = v => (hi === lo ? 75 : 143 - ((v - lo) / (hi - lo)) * 136)
function redraw() {
  if (frame && scene) paint(model, frame, scene)
}
function stop() {
  if (runner) cancelAnimationFrame(runner)
  runner = 0
  set('sweep', 'Sweep range')
  $('value').setAttribute('aria-live', 'polite')
}
function exactValue() {
  const visible = !$('exact').hidden
  $('inspect').setAttribute('aria-expanded', String(visible))
  const label = (visible ? 'Hide' : 'Show') + ' full precision'
  $('inspect').setAttribute('aria-label', compact(frame.answer) + ' · ' + label)
  if (visible) {
    const lines = ['main(' + frame.n + ') = ' + String(frame.answer)]
    for (const [name, value] of Object.entries(frame.digits)) lines.push(name + ' = ' + value)
    if (item.id === 'lens' && frame.n === 100)
      lines.push('A tiny rounding remainder remains at focus.')
    set('exact', lines.join('\n'))
  }
}
$('inspect').onclick = () => {
  stop()
  $('exact').hidden = !$('exact').hidden
  exactValue()
}
function update(n) {
  inputs.value = n
  frame = read(n)
  frame.series = item.curve
  const actual = frame.answer
  set('value', n)
  set('answer', compact(actual))
  $('answer').title = String(actual)
  exactValue()
  inputs.setAttribute('aria-valuetext', n + '. ' + item.output + ' ' + compact(actual))
  if (scene) {
    set('reading', scene.caption(frame))
    model.setAttribute(
      'aria-label',
      scene.tag + '. ' + item.input + ' ' + n + '. ' + item.output + ' ' + compact(actual) + '.',
    )
    redraw()
  }
  $('record').href = '../lab/index.html#seed-' + item.id + '/trace/' + n
  $('open-program').href = '../lab/index.html#seed-' + item.id + '/input/' + n
  const x = axisX(n)
  $('now').setAttribute('x1', x)
  $('now').setAttribute('x2', x)
  $('point').setAttribute('cx', x)
  $('point').setAttribute('cy', axisY(actual))
}
function show(next) {
  stop()
  const chart = $('response')
  const module = new WebAssembly.Module(Uint8Array.from(atob(next.compiled), c => c.charCodeAt(0)))
  read = frameReader(module, next.layout, next.big)
  item = next
  scene = scenes[item.id]
  $('exact').hidden = true
  set(
    'axes',
    'Horizontal · ' +
      item.input +
      '. Vertical · ' +
      item.output +
      '. Choose a point to run that input.',
  )
  model.dataset.axis = scene.axis ?? 'x'
  set('probe', scene.probe[1])
  for (const a of links) {
    if (a.dataset.key === item.id) a.setAttribute('aria-current', 'true')
    else a.removeAttribute('aria-current')
  }
  set('category', item.category)
  set('ordinal', String(item.number).padStart(2, '0') + ' / ' + ideas.length)
  set('idea-name', item.name)
  set('pitch', item.pitch)
  $('real-game').hidden = item.id !== 'bridge'
  set('premise', item.seed)
  set('why', item.why)
  set('proof', item.verify)
  set('limit', item.limit)
  set('quantity', item.output)
  set('input', item.input)
  set('start', item.min)
  set('end', item.max)
  $('brief').dataset.copy = item.request
  $('download').href = item.id + '.vey'
  $('program').innerHTML = item.source
  inputs.min = item.min
  inputs.max = item.max
  const points = []
  lo = Infinity
  hi = -Infinity
  for (let input = item.min; input <= item.max; input++) {
    const n = item.curve[input - item.min]
    lo = Math.min(lo, n)
    hi = Math.max(hi, n)
    points.push([input, n])
  }
  set('ceiling', compact(hi))
  set('floor', compact(lo))
  set(
    'scale',
    points.length +
      ' inputs · ' +
      item.bytes.toLocaleString('en-US') +
      ' B of WebAssembly · ' +
      item.working.toLocaleString('en-US') +
      ' B of array data',
  )
  chart.replaceChildren()
  chart.setAttribute(
    'aria-label',
    item.output + ' by ' + item.input + '. Ranges from ' + compact(lo) + ' to ' + compact(hi) + '.',
  )
  for (const y of [7, 41, 75, 109, 143])
    chart.append(
      svg('line', {
        x1: 0,
        x2: 640,
        y1: y,
        y2: y,
        stroke: '#dedbd1',
        'vector-effect': 'non-scaling-stroke',
      }),
    )
  const trace = points
    .map(([n, v], i) => (i ? 'L' : 'M') + axisX(n).toFixed(2) + ' ' + axisY(v).toFixed(2))
    .join('')
  chart.append(
    svg('path', { d: trace + ' L636 145H4Z', fill: '#20705218' }),
    svg('path', {
      d: trace,
      fill: 'none',
      stroke: '#196b54',
      'stroke-linejoin': 'round',
      'stroke-width': 2.4,
      'vector-effect': 'non-scaling-stroke',
    }),
  )
  chart.append(
    svg('line', {
      x1: 0,
      x2: 0,
      y1: 1,
      y2: 147,
      stroke: '#e44b1e',
      'stroke-width': 1.4,
      id: 'now',
      'vector-effect': 'non-scaling-stroke',
    }),
  )
  chart.append(svg('circle', { r: 5.5, fill: '#ec5425', id: 'point' }))
  update(item.start)
  navState()
  document.title = item.name + ' · Veyra experiments'
}
function selectHash() {
  const next = ideas.find(i => i.id === location.hash.slice(1)) ?? ideas[0]
  if (links[next.number - 1].hidden) {
    $('theme').value = ''
    $('query').value = ''
    filter()
  }
  if (!item || item !== next) show(next)
}
function navState() {
  const enabled = links.filter(link => !link.hidden).length > 1
  $('prev').disabled = $('next').disabled = !enabled
  const active = links[item.number - 1]
  const list = $('idea-index')
  const area = list.getBoundingClientRect(),
    selected = active.getBoundingClientRect()
  if (selected.top < area.top || selected.bottom > area.bottom)
    list.scrollTop += selected.top - area.top - (area.height - selected.height) / 2
}
function filter() {
  const q = $('query').value.toLowerCase().trim(),
    category = $('theme').value
  let first,
    count = 0
  for (const [i, l] of links.entries()) {
    const idea = ideas[i]
    const visible =
      (!category || idea.category === category) &&
      [
        idea.name,
        idea.id,
        idea.pitch,
        idea.input,
        idea.why,
        idea.seed,
        idea.output,
        scenes[idea.id]?.tag,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    l.hidden = !visible
    if (visible) {
      first ??= idea
      count++
    }
  }
  set('found', count === 1 ? '1 project' : count + ' projects')
  $('clear').hidden = !category && !$('query').value
  if (first && links[item.number - 1].hidden) {
    history.replaceState(null, '', '#' + first.id)
    show(first)
  }
  navState()
}
function change(n) {
  stop()
  update(Math.round(clamp(n, item.min, item.max)))
}
inputs.oninput = () => change(+inputs.value)
inputs.onpointerdown = stop
$('probe').onclick = () => change(scene.probe[0])
$('sweep').onclick = () => {
  if (runner) {
    stop()
    return
  }
  set('sweep', 'Stop sweep')
  $('value').setAttribute('aria-live', 'off')
  update(item.min)
  const started = performance.now()
  let last = started
  function sweep(t) {
    const f = clamp((t - started) / 5200)
    if (f === 1 || t - last >= 40) {
      last = t
      const n = Math.round(item.min + (item.max - item.min) * f)
      if (n !== frame.n) update(n)
    }
    if (f === 1) stop()
    else runner = requestAnimationFrame(sweep)
  }
  runner = requestAnimationFrame(sweep)
}
let drag = null
function scrub(e) {
  if (drag !== e.pointerId || !scene) return
  const r = model.getBoundingClientRect()
  const x = clamp((e.clientX - r.left) / r.width)
  const y = clamp((e.clientY - r.top) / r.height)
  const n = scene.pick ? scene.pick(x, r.width, y, r.height) : item.min + x * (item.max - item.min)
  change(n)
}
model.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return
  drag = e.pointerId
  model.setPointerCapture(drag)
  scrub(e)
}
model.onpointermove = scrub
model.onpointerup =
  model.onpointercancel =
  model.onlostpointercapture =
    () => {
      drag = null
    }
$('response').onclick = e => {
  const rect = e.currentTarget.getBoundingClientRect()
  const t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  change(item.min + t * (item.max - item.min))
}
$('reset-input').onclick = () => change(item.start)
$('theme').onchange = filter
$('query').oninput = filter
$('clear').onclick = () => {
  $('query').value = ''
  $('theme').value = ''
  filter()
  $('query').focus()
}
function navigate(a) {
  if (!a) return
  if (picker.open) picker.close()
  if (location.hash !== a.hash) history.pushState(null, '', a.getAttribute('href'))
  selectHash()
  const article = $('idea-main').getBoundingClientRect()
  if (article.top < 0 || model.getBoundingClientRect().top > innerHeight * 0.75)
    window.scrollBy(0, article.top - 10)
}
function neighbour(step) {
  const found = links.filter(a => !a.hidden)
  if (!found.length) return
  const index = found.indexOf(links[item.number - 1])
  navigate(found[(index + step + found.length) % found.length])
}
$('prev').onclick = () => neighbour(-1)
$('next').onclick = () => neighbour(1)
function relocate() {
  if (picker.open) picker.close()
  ;(narrow.matches ? picker : $('shelf')).append(library)
  if (item) navState()
}
$('open-index').onclick = () => {
  stop()
  picker.showModal()
  navState()
}
$('close-index').onclick = () => picker.close()
picker.onclick = e => {
  if (e.target !== picker) return
  const r = picker.getBoundingClientRect()
  if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
    picker.close()
}
for (const a of links)
  a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    navigate(a)
  })
window.addEventListener('hashchange', selectHash)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
window.addEventListener('pagehide', stop)
narrow.addEventListener('change', relocate)
relocate()
selectHash()
filter()
new ResizeObserver(redraw).observe(model)
document.fonts.ready.then(redraw)
