const $ = id => document.getElementById(id)
const cfg = await fetch('project.json').then(r => r.json())
const raw = await fetch('app.wasm').then(r => r.arrayBuffer())
const module = new WebAssembly.Module(raw)
const make = () => new WebAssembly.Instance(module, { math: Math }).exports
const canvas = $('scene'),
  ctx = canvas.getContext('2d')
let w,
  h,
  last,
  eng = make(),
  playing = false,
  hold = false,
  carry = 0,
  token = 0
let view = 'numeric',
  hit = []
const nice = n => String(+Number(n).toPrecision(7))
const rect = (x, y, w, h, tint) => {
  ctx.fillStyle = tint
  ctx.fillRect(x, y, w, h)
}
const path = (points, color, line = 0) => {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  if (line) {
    ctx.lineWidth = line
    ctx.strokeStyle = color
    ctx.stroke()
  } else {
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
}
const dot = (x, y, r, color) => {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
const size = () => {
  const density = Math.min(2.5, devicePixelRatio || 1)
  w = canvas.clientWidth
  h = canvas.clientHeight
  canvas.width = Math.round(w * density)
  canvas.height = Math.round(h * density)
  ctx.setTransform(density, 0, 0, density, 0, 0)
}
document.title = cfg.name
$('title').textContent = cfg.name
$('lead').textContent = cfg.pitch
$('input').textContent = cfg.input
$('out').textContent = cfg.output
$('control').min = cfg.min
$('control').max = cfg.max
$('control').value = cfg.start
size()

// Draw the flight without advancing it. The Veyra module owns all movement.
function fly() {
  const tick = eng.tick.value
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#ffb490')
  sky.addColorStop(1, '#ffdf95')
  rect(0, 0, w, h, sky)
  dot(w * 0.76, h * 0.33, h * 0.18, '#fff0c1')
  for (let j = 0; j < 3; j++) {
    const points = [[0, h]]
    const shift = tick * (0.05 + j * 0.07)
    for (let x = 0; x < w + 10; x += 8)
      points.push([
        x,
        (0.54 +
          j * 0.16 +
          0.135 * Math.sin((x + shift) * 0.013 + 2 * j) +
          0.034 * Math.cos((x + shift) * 0.038)) *
          h,
      ])
    points.push([w, h])
    path(points, ['#c88879', '#905c62', '#4a4155'][j])
  }
  const height = y => h * (1 - y * 0.82 - 0.09)
  const start = 0.2 * w
  for (let i = 0; i < 6; i++) {
    const x = start + (((i + 1) * 220 - tick) * w) / 470
    if (x < -15 || x > w + 12) continue
    const gap = height(eng.goal(i))
    const r = h * 0.1312
    ctx.beginPath()
    ctx.ellipse(x, gap, r * 0.19, r, 0, 0, Math.PI * 2)
    ctx.strokeStyle = i < eng.gates.value ? '#ffe89a' : '#25394a'
    ctx.lineWidth = 5
    ctx.stroke()
  }
  const y = height(eng.altitude.value)
  ctx.save()
  ctx.translate(start, y)
  ctx.rotate(-eng.lift.value * 0.54)
  path(
    [
      [-28, -11],
      [26, 0],
      [-13, 3],
      [-24, 14],
    ],
    '#293749',
  )
  path(
    [
      [-28, -11],
      [26, 0],
      [-17, -2],
    ],
    '#fffcde',
  )
  path(
    [
      [-13, 3],
      [26, 0],
      [-6, 10],
    ],
    '#ff5630',
  )
  ctx.restore()
  $('answer').textContent = eng.hits.value + ' / 6'
}
function step(time) {
  if (!playing) return
  carry += Math.min(0.1, (time - last) / 1000) * 120
  last = time
  while (carry >= 1 && !eng.finished.value) {
    eng.advance(hold)
    carry--
  }
  fly()
  if (eng.finished.value) {
    playing = false
    $('play').textContent = 'Fly again'
    $('note').textContent =
      eng.hits.value + ' of 6 rings. Try another flight or change the physics in main.vey.'
  } else requestAnimationFrame(step)
}
function play() {
  if (playing) return
  eng = make()
  eng.reset()
  playing = true
  last = performance.now()
  carry = 0
  $('play').textContent = 'In flight'
  $('note').textContent =
    'Press and hold inside the picture or hold Space to rise. Release to glide.'
  requestAnimationFrame(step)
}
function terrain() {
  rect(0, 0, w, h, '#bedede')
  const d = Math.min(w / 53, h / 36)
  const diamond = (x, y) => [
    [x - d, y],
    [x, y - 0.5 * d],
    [x + d, y],
    [x, y + 0.5 * d],
  ]
  hit = []
  for (let k = 0; k <= 46; k++)
    for (let x = 0; x < 24; x++) {
      const z = k - x
      if (z < 0 || z >= 24) continue
      const p = eng.Bay_top(x, z)
      const sx = w * 0.5 + (x - z) * d,
        sy = h * 0.5 + (k * 0.5 - p * 0.69 - 7) * d
      if (p < 0) {
        path(diamond(sx, sy), '#a6d8d8')
        continue
      }
      const foot = sy + (p + 1) * d * 0.69
      path(
        [
          [sx - d, sy],
          [sx, sy + d * 0.5],
          [sx, foot],
          [sx - d, foot - d * 0.5],
        ],
        '#825c49',
      )
      path(
        [
          [sx + d, sy],
          [sx, sy + d * 0.5],
          [sx, foot],
          [sx + d, foot - d * 0.5],
        ],
        '#594136',
      )
      path(diamond(sx, sy), ['#b6dadd', '#d6ae81', '#74a966', '#fffae5'][eng.Bay_get(x, p, z)])
      hit.push({ x, z, sx, sy, d })
    }
}
function chart() {
  rect(0, 0, w, h, '#162523')
  const n = +control.value
  let data = []
  const m = Math.min(44, cfg.max - cfg.min)
  for (let i = 0; i <= m; i++) {
    const key = Math.round(cfg.min + (i * (cfg.max - cfg.min)) / m)
    data.push([key, make().main(key)])
  }
  const val = eng.main(n)
  const lo = Math.min(val, ...data.map(p => p[1])),
    hi = Math.max(val, ...data.map(p => p[1]))
  const xy = ([x, y]) => [
    24 + ((w - 48) * (x - cfg.min)) / (cfg.max - cfg.min),
    hi === lo ? h * 0.5 : h - 28 - ((y - lo) / (hi - lo)) * (h - 56),
  ]
  for (let i = 0; i < 5; i++) rect(22, 28 + (h - 56) * i * 0.25, w - 44, 1, '#375451')
  path(data.map(xy), '#88dfb7', 2)
  const [x, y] = xy([n, val])
  dot(x, y, 8, '#ffab70')
}
function refresh() {
  size()
  if (view === 'game') fly()
  else if (view === 'voxel') terrain()
  else chart()
}
const control = $('control')
async function run() {
  const n = +control.value,
    round = ++token
  $('current').textContent = n
  eng = make()
  const result = eng.main(n)
  $('answer').textContent = nice(result)
  if (view === 'voxel') terrain()
  else {
    eng = make()
    chart()
  }
  const url = '/api/run?value=' + n
  $('api').href = url
  $('api').textContent = url
  try {
    const res = await fetch(url)
    const remote = await res.json()
    if (round === token)
      $('note').textContent =
        remote.result === result
          ? 'Browser and local service agree.'
          : 'The service returned a different answer. Rebuild and restart it.'
  } catch {
    if (round === token) $('note').textContent = 'The local service did not respond.'
  }
}
view = cfg.kind
if (view === 'game') {
  $('slider').hidden = true
  $('play').hidden = false
  $('api').hidden = true
  canvas.style.cursor = 'pointer'
  const release = () => (hold = false)
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId)
    hold = true
    play()
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(end, release)
  addEventListener('keydown', e => {
    if (e.code === 'Space') {
      e.preventDefault()
      // The final score stays visible until a new press, even if the
      // operating system keeps repeating the last key from the flight.
      if (e.repeat) return
      hold = true
      play()
    }
  })
  addEventListener('keyup', e => {
    if (e.code === 'Space') release()
  })
  addEventListener('blur', release)
  $('play').onclick = play
  $('note').textContent = 'Start a flight. Hold Space or touch the picture to go up.'
  refresh()
} else {
  if (view === 'voxel') {
    canvas.style.cursor = 'crosshair'
    canvas.addEventListener('pointerup', e => {
      const b = canvas.getBoundingClientRect()
      const selected = hit.findLast(
        p => Math.abs(p.sx - e.clientX + b.left) + 2 * Math.abs(p.sy - e.clientY + b.top) <= p.d,
      )
      if (!selected) return
      $('answer').textContent = eng.edit(selected.x, selected.z)
      $('note').textContent =
        'One column changed locally. Move the seed slider to generate another island.'
      terrain()
    })
  }
  control.oninput = run
  await run()
}
addEventListener('resize', () => {
  if (view === 'game' || view === 'voxel') refresh()
  else run()
})
