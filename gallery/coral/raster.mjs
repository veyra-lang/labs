import { makePool } from './worker.mjs'
import { webgl, comparePixels } from './gl.mjs'

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const bounded = (x, low, high) => Math.max(low, Math.min(x, high))
const trialWidth = 288,
  trialHeight = 162

export async function makeRaster(app, host, program, reference, { label, progress, finished }) {
  app.c.hidden = true
  app.c.width = app.c.height = 1
  const glCanvas = document.createElement('canvas'),
    cpuCanvas = document.createElement('canvas')
  for (const canvas of [cpuCanvas, glCanvas]) {
    canvas.className = 'raster'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', label)
    canvas.hidden = true
    host.prepend(canvas)
  }
  const ctx = cpuCanvas.getContext('2d', { alpha: false })
  const pool = await makePool(app.vm)
  const cpuOnly = new URLSearchParams(location.search).has('cpu')
  let gl = null,
    chosen = 'wasm',
    forced = 'auto',
    reason = 'missing',
    current = null
  let pending = null,
    active = null,
    revision = 0,
    disposed = false,
    schedule = 0,
    measuring = false
  const waiters = []
  const times = []
  let samplesSinceScale = 0
  const draftSize = { wasm: 68000, gl: 340000 }
  const bulb = app.meta.id === 'bulb'
  const budget = bulb ? 11 : 10
  function failGPU(code) {
    gl?.close()
    gl = null
    chosen = 'wasm'
    if (forced === 'gl') forced = 'auto'
    reason = code
  }
  if (!cpuOnly)
    try {
      gl = webgl(glCanvas, program)
    } catch {
      failGPU('compile')
    }
  glCanvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    failGPU('lost')
    if (!measuring && !active && !disposed && current) request(current.args, false, current.deep)
  })
  function show(canvas) {
    glCanvas.hidden = canvas !== glCanvas
    cpuCanvas.hidden = canvas !== cpuCanvas
    host.dataset.surface = canvas === glCanvas ? 'gl' : 'wasm'
  }
  function size(draft, which) {
    const w = Math.max(2, host.clientWidth),
      h = Math.max(2, host.clientHeight)
    const local = which === 'wasm' && !pool.count
    const density = draft
      ? 1
      : local
        ? Math.max(1, Math.min(1.5, devicePixelRatio))
        : Math.max(1.5, Math.min(2, devicePixelRatio))
    const cap = draft ? draftSize[which] : local ? 1572864 : 4194304
    const scale = Math.min(density, Math.sqrt(cap / (w * h)), 4096 / w, 8192 / h)
    return { w: Math.max(2, Math.floor(w * scale)), h: Math.max(2, Math.floor(h * scale)) }
  }
  function drawCPU(image) {
    if (cpuCanvas.width !== image.width || cpuCanvas.height !== image.height) {
      cpuCanvas.width = image.width
      cpuCanvas.height = image.height
    }
    ctx.putImageData(image, 0, 0)
    show(cpuCanvas)
  }
  async function trial(rounds) {
    const args = [...reference, 1]
    const ms = { gl: [], wasm: [] }
    let mean = 0,
      fraction = 0,
      eligible = true
    for (let i = 0; i < rounds; i++) {
      const images = {}
      for (const path of i % 2 ? ['gl', 'wasm'] : ['wasm', 'gl']) {
        const start = performance.now()
        images[path] =
          path === 'gl'
            ? gl.draw(trialWidth, trialHeight, args, true)
            : await pool.render(trialWidth, trialHeight, args)
        ms[path].push(performance.now() - start)
      }
      const result = comparePixels(images.gl, images.wasm)
      mean = Math.max(mean, result.mean)
      fraction = Math.max(fraction, result.fraction)
      eligible &&= result.equivalent
    }
    return {
      w: trialWidth,
      h: trialHeight,
      rounds,
      workers: pool.count,
      gl: median(ms.gl),
      wasm: median(ms.wasm),
      mean,
      fraction,
      equivalent: eligible,
    }
  }
  async function calibrate() {
    if (!gl) return
    try {
      await trial(1)
      const sample = await trial(3)
      if (!sample.equivalent) {
        failGPU('mismatch')
        return
      }
      chosen = sample.gl <= Math.max(3.0, sample.wasm * 1.65) ? 'gl' : 'wasm'
      reason = chosen === 'gl' ? 'ready' : 'timing'
      for (const key of ['wasm', 'gl']) {
        const pixels = (trialWidth * trialHeight * budget) / Math.max(0.7, sample[key])
        draftSize[key] = bounded(
          Math.round(pixels * (bulb ? 1.9 : 1.4)),
          25000,
          key === 'gl' ? 850000 : 490000,
        )
      }
    } catch {
      failGPU('compile')
    }
  }
  await calibrate()

  function complete() {
    if (active || pending || measuring) return
    for (const resolve of waiters.splice(0)) resolve(current)
  }
  function ready() {
    if (!active && !pending && !measuring) return Promise.resolve(current)
    return new Promise(resolve => waiters.push(resolve))
  }
  function queue() {
    if (schedule || active || !pending || disposed || measuring) return
    schedule = requestAnimationFrame(() => {
      schedule = 0
      void pump()
    })
  }
  function request(args, draft = false, deep = false) {
    if (disposed) return
    if (active && !active.draft) active.cancelled = true
    pending = { revision: ++revision, args: [...args], draft, deep, cancelled: false }
    host.dataset.state = draft ? 'moving' : 'rendering'
    queue()
  }
  async function pump() {
    if (disposed || measuring || active || !pending) return
    const job = (active = pending)
    pending = null
    const precise = !bulb && (!job.draft || job.deep)
    const useGPU = !precise && gl && (forced === 'gl' || (forced === 'auto' && chosen === 'gl'))
    const path = useGPU ? 'gl' : 'wasm'
    const quality = precise ? 2 : job.draft ? 0 : 1
    const { w, h } = size(job.draft, path)
    const args = [...job.args, quality]
    const start = performance.now()
    try {
      if (useGPU) {
        // A single-pixel read fences small interactive draws immediately.
        // On full-resolution images avoid stalling the UI thread.
        gl.draw(w, h, args, false, job.draft)
        if (!job.draft) await gl.settle()
        if (!job.cancelled && !disposed) show(glCanvas)
      } else {
        job.progress = value => {
          if (!job.draft && !job.cancelled) progress?.(value, pool.count)
        }
        const image = await pool.render(w, h, args, job)
        if (image && !job.cancelled && !disposed) drawCPU(image)
      }
      if (job.cancelled || disposed) return
      const now = performance.now(),
        ms = now - start
      if (job.draft) {
        if (now - (times[times.length - 1] ?? now) > 250) {
          times.length = 0
          samplesSinceScale = 0
        }
        times.push(now)
        if (times.length > 30) times.shift()
        // Rendering time includes device work. Recent display cadence also
        // catches time spent in the driver or resizing the backing surface.
        // Use a short window to avoid changing canvas size on every frame.
        samplesSinceScale++
        if (ms > 28 || samplesSinceScale >= 7) {
          const cadence = times.length >= 7 ? (now - times[times.length - 7]) / 6 : 0
          const factor =
            ms > 28
              ? 0.62
              : ms > 17 || (cadence > 21 && ms > 9)
                ? 0.78
                : ms < 10 && cadence < 17.5
                  ? 1.17
                  : 1
          const ceiling = Math.min(
            host.clientWidth * host.clientHeight,
            path === 'gl' ? 1000000 : 550000,
          )
          draftSize[path] = bounded(
            Math.round(draftSize[path] * factor),
            20000,
            Math.max(20000, ceiling),
          )
          samplesSinceScale = 0
        }
      }
      const fps =
        job.draft && times.length >= 5 ? ((times.length - 1) * 1000) / (now - times[0]) : 0
      current = {
        args: job.args,
        deep: job.deep,
        draft: job.draft,
        path,
        w,
        h,
        ms,
        quality,
        workers: pool.count,
        revision: job.revision,
        fps,
      }
      if (!pending) host.dataset.state = job.draft ? 'moving' : 'ready'
      finished?.(current)
    } catch (error) {
      if (disposed) return
      if (useGPU) {
        failGPU('lost')
        if (!pending) request(job.args, job.draft, job.deep)
      } else {
        host.dataset.state = 'failed'
        app.say(app.tr('Не удалось построить кадр', 'Could not render a frame'))
        console.error(error)
      }
    } finally {
      active = null
      queue()
      complete()
    }
  }

  async function compare() {
    if (measuring || !gl) return null
    await ready()
    if (!gl || disposed || measuring) return null
    measuring = true
    if (current?.path === 'gl') {
      cpuCanvas.width = glCanvas.width
      cpuCanvas.height = glCanvas.height
      ctx.drawImage(glCanvas, 0, 0)
      show(cpuCanvas)
    }
    const restore = current
    try {
      await trial(1)
      return await trial(5)
    } catch {
      failGPU('lost')
      return null
    } finally {
      measuring = false
      if (!pending && restore?.path === 'gl') request(restore.args, false, restore.deep)
      queue()
      complete()
    }
  }

  function close() {
    disposed = true
    cancelAnimationFrame(schedule)
    if (active) active.cancelled = true
    pending = null
    pool.close()
    gl?.close()
    complete()
  }
  window.addEventListener('pagehide', close, { once: true })
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  return {
    request,
    compare,
    ready,
    close,
    set backend(value) {
      if (!['auto', 'gl', 'wasm'].includes(value) || (value === 'gl' && !gl)) return
      forced = value
    },
    get backend() {
      return forced
    },
    get canvas() {
      return glCanvas.hidden ? cpuCanvas : glCanvas
    },
    get available() {
      return !!gl
    },
    get choice() {
      return chosen
    },
    get reason() {
      return reason
    },
    get current() {
      return current
    },
    get busy() {
      return !!(active || pending || measuring)
    },
  }
}
