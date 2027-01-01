// Actual main-thread frame cost and, where available, asynchronous GPU
// elapsed time. Query at most four frames a second and never wait for the GPU.
export function frameStats() {
  let gl = null,
    ext = null,
    query = null,
    open = false,
    attempted = false
  let last = 0,
    frames = 0,
    sum = 0,
    began = 0,
    next = 0
  const value = { fps: null, cpu: null, gpu: null, active: false, begin, end, reset }
  function release() {
    if (!query) return
    if (open) gl.endQuery(ext.TIME_ELAPSED_EXT)
    gl.deleteQuery(query)
    query = null
    open = false
  }
  function reset() {
    if (query && !gl.isContextLost()) release()
    gl = ext = query = null
    open = attempted = value.active = false
    frames = sum = began = next = last = 0
    value.cpu = value.gpu = value.fps = null
  }
  function begin(renderer) {
    value.active = true
    if (!attempted && renderer?.getContext) {
      attempted = true
      gl = renderer.getContext()
      ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2')
    }
    if (!ext || last < next) return
    next = last + 240
    if (gl.isContextLost()) return reset()
    if (query) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
      const valid = !gl.getParameter(ext.GPU_DISJOINT_EXT)
      const time = valid ? gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 : null
      value.gpu = time > 0 && time < 1000 ? time : null
      release()
    }
    if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return
    query = gl.createQuery()
    if (query) {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      open = true
    }
  }
  function end(now, cpu) {
    if (open) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      open = false
    }
    value.active = false
    if (!last || now - last > 1700) {
      began = last = now
      sum = frames = 0
      return
    }
    last = now
    frames++
    sum += cpu
    if (now - began >= 400) {
      value.fps = (1000 * frames) / (now - began)
      value.cpu = sum / frames
      began = now
      frames = sum = 0
    }
  }
  return value
}
