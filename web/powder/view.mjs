import { vertex, pixel, skyVertex, skyPixel } from './shaders.mjs'
import { depthVertex, depthPixel, mistVertex, mistPixel } from './shaders.mjs'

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
          .replace(/\btexture2D\b/g, 'texture')
          .replace(/\bgl_FragColor\b/g, 'paint')
      : (isVertex ? '' : '#extension GL_OES_standard_derivatives : enable\n') + input
    const unit = gl.createShader(type)
    gl.shaderSource(unit, source)
    gl.compileShader(unit)
    if (!gl.getShaderParameter(unit, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(unit))
    return unit
  }
  function program(vs, fs, corner = false) {
    const p = gl.createProgram()
    for (const [type, input] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const part = shader(type, input)
      gl.attachShader(p, part)
      gl.deleteShader(part)
    }
    gl.bindAttribLocation(p, 0, corner ? 'corner' : 'position')
    if (!corner) gl.bindAttribLocation(p, 1, 'detail')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    return { program: p, scene: gl.getUniformLocation(p, 'u[0]') }
  }
  const objects = program(vertex, pixel),
    sky = program(skyVertex, skyPixel, true)
  const depth = program(depthVertex, depthPixel),
    air = program(mistVertex, mistPixel)
  const lamps = gl.getUniformLocation(objects.program, 'lamps[0]')
  const lampCount = gl.getUniformLocation(objects.program, 'lampCount')
  const movingLight = gl.getUniformLocation(depth.program, 'movingLight')
  const horizon = gl.createBuffer(),
    fixed = gl.createBuffer(),
    moving = gl.createBuffer(),
    houses = gl.createBuffer(),
    deck = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, horizon)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const [maxWidth, maxHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS)
  const edge = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
  const side = Math.min(edge, gl.getParameter(gl.MAX_TEXTURE_SIZE), maxWidth, maxHeight)
  function shadowTarget(w, h) {
    const width = Math.min(w, side),
      height = Math.min(h, side)
    const texture = gl.createTexture(),
      buffer = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    const z = gl.createRenderbuffer()
    gl.bindRenderbuffer(gl.RENDERBUFFER, z)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('The snow shadow texture failed to initialize.')
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { width, height, texture, buffer }
  }
  // Bake terrain casters once. Only the small rider footprint changes while riding.
  const scenery = shadowTarget(512, 4096)
  const rider = shadowTarget(256, 256),
    deckShade = shadowTarget(512, 512)
  let plate = 0,
    deckCount = 0,
    atX = 0,
    atZ = 0
  gl.useProgram(objects.program)
  gl.uniform1i(gl.getUniformLocation(objects.program, 'hills'), 0)
  gl.uniform1i(gl.getUniformLocation(objects.program, 'board'), 1)
  gl.uniform2f(
    gl.getUniformLocation(objects.program, 'penumbra'),
    1 / scenery.width,
    1 / scenery.height,
  )
  // Paint four branch cutouts. Red separates snow from needles, green
  // carries the local light and blue controls the warm edge of each pad.
  // Terrain still supplies every branch attachment and orientation.
  function needles() {
    const paper = document.createElement('canvas')
    paper.width = paper.height = 512
    const g = paper.getContext('2d')
    let seed = 92
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) / 16777216
    const pigment = (snow, light, warm = 0) =>
      'rgb(' + snow + ',' + Math.floor(light) + ',' + Math.floor(warm) + ')'
    function stroke(x, y, tx, ty, width, colour) {
      g.strokeStyle = colour
      g.lineWidth = width
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(tx, ty)
      g.stroke()
    }
    function pad(x, y, w, h, tilt, colour) {
      g.fillStyle = colour
      g.beginPath()
      g.ellipse(x, y, w, h, tilt, 0, Math.PI * 2)
      g.fill()
    }
    for (let n = 0; n < 4; n++) {
      g.save()
      g.translate((n % 2) * 256, Math.floor(n / 2) * 256)
      g.beginPath()
      g.rect(3, 3, 250, 250)
      g.clip()
      g.lineCap = 'round'
      const crown = 106 + rand() * 36
      stroke(128, 12, crown, 241, 16, pigment(0, 84))
      for (let j = 12; j >= 0; j--) {
        const t = j / 12,
          root = 128 + (crown - 128) * t
        for (const side of [-1, 1]) {
          const x = root + side * rand() * 5,
            y = 11 + 183 * t
          const dx = side * (104 - 83 * t) * (rand() * 0.32 + 0.74),
            dy = 36 + 24 * rand()
          const thickness = 26 - 12 * t + 11 * rand()
          const theta = Math.atan2(dy, dx)
          stroke(x, y, x + dx, y + dy, thickness, pigment(0, 88 + 67 * rand()))
          for (let k = 0; k < 14; k++) {
            const l = k / 14
            const px = x + l * dx,
              py = y + l * dy
            const turn = theta + side * (0.29 + rand() * 0.8)
            const span = 9 + (1 - t) * 17 * rand()
            stroke(
              px,
              py,
              px + span * Math.cos(turn),
              py + span * Math.sin(turn),
              2 + rand() * 4,
              pigment(0, 109 + 82 * rand()),
            )
          }
          if (rand() < (n === 1 ? 0.39 : 0.119) && j > 3) continue
          const melt = n === 2 ? 0.86 : n === 1 ? 0.69 : 1
          for (let k = 0; k < 6; k++) {
            const l = k * 0.15,
              px = x + l * dx,
              py = y + l * dy
            const h = thickness * (0.72 - 0.28 * l) * melt
            pad(px, py - 2, h * 1.35, h, theta, pigment(227, 128 + rand() * 36))
            pad(
              px + side * 1.2,
              py - 7,
              h * 1.33,
              h * 0.86,
              theta,
              pigment(255, 182 + rand() * 36, 30 + rand() * 84),
            )
            pad(
              px,
              py - h * 0.58 - 7,
              h * 1.17,
              h * 0.43,
              theta,
              pigment(255, 221 + rand() * 34, 120 + rand() * 103),
            )
          }
        }
      }
      g.restore()
    }
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    for (const material of [objects, depth]) {
      gl.useProgram(material.program)
      gl.uniform1i(gl.getUniformLocation(material.program, 'needles'), 2)
    }
    gl.activeTexture(gl.TEXTURE0)
  }
  needles()
  // The channels contain independent scales of snow and timber grain.
  // Hardware bilinear filtering and mip levels keep glitter from crawling.
  const flakes = new Uint8Array(256 * 256 * 4)
  let frost = 78892
  for (let i = 0; i < flakes.length; i++) {
    frost = (Math.imul(frost, 1664525) + 1013904223) >>> 0
    flakes[i] = frost >>> 24
  }
  gl.useProgram(objects.program)
  gl.uniform1i(gl.getUniformLocation(objects.program, 'icePattern'), 3)
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, flakes)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.activeTexture(gl.TEXTURE0)
  let active
  function apply(program) {
    gl.useProgram(program.program)
    gl.uniform4fv(program.scene, active.data.camera)
  }
  function bind(mesh, start, count) {
    if (count <= 0) return
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    gl.drawArrays(gl.TRIANGLES, start, count)
  }
  function shadow(target, mesh, start, count, buildings = 0) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer)
    gl.viewport(0, 0, target.width, target.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.enableVertexAttribArray(0)
    gl.enableVertexAttribArray(1)
    apply(depth)
    gl.uniform1f(movingLight, target === rider ? 1 : 0)
    bind(mesh, start, count)
    if (buildings) bind(houses, 0, buildings)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  function stage(game) {
    active = game
    plate = 0
    const n = game.api.bake()
    if (n <= 0) throw Error('Scenery exceeds the vertex budget.')
    gl.bindBuffer(gl.ARRAY_BUFFER, fixed)
    gl.bufferData(gl.ARRAY_BUFFER, game.data.mesh.subarray(0, n * 6), gl.STATIC_DRAW)
    const buildings = game.api.furnish()
    if (buildings < 0) throw Error('Landmarks exceed the vertex budget.')
    gl.bindBuffer(gl.ARRAY_BUFFER, houses)
    gl.bufferData(gl.ARRAY_BUFFER, game.data.mesh.subarray(0, buildings * 6), gl.STATIC_DRAW)
    shadow(scenery, fixed, game.state.distant, n - game.state.distant, buildings)
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight)
    const scale = Math.min(
      window.devicePixelRatio || 1,
      Math.min(maxWidth, edge) / w,
      Math.min(maxHeight, edge) / h,
      Math.sqrt(9437184 / (w * h)),
    )
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  }
  function paint(overhead, time, still = false) {
    const { state: s, api: e, data } = active
    const live = e.nightPresent(canvas.width / canvas.height, overhead, time, still)
    if (live < 0) throw Error('Moving geometry exceeds its vertex budget.')
    if (live > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, moving)
      gl.bufferData(gl.ARRAY_BUFFER, data.mesh.subarray(0, live * 6), gl.STREAM_DRAW)
    }
    const pose = data.camera[35]
    if (pose && (pose !== plate || s.x !== atX || s.z !== atZ)) {
      deckCount = e.showcase()
      if (deckCount < 0) throw Error('Showcase exceeds the vertex budget.')
      gl.bindBuffer(gl.ARRAY_BUFFER, deck)
      gl.bufferData(gl.ARRAY_BUFFER, data.mesh.subarray(0, deckCount * 6), gl.STATIC_DRAW)
      shadow(deckShade, deck, 0, deckCount)
      plate = pose
      atX = s.x
      atZ = s.z
    }
    shadow(rider, moving, 0, live)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    apply(objects)
    gl.uniform1f(lampCount, e.gatherPools())
    gl.uniform4fv(lamps, data.pool)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, rider.texture)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, pose ? deckShade.texture : scenery.texture)
    bind(moving, 0, live)
    if (pose) bind(deck, 0, deckCount)
    else {
      bind(fixed, s.firstPoint, s.stopPoint - s.firstPoint)
      bind(houses, s.firstHouse, s.lastHouse - s.firstHouse)
    }
    bind(fixed, 0, s.distant)
    gl.disableVertexAttribArray(1)
    // Shade the sky only in pixels left open by the valley and distant peaks.
    gl.depthFunc(gl.LEQUAL)
    apply(sky)
    gl.bindBuffer(gl.ARRAY_BUFFER, horizon)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.depthFunc(gl.LESS)
    const glints = e.nightAir()
    if (glints > 0) {
      apply(air)
      gl.enableVertexAttribArray(1)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.bindBuffer(gl.ARRAY_BUFFER, moving)
      gl.bufferData(gl.ARRAY_BUFFER, data.mesh.subarray(0, glints * 6), gl.STREAM_DRAW)
      bind(moving, 0, glints)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.disableVertexAttribArray(1)
    }
    gl.disableVertexAttribArray(0)
  }
  function postcard(target, overhead) {
    canvas.width = 1440
    canvas.height = 960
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
