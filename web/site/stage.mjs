// The first screens of the home page. One field of grains, stepped by the
// Veyra program that the visitor sees and edits, takes the shape of whatever
// the current screen shows: the name, a chart, a device, a tick.
import { instantiate } from '../../src/index.mjs'
import { createCompiler } from '../../compiler/browser.mjs'
import { highlight } from '../lab/highlight.mjs'

const TICK = 1 / 60
const KEEP = 1200 // ticks that can be rewound
const EVERY = 120 // ticks between snapshots
const COLUMNS = ['x', 'y', 'vx', 'vy', 'hx', 'hy']
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)

const VERTEX = `#version 300 es
layout(location=0) in float x; layout(location=1) in float y;
layout(location=2) in float vx; layout(location=3) in float vy;
uniform vec4 view; uniform float size, lead; out vec3 tone; uniform vec3 ink, hot, fire;
void main(){
  float n=fract(sin(float(gl_VertexID)*12.9898)*43758.5453);
  float speed=length(vec2(vx,vy))*60.;
  vec2 p=vec2(x,y)+vec2(vx,vy)*lead;
  gl_Position=vec4(p.x*view.x,p.y*view.y,0.,1.);
  gl_PointSize=size*(.8+.55*n);
  float s=smoothstep(.12,1.5,speed);
  tone=mix(mix(ink,hot,smoothstep(0.,.5,s)),fire,smoothstep(.45,1.,s))*(.9+.16*n);
}`
const FRAGMENT = `#version 300 es
precision mediump float; in vec3 tone; out vec4 color; void main(){ color=vec4(tone,1.); }`

const LOOKS = {
  paper: ['#f8f6ef', '#191a16', '#fa5023', '#ffb000'],
  hot: ['#fa4a1c', '#1a120c', '#fff4dc', '#ffe14a'],
  ink: ['#11130f', '#f6f2e6', '#ff7a3c', '#ffe14a'],
  sun: ['#ffc928', '#1b1710', '#e3330b', '#ffffff'],
  sea: ['#0b5a52', '#dff9ea', '#ffd447', '#ffffff'],
}

export function stage(wasm, source) {
  const $ = id => document.getElementById(id)
  const canvas = $('grains')
  const acts = [...document.querySelectorAll('.act')]
  const root = document.documentElement
  if (!canvas || !acts.length) return
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  })
  if (!gl) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const small = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 520px)').matches

  // ---- the program ----
  let vm = instantiate(new WebAssembly.Module(wasm))
  let bytes = wasm.length
  let compileTime = 0
  const count = vm.arrays['grain.x'].length
  const used = small ? Math.min(count, 60_000) : count
  const column = name => vm.arrays['grain.' + name]

  const shader = (type, text) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, text)
    gl.compileShader(s)
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  const at = Object.fromEntries(
    ['view', 'size', 'lead', 'ink', 'hot', 'fire'].map(n => [n, gl.getUniformLocation(program, n)]),
  )
  const buffers = COLUMNS.slice(0, 4).map((_, i) => {
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, count * 4, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 1, gl.FLOAT, false, 0, 0)
    return b
  })

  // ---- shapes: whatever carries data-grain in the current screen ----
  let width = 0
  let height = 0
  let ratio = 1
  const paper = document.createElement('canvas')
  const pen = paper.getContext('2d', { willReadFrequently: true })
  const home = { x: new Float32Array(count), y: new Float32Array(count) }

  function draw(panel) {
    const scale = clamp(1500 / width, 1, 1.6)
    paper.width = Math.round(width * scale)
    paper.height = Math.round(height * scale)
    pen.setTransform(scale, 0, 0, scale, 0, 0)
    const zero = panel.getBoundingClientRect()
    for (const el of panel.querySelectorAll('[data-grain]')) {
      if (el.closest('[hidden]')) continue
      const box = el.getBoundingClientRect()
      const x = box.left - zero.left
      const y = box.top - zero.top
      if (!box.width || !box.height) continue
      const kind = el.dataset.grain
      if (kind === 'text') {
        pen.font = '800 200px Manrope'
        pen.letterSpacing = '-9px'
        const m = pen.measureText(el.dataset.text)
        const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
        const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
        const fit = Math.min(box.width / w, box.height / h)
        pen.save()
        pen.translate(x + m.actualBoundingBoxLeft * fit, y + m.actualBoundingBoxAscent * fit)
        pen.scale(fit, fit)
        pen.fillText(el.dataset.text, 0, 0)
        pen.restore()
      } else if (kind === 'path') {
        const [vw, vh] = el.dataset.box.split(' ').map(Number)
        const fit = Math.min(box.width / vw, box.height / vh)
        pen.save()
        pen.translate(x + (box.width - vw * fit) / 2, y + (box.height - vh * fit) / 2)
        pen.scale(fit, fit)
        pen.fill(new Path2D(el.dataset.path), 'evenodd')
        pen.restore()
      } else pen.fillRect(x, y, box.width, box.height)
    }
    const image = pen.getImageData(0, 0, paper.width, paper.height)
    const data = new Uint32Array(image.data.buffer)
    const spots = []
    for (let i = 0; i < paper.width; i++)
      for (let j = 0, p = i; j < paper.height; j++, p += paper.width)
        if (data[p] >>> 24 > 127) spots.push(p)
    if (!spots.length) return false
    let seed = 7
    const roll = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
    for (let k = 0; k < used; k++) {
      const p = spots[Math.min(spots.length - 1, Math.floor(((k + roll()) * spots.length) / used))]
      const px = ((p % paper.width) + roll()) / scale
      const py = (Math.floor(p / paper.width) + roll()) / scale
      home.x[k] = (px - width / 2) / (height / 2)
      home.y[k] = 1 - py / (height / 2)
    }
    for (let k = used; k < count; k++) {
      home.x[k] = home.x[k % used]
      home.y[k] = home.y[k % used]
    }
    return true
  }

  const shapes = []
  let shape = -1
  let shapeTick = 0
  /** Move the homes to a new shape, a slice per tick, like a wave. */
  const WAVE = 26
  function settle(tick) {
    const k = tick - shapeTick
    if (!shapes[shape] || k < 0 || k >= WAVE) return
    const a = Math.floor((count * k) / WAVE)
    const b = Math.floor((count * (k + 1)) / WAVE)
    column('hx').set(shapes[shape].x.subarray(a, b), a)
    column('hy').set(shapes[shape].y.subarray(a, b), a)
  }
  function form(panel) {
    if (!draw(panel)) return
    shapes.push({ x: home.x.slice(), y: home.y.slice() })
    if (shapes.length > 24) shapes[shapes.length - 25] = null
    wanted = shapes.length - 1
  }

  const stats = { step: 0, n: 0 }

  // ---- time: every input is recorded, so every tick can be repeated ----
  let tick = 0
  let wanted = -1
  let past = []
  let saves = []
  let hashes = new Map()
  let scrub = null
  function hash() {
    let h = 2166136261
    for (const name of ['x', 'y']) {
      const a = column(name)
      const n = new Uint32Array(a.buffer, a.byteOffset, a.length)
      for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n[i], 16777619)
    }
    return (h >>> 0).toString(16).padStart(8, '0')
  }
  function save() {
    saves.push({ tick, shape, shapeTick, data: COLUMNS.map(n => column(n).slice()) })
    while (saves.length > KEEP / EVERY + 1) saves.shift()
  }
  function step(input) {
    if (input.shape !== shape) {
      shape = input.shape
      shapeTick = tick
    }
    settle(tick)
    const t = performance.now()
    vm.call('step', input.x, input.y, input.gust)
    stats.step += performance.now() - t
    stats.n++
    tick++
  }
  function record(input) {
    if (tick >= fresh) {
      fresh = Infinity
      past = []
      saves = []
      hashes = new Map()
      save()
    } else if (tick % EVERY === 0) save()
    past.push(input)
    step(input)
    if (past.length > KEEP + EVERY) past.splice(0, past.length - KEEP - EVERY)
    if (tick % 6 === 0) {
      hashes.set(tick, hash())
      hashes.delete(tick - KEEP - EVERY * 2)
    }
  }
  function forget() {
    past = []
    saves = []
    hashes = new Map()
    tick = Math.ceil(tick / EVERY) * EVERY
  }
  /** Rebuild the state of an earlier tick from the last snapshot before it. */
  function seek(target) {
    const from = saves.findLast(s => s.tick <= target) ?? saves[0]
    if (!from) return
    from.data.forEach((d, i) => column(COLUMNS[i]).set(d))
    shape = from.shape
    shapeTick = from.shapeTick
    const last = past.length ? tickOfPast() + past.length : tick
    tick = from.tick
    const first = last - past.length
    while (tick < target) step(past[tick - first])
  }
  let recordedEnd = 0
  const tickOfPast = () => recordedEnd - past.length

  // ---- wind ----
  const wind = { x: 9, y: 9, gust: 0, px: 0, py: 0, seen: 0 }
  addEventListener(
    'pointermove',
    e => {
      const x = (e.clientX - width / 2) / (height / 2)
      const y = 1 - (e.clientY - canvas.getBoundingClientRect().top) / (height / 2)
      const speed = Math.hypot(x - wind.x, y - wind.y)
      wind.x = x
      wind.y = y
      wind.gust = Math.min(0.0011, wind.gust + Math.min(speed, 0.4) * 0.0035)
      wind.seen = performance.now()
    },
    { passive: true },
  )
  function input() {
    wind.gust *= 0.93
    if (wind.gust < 1e-6) wind.gust = 0
    let { x, y, gust } = wind
    // Nobody at the pointer: a slow breeze crosses the screen.
    if (!calm.matches && performance.now() - wind.seen > 3500) {
      const span = 430
      const k = (tick % span) / 150
      if (k < 1) {
        const wide = width / height
        x = mix(-wide - 0.3, wide + 0.3, k)
        y = 0.42 + Math.sin(tick * 0.013) * 0.34
        gust = 0.00042 * Math.sin(k * Math.PI)
      }
    }
    return { x: Math.fround(x), y: Math.fround(y), gust: Math.fround(gust), shape: wanted }
  }

  // ---- drawing ----
  let look = LOOKS.paper.map(rgb)
  let toLook = look
  const upload = () => {
    for (let i = 0; i < 4; i++) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i])
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, column(COLUMNS[i]).subarray(0, used))
    }
  }
  function paint(lead = 0) {
    upload()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(...look[0], 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform4f(at.view, height / width, 1, 0, 0)
    gl.uniform1f(
      at.size,
      ratio * (small ? 1.5 : clamp(Math.sqrt((width * height) / 1_296_000) * 1.62, 1.35, 2.6)),
    )
    gl.uniform1f(at.lead, lead)
    gl.uniform3f(at.ink, ...look[1])
    gl.uniform3f(at.hot, ...look[2])
    gl.uniform3f(at.fire, ...look[3])
    gl.drawArrays(gl.POINTS, 0, used)
  }

  // ---- which screen ----
  let act = -1
  let fresh = Infinity // the tick from which the visitor may rewind
  function choose() {
    const middle = innerHeight * 0.5
    let next = 0
    acts.forEach((a, i) => {
      if (a.getBoundingClientRect().top < middle) next = i
    })
    if (next === act) return
    act = next
    const name = acts[act].dataset.look
    toLook = LOOKS[name].map(rgb)
    root.dataset.look = name
    acts.forEach((a, i) => a.classList.toggle('on', i === act))
    form(acts[act].querySelector('.panel'))
    if (acts[act].id !== 'rewind') resume()
    else fresh = tick + 60
  }
  const refresh = () => act >= 0 && form(acts[act].querySelector('.panel'))
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h || (w === width && Math.abs(h - height) < 90)) return
    width = w
    height = h
    ratio = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    refresh()
  }

  // ---- stats ----
  const say = (id, text) => {
    const el = $(id)
    if (el && el.textContent !== text) el.textContent = text
  }
  say('stat-grains', count.toLocaleString('en-US'))
  const showStats = () => {
    if (stats.n) say('stat-step', (stats.step / stats.n).toFixed(2) + ' ms')
    stats.step = stats.n = 0
    say('stat-bytes', bytes.toLocaleString('en-US') + ' bytes')
    if (compileTime)
      say(
        'stat-compile',
        (compileTime < 1 ? compileTime.toFixed(2) : compileTime.toFixed(1)) + ' ms',
      )
  }

  // ---- rewinding ----
  const slider = $('rewind-at')
  const clock = $('rewind-clock')
  function resume(keep = false) {
    if (scrub === null) return
    if (keep) {
      // Drop the future: the run goes on from the chosen tick.
      const first = tickOfPast()
      past.length = Math.max(0, tick - first)
      recordedEnd = tick
      saves = saves.filter(s => s.tick < tick)
      for (const k of hashes.keys()) if (k > tick) hashes.delete(k)
    } else seek(recordedEnd)
    scrub = null
    if (slider) slider.value = slider.max
    root.classList.remove('rewinding')
  }
  slider?.addEventListener('input', () => {
    if (fresh !== Infinity || !past.length) return
    if (scrub === null) {
      recordedEnd = tick
      root.classList.add('rewinding')
    }
    const oldest = Math.max(saves[0]?.tick ?? 0, tickOfPast())
    const span = recordedEnd - oldest
    const target = Math.round((oldest + (span * slider.value) / slider.max) / 6) * 6
    scrub = clamp(target, oldest, recordedEnd)
    const t = performance.now()
    seek(scrub)
    const ms = performance.now() - t
    const now = hash()
    const then = hashes.get(scrub)
    clock.textContent = '−' + ((recordedEnd - scrub) / 60).toFixed(1) + ' s'
    say('rewind-state', now)
    say(
      'rewind-check',
      then
        ? then === now
          ? 'Same as recorded ✓'
          : 'Different from the record'
        : 'Start of the recording',
    )
    say('rewind-cost', 'Rebuilt in ' + ms.toFixed(1) + ' ms')
  })
  $('rewind-go')?.addEventListener('click', () => resume(true))

  // ---- the editor ----
  const text = $('grain-code')
  const face = $('grain-face')
  let compiler
  let loading
  function compilerReady() {
    return (loading ??= new Promise((resolve, reject) => {
      if (globalThis.veyrac) return resolve()
      const s = document.createElement('script')
      s.src = 'assets/veyrac.js'
      s.onload = resolve
      s.onerror = () => reject(Error('The compiler did not load.'))
      document.head.append(s)
    }).then(
      () =>
        (compiler ??= createCompiler(
          Uint8Array.from(atob(globalThis.veyrac), c => c.charCodeAt(0)),
        )),
    ))
  }
  function face_() {
    let out = highlight(text.value)
    out = out.replace(
      /<span class="lit-value">(\d[\d_.]*)<\/span>/g,
      '<span class="lit-value num">$1</span>',
    )
    face.innerHTML = out + '\n'
    let k = 0
    for (const n of face.querySelectorAll('.num')) n.dataset.k = k++
  }
  let last = source
  async function build() {
    face_()
    if (text.value === last) return
    const asked = text.value
    try {
      await compilerReady()
      if (asked !== text.value) return
      const t = performance.now()
      const result = compiler.compile(asked, { file: 'grains.vey', metadata: true })
      compileTime = performance.now() - t
      const next = instantiate(new WebAssembly.Module(result.bytes))
      if (typeof next.exports.step !== 'function')
        throw Error('Keep pub kernel fn step(mx, my, gust).')
      for (const n of COLUMNS) {
        const [a, b] = [next.arrays['grain.' + n], column(n)]
        if (!a || a.length !== b.length) throw Error('Keep the six columns of grain.')
        a.set(b)
      }
      bytes = result.bytes.length
      vm = next
      last = asked
      forget()
      recordedEnd = tick
      $('grain-note').textContent = 'Swapped. No grain lost.'
      $('grain-note').className = 'good'
      showStats()
    } catch (error) {
      const place = error.line ? 'Line ' + error.line + ': ' : ''
      $('grain-note').textContent = place + error.message
      $('grain-note').className = 'bad'
    }
  }
  const swap = source => {
    text.value = source
    return build()
  }
  if (text) {
    text.value = source
    face_()
    const sync = () => {
      face.parentElement.scrollTop = text.scrollTop
      face.parentElement.scrollLeft = text.scrollLeft
    }
    text.addEventListener('scroll', sync)
    text.addEventListener('input', () => {
      build()
      sync()
    })
    text.addEventListener('focus', () => compilerReady().catch(() => {}))
    // Numbers can be dragged. A press without a drag puts the caret there.
    let drag
    const spot = e => {
      text.style.pointerEvents = 'none'
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#grain-face .num')
      text.style.pointerEvents = ''
      return hit
    }
    text.addEventListener('dragstart', e => e.preventDefault())
    text.addEventListener('mousedown', e => {
      if (drag) e.preventDefault()
    })
    text.addEventListener('pointerdown', e => {
      const hit = spot(e)
      compilerReady().catch(() => {})
      if (hit && hit.textContent.includes('.')) {
        const range = document.createRange()
        range.setStart(face, 0)
        range.setEndBefore(hit)
        const value = hit.textContent
        const digits = value.split('.')[1].length
        drag = {
          x: e.clientX,
          start: range.toString().length,
          length: value.length,
          value: +value,
          digits,
        }
      } else if (e.pointerType === 'touch')
        drag = { x: e.clientX, left: text.scrollLeft, pan: true }
      if (drag) text.setPointerCapture(e.pointerId)
    })
    text.addEventListener('pointermove', e => {
      if (!drag) {
        text.style.cursor =
          e.pointerType === 'mouse' && spot(e)?.textContent.includes('.') ? 'ew-resize' : ''
        return
      }
      const dx = e.clientX - drag.x
      if (drag.pan) {
        text.scrollLeft = drag.left - dx
        return
      }
      if (!drag.moved && Math.abs(dx) < 4) return
      drag.moved = true
      const next = Math.max(0, drag.value + Math.round(dx / 5) / 10 ** drag.digits).toFixed(
        drag.digits,
      )
      const s = text.value
      if (s.slice(drag.start, drag.start + drag.length) === next) return
      text.value = s.slice(0, drag.start) + next + s.slice(drag.start + drag.length)
      drag.length = next.length
      build()
    })
    const drop = () => {
      if (drag && !drag.pan && !drag.moved) {
        text.focus()
        text.setSelectionRange(drag.start, drag.start + drag.length)
      }
      drag = null
    }
    text.addEventListener('pointerup', drop)
    text.addEventListener('pointercancel', drop)
    for (const b of document.querySelectorAll('[data-mood]'))
      b.addEventListener('click', () => {
        let next = source
        for (const pair of JSON.parse(b.dataset.mood)) next = next.replace(pair[0], pair[1])
        for (const o of document.querySelectorAll('[data-mood]'))
          o.setAttribute('aria-pressed', String(o === b))
        swap(next)
        // Show the new rule at once.
        wind.seen = 0
      })
  }

  // ---- run ----
  let before = 0
  let owed = 0
  let shown = 0
  const visible = () => {
    const box = canvas.getBoundingClientRect()
    return box.bottom > 0 && box.top < innerHeight && !document.hidden
  }
  function frame(now) {
    requestAnimationFrame(frame)
    if (globalThis.veyraStage?.hold || !visible()) {
      before = now
      return
    }
    advance(Math.min(0.1, (now - before) / 1000 || 0))
    before = now
  }
  function advance(dt) {
    resize()
    choose()
    const ease = 1 - Math.exp(-dt * 7)
    look = look.map((c, i) => c.map((v, k) => mix(v, toLook[i][k], ease)))
    if (scrub === null) {
      owed += dt / TICK
      let n = Math.min(4, Math.floor(owed))
      owed = Math.min(owed - n, 1)
      while (n-- > 0) {
        record(input())
      }
      recordedEnd = tick
    }
    paint(scrub === null ? owed : 0)
    if ((shown += dt) > 0.5) {
      shown = 0
      showStats()
    }
  }
  resize()
  // Grains start as a loose cloud and fall into the name.
  let seed = 3
  const roll = () => ((seed = (Math.imul(seed, 1103515245) + 12345) | 0) >>> 0) / 4294967296
  for (let k = 0; k < count; k++) {
    column('x')[k] = (roll() * 2.6 - 1.3) * (width / height)
    column('y')[k] = roll() * 2.4 - 1.2
  }
  const start = () => {
    choose()
    root.classList.add('grains-on')
    if (calm.matches) {
      column('x').set(home.x)
      column('y').set(home.y)
    }
    requestAnimationFrame(frame)
  }
  Promise.race([
    document.fonts?.load('800 200px Manrope') ?? 0,
    new Promise(r => setTimeout(r, 1500)),
  ]).then(start, start)
  addEventListener('resize', resize)
  return {
    refresh,
    advance,
    swap,
    get tick() {
      return tick
    },
    seek,
    hash,
    wind,
  }
}
