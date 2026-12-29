import * as R from '../../packages/engine/render/index.mjs'
import { geometrySet, Instances, terrain } from './shapes.mjs'
import { sea, lens } from './water.mjs'
const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
  tau = 2 * Math.PI
const point = new R.Vec3(),
  spot = new R.Vec3(),
  raycaster = new R.Raycaster(),
  uv = new R.Vec2()
const night = new R.RGB(0x567fc9),
  golden = new R.RGB(0xffab5a),
  midday = new R.RGB(0xfff0cc)
const duskSky = new R.RGB(0xd097a3),
  blueSky = new R.RGB(0xf5f9ff),
  darkSky = new R.RGB(0x6184e1)
const groundWarm = new R.RGB(0xffdaa4),
  groundNight = new R.RGB(0xa082bd)
function halo() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const g = canvas.getContext('2d')
  const r = g.createRadialGradient(48, 48, 0, 48, 48, 47)
  r.addColorStop(0, 'rgba(255,244,197,1)')
  r.addColorStop(0.14, 'rgba(255,220,145,.73)')
  r.addColorStop(0.49, 'rgba(255,169,66,.23)')
  r.addColorStop(1, 'rgba(255,143,54,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 96, 96)
  const map = new R.Bitmap(canvas)
  map.colorSpace = 'srgb'
  return map
}
function lights(scene) {
  const map = halo(),
    material = new R.SpritePaint({
      map,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: 'add',
    })
  const points = [],
    beacon = new R.Sprite(material.clone())
  beacon.scale.setScalar(3.2)
  scene.add(beacon)
  const lamp = new R.PointLight(0xff8e3f, 0, 6, 2)
  scene.add(lamp)
  const beam = new R.Mesh(
    R.cone(1.46, 10, 20, 1, true),
    new R.Program({
      transparent: true,
      blending: 'add',
      depthWrite: false,
      side: 'both',
      uniforms: { brightness: { value: 0 } },
      vertexShader:
        'varying vec2 coords; void main(){coords=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 coords; uniform float brightness; void main(){gl_FragColor=vec4(1.,.79,.415,brightness*coords.y*coords.y*.14);}',
    }),
  )
  const pivot = new R.Group()
  scene.add(pivot)
  pivot.add(beam)
  beam.position.z = 5
  beam.rotation.x = -Math.PI * 0.5
  function arrange(vm) {
    for (const node of points) node.removeFromParent()
    points.length = 0
    const p = vm.a.part
    for (let j = 0; j < vm.s.fixedCount; j++)
      if (p.kind[j] === 14) {
        if (p.sy[j] > 0.95) {
          beacon.position.set(p.x[j], p.y[j], p.z[j])
          lamp.position.copy(beacon.position)
          pivot.position.copy(beacon.position)
        } else if (points.length < 48) {
          const sprite = new R.Sprite(material)
          sprite.position.set(p.x[j], p.y[j], p.z[j])
          sprite.scale.setScalar(1.37)
          points.push(sprite)
          scene.add(sprite)
        }
      }
  }
  function update(vm, t, day) {
    material.opacity = (1 - day) * 0.9
    for (const node of points) node.visible = material.opacity > 0.02
    const base = vm.s.lit ? 1 : 0.86 * (1 - day)
    beacon.visible = beam.visible = base > 0.02
    beacon.material.opacity = base * (0.81 + 0.16 * Math.sin(t * 2.15))
    beam.material.uniforms.brightness.value = base
    pivot.rotation.y = t * 0.66
    lamp.intensity = base * 18
  }
  return {
    arrange,
    update,
    dispose() {
      map.dispose()
      material.dispose()
      beam.material.dispose()
      beam.geometry.dispose()
      beacon.material.dispose()
    },
  }
}
function contact(root) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const g = canvas.getContext('2d'),
    r = g.createRadialGradient(16, 16, 1, 16, 16, 15)
  r.addColorStop(0, 'rgba(37,34,41,.51)')
  r.addColorStop(1, 'rgba(37,34,41,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 32, 32)
  const mat = new R.Flat({
    map: new R.Bitmap(canvas),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const disk = new R.Mesh(R.plane(1, 1), mat)
  disk.rotation.x = -Math.PI / 2
  root.add(disk)
  return disk
}
export function cameraDefaults() {
  return { yaw: 0.434, tilt: 0.653, distance: 36.4, x: 0, y: 1.55, z: 0, lens: 0.84 }
}
export function createScene(canvas, vm, { low = false, detail = false, quality = 'auto' } = {}) {
  const gl = new R.Renderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  gl.shadowMap.enabled = true
  gl.shadowMap.autoUpdate = false
  gl.outputColorSpace = 'srgb'
  const display = new R.DisplayQuality({ gl: gl.getContext(), mode: quality })
  const scene = new R.Scene(),
    camera = new R.Perspective(42, 1, 0.12, 230)
  const shore = terrain(vm.a),
    library = geometrySet(shore.lighting),
    ocean = sea(shore.shore)
  const fixed = new Instances(scene, library, true),
    moving = new Instances(scene, library, false)
  scene.add(shore.mesh, ocean.plane, ocean.sky)
  const hemi = new R.Hemisphere(0xf6faff, 0xffdbac, 1.72)
  const sun = new R.Sun(0xffefcf, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(low ? 1024 : 2048)
  Object.assign(sun.shadow.camera, {
    left: -19,
    right: 19,
    top: 19,
    bottom: -19,
    near: 0.1,
    far: 87,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00016
  sun.shadow.normalBias = 0.018
  sun.shadow.radius = 1.5
  const reflection = new R.Sun(0x92dbff, 0.41)
  reflection.position.set(1, 1, -1.7)
  scene.add(hemi, sun, sun.target, reflection)
  scene.fog = new R.Fog(0xffeed9, 39, 91)
  const lamps = lights(scene),
    post = lens(gl)
  const feet = contact(scene),
    paws = contact(scene)
  const { a, s, api: e } = vm
  const cameraState = cameraDefaults()
  let oldRevision = -1,
    previousHour = -1,
    frame = 0
  const playerView = { yaw: -0.34, pitch: 0.273, distance: 3.72, quiet: false }
  let width = 0,
    height = 0,
    mode = 'edit',
    time = 0
  let bounds = null,
    walkPose = null
  // Fit the whole sailing circuit, including bows and gulls, not just the
  // current frame. The camera does not breathe as a boat crosses the inlet.
  function fitCover() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      aspect = w / h
    const inset = Math.max(12, Math.ceil(24 * Math.min(w / 1440, h / 900)))
    const left = aspect > 1.18 ? Math.ceil(w * 0.35) : inset
    let x1 = 1e5,
      y1 = 1e5,
      x2 = -1e5,
      y2 = -1e5
    function include(x, y, z) {
      point.set(x, y, z).project(camera)
      const px = point.x * w * 0.5,
        py = -point.y * h * 0.5
      x1 = Math.min(x1, px)
      x2 = Math.max(x2, px)
      y1 = Math.min(y1, py)
      y2 = Math.max(y2, py)
    }
    for (let k = 0; k < 96; k++) {
      const angle = (k / 96) * tau,
        x = Math.sin(angle),
        z = Math.cos(angle)
      include(16.95 * x, -0.23, 14.61 * z)
      include(16.34 * x, 4.35, 14.07 * z)
      include(12.66 * x, 8.74, 7.17 * z)
    }
    include(10.1, s.beaconY + 1.93, 4.65)
    include(s.windX, s.windY + 2.6, s.windZ)
    const zoom = Math.min((w - left - inset) / (x2 - x1), (h - 2 * inset) / (y2 - y1), 1.28)
    const dx = (left - inset) * 0.5 - zoom * (x1 + x2) * 0.5,
      dy = -zoom * (y1 + y2) * 0.5
    camera.zoom = zoom
    camera.setViewOffset(w, h, -dx, -dy, w, h)
    bounds = {
      left: w * 0.5 + dx + zoom * x1,
      right: w * 0.5 - dx - zoom * x2,
      top: h * 0.5 + dy + zoom * y1,
      bottom: h * 0.5 - dy - zoom * y2,
    }
  }
  const getView = () => ({
    ...cameraState,
    ...(mode === 'walk' ? walkPose : null),
    hour: s.sunHour,
  })
  function setView(pose) {
    for (const [key, min, max] of [
      ['yaw', -628, 628],
      ['tilt', 0.075, 1.51],
      ['distance', 2.5, 72],
      ['x', -24, 24],
      ['y', 0.15, 10],
      ['z', -22, 22],
      ['lens', 0, 1.5],
    ]) {
      if (Number.isFinite(pose[key])) cameraState[key] = clamp(pose[key], min, max)
    }
    if (Number.isFinite(pose.hour)) e.setSun(clamp(pose.hour, 0, 24))
  }
  function resize(ratio = null) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return false
    display.resize(w, h, window.devicePixelRatio || 1)
    const rw = ratio === null ? display.width : Math.max(2, Math.round(w * ratio))
    const rh = ratio === null ? display.height : Math.max(2, Math.round(h * ratio))
    const shadow = ratio === null ? display.shadows : 'full'
    const resolution = shadow === 'full' ? 2048 : 1024
    if (sun.shadow.mapSize.x !== resolution || gl.shadowMap.enabled !== (shadow !== 'off')) {
      gl.shadowMap.enabled = shadow !== 'off'
      sun.shadow.mapSize.setScalar(resolution)
      gl.shadowMap.needsUpdate = true
    }
    if (rw !== width || rh !== height) {
      width = rw
      height = rh
      gl.setSize(rw, rh, false)
      post.resize(rw, rh)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    return true
  }
  function sync() {
    if (oldRevision === s.revision) return
    const n = e.buildVillage()
    shore.sync()
    fixed.fill(a.part, 0, n)
    lamps.arrange(vm)
    oldRevision = s.revision
    gl.shadowMap.needsUpdate = true
  }
  function light(t) {
    const hour = s.sunHour,
      theta = ((hour - 6) / 24) * tau,
      day = e.light(),
      gold = e.gold(),
      glow = e.glow()
    const moment = hour < 5 || hour > 19
    const x = moment ? -0.52 : Math.cos(theta),
      y = Math.max(moment ? 0.55 : 0.15, Math.sin(theta)),
      z = 0.61
    sun.position.set(x, y, z).normalize().multiplyScalar(44)
    sun.color
      .copy(night)
      .lerp(midday, day)
      .lerp(golden, gold * 0.87)
    sun.intensity = 0.87 + day * 1.94 + gold * 0.32
    hemi.color
      .copy(darkSky)
      .lerp(blueSky, day)
      .lerp(duskSky, gold * 0.52)
    hemi.groundColor.copy(groundNight).lerp(groundWarm, day)
    hemi.intensity = 0.86 + day * 0.98
    reflection.intensity = 0.26 + day * 0.25
    scene.fog.color
      .copy(darkSky)
      .multiplyScalar(0.41)
      .lerp(groundWarm, day * 0.81)
    ocean.uniforms.uClock.value = t
    ocean.uniforms.uDay.value = day
    ocean.uniforms.uGold.value = gold
    ocean.uniforms.uSun.value.copy(sun.position).normalize()
    library.weather(t, glow, s.lit)
    lamps.update(vm, t, day)
    if (Math.abs(previousHour - hour) > 0.026) {
      gl.shadowMap.needsUpdate = true
      previousHour = hour
    }
  }
  function shot(t) {
    let { x, y, z, tilt, yaw, distance } = cameraState
    const aspect = width / height
    camera.fov = 42
    camera.zoom = 1
    camera.clearViewOffset()
    if (mode === 'cover' && detail) {
      yaw = 0.184 + 0.086 * Math.sin(t * 0.112)
      tilt = 0.805 + 0.023 * Math.sin(t * 0.112 + 0.42)
      distance = 18.2 / Math.min(1, Math.max(0.56, aspect / 1.26))
      x = 0.54
      y = 1.97
      z = -0.22
    } else if (mode === 'cover') {
      yaw = 0.405 + 0.159 * Math.sin(t * 0.112)
      tilt = 0.635 + 0.047 * Math.sin(t * 0.112 + 0.42)
      distance = 34.55 + 1.07 * Math.cos(t * 0.112)
      y = 1.83
    }
    if (mode === 'walk') {
      const v = playerView
      x = s.playerX
      z = s.playerZ
      y = s.playerY + 0.88
      camera.fov = aspect < 0.75 ? 66 : 56
      tilt = v.pitch
      yaw = v.yaw
      distance = v.distance * (aspect < 0.75 ? 1.09 : 1)
      const greeting = s.greet > 0 && !v.quiet ? Math.sin((s.greet / 88) * Math.PI) ** 0.72 : 0
      if (greeting > 0) {
        const angle = s.playerYaw - Math.PI * 0.5 - v.yaw
        yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * greeting
        tilt += greeting * (0.35 - tilt)
        distance += (Math.min(distance, aspect < 0.75 ? 2.91 : 2.05) - distance) * greeting
        x += (s.catX - x) * 0.49 * greeting
        z += (s.catZ - z) * 0.49 * greeting
        y -= 0.26 * greeting
      }
      const dx = Math.cos(tilt) * Math.sin(yaw),
        dz = Math.cos(tilt) * Math.cos(yaw),
        dy = Math.sin(tilt)
      for (let d = 0.28; d < distance; d += 0.16) {
        const q = e.address(x + dx * d, z + dz * d)
        if (q >= 0 && a.busy[q]) {
          const id = a.busy[q] - 1
          if (y + dy * d < a.house.floorY[id] + e.walls(id) + e.ridge(id) + 0.12) {
            distance = Math.max(2.15, d - 0.21)
            break
          }
        }
      }
      if (s.Bell > 0 && !v.quiet) {
        const raised = clamp(Math.min((162 - s.Bell) / 16, s.Bell / 29), 0, 1)
        const f = raised * raised * (3 - 2 * raised)
        const rotation = 0.42 + 0.003 * (162 - s.Bell) - yaw
        yaw += Math.atan2(Math.sin(rotation), Math.cos(rotation)) * f
        tilt += (0.369 - tilt) * f
        distance += ((aspect < 0.76 ? 17.1 : 12.55) - distance) * f
        x += ((aspect < 0.76 ? 9 : 7.31) - x) * f
        y += (s.beaconY - 2.85 - y) * f
        z += (3.6 - z) * f
      }
    } else if (mode === 'edit') {
      const scale = clamp(aspect * 0.898, 0.28, 1)
      const dolly = Math.min(1.7, Math.max(1, 0.657 / scale))
      distance *= dolly
      camera.zoom = dolly * scale * (height < 570 ? 0.88 : 0.955)
      camera.setViewOffset(width, height, 0, height * (aspect < 0.9 ? 0.064 : 0.043), width, height)
    }
    if (mode === 'walk')
      walkPose = {
        x,
        y,
        z,
        yaw,
        tilt,
        distance:
          (distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.tan((21 * Math.PI) / 180),
      }
    const run = distance * Math.cos(tilt)
    camera.position.set(
      x + run * Math.sin(yaw),
      y + distance * Math.sin(tilt),
      z + run * Math.cos(yaw),
    )
    camera.position.y = Math.max(
      0.44,
      camera.position.y,
      e.surface(camera.position.x, camera.position.z) + 0.49,
    )
    camera.lookAt(x, y, z)
    library.cut.value.set(
      width,
      height,
      mode === 'walk' && (!s.Bell || playerView.quiet)
        ? camera.position.distanceTo(spot.set(x, y, z)) - 0.62
        : 0,
    )
    scene.fog.near = Math.max(26, distance + 6)
    scene.fog.far = Math.max(90, distance + 68)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (mode === 'cover' && !detail) fitCover()
    ocean.sky.position.copy(camera.position)
    return distance
  }
  function draw(t, ratio = null) {
    if (!resize(ratio)) return
    time = t
    sync()
    const n = e.animate(t)
    moving.fill(a.part, s.fixedCount, n)
    feet.visible = mode === 'walk'
    feet.position.set(s.playerX, e.surface(s.playerX, s.playerZ) + 0.024, s.playerZ)
    paws.position.set(s.catX, s.catY + 0.021, s.catZ)
    paws.scale.setScalar(0.78)
    light(t)
    const focus = shot(t)
    const dof = mode === 'walk' || (ratio === null && display.pressure > 1) ? 0 : cameraState.lens
    post.render(scene, camera, focus, dof)
    frame++
  }
  function ray(px, py) {
    const rect = canvas.getBoundingClientRect()
    uv.set(((px - rect.left) / rect.width) * 2 - 1, 1 - ((py - rect.top) / rect.height) * 2)
    raycaster.setFromCamera(uv, camera)
    return raycaster.ray
  }
  function locate(px, py, select = false) {
    ray(px, py)
    const floorHit = raycaster.intersectObject(shore.mesh, false)[0]
    let hit = floorHit?.point
    if (!hit || hit.y < 0)
      hit = raycaster.ray.intersectPlane(new R.Plane(new R.Vec3(0, 1, 0), 0), point)
    let house = -1
    if (select)
      for (const item of raycaster.intersectObjects(fixed.pickable, false)) {
        const owner = item.object.userData.owners[item.instanceId]
        if (owner >= 0) {
          house = owner
          break
        }
        if (item.distance >= (floorHit?.distance ?? 1e5)) break
      }
    if (!hit) return null
    const x = hit.x,
      z = hit.z,
      k = e.address(x, z)
    if (k < 0) return null
    if (house < 0) house = a.busy[k] - 1
    return { x, z, y: e.surface(x, z), u: k % 48, v: Math.floor(k / 48), house, k }
  }
  function project(x, y, z) {
    spot.set(x, y, z).project(camera)
    return {
      x: (spot.x + 1) * canvas.clientWidth * 0.5,
      y: (1 - spot.y) * canvas.clientHeight * 0.5,
      visible: spot.z > 0 && spot.z <= 1,
    }
  }
  function dispose() {
    display.dispose()
    lamps.dispose()
    post.dispose()
    fixed.dispose()
    moving.dispose()
    library.dispose()
    shore.dispose()
    ocean.dispose()
    for (const m of [feet, paws]) {
      m.geometry.dispose()
      m.material.map.dispose()
      m.material.dispose()
    }
    sun.shadow.dispose()
    gl.dispose()
  }
  return {
    gl,
    display,
    scene,
    camera,
    playerView,
    cameraState,
    draw,
    sync,
    project,
    locate,
    ray,
    dispose,
    getView,
    setView,
    setMode(next) {
      mode = next
    },
    get mode() {
      return mode
    },
    get frame() {
      return frame
    },
    get time() {
      return time
    },
    get bounds() {
      return bounds
    },
  }
}
