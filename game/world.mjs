import * as R from '../packages/engine/render/index.mjs'
import { uniforms, sky, sea } from './sky.mjs'
import { terrain } from './terrain.mjs'
import { expressHarbour } from './express-harbour.mjs'
import { portals } from './portals.mjs'
import { ship } from './ship.mjs'
import { swarm, sparks, contrails } from './effects.mjs'

const mix = (a, b, t) => a + (b - a) * t
export function world(canvas, arrays, { quality = 'auto' } = {}) {
  const renderer = new R.Renderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new R.Scene(),
    camera = new R.Perspective(60, 1.66, 0.25, 3450)
  camera.layers.enable(1)
  renderer.setClearColor(0x111f39)
  const u = uniforms(),
    vec = new R.Vec3(),
    at = new R.Vec3(),
    tint = new R.RGB()
  sky(scene, u)
  const reflect = sea(scene, u),
    ridge = terrain(scene, u),
    hoops = portals(scene, u, arrays),
    craft = ship(scene, u)
  let partner = null,
    depot = null
  const flock = swarm(scene, u),
    burst = sparks(scene, u),
    lines = contrails(scene, u, craft.group)
  let w = 1,
    h = 1
  const display = new R.DisplayQuality({
    gl: renderer.getContext(),
    maxPixels: 6000000,
    maxSide: 4096,
  })
  function fit() {
    // Match display density unless a measured frame budget or a player's
    // explicit setting calls for a smaller drawing buffer.
    const dpr = quality === 'medium' ? Math.min(1.5, devicePixelRatio) : devicePixelRatio
    if (display.resize(w, h, dpr)) renderer.setSize(display.width, display.height, false)
    u.uHeight.value = canvas.height
    u.uRatio.value = canvas.height / h
  }
  function resize(width = innerWidth, height = innerHeight, level = quality) {
    w = Math.max(1, width)
    h = Math.max(1, height)
    quality = level
    display.maxPixels = level === 'medium' ? 1700000 : 6000000
    display.setMode(level === 'high' ? 'sharp' : level === 'low' ? 'fast' : 'auto')
    fit()
    u.uAspect.value = w / h
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function draw(s, motes, changed = false) {
    fit()
    const { x, y, vx, vy, time, idle, roll, boost } = s
    u.uTime.value = time
    u.uTravel.value = s.distance
    u.uStage.value = s.zone
    u.uBoost.value = boost
    u.uFlash.value = s.lastEvent > 0 ? s.flash : 0.0
    u.uSun.value
      .set(
        (s.paired && w < h ? -0.105 : -0.248) +
          0.51 * Math.min(1, s.zone) -
          0.55 * Math.max(0, s.zone - 1),
        0.117 - 0.07 * Math.sin(s.zone * 1.52),
        -1,
      )
      .normalize()
    tint.setHSL(s.tint, 1, 0.545)
    u.uGlow.value.set(tint.r, tint.g, tint.b)
    ridge(s.distance)
    if (s.post && !depot) depot = expressHarbour(scene, arrays)
    depot?.draw(s)
    const aim = hoops(s)
    craft.group.visible = !s.sending
    if (!s.sending) craft.update(s)
    if (s.paired || s.sending) {
      if (!partner) {
        const hues = { ...u, uGlow: { value: new R.Vec3(1, 0.17, 0.72) } }
        partner = ship(scene, hues)
        // The wingman has a separate paint column and engine colour.
        const paint = partner.group.children[0].geometry.attributes.paint
        for (let i = 0; i < paint.count; i++) {
          const r = paint.getX(i),
            g = paint.getY(i),
            b = paint.getZ(i)
          if (r > 0.7 && g < 0.58) paint.setXYZ(i, 0.92, 0.11, 0.48)
          else if (g > 0.68 && b > 0.68) paint.setXYZ(i, r * 0.81, g * 0.58, b)
        }
        paint.needsUpdate = true
      }
      partner.group.visible = true
      partner.update(
        s.sending
          ? s
          : { ...s, x: s.partnerX, y: s.partnerY, vy: s.partnerVy, roll: s.partnerRoll },
      )
    } else if (partner) partner.group.visible = false
    flock(motes, changed)
    burst(s)
    lines(s)
    const aspect = camera.aspect,
      vertical = aspect < 1.02
    const scale = vertical ? Math.max(1, 1.01 / aspect) : 1
    // Keep the wings clear of both launch rows on narrow portrait screens.
    // Blend out with the existing camera transition to flying height.
    const lift = vertical ? 1.12 - 1.88 * idle : 0
    const dist = mix(17.9, 19.5, idle) * scale
    const yaw = vertical ? 0 : -0.205 * idle * Math.min(1.3, aspect / 1.6)
    const lean = vertical ? 0 : -1.85
    const drift = idle * Math.sin(time * 0.21)
    const shake = boost * Math.sin(time * 57.2) * 0.034
    camera.position.set(
      x - vx * 0.03 + idle * lean + drift * 0.275,
      y + (5.36 - idle * 0.31 + lift) * scale - vy * 0.024 + shake,
      dist,
    )
    camera.fov = mix(60 + boost * 9, 55, idle) + (vertical ? 7 : 0)
    if (s.paired && !s.orbit) {
      // Frame both actual positions, including a split towards the gold gate.
      // Keep the near ship visible even when the viewport is very narrow.
      const offset = s.partnerX - x
      const centreX = x + offset * 0.5,
        centreY = (s.partnerY + y) * 0.5
      const ahead = Math.max(
        44,
        (Math.max(48, Math.abs(offset)) * 0.52 + 9.2) / (aspect * 0.6) + 4,
        Math.abs(s.partnerY - y) * 1.7 + 20,
      )
      camera.position.set(centreX, centreY + ahead * 0.178, ahead)
      camera.fov = 65 + boost * 6
      camera.lookAt(centreX, centreY + ahead * 0.04, 0)
      camera.rotateZ(-roll * 0.034)
    } else if (s.orbit) {
      const o = s.orbit
      const len = o.zoom * scale,
        flat = len * Math.cos(o.pitch)
      camera.position.set(
        x + Math.sin(o.yaw) * flat,
        Math.max(1.35, y + len * Math.sin(o.pitch)),
        Math.cos(o.yaw) * flat,
      )
      camera.lookAt(x, y, 0)
      camera.fov = 52
    } else {
      const rise = vertical ? -0.046 : mix(-0.071, -0.102, idle)
      const xp = yaw
      const rayX = (aim.x - x) / Math.max(95, -aim.z)
      camera.lookAt(
        vec.set(
          x + xp * 75 + Math.max(-0.16, Math.min(0.16, rayX * 0.31)) * 75 * (1 - idle),
          camera.position.y + rise * 75 + vy * 0.04,
          camera.position.z - 75,
        ),
      )
      camera.rotateZ(-roll * 0.135 * (1 - idle))
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const pressure = display.pressure
    reflect(renderer, camera, pressure >= 3 ? 0 : pressure || quality === 'medium' ? 0.6 : 1)
    renderer.render(scene, camera)
    at.copy(aim).project(camera)
    return {
      tx: (at.x + 1) * w * 0.5,
      ty: (1 - at.y) * h * 0.5,
      visible: at.z < 1 && at.z > 0,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }
  }
  resize()
  function dispose() {
    depot?.dispose()
    display.dispose()
    renderer.dispose()
  }
  return { renderer, display, scene, draw, resize, camera, craft, dispose }
}
