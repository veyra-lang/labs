import * as R from '../../packages/engine/render/index.mjs'
import { prepareCompute, Timeline } from '../../src/index.mjs'
import { traces } from './traces.mjs'
import { clamp, rng, download, saveCanvas } from '../paint.mjs'
export default function galaxy(app) {
  const { c, e, a, vm } = app

  app.$('area').setAttribute('aria-label', 'Tidal Arms')

  document.querySelector('.home').setAttribute('aria-label', 'Veyra · Gallery')

  const scene = new R.Scene(),
    camera = new R.Perspective(42, 1, 0.1, 2600)
  const renderer = new R.Renderer({
    canvas: c,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x04070f)
  const world = new R.Group()
  scene.add(world)
  const rand = rng(3916),
    n = 3600
  const geo = new R.Geometry()
  geo.setAttribute(
    'position',
    new R.FloatAttribute(
      Array.from({ length: 3 * n }, () => 1000 * (rand() - 0.5)),
      3,
    ),
  )
  const bg = new R.Points(
    geo,
    new R.PointPaint({
      color: 0xb6dbff,
      size: 0.83,
      transparent: true,
      opacity: 0.46,
      blending: 'add',
      depthWrite: false,
    }),
  )
  scene.add(bg)
  const stars = new R.Geometry()
  for (const [key, field] of [
    ['position', 'x'],
    ['sy', 'y'],
    ['sz', 'z'],
    ['tone', 'tone'],
  ])
    stars.setAttribute(key, new R.Attribute(a['star.' + field], 1).setUsage(R.DynamicDrawUsage))
  stars.boundingSphere = new R.Sphere(new R.Vec3(), 400)
  const un = { height: { value: 1024 }, light: { value: 1 } }
  const glow = new R.Points(
    stars,
    new R.Program({
      uniforms: un,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: 'add',
      vertexShader: `attribute float sy,sz,tone; uniform float height;varying float vTone,lum;
    void main(){
      vec4 v=modelViewMatrix*vec4(position.x,sy,sz,1.);
      gl_Position=projectionMatrix*v;
      vTone=tone;
      float bright=pow(abs(tone),6.);
      lum=.22+.78*bright;
      gl_PointSize=clamp(height*(.98+bright*1.52)/(-v.z),1.,12.);
    }`,
      fragmentShader: `varying float vTone,lum; uniform float light;
      void main(){
        vec3 col=vTone>0.?mix(vec3(.69,.12,.064),vec3(1.,.71,.32),lum):mix(vec3(.18,.18,.77),vec3(.32,.865,1.),lum);
        vec2 p=gl_PointCoord*2.-1.;
        float v=exp(-dot(p,p)*4.);
        gl_FragColor=vec4(col,v*lum*.62*light);
      }`,
    }),
  )
  glow.frustumCulled = false
  world.add(glow)
  const cores = [0, 1].map(i => {
    const mesh = new R.Mesh(
      R.plane(126, 126),
      new R.Program({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: 'add',
        uniforms: {
          col: { value: i ? new R.Vec3(1, 0.34, 0.15) : new R.Vec3(0.175, 0.46, 1) },
        },
        vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;vec4 centre=modelViewMatrix*vec4(0.,0.,0.,1.);gl_Position=projectionMatrix*(centre+vec4(position,0.));}`,
        fragmentShader: `uniform vec3 col;varying vec2 p;void main(){
        float r=length(p);
        vec3 color=col*(exp(-r*3.9)*.54+exp(-r*15.)*.79)+vec3(1.)*exp(-r*45.);
        color+=col*exp(-abs(p.y)*230.-abs(p.x)*6.)*.56;
        gl_FragColor=vec4(color,1.);
      }`,
      }),
    )
    world.add(mesh)
    return mesh
  })
  const history = new Timeline(vm, { steps: 9, maxBytes: 36 * 1024 * 1024 })
  const tracks = traces(vm, world)
  const matrix = new R.Mat4(),
    v = new R.Vec3()
  let angle = 0.067,
    incline = 0.38,
    zoom = 1,
    span = 95,
    speed = 1.45,
    lastSave = -1
  let drag,
    kernel,
    busy = false,
    picking = false,
    paused = false,
    firstChange = true,
    renderDirty = true
  const queue = new Map()
  const panel = app.extra
  const $ = app.$
  panel.innerHTML =
    '<section class="scope"><div class="plate" id="sky"></div><h1>' +
    'Tidal Arms</h1><div class="legend"><span>Both cores</span><span>No blue core' +
    '</span></div></section><section class="readout"><span id="tracked"></span><strong id="distance"></strong><span>' +
    'Mean separation</span><span id="elapsed"></span></section>' +
    '<div class="actions"><button id="cohort"></button><button id="core"></button>' +
    '<button id="near" aria-label="Zoom in">+</button><button id="far" aria-label="Zoom out">−</button></div>' +
    '<div class="guide"></div><div class="obs"><span id="engine">Wasm SIMD</span><em id="epoch"></em></div>'

  const guide = panel.querySelector('.guide')
  const near = $('near'),
    far = $('far'),
    choose = $('cohort'),
    core = $('core')
  const editSpan = app.range('separation', 'Orbit', 60, 155, 95, 5, v => {
    action('span', () => {
      span = v
      startOver(false)
    })
  })
  const pace = app.range(
    'pace',
    'Rate',
    0.1,
    4,
    1.45,
    0.05,
    v => {
      speed = v
    },
    v => v.toFixed(2) + '×',
  )
  const force = app.range(
    'force',
    'Gravity',
    0.25,
    2.25,
    1,
    0.05,
    v => {
      const snapshot = firstChange
      firstChange = false
      action(
        'force',
        () => {
          if (snapshot) remember()
          e.gravity.value = v
          sync()
        },
        true,
      )
    },
    v => v.toFixed(2),
  )
  force.addEventListener('change', () => {
    firstChange = true
  })
  force.addEventListener('pointerdown', () => {
    firstChange = true
  })
  const rewind = app.button('rewind', 'Rewind', () => {
    app.pause()
    action('rewind', () => {
      if (!history.rewind()) return
      lastSave = e.time.value - 0.01
      firstChange = true
      picking = false
      dirty()
      sync()
    })
  })
  const select = app.select(
    'backend',
    [
      ['wasm', 'Wasm SIMD'],
      ['webgpu', 'WebGPU'],
    ],
    key => {
      action('engine', () => switchEngine(key))
    },
  )

  select.setAttribute('aria-label', 'Compute backend')

  app.button(
    'save',
    'PNG',
    () =>
      action('save', () => {
        draw()
        saveCanvas(c, 'Tidal-Arms')
      }),
    'action',
  )
  app.button('orbit-csv', 'CSV', () =>
    action('csv', () => {
      download(tracks.csv(), 'Tidal-Arms.csv', 'text/csv')
    }),
  )
  choose.onclick = () => {
    picking = !picking
    sync()
  }
  core.onclick = () =>
    action('core', () => {
      remember()
      e.fork(!e.companion.value)
      dirty()
      sync()
    })
  near.onclick = () => magnify(0.81)
  far.onclick = () => magnify(1 / 0.81)
  function magnify(ratio) {
    zoom = clamp(zoom * ratio, 0.32, 2.4)
    if (paused) draw()
  }
  // Serialize mutations and snapshots with optional WebGPU readback. Captures,
  // comparison forks and rewinds must all use a single completed batch.
  function action(key, fn, preserve = false) {
    if (busy) {
      if (preserve) queue.set(Symbol(key), fn)
      else queue.set(key, fn)
    } else {
      fn()
      if (!busy) draw()
    }
  }
  function flush() {
    busy = false
    while (queue.size && !busy) {
      const [key, fn] = queue.entries().next().value
      queue.delete(key)
      fn()
    }
    if (!busy) draw()
  }
  async function switchEngine(key) {
    busy = true
    select.disabled = true
    kernel?.dispose()
    kernel = null
    try {
      if (key === 'webgpu') kernel = await prepareCompute(vm, 'step', { backend: key })
    } catch {
      fallback()
    }
    $('engine').textContent = kernel ? 'WebGPU' : 'Wasm SIMD'
    select.disabled = false
    flush()
  }
  function fallback() {
    kernel?.dispose()
    kernel = null
    select.value = 'wasm'
    $('engine').textContent = 'Wasm SIMD'
    app.say('WebGPU unavailable. Running on WebAssembly.')
  }
  function sync() {
    const both = e.companion.value === 1
    force.update(e.gravity.value)
    editSpan.update(e.reach.value)
    rewind.disabled = history.length === 0
    choose.textContent = picking ? 'Cancel' : 'Pick stars'
    choose.classList.toggle('active', picking)
    choose.setAttribute('aria-pressed', String(picking))
    c.classList.toggle('picking', picking)
    core.textContent = both ? 'Remove blue core' : 'Restore blue core'
    $('sky').textContent = '131,072 stars · ' + (both ? 'two cores' : 'one core')
    $('tracked').textContent = 'Tracked stars · ' + e.selected.value
    guide.textContent = picking
      ? 'Tap a disc to follow up to 8 nearby stars.'
      : app.phone
        ? 'Drag the sky to rotate'
        : 'Drag to orbit. Scroll to zoom.'
  }
  function dirty() {
    renderDirty = true
    for (const k of ['position', 'sy', 'sz']) stars.attributes[k].needsUpdate = true
  }
  function remember() {
    history.save()
    lastSave = e.time.value
    rewind.disabled = false
  }
  function startOver(full) {
    if (full) {
      span = 95
      speed = 1.45
      pace.update(speed)
      e.gravity.value = 1
      e.companion.value = 1
      angle = 0.067
      incline = 0.38
      zoom = 1
    }
    e.reset(span)
    e.firstGroup()
    history.clear()
    firstChange = true
    lastSave = -1
    drag = null
    picking = false
    dirty()
    sync()
  }
  function reset() {
    action('restart', () => startOver(true))
  }
  startOver(true)
  let totalCost = 0,
    totalSteps = 0,
    batches = 0,
    lastKernel
  let stepCost = null
  let costBackend = false
  function costLabel() {
    $('engine').textContent =
      (kernel ? 'WebGPU' : 'Wasm SIMD') +
      (stepCost == null || costBackend !== !!kernel ? '' : ' · ' + stepCost + ' ms/step')
  }
  function report(start, n) {
    if (lastKernel !== kernel) {
      totalCost = totalSteps = batches = 0
      lastKernel = kernel
    }
    totalCost += performance.now() - start
    totalSteps += n
    if (++batches === 12) {
      stepCost = (totalCost / totalSteps).toFixed(2)
      costBackend = !!kernel
      costLabel()
      totalSteps = totalCost = batches = 0
    }
  }
  function update(dt) {
    if (busy || dt <= 0) return
    if (e.time.value >= 48) {
      app.pause()
      app.say('Run complete. Save tracks, rewind, or resume from the beginning.')
      return
    }
    if (e.time.value - lastSave >= 0.82) remember()
    const elapsed = Math.min(dt * speed, 0.72, 48 - e.time.value)
    const n = Math.max(1, Math.ceil(elapsed / 0.012)),
      step = elapsed / n
    const start = performance.now()
    e.centres(elapsed)
    const cpu = () => {
      for (let j = 0; j < n; j++) e.step(step)
    }
    const finish = () => {
      report(start, n)
      e.follow(n, step)
      dirty()
    }
    if (kernel) {
      busy = true
      kernel
        .repeat(n, step)
        .catch(() => {
          fallback()
          cpu()
        })
        .then(finish)
        .finally(flush)
    } else {
      cpu()
      finish()
    }
  }
  function draw() {
    if (busy) return
    if (renderDirty) {
      tracks.update(app.ratio)
      renderDirty = false
    }
    world.rotation.set(incline, app.phone ? -0.055 : 0.15, angle + (app.phone ? 0.88 : 0), 'YXZ')
    bg.rotation.z = angle * 0.12
    cores[0].visible = !!e.companion.value
    cores.forEach((v, i) => {
      const s = i ? 1 : -1
      v.position.set(s * e.cx.value, s * e.cy.value, 0)
    })
    camera.position.set(0, 0, (app.phone ? 567 : 352) * zoom)
    renderer.render(scene, camera)
    $('epoch').textContent = 't = ' + e.time.value.toFixed(2)
    $('elapsed').textContent = 'Elapsed ' + (e.time.value - e.forkTime.value).toFixed(2)
    $('distance').textContent = e.meanGap.value.toFixed(2)
  }
  function projection() {
    matrix
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(world.matrixWorld)
    return matrix
  }
  function pick(p) {
    const x = (2 * p.x) / app.w - 1,
      y = 1 - (2 * p.y) / app.h
    const radius = (app.phone ? 55 : 38) / app.py,
      aspect = app.px / app.py
    const transform = projection().elements.slice()
    action('pick', () => {
      a.projection.set(transform)
      remember()
      const found = e.selectAt(x, y, radius, aspect)
      if (!found) {
        history.rewind()
        lastSave = e.time.value - 0.01
        app.say('No stars here. Tap a brighter patch.')
      } else picking = false
      dirty()
      sync()
    })
  }
  function press(p) {
    if (picking) pick(p)
    else drag = { ...p, angle, incline }
  }
  function move(p) {
    if (drag && p.id === drag.id) {
      angle = drag.angle + (p.x - drag.x) * 0.006
      incline = drag.incline + (p.y - drag.y) * 0.007
      if (paused) draw()
    }
  }
  function release() {
    drag = null
  }
  // The shared live controller intentionally ignores a paused canvas. Keep
  // inspection, picking and camera motion available while time stands still.
  function stopped(fn) {
    return ev => {
      if (!paused || $('resume').hidden) return
      const r = c.getBoundingClientRect()
      if (ev.type === 'pointerdown') c.setPointerCapture(ev.pointerId)
      fn({
        id: ev.pointerId,
        x: ((ev.clientX - r.left) * app.w) / r.width,
        y: ((ev.clientY - r.top) * app.h) / r.height,
      })
    }
  }
  c.addEventListener('pointerdown', stopped(press))
  c.addEventListener('pointermove', stopped(move))
  c.addEventListener('pointerup', stopped(release))
  c.addEventListener('pointercancel', stopped(release))
  c.addEventListener(
    'wheel',
    ev => {
      if (!paused || $('resume').hidden) return
      ev.preventDefault()
      magnify(Math.exp(ev.deltaY * 0.001))
    },
    { passive: false },
  )
  function target(id) {
    v.set(a['star.x'][id], a['star.y'][id], a['star.z'][id]).applyMatrix4(projection())
    return [(v.x + 1) * app.w * 0.5, (1 - v.y) * app.h * 0.5]
  }
  return {
    reset,
    draw,
    update,
    press,
    move,
    release,
    pause(value) {
      paused = value
      drag = null
      if (!value && e.time.value >= 48) action('again', () => startOver(false))
    },
    resize() {
      camera.aspect = app.px / app.py
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(app.ratio)
      renderer.setSize(app.px, app.py, false)
      un.height.value = c.height
      un.light.value = app.phone ? 1.08 : 1
      renderDirty = true
      sync()
    },
    wheel(p, dy) {
      magnify(Math.exp(dy * 0.001))
    },
    state: () => ({
      ids: Array.from(a['twin.id'].subarray(0, e.selected.value)),
      selected: e.selected.value,
      records: e.records.value,
      time: e.time.value,
      start: e.forkTime.value,
      mean: e.meanGap.value,
      peak: e.peakGap.value,
      gravity: e.gravity.value,
      companion: e.companion.value,
      engine: kernel ? 'webgpu' : 'wasm',
      target: target(1223),
      history: history.length,
      angle,
      incline,
      zoom,
      busy,
      paused,
      picking,
    }),
  }
}
