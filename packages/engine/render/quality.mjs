import { bytes } from './quality-bytes.mjs'
let policy
const clip = (v, l, h) => Math.max(l, Math.min(v, h))

// A nonblocking GPU timer. Read completed queries only, discard the whole
// queue on a clock discontinuity and never touch a timer owned by the host.
class Timer {
  constructor(gl) {
    this.gl = gl
    this.ids = []
    this.free = []
    this.running = null
    this.ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2')
  }
  begin() {
    const { gl, ext, ids } = this
    if (!ext || gl.isContextLost()) return -1
    let time = -1
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      this.dispose()
      return -1
    }
    while (ids.length && gl.getQueryParameter(ids[0], gl.QUERY_RESULT_AVAILABLE)) {
      const id = ids.shift()
      time = gl.getQueryParameter(id, gl.QUERY_RESULT) * 0.000001
      this.free.push(id)
    }
    if (ids.length >= 6 || this.running || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY))
      return time
    this.running = this.free.pop() ?? gl.createQuery()
    if (this.running) gl.beginQuery(ext.TIME_ELAPSED_EXT, this.running)
    return time
  }
  end() {
    if (!this.running) return
    if (!this.gl.isContextLost()) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
      this.ids.push(this.running)
    }
    this.running = null
  }
  dispose() {
    this.end()
    for (const id of this.ids) this.gl.deleteQuery(id)
    for (const id of this.free) this.gl.deleteQuery(id)
    this.ids.length = this.free.length = 0
  }
}
export class DisplayQuality {
  constructor({
    gl = null,
    mode = 'auto',
    target = 60,
    maxPixels = 9437184,
    maxSide = 8192,
    minPixels = 500000,
  } = {}) {
    if (!(target >= 10 && target <= 240) || !(maxPixels >= 1 && maxSide >= 1 && minPixels >= 0))
      throw RangeError('Check display budget')
    if (!policy) policy = new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
    this.policy = new WebAssembly.Instance(policy, { math: Math }).exports
    this.timer = new Timer(gl)
    this.budget = 1000 / target
    this.last = 0
    this.gpu = -1
    this.width = 0
    this.height = 0
    this.maxPixels = maxPixels
    this.minPixels = minPixels
    this.limit = gl
      ? Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS))
      : 16384
    this.maxSide = Math.min(this.limit, maxSide)
    this.canvas = gl?.canvas
    this.lost = () => {
      this.tracking = false
      this.timer.running = null
      this.timer.ids.length = this.timer.free.length = 0
      this.timer.ext = null
      this.policy.pauseQuality()
    }
    this.restored = () => {
      this.timer = new Timer(gl)
      this.reset()
    }
    this.canvas?.addEventListener?.('webglcontextlost', this.lost)
    this.canvas?.addEventListener?.('webglcontextrestored', this.restored)
    this.setMode(mode)
  }
  setMode(value) {
    if (!['auto', 'fast', 'sharp', 'capture'].includes(value))
      throw RangeError('Unknown quality profile ' + value)
    if (this.mode !== value) {
      this.mode = value
      this.reset()
    }
    return this
  }
  reset() {
    this.last = 0
    this.timer.dispose()
    this.policy.resetQuality()
  }
  pause() {
    this.last = 0
    this.timer.dispose()
    this.policy.pauseQuality()
  }
  get pressure() {
    return this.mode === 'fast' ? 5 : this.mode === 'auto' ? this.policy.pressure.value : 0
  }
  get fps() {
    return this.policy.fps.value
  }
  get shadows() {
    return this.pressure === 0 ? 'full' : this.pressure < 3 ? 'low' : 'off'
  }
  observe(interval, ms, gpu = -1) {
    if (this.mode !== 'auto') return 0
    if (!Number.isFinite(interval) || !Number.isFinite(ms) || !Number.isFinite(gpu)) {
      this.pause()
      return 0
    }
    return this.policy.observeFrame(interval, ms, gpu, this.budget)
  }
  begin(now, visible = true) {
    this.tracking = this.mode === 'auto' && visible
    if (!this.tracking) {
      if (this.last) this.pause()
      return
    }
    this.gpu = this.timer.begin()
    this.dt = this.last ? now - this.last : 0
    this.last = now
    this.startTime = performance.now()
  }
  end() {
    if (!this.tracking) return 0
    this.tracking = false
    this.timer.end()
    return this.observe(this.dt, performance.now() - this.startTime, this.gpu)
  }
  // CSS dimensions are independent of device density. Never shrink a small
  // viewport just because it is a touch screen or because it has many cores.
  resize(w, h, dpr = globalThis.devicePixelRatio ?? 1) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false
    if (!Number.isFinite(dpr) || dpr <= 0) dpr = 1
    const edge = Math.max(w, h),
      area = w * h
    const ceiling = Math.min(dpr, this.limit / edge)
    const native = Math.min(ceiling, this.maxSide / edge, Math.sqrt(this.maxPixels / area))
    let scale
    switch (this.mode) {
      case 'capture':
        scale = Math.min(1920 / edge, this.limit / edge)
        break
      case 'sharp':
        scale = Math.min(ceiling, Math.sqrt(33554432 / area))
        break
      case 'fast':
        scale = Math.min(native, 1280 / edge, Math.sqrt(960000 / area))
        break
      default: {
        const floor = Math.min(
          native,
          Math.max(Math.min(0.78, Math.sqrt(2100000 / area)), Math.sqrt(this.minPixels / area)),
        )
        scale = Math.max(floor, native * this.policy.factor())
      }
    }
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale))
    const changed =
      this.width !== width || this.height !== height || w !== this.cssWidth || h !== this.cssHeight
    this.width = width
    this.height = height
    this.cssWidth = w
    this.cssHeight = h
    this.dpr = dpr
    this.scale = scale
    return changed
  }
  dispose() {
    this.canvas?.removeEventListener?.('webglcontextlost', this.lost)
    this.canvas?.removeEventListener?.('webglcontextrestored', this.restored)
    this.timer.dispose()
  }
}
