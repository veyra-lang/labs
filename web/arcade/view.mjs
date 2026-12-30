import * as R from '../../packages/engine/render/index.mjs'
import {
  attach,
  positioned,
  Batch,
  glow,
  white,
  black,
  dark,
  orange,
  yellow,
  cyan,
  teams,
  inks,
  flavors,
  shaded,
  pixelTexture,
  generator,
  disc,
  dispose,
} from './blocks.mjs'
import { character, blaster } from './cast.mjs'
import { town, lighting } from './town.mjs'
import { pressRoom } from './bottler.mjs'
import { shiftStreet } from './order-art.mjs'
import { gloom } from './gloom.mjs'
const tau = 2 * Math.PI
const vec = new R.Vec3(),
  screenPoint = new R.Vec3(),
  unit = new R.Vec3(0, 0, 1),
  matrix = new R.Node()
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
function studio() {
  const scene = new R.Scene()
  const sun = attach(scene, new R.Sun(0xffebc3, 2.4), -2, 4, 5)
  const rim = attach(scene, new R.Sun(0x9fe5ff, 2.3), 3, 2, -3)
  scene.add(new R.Hemisphere(0xfaf8ff, 0xffccb5, 1.9))
  return scene
}
function physical(color) {
  return new R.Flat({ color })
}
function ring(root, color, radius) {
  const edge = new R.Mesh(R.ring(radius - 0.11, radius, 32), physical(color))
  edge.rotation.x = -Math.PI * 0.5
  edge.position.y = 0.038
  root.add(edge)
  const plate = new R.Mesh(
    R.circle(radius, 32),
    new R.Flat({ color, transparent: true, opacity: 0.18, depthWrite: false }),
  )
  plate.rotation.x = -Math.PI * 0.5
  plate.position.y = 0.03
  root.add(plate)
  return edge
}
function flag(color) {
  const g = new Batch()
  g.block(0, 0.92, 0, 0.062, 1.85, 0.062, white)
  g.block(0.42, 1.57, 0, 0.91, 0.65, 0.08, color)
  g.block(0.47, 1.57, 0, 0.29, 0.28, 0.09, white)
  g.block(0.11, 1.31, 0, 0.27, 0.12, 0.08, color)
  return g.mesh(glow)
}
function bonus(kind) {
  const b = new Batch(),
    color = [0xfa4f71, cyan, yellow, orange][kind]
  b.block(0, 0, 0, 0.62, 0.68, 0.56, color).block(0, 0, 0, 0.55, 0.78, 0.51, color)
  b.block(0, 0.42, 0, 0.52, 0.085, 0.48, white).block(0, -0.42, 0, 0.55, 0.085, 0.5, dark)
  if (kind === 0) b.block(0, 0, 0, 0.42, 0.13, 0.61, white).block(0, 0, 0, 0.13, 0.44, 0.61, white)
  else if (kind === 1)
    b.block(0, 0, 0, 0.4, 0.29, 0.59, dark).block(0, -0.15, 0, 0.23, 0.16, 0.59, dark)
  else
    for (let j = 0; j < 3; j++)
      b.block(0.08 - j * 0.08, 0.14 - j * 0.14, 0, 0.25, 0.15, 0.61, kind === 3 ? white : black)
  return b.mesh(glow)
}
function shots() {
  const root = new R.Group()
  const debris = new R.Instances(R.box(1, 1, 1), new R.Flat(), 540)
  debris.frustumCulled = false
  debris.count = 0
  root.add(debris)
  const parts = [],
    color = new R.RGB(),
    rand = generator(88321)
  function puff(x, y, z, c, amount, power) {
    for (let j = 0; j < amount; j++) {
      const t = rand() * tau,
        v = power * rand(),
        time = 0.24 + 0.39 * rand()
      parts.push({
        x,
        y,
        z,
        dx: Math.sin(t) * v,
        dy: rand() * power * 0.84 + 0.7,
        dz: Math.cos(t) * v,
        color: j % 4 ? c : white,
        left: time,
        time,
        size: 0.04 + rand() * 0.1,
      })
    }
  }
  function beam(from, to, c) {
    const distance = vec.copy(to).sub(from).length()
    if (distance < 0.05) return
    const dir = vec.normalize().clone()
    const p = {
      x: from.x + dir.x * distance * 0.5,
      y: from.y + dir.y * distance * 0.5,
      z: from.z + dir.z * distance * 0.5,
      dir,
      distance,
      color: c,
      left: 0.086,
      time: 0.086,
    }
    parts.push(p)
  }
  function update(vm, dt, o = vm.a.fizz) {
    let count = 0
    function put(c) {
      matrix.updateMatrix()
      debris.setMatrixAt(count, matrix.matrix)
      debris.setColorAt(count, color.set(c))
      count++
    }
    for (let i = 0; i < o.age.length; i++)
      if (o.age[i] > 0) {
        matrix.position.set(o.x[i], o.y[i], o.z[i])
        matrix.rotation.set(i, o.age[i] * 0.32, i * 0.4)
        matrix.scale.set(0.24, 0.32, 0.24)
        put(o.flavor[i] === 3 ? yellow : cyan)
        if (rand() > 0.36) puff(o.x[i], o.y[i], o.z[i], 0xffedb5, 1, 0.7)
      }
    for (let j = parts.length - 1; j >= 0; j--) {
      const p = parts[j]
      p.left -= dt
      if (p.left <= 0 || count >= 540) {
        parts.splice(j, 1)
        continue
      }
      let fade = p.left / p.time
      if (p.dir) {
        matrix.position.set(p.x, p.y, p.z)
        matrix.quaternion.setFromUnitVectors(unit, p.dir)
        matrix.scale.set(0.038 * fade, 0.038 * fade, p.distance)
      } else {
        p.x += dt * p.dx
        p.y += dt * p.dy
        p.z += dt * p.dz
        p.dy -= dt * 12
        matrix.position.set(p.x, p.y, p.z)
        matrix.rotation.set(fade * 6.2, j, fade * 3.4)
        matrix.scale.setScalar(p.size * Math.sqrt(fade))
      }
      put(p.color)
    }
    debris.count = count
    debris.instanceMatrix.needsUpdate = true
    if (debris.instanceColor) debris.instanceColor.needsUpdate = true
  }
  return {
    root,
    update,
    beam,
    puff,
    reset() {
      parts.length = 0
      debris.count = 0
    },
  }
}
const vista = [
  [19, 8, -17, -6, 5, 3],
  [18, 7.3, -17, -4, 4, 4],
  [16, 8, -12, -5, 4.2, 3],
  [18, 8, -12, -5, 5, 2],
  [-3, 10.1, -34, -9, 4.7, -8],
  [0, 9.0, -26.4, -5, 4, -9],
]
export function renderer(canvas, vm, arena) {
  const gl = new R.Renderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
    preserveDrawingBuffer: false,
  })
  gl.outputColorSpace = 'srgb'
  const qualityControl = new R.DisplayQuality({ gl: gl.getContext() })
  gl.autoClear = false
  gl.shadowMap.enabled = true
  const view = new R.Perspective(72, 1, 0.042, 420)
  const overlay = new R.Perspective(40, 1, 0.015, 20)
  const dressing = studio(),
    hands = studio(),
    fx = shots()
  const figures = [],
    shadows = [],
    objects = [],
    markers = [],
    muzzle = new Batch()
  muzzle.block(0, 0, 0, 0.071, 0.23, 0.083, white)
  muzzle.block(0, 0, 0, 0.24, 0.068, 0.094, 0xffde55)
  muzzle.block(0, 0, 0, 0.106, 0.106, 0.29, orange)
  const flash = muzzle.mesh(glow)
  hands.add(flash)
  const pedestal = positioned(dressing)
  for (const [h, r, c] of [
    [-0.19, 0.9, black],
    [-0.135, 0.907, cyan],
    [-0.077, 0.914, dark],
    [-0.018, 0.83, 0x514774],
  ]) {
    const disk = new R.Mesh(R.cylinder(r, r, 0.06, 16), new R.Diffuse({ color: c }))
    attach(pedestal, disk, 0, h, 0)
  }
  disc(pedestal, 0, 0.018, 0, 0.63, 0.36, 0.48)
  let scene,
    terrain,
    press,
    dusk,
    sky,
    sun,
    model,
    weapon,
    weaponKey,
    prevTime = 0,
    zoom = 0,
    shake = 0,
    kick = 0,
    aimX = 0,
    aimY = 0
  let loaded = -1,
    width = 0,
    height = 0,
    quality = 1,
    fade = 0,
    frame = 0,
    lastPose = -1
  let shadowAt = -Infinity
  let poses = vm.a.player
  let sensitivity = 0,
    vizH = 0
  const random = generator(79)
  const gunOrigin = new R.Vec3()
  const bundle = () => vm.a.player
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (sun) {
      const current = qualityControl.shadows
      sun.castShadow = loaded < 4 && current !== 'off'
      sun.shadow.mapSize.setScalar(current === 'full' ? 1536 : 768)
    }
    if (!qualityControl.resize(w, h)) return
    const { width: rw, height: rh } = qualityControl
    width = rw
    height = rh
    gl.setSize(rw, rh, false)
    view.aspect = overlay.aspect = w / h
    view.updateProjectionMatrix()
    overlay.updateProjectionMatrix()
  }
  function style(value) {
    quality = value
    qualityControl.setMode(['fast', 'auto', 'sharp', 'capture'][value] ?? 'auto')
    resize()
  }
  function createMarkers() {
    const { s, a } = vm
    for (let n = 0; n < s.padCount; n++) {
      const group = positioned(scene, a.launch.x[n], a.launch.y[n], a.launch.z[n])
      ring(group, yellow, 0.97)
      const b = new Batch()
      for (let j = 0; j < 3; j++)
        for (const side of [-1, 1])
          b.block(side * 0.27 * (1 - j / 2), 0.12 + j * 0.12, 0, 0.18, 0.1, 0.24, cyan)
      const m = b.mesh(glow)
      group.add(m)
      objects.push({ kind: 'pad', m, group, n })
    }
    for (let n = 0; n < s.itemCount; n++) {
      const group = positioned(scene, a.collectible.x[n], a.collectible.y[n], a.collectible.z[n])
      ring(group, [0xff5876, cyan, yellow][a.collectible.kind[n]], 0.62)
      const m = bonus(a.collectible.kind[n])
      group.add(m)
      objects.push({ kind: 'item', m, group, n })
    }
    const sites =
      s.mode === 2 || s.mode === 6 ? [0, 1] : s.mode === 3 ? [2, 3, 4] : s.mode === 7 ? [5] : []
    for (const n of sites) {
      const group = positioned(scene, a.site.x[n], a.site.y[n], a.site.z[n])
      const r = ring(group, n < 2 ? teams[n] : yellow, s.mode === 3 ? 3.35 : 2.28)
      if (n === 5) {
        const b = new Batch()
        b.block(0, 0.79, 0, 1.04, 1.58, 0.81, black).block(0, 1.51, 0, 1.1, 0.34, 0.84, orange)
        for (let i = 0; i < 3; i++) b.block(i * 0.27 - 0.27, 1.03, 0, 0.19, 0.54, 0.88, flavors[i])
        b.block(0, 0.48, 0, 0.78, 0.25, 0.86, 0x535387)
        group.add(b.mesh())
      }
      objects.push({ kind: 'zone', group, n, r })
    }
    if (s.mode === 2)
      for (let n = 0; n < 2; n++) {
        const m = flag(teams[n])
        scene.add(m)
        objects.push({ kind: 'flag', m, n })
      }
    if (s.mode === 6) {
      const m = bonus(3)
      m.scale.setScalar(1.22)
      scene.add(m)
      objects.push({ kind: 'can', m })
    }
  }
  async function rebuild() {
    const id = vm.s.area
    if (scene) {
      fx.root.removeFromParent()
      for (const actor of figures) if (actor) dispose(actor)
      dusk?.dispose()
      figures.length = 0
      shadows.length = 0
      objects.length = 0
      sun.shadow.dispose()
      dispose(scene)
    }
    scene = new R.Scene()
    const dark = !!vm.e.afterDark()
    const light = lighting(scene, id, quality !== 0 && id < 4, dark)
    sky = light.sky
    sun = light.sun
    terrain = await town(vm, arena, dark)
    scene.add(terrain, fx.root)
    press = vm.s.orderId ? shiftStreet(scene, vm) : vm.e.bottler() ? pressRoom(scene, vm) : null
    fx.reset()
    dusk = dark ? gloom(scene, vm, fx) : null
    createMarkers()
    qualityControl.reset()
    loaded = id
    shadowAt = -Infinity
    poses = vm.a.player
    lastPose = -1
    shake = kick = zoom = 0
  }
  function gesture(m, t, dance = false) {
    const v = m.userData
    v.head.rotation.y = Math.sin(t * 0.88) * 0.15
    v.head.rotation.z = Math.sin(t * 1.67) * 0.055 - 0.044
    v.body.position.y = Math.sin(t * 3) * 0.25
    v.legs[0].rotation.x = -0.19
    v.legs[1].rotation.x = 0.12
    v.mount.rotation.x = -0.17 - 0.045 * Math.sin(t * 2.7)
    v.mount.rotation.y = -0.31
    if (dance) v.body.rotation.z = Math.sin(t * 9) * 0.11
  }
  function cast(t, dt, playerID, reduced, network) {
    const { a, s } = vm,
      p = poses
    for (let i = 0; i < (dusk ? 0 : s.population); i++) {
      let actor = figures[i]
      if (i === playerID || !p.alive[i]) {
        if (actor) actor.visible = false
        if (shadows[i]) shadows[i].visible = false
        continue
      }
      const team = vm.e.together() ? p.team[i] : 1
      if (actor && (actor.userData.id !== p.skin[i] || actor.userData.team !== team)) {
        dispose(actor)
        actor = null
      }
      if (!actor) {
        actor = character(p.skin[i], team, p.gun[i])
        figures[i] = actor
        if (!shadows[i]) shadows[i] = disc(scene, 0, 0, 0, 0.69, 0.52, 0.34)
        scene.add(actor)
      }
      const v = actor.userData
      if (v.gun !== p.gun[i]) v.equip(p.gun[i])
      const offset = p.low[i] ? 0.49 : 1
      const move = clamp(Math.hypot(p.vx[i], p.vz[i]) / 7, 0, 1)
      const stride = Math.sin(t * 14.3 + i) * move
      actor.visible = true
      actor.scale.set(0.073, 0.073 * offset, 0.073)
      vec.set(p.x[i], p.y[i], p.z[i])
      if (network || actor.position.distanceToSquared(vec) > 3.3) actor.position.copy(vec)
      else actor.position.lerp(vec, 1 - Math.exp(-dt * 32))
      actor.rotation.y = Math.PI - p.yaw[i]
      v.legs[0].rotation.x = stride * 0.54
      v.legs[1].rotation.x = -stride * 0.54
      v.body.position.y = Math.abs(stride) * 0.65 + Math.sin(t * 2 + i) * 0.15
      v.head.rotation.x = -p.pitch[i] * 0.72
      v.body.rotation.z = p.cheers[i] ? Math.sin(t * 16) * 0.19 : 0
      v.mount.rotation.x = -p.pitch[i] - (p.flashed[i] ? 0.32 : 0)
      const sh = shadows[i]
      sh.visible = !!p.ground[i]
      sh.position.copy(actor.position)
      sh.position.y = p.y[i] + 0.024
      if (!reduced && p.dashTime[i]) fx.puff(p.x[i], p.y[i] + 0.35, p.z[i], teams[team], 2, 2)
    }
    for (const item of objects) {
      const { m, n, kind, group, r } = item
      if (kind === 'pad') {
        m.rotation.y = t * 1.8
        m.position.y = 0.06 + 0.06 * Math.sin(t * 6)
      }
      if (kind === 'item') {
        group.visible = !a.collectible.taken[n]
        m.position.y = 0.88 + 0.094 * Math.sin(t * 3.8 + n)
        m.rotation.y = t * 1.5 + n
      }
      if (kind === 'zone' && s.mode === 3) {
        const color = teams[a.beacon.owner[n - 2]] ?? yellow
        for (const el of group.children) el.material.color.set(color)
      }
      if (kind === 'flag') {
        const owner = a.banner.owner[n]
        m.visible = owner !== playerID
        if (owner < 0) m.position.set(a.banner.x[n], a.banner.y[n], a.banner.z[n])
        else m.position.set(p.x[owner], p.y[owner] + 1.14, p.z[owner])
        m.rotation.y = t * 1.1
      }
      if (kind === 'can') {
        const k = s.carrier
        m.visible = k !== playerID && !s.active
        if (k < 0) m.position.set(a.site.x[3], a.site.y[3] + 1.2, a.site.z[3])
        else m.position.set(p.x[k], p.y[k] + 2.48, p.z[k])
        m.rotation.y = t * 2.6
      }
    }
  }
  function effect(n, me, small) {
    const ev = vm.a.event,
      kind = ev.type[n],
      who = ev.from[n],
      v = ev.value[n],
      p = bundle()
    const x = ev.x[n],
      y = ev.y[n],
      z = ev.z[n]
    if (dusk) {
      dusk.effect(kind, n, small)
      if (kind === 23) shake = Math.max(shake, 1.1)
      if (kind === 20 || kind === 21) shake = Math.max(shake, 0.16)
      if (kind === 2) {
        if (who !== me) fx.puff(x, y, z, white, small ? 2 : 4, 2.6)
        else shake = 0.4
        return
      }
      if (kind > 19) return
    }
    if (kind === 1) {
      const tint = flavors[v] ?? yellow
      const origin = who === me ? gunOrigin.clone() : new R.Vec3(x, y - 0.19, z)
      const to = new R.Vec3(ev.tx[n], ev.ty[n], ev.tz[n])
      fx.beam(origin, to, tint)
      fx.puff(to.x, to.y, to.z, tint, small ? 2 : 6, 1.8)
      if (who === me) {
        kick = Math.min(1.2, kick + 0.53)
        shake = Math.max(shake, 0.05)
      }
    }
    if (kind === 2 && who === me) shake = 0.24
    if (kind === 3) fx.puff(x, y, z, teams[p.team[who]], small ? 9 : 35, 5.5)
    if (kind === 4) {
      fx.puff(x, y, z, v === 3 ? yellow : cyan, small ? 13 : 48, 7.1)
      shake = Math.max(shake, 0.41 / (1 + view.position.distanceTo(vec.set(x, y, z)) * 0.24))
    }
    if (kind === 5 && who === me) kick = 0.7
    if (kind === 6) fx.puff(x, y - 0.63, z, cyan, small ? 3 : 12, 3)
    if (kind === 8 || (kind === 9 && !vm.e.bottler())) fx.puff(x, y, z, yellow, small ? 6 : 23, 3)
  }
  function lobby(t, skin, gun, spin, reduced, clear = false) {
    const u = reduced ? 0 : t
    const [x, y, z, tx, ty, tz] = press ? [3.2, 3.8, 11, 0, 4.2, -6.8] : vista[loaded]
    if (press) press(u * 60, reduced, true)
    view.fov = 65
    view.updateProjectionMatrix()
    const drift = loaded >= 4 ? 0.42 : 3
    view.position.set(
      x + Math.sin(u * 0.125) * drift,
      y + Math.sin(u * 0.17) * 0.45,
      z + Math.cos(u * 0.125) * drift * 0.7,
    )
    view.lookAt(tx, ty, tz)
    sky.position.copy(view.position)
    gl.clear()
    gl.render(scene, view)
    for (const obj of figures) if (obj) obj.visible = false
    if (clear) return
    if (!model || model.userData.id !== skin) {
      if (model) dispose(model)
      model = character(skin, 0, gun)
      dressing.add(model)
    }
    if (model.userData.gun !== gun) model.userData.equip(gun)
    const portrait = overlay.aspect < 0.94
    overlay.position.set(0, 1.05, 3.55)
    overlay.rotation.set(0, 0, 0)
    overlay.fov = portrait ? 43 : 40
    overlay.updateProjectionMatrix()
    const size = portrait ? 0.487 : Math.min(0.965, 0.84 + overlay.aspect * 0.084)
    model.scale.setScalar(0.073 * size)
    model.position.set(
      (portrait ? 0.56 : 0.499) * overlay.aspect * 1.285,
      portrait ? 1.025 : 0.226,
      0,
    )
    pedestal.position.copy(model.position)
    pedestal.scale.setScalar(size)
    model.rotation.y = -0.57 + Math.sin(u * 0.46) * 0.108 + spin
    model.rotation.z = 0.046
    gesture(model, u)
    gl.clearDepth()
    gl.render(dressing, overlay)
  }
  function play(t, dt, me, input, reduced, motion) {
    poses = motion?.player ?? vm.a.player
    const { s, a, e } = vm,
      p = poses
    const gun = p.gun[me],
      alive = p.alive[me]
    const aiming = p.aim[me] && alive
    zoom += ((aiming ? 1 : 0) - zoom) * (1 - Math.exp(-dt * 20))
    const bob = reduced ? 0 : Math.min(1, Math.hypot(p.vx[me], p.vz[me]) / 7)
    const vibration = reduced ? 0 : shake
    shake *= Math.exp(-dt * 12)
    kick *= Math.exp(-dt * 16)
    const eyes = e.eye(me) + (p.y[me] - a.player.y[me])
    if (lastPose !== p.sport[me]) {
      vizH = eyes
      lastPose = p.sport[me]
    }
    vizH += clamp(eyes - vizH, -6, 6) * (1 - Math.exp(-dt * 32))
    vizH = clamp(vizH, p.y[me] + 0.26, eyes + 0.13)
    view.position.set(p.x[me], vizH + Math.sin(t * 14) * 0.017 * bob, p.z[me])
    const tilt = (input?.pitch ?? p.pitch[me]) + (random() - 0.5) * vibration * 0.04
    const yaw = input?.yaw ?? p.yaw[me]
    view.rotation.order = 'YXZ'
    view.rotation.set(tilt, -yaw, (random() - 0.5) * vibration * 0.03, 'YXZ')
    if (!alive) view.position.y = p.y[me] + 0.48
    const base = clamp(72 + (1.35 - view.aspect) * 11, 69, 85)
    view.fov = base - (gun === 2 ? base * 0.63 : 14) * zoom + (reduced ? 0 : p.dashTime[me] * 0.52)
    view.updateProjectionMatrix()
    view.updateMatrixWorld()
    sky.position.copy(view.position)
    cast(t, dt, me, reduced, !!motion)
    if (press) press(s.clock, reduced)
    if (dusk) dusk.update(t, dt, view, reduced)
    fx.update(vm, dt, motion?.fizz)
    gl.clear()
    gl.render(scene, view)
    if (!alive || (gun === 2 && zoom > 0.85)) return
    if (weaponKey !== gun + 100 * p.skin[me]) {
      if (weapon) dispose(weapon)
      weapon = blaster(gun, true, p.skin[me])
      hands.add(weapon)
      weaponKey = gun + 100 * p.skin[me]
    }
    overlay.fov = 59
    overlay.position.set(0, 0, 0)
    overlay.rotation.set(0, 0, 0)
    overlay.updateProjectionMatrix()
    const loading = p.loading[me] ? Math.sin((p.loading[me] / e.refill(gun)) * Math.PI) : 0
    const dx = 0.246 * clamp(overlay.aspect / 1.26, 0.52, 1) * (1 - zoom * 0.95)
    const dy = -0.24 + 0.134 * zoom
    const power = reduced ? 0 : kick
    weapon.scale.setScalar(Math.min(0.024, 0.0145 + overlay.aspect * 0.009))
    weapon.position.set(
      dx + Math.cos(t * 7) * 0.016 * bob,
      dy + Math.abs(Math.sin(t * 7)) * 0.014 * bob - 0.14 * loading,
      -0.68 + 0.07 * power,
    )
    weapon.rotation.set(
      0.115 + 0.14 * power - 0.47 * loading,
      Math.PI + 0.23 * (1 - zoom) + loading * 0.37,
      -0.061 + loading * 0.71,
      'YXZ',
    )
    weapon.updateMatrixWorld()
    vec.set(0, 0.55, weapon.userData.tip)
    weapon.localToWorld(vec)
    flash.position.copy(vec)
    flash.visible = !!p.flashed[me] && !reduced
    flash.rotation.z = t * 34
    gunOrigin.copy(vec)
    view.localToWorld(gunOrigin)
    gl.clearDepth()
    gl.render(hands, overlay)
  }
  function project(x, y, z) {
    screenPoint.set(x, y, z).project(view)
    if (screenPoint.z > 1 || screenPoint.z < 0) return null
    return [(screenPoint.x + 1) * 0.5, (1 - screenPoint.y) * 0.5]
  }
  function draw(now, options) {
    if (!scene) return
    resize()
    const t = now / 1000,
      dt = Math.min(0.09, Math.max(0.001, t - prevTime))
    prevTime = t
    // The light and the arena do not rotate with the camera. Refresh
    // animated casters at most once per simulation tick in a room.
    const reuse = !!options.motion && loaded < 4 && sun?.castShadow
    gl.shadowMap.autoUpdate = !reuse
    if (
      reuse &&
      (now - shadowAt >= 1000 / 60 - 0.75 ||
        now < shadowAt ||
        lastPose !== vm.a.player.sport[options.me])
    ) {
      shadowAt = now
      gl.shadowMap.needsUpdate = true
    }
    if (!reuse) shadowAt = -Infinity
    qualityControl.begin(now, !document.hidden && !options.clear)
    try {
      if (options.me == null)
        lobby(t, options.skin, options.gun, options.spin ?? 0, options.reduced, options.clear)
      else play(t, dt, options.me, options.input, options.reduced, options.motion)
      frame++
    } finally {
      qualityControl.end()
    }
  }
  return {
    draw,
    style,
    rebuild,
    project,
    effect,
    destroy() {
      qualityControl.dispose()
      sun?.shadow.dispose()
      if (scene) dispose(scene)
      dispose(hands)
      dispose(dressing)
      gl.dispose()
      gl.forceContextLoss()
    },
    get map() {
      return loaded
    },
    get graphics() {
      return qualityControl
    },
    get dimensions() {
      return [width, height]
    },
    get poses() {
      return poses
    },
    get camera() {
      return view
    },
    get frame() {
      return frame
    },
    get gl() {
      return gl
    },
  }
}
