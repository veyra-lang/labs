import { instantiate, densityVolume } from '../../src/index.mjs'
import { archView } from './arch-view.mjs'

const $ = id => document.getElementById('arch-' + id)
const canvas = document.getElementById('arch')
const panel = document.getElementById('sculpt')
const listing = document.querySelector('[data-example="volume-1"]')
const tools = [...$('tools').querySelectorAll('button')]
const styles = ['block', 'faceted', 'smooth']
const hint = value => ($('tip').textContent = value)
const decimal = x => (Number.isInteger(x) ? x.toFixed(1) : String(x))
function save(bytes, name, mime) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

async function start() {
  const response = await fetch(listing.querySelector('.compiled-file').href, {
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) throw Error('HTTP ' + response.status)
  const vm = instantiate(await response.arrayBuffer())
  const expected = vm.call('main')
  const reef = densityVolume(vm, 'Reef')
  const view = archView(canvas, reef),
    mesh = view.terrain
  if (expected !== mesh.triangles) throw Error('Mesh and example disagree.')
  $('load').hidden = true
  panel.setAttribute('aria-busy', 'false')
  let tool = 'turn',
    held = null,
    brush = [0.5, 0.35],
    style = 2,
    radius = 7,
    count = 0
  const strokes = []
  const select = next => {
    tool = next
    for (const b of tools) b.setAttribute('aria-pressed', String(tool === b.dataset.tool))
    canvas.classList.toggle('edit', next !== 'turn')
    canvas.classList.remove('touching')
    $('brush').hidden = true
    $('brush').dataset.tool = next
    hint(
      next === 'turn'
        ? 'Drag to turn the arch. The slider changes the tunnel radius.'
        : next === 'carve'
          ? 'Tap the rock to remove stone. Drag to cut a groove.'
          : 'Tap the rock to add stone. Drag to build a ridge.',
    )
  }
  function status() {
    $('count').textContent = mesh.triangles.toLocaleString('en-US') + ' triangles'
    $('chunks').textContent = mesh.last.processed + ' of ' + reef.spec.chunks + ' chunks rebuilt'
    $('undo').disabled = !strokes.length
    $('glb').disabled = !mesh.triangles
    $('vey').disabled = false
    $('size').value = String(radius)
    view.render()
  }
  const apply = ({ op, args }) => reef[op](...args)
  function rebuild() {
    if (radius === 7) vm.call('main')
    else {
      reef.clear()
      reef.ball(23, 14, 16, 13, 1)
      if (radius) reef.tunnel(23, 10, 0, 23, 10, 31, radius)
      reef.paint(23, 27, 16, 6, 2)
    }
    for (const stroke of strokes) for (const dab of stroke) apply(dab)
    reef.markAll()
    mesh.setStyle(style, style === 1 ? 2 : 1)
    status()
  }
  function source() {
    const initial = listing.querySelector('pre code').textContent
    const lines = []
    for (const { op, args } of strokes.flat()) {
      const point = args.slice(0, 4).map(decimal)
      if (op === 'ball') point.push('Reef.limestone')
      lines.push('    Reef.' + op + '(' + point.join(', ') + ')')
    }
    if (style === 1) lines.push('    Reef.detail(2)')
    return (
      initial
        .replace(/    Reef\.tunnel\(.*\)\n/, s =>
          radius ? s.replace('7.0)', decimal(radius) + ')') : '',
        )
        .replace('Reef.smooth', 'Reef.' + styles[style])
        .replace(
          '    var triangles',
          lines.length ? lines.join('\n') + '\n\n    var triangles' : '    var triangles',
        ) + '\n'
    )
  }
  function point(e) {
    const box = canvas.getBoundingClientRect()
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
  }
  function target(uv, keyboard = false) {
    brush = uv
    const p = view.pick(...uv)
    $('brush').hidden = !p && !keyboard
    $('brush').classList.toggle('miss', !p)
    $('brush').style.left = uv[0] * 100 + '%'
    $('brush').style.top = uv[1] * 100 + '%'
    canvas.classList.toggle('touching', !!p)
    return p
  }
  function edit(uv, stroke, keyboard = false) {
    const hit = target(uv, keyboard)
    if (!hit) {
      hint('Choose a point on the rock. Use Turn to reach the back.')
      return
    }
    if (count >= 384) {
      hint('The source now has 384 edits. Undo a stroke or save and reset.')
      return
    }
    const args = hit.toArray().map(n => Number(n.toFixed(2)))
    if (
      stroke.length &&
      stroke
        .at(-1)
        .args.slice(0, 3)
        .every((n, i) => Math.abs(n - args[i]) < 0.9)
    )
      return
    args.push(2.25)
    if (tool === 'ball') args.push(1)
    const dab = { op: tool, args }
    const changed = apply(dab)
    if (!changed) return
    if (!stroke.length) strokes.push(stroke)
    stroke.push(dab)
    count++
    mesh.update()
    status()
    hint(
      changed +
        ' samples changed. Veyra kept ' +
        (reef.spec.chunks - mesh.last.processed) +
        ' chunks intact.',
    )
  }
  const stop = () => {
    held = null
    canvas.classList.remove('touching')
    $('brush').hidden = true
  }
  canvas.onpointerdown = e => {
    if (held || !e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, stroke: [] }
    if (tool !== 'turn') edit(point(e), held.stroke)
  }
  canvas.onpointermove = e => {
    if (!held) {
      if (tool !== 'turn') target(point(e))
      return
    }
    if (held.id !== e.pointerId) return
    if (tool === 'turn') view.turn(e.clientX - held.x, e.clientY - held.y)
    else if (e.clientX !== held.x || e.clientY !== held.y) edit(point(e), held.stroke)
    held.x = e.clientX
    held.y = e.clientY
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      e => {
        if (held?.id === e.pointerId) stop()
      }
  canvas.onpointerleave = () => {
    if (!held) stop()
  }
  canvas.onblur = stop
  canvas.onfocus = () => {
    if (tool !== 'turn' && canvas.matches(':focus-visible')) target(brush, true)
  }
  canvas.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
    if (Object.hasOwn(d, e.key)) {
      e.preventDefault()
      const [x, y] = d[e.key]
      if (tool === 'turn') view.turn(12 * x, 12 * y)
      else
        target(
          [x, y].map((n, i) => Math.max(0, Math.min(1, brush[i] + 0.032 * n))),
          true,
        )
    } else if (tool !== 'turn' && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      edit(brush, [], true)
    }
  }
  for (const button of tools)
    button.onclick = () => {
      stop()
      select(button.dataset.tool)
    }
  $('radius').oninput = () => {
    radius = +$('radius').value
    rebuild()
    hint(
      radius
        ? 'Tunnel radius ' + radius + '. Any brush strokes are applied after the cut.'
        : 'No tunnel. Increase the radius to cut a path through the rock.',
    )
  }
  $('style').onchange = () => {
    style = +$('style').value
    mesh.setStyle(style, style === 1 ? 2 : 1)
    status()
    hint(
      style === 1
        ? 'Low poly samples every other point. Fine details can disappear.'
        : 'The rock is unchanged. Veyra rebuilt the surface from the same samples.',
    )
  }
  $('undo').onclick = () => {
    if (!strokes.length) return
    count -= strokes.pop().length
    rebuild()
    hint('Last stroke removed. ' + strokes.length + ' remaining.')
  }
  $('reset').onclick = () => {
    stop()
    strokes.length = count = 0
    $('radius').value = radius = 7
    $('style').value = style = 2
    select('turn')
    view.home()
    rebuild()
  }
  $('vey').onclick = () => save(source(), 'arch.vey', 'text/plain')
  $('glb').onclick = async () => {
    $('glb').disabled = true
    try {
      save(await mesh.glb(), 'arch.glb', 'model/gltf-binary')
    } catch {
      hint('The model could not be saved. You can still save the Veyra source.')
    } finally {
      $('glb').disabled = !mesh.triangles
    }
  }
  addEventListener('pagehide', event => {
    if (!event.persisted) view.dispose()
  })
  status()
}

start().catch(e => {
  $('load').textContent = 'The preview could not start. ' + e.message
  for (const input of panel.querySelectorAll('button,select,input')) input.disabled = true
  panel.setAttribute('aria-busy', 'false')
})
