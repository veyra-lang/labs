// An orthographic view of integer cells. The host chooses how to shade them.
// Hit tests walk the same polygons, front to back, so hidden cells stay hidden.
import { nameOf, material, grain, lantern } from './materials.mjs'
const wrap = n => (n + 4) % 4
function inside(corners, x, y) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const [a, b] = corners[i],
      [c, d] = corners[(i + 1) % 4]
    const cross = Math.sign((x - a) * (d - b) - (y - b) * (c - a))
    if (cross && sign && cross !== sign) return false
    if (cross) sign = cross
  }
  return true
}
export function blockView(ui, data, edit) {
  const { canvas, button, text, context } = ui
  const { cells, width: w, height: h, depth: d } = data
  let turn = 0,
    over = -1,
    hoverFace,
    polygons = [],
    blocks = 0,
    focusX = 0,
    focusY = 0
  const at = (x, y, z) =>
    x < 0 || x >= w || y < 0 || y >= h || z < 0 || z >= d ? 0 : cells[x + w * (z + d * y)]
  const source = []
  const palette = data.materials.map((_, i) => material(nameOf(data, i)))
  const torchId = data.materials.findIndex((_, i) => nameOf(data, i) === 'torch')
  const solid = (x, y, z) => {
    const m = at(x, y, z)
    return m !== torchId && m !== 0
  }
  function scan() {
    source.length = 0
    blocks = 0
    for (let y = 0; y < h; y++)
      for (let z = 0; z < d; z++)
        for (let x = 0; x < w; x++) {
          const mat = at(x, y, z)
          if (!mat) continue
          blocks++
          if (
            solid(x, y + 1, z) &&
            solid(x, y - 1, z) &&
            solid(x + 1, y, z) &&
            solid(x - 1, y, z) &&
            solid(x, y, z + 1) &&
            solid(x, y, z - 1)
          )
            continue
          source.push({ x, y, z, mat, index: x + w * (z + d * y) })
        }
  }
  scan()
  if (source.length > 18000) {
    // Avoid drawing tens of thousands of cells for an adversarial checkerboard.
    ui.message('This surface is too large for the inline view. Use Trace for slices.')
    return
  }
  const stat = text()
  const note = text('', 'viz-note')
  let undo, remove
  const mount = !!edit?.mount
  const update = () => {
    if (mount) {
      const point = data.torch
      const tuple = list => '(' + list.join(', ') + ')'
      stat.textContent = point ? 'Torch at ' + tuple(point.at) : 'The torch is out'
      note.textContent = point
        ? 'Cell ' +
          tuple(point.on) +
          ' + face ' +
          tuple(point.normal) +
          ' gives the torch position. Tap a face to move it.'
        : 'Pick a stone face or use the buttons. The new torch goes in the adjacent cell.'
      if (remove) remove.disabled = !point
      return
    }
    const names = [...new Set(source.map(p => data.materials[p.mat]).filter(Boolean))]
    stat.textContent =
      blocks.toLocaleString('en-US') +
      (blocks === 1 ? ' block' : ' blocks') +
      (edit
        ? ' · ' + edit.value + ' exposed faces'
        : names.length
          ? ' · ' + names.slice(0, 5).join(', ')
          : '')
    note.textContent = edit
      ? 'Tap a block to mine it. Use the arrow keys to aim and Enter to mine.'
      : data.volume
        ? 'A block view of the density samples. Turn to see the back.'
        : 'These cells come from the running program.'
    if (undo) undo.disabled = !edit.history
  }
  function apply(p, normal, key = false) {
    if (!mount) {
      if (p) edit.change([p.x, p.y, p.z], turn, key)
      return
    }
    edit.change(p, normal)
    scan()
    over = -1
    update()
    ui.draw()
  }
  if (mount) {
    canvas.dataset.interactive = 'true'
    stat.setAttribute('aria-live', 'polite')
    const centre = { x: 3, y: 1, z: 4, mat: data.materials.indexOf('stone') }
    button('On top', () => apply(centre, [0, 1, 0]))
    button('On the side', () => apply(centre, [1, 0, 0]))
    remove = button('Remove torch', () => apply(null))
  }
  button('Turn left', () => {
    turn = wrap(turn - 1)
    over = -1
    ui.draw()
  })
  button('Turn right', () => {
    turn = wrap(turn + 1)
    over = -1
    ui.draw()
  })
  if (edit && !mount) undo = button('Undo', () => edit.change(null, turn))
  update()
  const draw = (width, height) => {
    const ctx = context
    const grad = ctx.createLinearGradient(0, 0, 0, height)
    grad.addColorStop(0, mount ? '#0c1722' : '#c7e7e4')
    grad.addColorStop(0.4, mount ? '#192b3a' : '#a5dbd4')
    grad.addColorStop(1, mount ? '#0e1b25' : '#73b8b5')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 98; i++) {
      ctx.fillStyle = mount ? '#aad0d62c' : i % 4 ? '#ecffef9c' : '#18636235'
      const x = (i * 111.97 + 83) % width,
        y = (i * 253.71 + 7) % height
      ctx.fillRect(x, y, mount ? 1.5 : 4 + (i % 7) * 2, 1.3)
    }
    const theta = 0.52 + (turn * Math.PI) / 2,
      c = Math.cos(theta),
      s = Math.sin(theta)
    const sx = Math.sign(s),
      sz = Math.sign(c)
    const raw = (x, y, z) => [x * c - z * s, (x * s + z * c) * 0.43 - y * 0.903]
    const project = (x, y, z) => {
      const [u, v] = raw(x, y, z)
      return [ox + u * scale, oy + v * scale]
    }
    const sorted = source
      .map(p => ({ ...p, depth: (p.x * s + p.z * c) * 0.903 + p.y * 0.43 }))
      .sort((a, b) => a.depth - b.depth)
    let xmin = Infinity,
      xmax = -Infinity,
      ymin = Infinity,
      ymax = -Infinity
    for (const { x, y, z } of source) {
      const [u, v] = raw(x + 0.5, y + 0.5, z + 0.5)
      xmin = Math.min(xmin, u)
      xmax = Math.max(xmax, u)
      ymin = Math.min(ymin, v)
      ymax = Math.max(ymax, v)
    }
    polygons = []
    if (!source.length) {
      ctx.fillStyle = '#192e2a'
      ctx.font = '600 15px Manrope'
      ctx.textAlign = 'center'
      ctx.fillText('No blocks left', width * 0.5, height * 0.5)
      return
    }
    const scale = Math.min((width - 28) / (xmax - xmin + 1.6), (height - 24) / (ymax - ymin + 1.55))
    const ox = width * 0.5 - (xmin + xmax) * scale * 0.5,
      oy = height * 0.48 - (ymin + ymax) * scale * 0.5
    ctx.fillStyle = mount ? '#00000066' : '#17656b48'
    ctx.beginPath()
    ctx.ellipse(
      width * 0.52,
      height * 0.78,
      Math.max(3, scale * (xmax - xmin) * 0.515),
      height * 0.127,
      -0.05,
      0,
      Math.PI * 2,
    )
    ctx.fill()
    ctx.lineJoin = 'round'
    function face(p, vertices, side, normal) {
      const corners = vertices.map(q => project(...q))
      if (edit) polygons.push({ p, corners, normal })
      ctx.beginPath()
      for (const q of corners) ctx.lineTo(...q)
      ctx.closePath()
      const ink = (palette[p.mat] ?? material(''))[side]
      const lit = p.index === over && (!mount || normal.every((n, i) => n === hoverFace?.[i]))
      ctx.fillStyle = lit ? ['#fffccc', '#ffc92f', '#ff6d28'][side] : ink
      ctx.fill()
      ctx.lineWidth = 0.85
      ctx.strokeStyle = ctx.fillStyle
      ctx.stroke()
      if (scale > 7) {
        if (mount && !lit) {
          grain(ctx, corners, p, side, nameOf(data, p.mat) === 'ore')
          if (data.torch) {
            const [a, b, c] = data.torch.at
            const d = Math.hypot(p.x - a, p.y - b - 0.33, p.z - c)
            ctx.fillStyle = 'rgba(255,165,60,' + Math.max(0, 0.72 - 0.18 * d) + ')'
            ctx.fill()
          } else {
            ctx.fillStyle = '#06132075'
            ctx.fill()
          }
        }
        ctx.lineWidth = lit ? 1.5 : 0.63
        ctx.strokeStyle = lit ? '#fffbe4' : '#20120e54'
        ctx.stroke()
      }
    }
    for (const p of sorted) {
      const { x, y, z } = p,
        X = x + 1,
        Y = y + 1,
        Z = z + 1
      const u = sx === 1 ? X : x,
        v = sz === 1 ? Z : z
      if (p.mat === torchId) {
        const corners = lantern(ctx, p, project, scale, data.torch?.normal)
        if (edit) polygons.push({ p, corners, normal: [0, 1, 0] })
        continue
      }
      if (!solid(x + sx, y, z))
        face(
          p,
          [
            [u, y, z],
            [u, y, Z],
            [u, Y, Z],
            [u, Y, z],
          ],
          sx * c > 0 ? 2 : 1,
          [sx, 0, 0],
        )
      if (!solid(x, y, z + sz))
        face(
          p,
          [
            [x, y, v],
            [X, y, v],
            [X, Y, v],
            [x, Y, v],
          ],
          sz * s > 0 ? 1 : 2,
          [0, 0, sz],
        )
      if (!solid(x, Y, z))
        face(
          p,
          [
            [x, Y, z],
            [X, Y, z],
            [X, Y, Z],
            [x, Y, Z],
          ],
          0,
          [0, 1, 0],
        )
    }
  }
  ui.paint(draw)
  if (!edit) return
  const aim = (x, y) => {
    const picked = polygons.findLast(p => inside(p.corners, x, y))
    const hit = picked?.p
    const id = hit?.index ?? -1
    canvas.style.cursor = hit ? 'pointer' : 'default'
    if (id !== over || (mount && picked?.normal.some((v, i) => v !== hoverFace?.[i]))) {
      hoverFace = picked?.normal
      over = id
      if (mount && hit)
        note.textContent =
          hit.mat === torchId
            ? 'Tap to remove the torch.'
            : 'Selected face (' +
              hoverFace.join(', ') +
              ') on ' +
              data.materials[hit.mat] +
              ' (' +
              [hit.x, hit.y, hit.z].join(', ') +
              ').'
      else if (hit)
        note.textContent = `${data.materials[hit.mat] || 'Block'} at (${hit.x}, ${hit.y}, ${hit.z}). Tap or press Enter to mine.`
      else update()
      ui.draw()
    }
    return hit
  }
  const pixel = e => {
    const rect = canvas.getBoundingClientRect()
    focusX = e.clientX - rect.left
    focusY = e.clientY - rect.top
    return aim(focusX, focusY)
  }
  turn = edit.turn
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'application')
  canvas.setAttribute(
    'aria-label',
    mount
      ? 'Torch placement. Use the arrow keys to aim. Enter places the torch on a face or removes it from the selected cell.'
      : 'Voxel editor. Move with arrow keys. Press Enter to remove a block.',
  )
  canvas.onpointermove = e => {
    if (e.pointerType !== 'touch') pixel(e)
  }
  canvas.onpointerleave = () => {
    over = -1
    update()
    ui.draw()
  }
  canvas.onclick = e => {
    const p = pixel(e)
    if (p) apply(p, hoverFace)
  }
  canvas.onfocus = () => {
    if (canvas.matches(':focus-visible')) {
      focusX = canvas.clientWidth / 2
      focusY = canvas.clientHeight * 0.35
      aim(focusX, focusY)
    }
  }
  canvas.onkeydown = e => {
    const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
    if (Object.hasOwn(moves, e.key)) {
      e.preventDefault()
      const [x, y] = moves[e.key]
      focusX = Math.max(1, Math.min(canvas.clientWidth - 1, focusX + 8 * x))
      focusY = Math.max(1, Math.min(canvas.clientHeight - 1, focusY + 8 * y))
      aim(focusX, focusY)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const p = aim(focusX, focusY)
      if (p) apply(p, hoverFace, true)
    }
  }
}
