import * as R from '../render/index.mjs'
import { channels, qualities, looks, lightingSize, resolveLighting } from './presets.mjs'
import { surfaceControls, reflectedCamera } from './surfaces.mjs'
import { filterShader, makeSky, prefilter } from './environment.mjs'
import { dustCloud } from './particles.mjs'
import { gpuClock, geometryBudget, targetBudget } from './diagnostics.mjs'
import * as passes from './passes.mjs'

const now = () => performance.now()
function fullscreen(fragmentShader, values) {
  const scene = new R.Scene(),
    camera = new R.Orthographic(-1, 1, 1, -1, 0.1, 2)
  const uniforms = Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value }]))
  const material = new R.Program({
    vertexShader: passes.vertex,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new R.Mesh(R.plane(2, 2), material)
  mesh.frustumCulled = false
  scene.add(mesh)
  return {
    draw(renderer, target, changes) {
      for (const [id, value] of Object.entries(changes)) uniforms[id].value = value
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    },
    dispose() {
      material.dispose()
      mesh.geometry.dispose()
    },
  }
}

function renderTarget(width, height, type, depth = false, sampleDepth = false) {
  const t = new R.Target(width, height, {
    type,
    depthBuffer: depth,
    stencilBuffer: false,
    depthTexture: sampleDepth ? new R.DepthTexture(width, height, 'uint') : null,
  })
  return t
}

function lightingRig(bounds) {
  const [x, y, z] = bounds.center
  const sun = new R.Sun()
  sun.name = 'Direct light'
  sun.castShadow = true
  sun.target.position.set(x, y, z)
  Object.assign(sun.shadow.camera, {
    left: -bounds.radius,
    right: bounds.radius,
    top: bounds.radius,
    bottom: -bounds.radius,
    near: 0.1,
    far: bounds.radius * 5,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.008
  sun.shadow.bias = -0.00015
  const hemisphere = new R.Hemisphere()
  hemisphere.name = 'Sky fill'
  const fill = new R.Sun()
  fill.name = 'Front fill'
  fill.position.set(x + 4, y + 3, z + 5)
  fill.target.position.set(x, y, z)
  const group = new R.Group()
  group.name = 'Lighting rig'
  group.add(sun, sun.target, hemisphere, fill, fill.target)
  const direction = new R.Vec3(),
    colour = new R.RGB(),
    air = new R.RGB()
  function update(look) {
    direction.set(...look.sunDir).normalize()
    colour.set(look.sun)
    air.set(look.air)
    sun.position
      .copy(direction)
      .multiplyScalar(bounds.radius * 2.15)
      .add(sun.target.position)
    sun.color.copy(colour)
    sun.intensity = look.key
    hemisphere.color.set(look.fill)
    hemisphere.groundColor.set(0x826b59)
    hemisphere.intensity = look.ambient
    fill.color.set(look.fill)
    fill.intensity = look.ambient * 0.78
  }
  return { sun, direction, colour, air, group, update }
}

function motionLayer() {
  const scene = new R.Scene(),
    tracked = new Map(),
    tmp = new R.RGB()
  function track(root) {
    root.traverse(o => {
      if (!(o instanceof R.Mesh) || o instanceof R.Instances || tracked.has(o)) return
      const previous = new R.Mat4()
      const material = new R.Program({
        uniforms: { previous: { value: previous }, vyDepth: { value: null } },
        vertexShader: passes.movementVertex,
        fragmentShader: passes.movementFragment,
        depthWrite: false,
        depthTest: false,

        side: 'both',
      })
      const proxy = new R.Mesh(o.geometry, material)
      proxy.matrixAutoUpdate = false
      scene.add(proxy)
      tracked.set(o, { proxy, previous })
    })
  }
  function capture(matrix) {
    for (const [o, { previous }] of tracked) previous.multiplyMatrices(matrix, o.matrixWorld)
  }
  function render(renderer, camera, depth, target) {
    if (!tracked.size) return false
    for (const [o, { proxy }] of tracked) {
      proxy.matrix.copy(o.matrixWorld)
      proxy.matrixWorldNeedsUpdate = true
      proxy.material.uniforms.vyDepth.value = depth
      proxy.visible = true
      for (let node = o; node; node = node.parent) if (!node.visible) proxy.visible = false
    }
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(tmp)
    try {
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.render(scene, camera)
    } finally {
      renderer.setClearColor(tmp, alpha)
    }
    return true
  }
  return {
    track,
    capture,
    render,
    dispose() {
      for (const { proxy } of tracked.values()) proxy.material.dispose()
      tracked.clear()
      for (const node of [...scene.children]) scene.remove(node)
    },
  }
}

function validateRig(bounds) {
  if (
    !Array.isArray(bounds.center) ||
    bounds.center.length !== 3 ||
    !bounds.center.every(Number.isFinite) ||
    !Number.isFinite(bounds.radius) ||
    bounds.radius <= 0 ||
    bounds.radius > 10000
  )
    throw RangeError('Set a three-coordinate light centre and a positive radius.')
}

export function createLighting(renderer, scene, camera, options = {}) {
  if (
    !(renderer instanceof R.Renderer) ||
    !(scene instanceof R.Scene) ||
    !(camera instanceof R.Perspective)
  )
    throw TypeError('Expected a WebGL renderer, scene and perspective camera.')
  const bounds = options.bounds ?? { center: [0, 1.8, 0], radius: 7.6 }
  validateRig(bounds)
  let preset = options.preset ?? 'honey',
    values = resolveLighting(preset, options.values),
    program = options.program ?? null
  let quality = options.quality ?? 'balanced'
  lightingSize(1, 1, 1, quality)
  if (program && typeof program.sample !== 'function')
    throw TypeError('Expected a lighting program.')
  const focusDistance = options.focusDistance ?? 7
  if (!Number.isFinite(focusDistance) || focusDistance <= 0)
    throw RangeError('Focus distance must be positive.')
  const gl = renderer.getContext(),
    clock = gpuClock(gl)
  const hdr = !!(
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
  )
  const displayPlan = new R.DisplayQuality({
    gl,
    maxPixels: 3350000,
    maxSide: 4096,
    minPixels: 420000,
  })
  let replan = false
  const type = hdr ? 'half' : 'byte'
  const support = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    hdr ? gl.RGBA16F : gl.RGBA8,
    gl.SAMPLES,
  )
  const depthSamples = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    gl.DEPTH_COMPONENT24,
    gl.SAMPLES,
  )
  const msaa =
    [...support]
      .filter(n => n > 1 && n <= 4 && depthSamples.includes(n))
      .sort((a, b) => a - b)[0] ?? 0
  const original = {
    background: scene.background,

    fog: scene.fog,
    shadow: renderer.shadowMap.enabled,

    shadowAuto: renderer.shadowMap.autoUpdate,
    shadowUpdate: renderer.shadowMap.needsUpdate,
    autoReset: renderer.info.autoReset,
    cameraAspect: camera.aspect,
    width: renderer.getSize(new R.Vec2()),
    ratio: renderer.getPixelRatio(),

    autoClear: renderer.autoClear,
  }
  const surfaces = surfaceControls(),
    motion = motionLayer(),
    rig = lightingRig(bounds)
  const dust = options.dust === false ? null : dustCloud()
  scene.add(rig.group)
  if (dust) scene.add(dust.object)
  const ambient = new R.RGB()
  const pinhole = new R.Perspective()
  const projection = new R.Mat4(),
    previous = new R.Mat4(),
    shadow = new R.Mat4(),
    reproject = new R.Mat4()
  const texel = new R.Vec2(),
    fieldStep = new R.Vec2(),
    blurX = new R.Vec2(),
    blurY = new R.Vec2()
  const resources = new Map(),
    allocated = new Map()
  const environmentPass = fullscreen(filterShader, { vySource: null, tapCount: 64 })
  const skyView = makeSky()
  scene.add(skyView.object)
  const fieldPass = fullscreen(passes.field, {
    vyDepth: null,
    texel,
    inverseProjection: camera.projectionMatrixInverse,
    shadowMapTexture: null,
    shadowFromView: shadow,
    occlusion: 0,
    shafts: 0,
    neighbours: 0,
    steps: 0,
  })
  const bloomPass = fullscreen(passes.bloom, { photo: null, texel, threshold: 0 })
  const composite = fullscreen(passes.composite, {
    vyDepth: null,
    texel,
    inverseProjection: camera.projectionMatrixInverse,
    photo: null,
    fields: null,
    velocity: null,
    bloomImage: null,
    fieldStep,
    haze: rig.air,
    exposure: 1,
    style: 0,
    focus: 0,
    focusDistance,
    grade: 0,
    vignette: 0,
    grain: 0,
    time: 0,
    blur: 0,
    occlusion: 0,
    shafts: 0,
    bloomAmount: 0,
    samples: 8,
    priorView: reproject,
  })
  const display = fullscreen(passes.show, { first: null, second: null, divider: 0, gain: 0, texel })
  let mirror = null,
    planeY = 0
  let width = 0,
    height = 0,
    logicalWidth = 0,
    logicalHeight = 0,
    ratio = 1
  let compare = null,
    split = 0.5,
    gain = 0,
    sky = null,
    environment = null,
    skyLook = null,
    skyQuality = null
  let lastTime = null,
    cached = false,
    disposed = false,
    costs = null,
    metrics = {},
    frames = 0
  let current = values
  const ensure = () => {
    if (disposed) throw Error('Lighting has been disposed.')
  }
  function apply({
    preset: name = preset,
    values: patch,
    quality: next = quality,
    program: script = program,
  } = {}) {
    ensure()
    if (!Object.hasOwn(looks, name) || !Object.hasOwn(qualities, next))
      throw RangeError('Unknown lighting preset or quality.')
    if (script !== null && typeof script?.sample !== 'function')
      throw TypeError('Expected a lighting program.')
    const resolved = resolveLighting(
      name,
      patch === undefined ? (name === preset ? values : {}) : patch,
    )
    if (script !== program && script) resolveLighting(name, script.sample(0).values)
    preset = name
    values = resolved
    program = script
    if (quality !== next) {
      quality = next
      if (width) resize(logicalWidth, logicalHeight, ratio, true)
    }
    cached = false
  }
  function environmentMap(look) {
    if (skyLook === look && skyQuality === quality) return
    const next = hdr ? prefilter(renderer, look, quality, environmentPass) : null
    environment?.dispose()
    environment = next
    sky = environment?.source ?? null
    skyQuality = quality
    skyLook = look
    rig.update(look)
    ambient.set(look.upper)
    scene.fog = new R.FogExp2(look.fog, 0.018)
  }
  function reserve(name, scale, kind, depth = false, depthTexture = false) {
    if (resources.has(name)) return resources.get(name)
    const buffer = renderTarget(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
      kind,
      depth,
      depthTexture,
    )
    buffer.texture.name = 'Lighting ' + name
    if (name === 'colour') {
      buffer.texture.generateMipmaps = true
      buffer.texture.minFilter = 'linear-mip-linear'
    }
    if (
      name === 'colour' &&
      quality !== 'economy' &&
      displayPlan.pressure <= 1 &&
      width * height <= 1650000
    )
      buffer.samples = msaa
    resources.set(name, buffer)
    allocated.set(buffer, kind === 'half' ? 8 : 4)
    return buffer
  }
  function releaseTargets() {
    for (const t of resources.values()) t.dispose()
    resources.clear()
    allocated.clear()
    surfaces.uniforms.vyMirror.value = surfaces.blank
  }
  function resize(w, h, dpr = 1, force = false) {
    ensure()
    const [capWidth, capHeight] = lightingSize(w, h, dpr, quality)
    displayPlan.setMode(
      quality === 'cinema' || compare ? 'sharp' : quality === 'economy' ? 'fast' : 'auto',
    )
    displayPlan.resize(w, h, Math.min(capWidth / w, capHeight / h))
    const x = displayPlan.width,
      y = displayPlan.height
    force = force || replan
    replan = false
    logicalWidth = w
    logicalHeight = h
    ratio = dpr
    if (!force && width === x && height === y) return [x, y]
    releaseTargets()
    width = x
    height = y
    renderer.setPixelRatio(1)
    renderer.setSize(x, y, false)
    camera.aspect = x / y
    camera.updateProjectionMatrix()
    texel.set(1 / x, 1 / y)
    const q = qualities[displayPlan.pressure > 0 ? 'economy' : quality]
    const mapSize = Math.min(q.shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE))
    rig.sun.shadow.mapSize.set(mapSize, mapSize)
    if (rig.sun.shadow.map) {
      rig.sun.shadow.map.dispose()
      rig.sun.shadow.map = null
    }
    cached = false
    return [x, y]
  }
  function reflect(mesh, y = 0) {
    ensure()
    if (!(mesh instanceof R.Mesh) || !Number.isFinite(y))
      throw TypeError('Expected a horizontal mesh and plane height.')
    if (mirror) throw Error('This pipeline supports one horizontal reflection plane.')
    mirror = mesh
    planeY = y
    surfaces.attach(mesh.material, { mirror: true })
    cached = false
  }
  function sample(time) {
    if (program) {
      const output = program.sample(time)
      if (!Number.isFinite(output.orbit)) throw RangeError('Orbit must be finite.')
      return { values: resolveLighting(preset, output.values), orbit: output.orbit }
    }
    return { values, orbit: time * looks[preset].speed }
  }
  function setFrame(time, frame) {
    if (options.animate) options.animate(time, frame.orbit)
    scene.updateMatrixWorld(true)
    camera.updateMatrixWorld()
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }
  function draw(time, cfg, final, counts, velocity) {
    const q = qualities[quality === 'balanced' && displayPlan.pressure > 1 ? 'economy' : quality],
      look = looks[preset]
    const photo = reserve('colour', 1, type, true, true)
    const rays = cfg.shafts,
      ao = cfg.occlusion
    surfaces.uniforms.vyShadowSamples.value = q.taps
    rig.sun.shadow.radius = cfg.shadows * rig.sun.shadow.mapSize.x * 0.0048
    scene.background = ambient
    skyView.update(sky, cfg.environment)
    surfaces.apply(cfg, rig.direction, rig.colour, environment)
    if (dust) dust.update(time, height, cfg.particles, q.dust, rig.air)
    if (mirror && cfg.reflection > 0 && mirror.visible) {
      const reflection = reserve('mirror', q.mirror, type, true)
      reflectedCamera(camera, pinhole, planeY, surfaces.uniforms.vyProject.value)
      mirror.visible = false
      try {
        renderer.setRenderTarget(reflection)
        renderer.render(scene, pinhole)
        counts.mirror++
      } finally {
        mirror.visible = true
      }
      surfaces.uniforms.vyMirror.value = reflection.texture
    }
    renderer.setRenderTarget(photo)
    renderer.render(scene, camera)
    counts.colour++
    let fields = null,
      glow = null
    if (rays > 0 || ao > 0) {
      const buffer = reserve('air and contact', q.field, type)
      fieldStep.set(1 / buffer.width, 1 / buffer.height)
      shadow.multiplyMatrices(rig.sun.shadow.matrix, camera.matrixWorld)
      fieldPass.draw(renderer, buffer, {
        vyDepth: photo.depthTexture,
        shadowMapTexture: rig.sun.shadow.map.depthTexture,
        occlusion: ao,
        shafts: rays,
        neighbours: q.neighbours,
        steps: q.rays,
      })
      fields = buffer.texture
      counts.field++
    }
    if (cfg.bloom > 0) {
      const first = reserve('glow x', 0.25, type),
        second = reserve('glow y', 0.25, type)
      blurX.set(1 / first.width, 0)
      blurY.set(0, 1 / first.height)
      bloomPass.draw(renderer, first, {
        photo: photo.texture,
        texel: blurX,
        threshold: hdr ? 1.16 : 0.79,
      })
      bloomPass.draw(renderer, second, { photo: first.texture, texel: blurY, threshold: 0 })
      glow = second.texture
      counts.bloom += 2
    }
    let speed = null
    if (cfg.blur > 0 && velocity) {
      const motionMap = reserve('motion', 1, 'byte')
      if (motion.render(renderer, camera, photo.depthTexture, motionMap)) {
        speed = motionMap.texture
        counts.motion++
      }
    }
    composite.draw(renderer, final, {
      photo: photo.texture,
      vyDepth: photo.depthTexture,
      fields: fields ?? surfaces.blank,
      velocity: speed ?? surfaces.blank,
      bloomImage: glow ?? surfaces.blank,
      exposure: look.exposure,
      style: look.style,
      focus: cfg.focus,
      grade: cfg.grade,
      vignette: cfg.vignette,
      grain: cfg.grain,
      time,
      blur: cfg.blur,
      occlusion: ao,
      shafts: rays,
      bloomAmount: cfg.bloom,
      samples: q.lens,
    })
    counts.lens++
  }
  function present(target = null) {
    if (!cached) return
    const right = resources.get('after').texture
    display.draw(renderer, target, {
      first: resources.get('before')?.texture ?? right,
      second: right,
      divider: compare ? split : 0,
      gain,
    })
  }
  function comparison(id = null, divider = 0.5, difference = false) {
    ensure()
    if (id !== null && !channels.includes(id)) throw RangeError('Unknown comparison channel.')
    if (!Number.isFinite(divider) || divider < 0 || divider > 1)
      throw RangeError('Invalid split position.')
    gain = id && difference ? 5 : 0
    split = divider
    if (id === compare && cached) present(renderer.getRenderTarget())
    if (id !== compare) cached = false
    if (Boolean(id) !== Boolean(compare)) replan = true
    compare = id
  }
  function render(time) {
    ensure()
    if (gl.isContextLost()) throw Error('The WebGL context is unavailable.')
    if (!Number.isFinite(time)) throw RangeError('Expected finite elapsed seconds.')
    if (!width) resize(original.width.x, original.width.y, original.ratio)
    else if (replan) resize(logicalWidth, logicalHeight, ratio, true)
    const start = now(),
      target = renderer.getRenderTarget()
    const counts = {
      colour: 0,
      shadow: 1,
      mirror: 0,
      field: 0,
      bloom: 0,
      motion: 0,
      lens: 0,
      display: 1,
    }
    const frame = sample(time)
    current = frame.values
    renderer.autoClear = true
    renderer.info.autoReset = false
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false

    cached = false
    try {
      environmentMap(looks[preset])
      renderer.info.reset()
      clock.begin()
      if (current.blur > 0 && options.animate) {
        const earlier = time - 0.181
        setFrame(earlier, sample(earlier))
        previous.copy(projection)
        motion.capture(previous)
      }
      setFrame(time, frame)
      if (lastTime === null && !options.animate) {
        previous.copy(projection)
        motion.capture(previous)
      }
      reproject.multiplyMatrices(previous, camera.matrixWorld)
      renderer.shadowMap.needsUpdate = true
      if (compare)
        draw(time, { ...current, [compare]: 0 }, reserve('before', 1, 'byte'), counts, true)
      draw(time, current, reserve('after', 1, 'byte'), counts, true)
      if (!options.animate) {
        previous.copy(projection)
        motion.capture(previous)
      }
      cached = true
      present(target)
      lastTime = time
      frames++
      const info = renderer.info.render
      metrics = {
        cpuMs: now() - start,
        calls: info.calls + (info.shadowCalls ?? 0),
        triangles: info.triangles + (info.shadowTriangles ?? 0),
        shadowCalls: info.shadowCalls ?? 0,
        points: info.points ?? 0,
        passes: counts,
      }
    } finally {
      clock.end()
      renderer.setRenderTarget(target)
    }
    return stats()
  }
  function stats() {
    ensure()
    if (!costs) costs = geometryBudget(scene)
    const shadowSize = rig.sun.shadow.mapSize.x

    const memory = {
      ...costs,
      sceneWorkspaceBytes: renderer.info.memory.workspace ?? 0,
      materialWorkspaceBytes: 65536,
      skyBytes: environment?.sourceBytes ?? 0,
      targetsBytes: targetBudget(allocated),
      shadowBytes: shadowSize * shadowSize * 8,
      environmentBytes: environment?.atlasBytes ?? 0,
    }
    memory.estimatedBytes = Object.values(memory).reduce((a, b) => a + b, 0)
    return {
      quality,
      preset,
      width,
      height,
      hdr,
      pressure: displayPlan.pressure,
      qualityMode: displayPlan.mode,
      msaa: resources.get('colour')?.samples ?? 0,
      frames,
      memory,
      ...metrics,
      ...clock.read(),
      values: { ...current },
      comparison: compare,
    }
  }
  // Textures can be uploaded again after restoration. Rendered targets,
  // frame pairs and timer handles refer to the old context and must be rebuilt.
  const canvas = renderer.domElement
  function loseGraphics() {
    cached = false
    clock.abandon()
  }
  function restoreGraphics() {
    clock.restore()
    skyLook = null
    lastTime = null
    replan = true
    cached = false
  }
  canvas.addEventListener?.('webglcontextlost', loseGraphics)
  canvas.addEventListener?.('webglcontextrestored', restoreGraphics)
  function dispose() {
    if (disposed) return
    canvas.removeEventListener?.('webglcontextlost', loseGraphics)
    canvas.removeEventListener?.('webglcontextrestored', restoreGraphics)
    disposed = true
    clock.clear()
    displayPlan.dispose()
    scene.remove(rig.group)
    if (dust) {
      scene.remove(dust.object)
      dust.dispose()
    }
    rig.sun.shadow.dispose?.()
    scene.background = original.background

    scene.fog = original.fog
    camera.aspect = original.cameraAspect
    camera.updateProjectionMatrix()
    renderer.shadowMap.enabled = original.shadow
    renderer.shadowMap.autoUpdate = original.shadowAuto
    renderer.shadowMap.needsUpdate = original.shadowUpdate

    renderer.autoClear = original.autoClear
    renderer.info.autoReset = original.autoReset
    renderer.setPixelRatio(original.ratio)
    renderer.setSize(original.width.x, original.width.y, false)
    releaseTargets()
    scene.remove(skyView.object)
    skyView.dispose()
    environmentPass.dispose()
    environment?.dispose()
    surfaces.dispose()
    motion.dispose()
    for (const pass of [fieldPass, bloomPass, composite, display]) pass.dispose()
  }
  return {
    apply,
    resize,
    render,
    compare: comparison,
    stats,
    dispose,
    reflect,
    surface(material, flags) {
      ensure()
      return surfaces.attach(material, flags)
    },
    track(root) {
      ensure()
      motion.track(root)
    },
    observe(interval) {
      ensure()
      if (compare || quality !== 'balanced') return
      const prior = displayPlan.pressure
      displayPlan.observe(interval, metrics.cpuMs ?? 0, clock.read().gpuMs ?? -1)
      if (prior !== displayPlan.pressure) replan = true
    },
    pause() {
      ensure()
      displayPlan.pause()
    },
    refresh() {
      ensure()
      costs = null
      cached = false
    },
  }
}
