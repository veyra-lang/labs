// GPU time is optional. Reading queries is deferred and never calls finish.
export function gpuClock(gl) {
  let ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let pending = [],
    current = null,
    last = null,
    completed = 0
  function begin() {
    if (!ext || gl.isContextLost?.()) return
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      clear()
      return
    }
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const handle = pending.shift()
      last = gl.getQueryParameter(handle, gl.QUERY_RESULT) / 1e6
      gl.deleteQuery(handle)
      completed++
    }
    if (pending.length >= 6 || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return
    current = gl.createQuery()
    if (current) gl.beginQuery(ext.TIME_ELAPSED_EXT, current)
  }
  function end() {
    if (!current) return
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    pending.push(current)
    current = null
  }
  function abandon() {
    current = null
    pending.length = 0
    ext = null
    last = null
    completed = 0
  }
  function restore() {
    abandon()
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  }
  function clear() {
    if (gl.isContextLost?.()) return abandon()
    end()
    for (const handle of pending) gl.deleteQuery(handle)
    pending = []
    last = null
    completed = 0
  }
  return {
    begin,
    end,
    abandon,
    restore,
    clear,
    read: () => ({ gpuMs: last, gpuTiming: Boolean(ext), gpuQueries: completed }),
  }
}

export function geometryBudget(scene) {
  const buffers = new Set(),
    textures = new Set(),
    seen = new Set()
  let geometryBytes = 0,
    sourceTextureBytes = 0
  function add(array) {
    const block = array?.buffer
    if (block && !buffers.has(block)) {
      buffers.add(block)
      geometryBytes += block.byteLength
    }
  }
  scene.traverse(object => {
    const g = object.geometry
    if (g) {
      add(g.index?.array)
      for (const a of Object.values(g.attributes)) add(a.array)
      add(object.instanceMatrix?.array)
      add(object.instanceColor?.array)
    }
    for (const m of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!m || seen.has(m)) continue
      seen.add(m)
      for (const v of Object.values(m)) {
        if (
          !v ||
          textures.has(v) ||
          v.isRenderTargetTexture ||
          !(v.image?.data || v.data?.byteLength)
        )
          continue
        textures.add(v)
        const n = v.image?.data?.byteLength ?? v.data?.byteLength
        if (n) sourceTextureBytes += n
      }
    }
  })
  return { geometryBytes, sourceTextureBytes }
}

export function targetBudget(targets) {
  let bytes = 0
  for (const [target, channels] of targets) {
    if (!target) continue
    bytes +=
      target.width *
        target.height *
        (channels + (target.depthBuffer ? 4 : 0)) *
        (1 + (target.samples ?? 0)) +
      Math.round(target.texture.generateMipmaps ? (target.width * target.height * channels) / 3 : 0)
  }
  return bytes
}
