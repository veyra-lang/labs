import { vertex, pixel, skyVertex, skyPixel } from './shaders.mjs'

export function renderer(canvas) {
  const options = {
    alpha: false,
    antialias: true,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
  }
  const modern = canvas.getContext('webgl2', options)
  const gl = modern || canvas.getContext('webgl', options)
  if (!gl || (!modern && !gl.getExtension('OES_standard_derivatives')))
    throw Error('Enable WebGL to ride this slope.')
  function shader(type, input) {
    const isVertex = type === gl.VERTEX_SHADER
    const source = modern
      ? '#version 300 es\n' +
        (isVertex ? '' : 'precision highp float; out vec4 paint;\n') +
        input
          .replace(/\battribute\b/g, 'in')
          .replace(/\bvarying\b/g, isVertex ? 'out' : 'in')
          .replace(/\bgl_FragColor\b/g, 'paint')
      : (isVertex ? '' : '#extension GL_OES_standard_derivatives : enable\n') + input
    const unit = gl.createShader(type)
    gl.shaderSource(unit, source)
    gl.compileShader(unit)
    if (!gl.getShaderParameter(unit, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(unit))
    return unit
  }
  function program(vs, fs) {
    const p = gl.createProgram()
    for (const [type, input] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const part = shader(type, input)
      gl.attachShader(p, part)
      gl.deleteShader(part)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    return { program: p, scene: gl.getUniformLocation(p, 'u[0]') }
  }
  const objects = program(vertex, pixel),
    sky = program(skyVertex, skyPixel)
  const horizon = gl.createBuffer()
  const fixed = gl.createBuffer(),
    moving = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, horizon)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const screen = gl.getAttribLocation(sky.program, 'corner')
  const pos = gl.getAttribLocation(objects.program, 'position')
  const detail = gl.getAttribLocation(objects.program, 'detail')
  let active
  function apply(program) {
    gl.useProgram(program.program)
    gl.uniform4fv(program.scene, active.data.camera)
  }
  function bind(mesh, start, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(detail, 3, gl.FLOAT, false, 24, 12)
    gl.drawArrays(gl.TRIANGLES, start, count)
  }
  function stage(game) {
    active = game
    const n = game.api.bake()
    if (n <= 0) throw Error('Scenery exceeds the vertex budget.')
    gl.bindBuffer(gl.ARRAY_BUFFER, fixed)
    gl.bufferData(gl.ARRAY_BUFFER, game.data.mesh.subarray(0, n * 6), gl.STATIC_DRAW)
  }
  const [maxWidth, maxHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS)
  const edge = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
  function resize() {
    const w = Math.max(1, canvas.clientWidth)
    const h = Math.max(1, canvas.clientHeight)
    // Keep dense phone displays and 4K monitors sharp. Bound multisample
    // memory on oversized displays and respect both WebGL limits.
    const scale = Math.min(
      window.devicePixelRatio || 1,
      Math.min(maxWidth, edge) / w,
      Math.min(maxHeight, edge) / h,
      Math.sqrt(9437184 / (w * h)),
    )
    const width = Math.max(1, Math.round(w * scale))
    const height = Math.max(1, Math.round(h * scale))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  }
  function paint(overhead, time) {
    const { state: s, api: e, data } = active
    const live = e.draw(canvas.width / canvas.height, overhead, time)
    if (live < 0) throw Error('Moving geometry exceeds its vertex budget.')
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    apply(sky)
    gl.bindBuffer(gl.ARRAY_BUFFER, horizon)
    gl.enableVertexAttribArray(screen)
    gl.vertexAttribPointer(screen, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disableVertexAttribArray(screen)
    gl.enable(gl.DEPTH_TEST)
    apply(objects)
    gl.enableVertexAttribArray(pos)
    gl.enableVertexAttribArray(detail)
    bind(fixed, 0, s.distant)
    bind(fixed, s.firstPoint, s.stopPoint - s.firstPoint)
    if (live > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, moving)
      gl.bufferData(gl.ARRAY_BUFFER, data.mesh.subarray(0, live * 6), gl.STREAM_DRAW)
      bind(moving, 0, live)
    }
    gl.disableVertexAttribArray(pos)
    gl.disableVertexAttribArray(detail)
  }
  function postcard(target, overhead) {
    // A high-resolution render from the same recorded step. The visible
    // framebuffer is restored synchronously before control returns.
    canvas.width = 1440
    canvas.height = 960
    gl.viewport(0, 0, 1440, 960)
    try {
      paint(false, 0)
      target.drawImage(canvas, 0, 0)
    } finally {
      resize()
      paint(overhead, 0)
    }
  }
  resize()
  return { stage, paint, resize, postcard }
}
