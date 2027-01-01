// Render only on interaction. The garage, racing scene and pit lights
// remain intact. A pending GPU read owns its target until it resolves.
import { VIEWS } from './pit.mjs'
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const origin = () => ({ yaw: -0.69, pitch: 0.185, zoom: 1, x: 0, y: 0.495, z: 0 })
// The turntable moves in perspective with the camera. Hide its reverse
// face when the visitor orbits under the chassis.
function turntable(T, colour) {
  const geometry = new T.Plane(1.43, 1.43)
  const material = new T.Shader({
    uniforms: { tint: { value: new T.Color(colour) } },
    vertexShader: `
      varying vec2 deck;
      void main(){
        deck=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 deck;
      uniform vec3 tint;
      void main(){
        float radius=length(deck);
        if(radius>1.)discard;
        float a=atan(deck.y,deck.x);
        float line=max(.003,fwidth(radius));
        float rim=1.-smoothstep(.003,.003+line,abs(radius-.978));
        float marks=(1.-smoothstep(.19,.33,abs(fract(a*9.549297)-.5)))
          *smoothstep(.886,.909,radius)*(1.-smoothstep(.936,.945,radius));
        float edge=smoothstep(.958,.965,radius);
        vec3 steel=mix(vec3(.012,.017,.023),vec3(.062,.083,.102),.5+.35*deck.y-.15*deck.x);
        steel*=.5+.5*smoothstep(.25,.85,radius);
        vec3 leds=mix(vec3(.62,.72,.78),tint,.76);
        vec3 paint=mix(steel,vec3(.009,.013,.022),edge)+(.34*rim+.14*marks)*leds;
        gl_FragColor=vec4(paint,1.);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
    fog: false,
  })
  const floor = new T.Mesh(geometry, material)
  floor.name = 'Inspection turntable'
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.011
  return floor
}
export function inspectionStage(host, pack, canvas, kit, art, failed) {
  const { T } = host
  const stage = host.stage()
  const renderer = stage?.renderer
  const from = stage?.model?.root?.parent
  if (!renderer || !from?.isScene || renderer.getContext().isContextLost())
    throw Error('No showroom')
  const scene = new T.Scene()
  scene.environment = from.environment
  scene.environmentIntensity = from.environmentIntensity
  for (const light of from.children)
    if (light.isLight) {
      const clone = light.clone(false)
      clone.castShadow = false
      scene.add(clone)
      if (clone.target) scene.add(clone.target)
    }
  const camera = new T.Camera(30, 1, 0.045, 15)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('No canvas')
  const floor = turntable(T, host.paint[kit.skin])
  scene.add(floor)
  let model,
    target,
    buffer,
    image,
    width = 0,
    height = 0,
    reading = false,
    closed = false,
    pending = 0,
    dirty = true
  let pose = origin(),
    animation,
    prior = 0
  const reduced = host.settings().reduced || matchMedia('(prefers-reduced-motion: reduce)').matches
  const dispose = () => {
    floor.geometry.dispose()
    floor.material.dispose()
    model?.dispose()
    model = null
    scene.clear()
    scene.environment = null
    target?.dispose()
    target = buffer = image = null
    canvas.width = canvas.height = 0
  }
  function schedule() {
    dirty = true
    if (!closed && !reading && !pending && !document.hidden) pending = requestAnimationFrame(draw)
  }
  function resize() {
    const box = canvas.getBoundingClientRect()
    const w = box.width,
      h = box.height
    if (w < 2 || h < 2) return false
    const ratio = Math.min(
      Math.max(1.3, devicePixelRatio || 1),
      2,
      1536 / Math.max(w, h),
      Math.sqrt((pack.touch?.handheld ? 520000 : 1000000) / (w * h)),
    )
    const x = Math.max(1, Math.round(w * ratio)),
      y = Math.max(1, Math.round(h * ratio))
    if (x === width && y === height) return true
    width = x
    height = y
    target?.dispose()
    target = new T.Target(width, height, { samples: 2 })
    target.texture.colorSpace = renderer.outputColorSpace
    buffer = new Uint8Array(width * height * 4)
    image = new ImageData(new Uint8ClampedArray(buffer.buffer), width, height)
    canvas.width = width
    canvas.height = height
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    return true
  }
  const watchers = new AbortController()
  const observer = new ResizeObserver(schedule)
  function stop() {
    if (closed) return
    closed = true
    cancelAnimationFrame(pending)
    watchers.abort()
    observer.disconnect()
    if (!reading) dispose()
  }
  async function draw(t) {
    pending = 0
    if (closed || document.hidden) return
    try {
      if (!resize()) return
      dirty = false
      if (renderer.getContext().isContextLost()) throw Error('Context lost')
      if (renderer.getRenderTarget()) return schedule()
      if (animation) {
        const u = clamp((t - animation.at) / 280, 0, 1)
        const k = 1 - (1 - u) ** 3
        for (const key of Object.keys(pose))
          pose[key] = animation.from[key] * (1 - k) + animation.to[key] * k
        if (u === 1) animation = null
      }
      const d = (2.98 * Math.max(1, 0.94 / camera.aspect)) / pose.zoom
      const flat = Math.cos(pose.pitch) * d
      camera.position.set(
        pose.x + Math.sin(pose.yaw) * flat,
        pose.y + Math.sin(pose.pitch) * d,
        pose.z - Math.cos(pose.yaw) * flat,
      )
      camera.lookAt(pose.x, pose.y, pose.z)
      camera.updateMatrixWorld()
      const shadow = model.root.getObjectByName('Contact shading')
      floor.visible = camera.position.y > 0.025
      if (shadow) shadow.visible = floor.visible
      const color = renderer.getClearColor(new T.Color()),
        alpha = renderer.getClearAlpha()
      const before = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        renderer.setClearColor(0, 0)
        renderer.clear()
        renderer.render(scene, camera)
      } finally {
        renderer.setRenderTarget(before)
        renderer.setClearColor(color, alpha)
      }
      reading = true
      if (renderer.readRenderTargetPixelsAsync)
        await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, buffer)
      else renderer.readRenderTargetPixels(target, 0, 0, width, height, buffer)
      if (closed) return
      ctx.putImageData(image, 0, 0)
      canvas.dataset.drawn = 'true'
      canvas.dataset.angle = String(Math.round((pose.yaw * 180) / Math.PI))
      canvas.dataset.zoom = pose.zoom.toFixed(2)
      prior = t
    } catch {
      if (!closed) {
        stop()
        failed()
      }
    } finally {
      if (reading) {
        reading = false
        if (closed) dispose()
        else if (animation || dirty) schedule()
      }
    }
  }
  function move(dx, dy, scale = 1) {
    animation = null
    pose.yaw += dx
    pose.pitch = clamp(pose.pitch + dy, -1.35, 1.49)
    pose.zoom = clamp(pose.zoom * scale, 0.72, 3.3)
    schedule()
  }
  function look(key) {
    const view = VIEWS[key]
    const to = origin()
    if (view) {
      to.yaw = (view.see * Math.PI) / 180
      to.y = view.aim
      to.pitch = clamp(Math.atan2(view.high - view.aim, view.far) * 1.75, -0.4, 0.9)
      to.zoom = key === 'flag' ? 2.45 : key === 'shell' ? 1.23 : 1.61
      const mounts = model?.kit?.mounts
      if (key === 'flag') {
        const head = model.root.getObjectByName('Retroreflective beacon')
        const center = head?.geometry.boundingSphere?.center.clone() ?? new T.V3()
        if (head) head.localToWorld(center)
        to.x = center.x * 0.86
        to.z = center.z
        to.y = head ? center.y - 0.085 : (mounts?.mast?.y ?? 0.61) + 0.4
      }
      if (['wheels', 'tires', 'springs', 'gears'].includes(key)) {
        const wheel = mounts?.wheel
        to.x = -(wheel?.x ?? 0.23) * 0.72
        to.y = (wheel?.y ?? 0.11) + (mounts?.up ?? 0) + 0.1
        to.z = (mounts?.axles?.[0] ?? -0.24) * 0.8
        to.pitch = 0.09
        to.zoom = key === 'springs' ? 2.2 : 1.95
        to.yaw = key === 'springs' ? -0.69 : -1.15
        if (key === 'tires' && (kit.build?.tire === 'tracks' || mounts?.track)) {
          // Frame both drives, including the full-width belt on a lifted tub.
          const length = 2 * ((mounts?.axles.at(-1) ?? 0.286) + (wheel?.r ?? 0.103) + 0.036)
          const width = 2 * 2.98 * Math.tan(Math.PI / 12) * Math.max(0.94, camera.aspect)
          to.zoom = Math.min(to.zoom, (width * 0.82) / length)
          to.y = Math.max(to.y, 0.21 + (mounts?.up ?? 0) * 0.34)
          to.z = 0
          to.yaw = -1.33
        }
      }
      if (['wing', 'tank', 'turbine'].includes(key)) to.z = 0.18
      if (['nose', 'lights'].includes(key)) to.z = -0.18
    }
    const a = to.yaw - pose.yaw
    to.yaw = pose.yaw + Math.atan2(Math.sin(a), Math.cos(a))
    if (reduced || !prior) {
      pose = to
      animation = null
    } else animation = { from: { ...pose }, to, at: performance.now() }
    schedule()
  }
  try {
    pack.inspecting = true
    model = host.rackModel({ loadout: kit, hero: true, quality: 2, decal: art })
    model.update({ mastExtension: 0.61 }, 0, 0)
    scene.add(model.root)
  } catch (err) {
    stop()
    throw err
  } finally {
    pack.inspecting = false
  }
  observer.observe(canvas)
  document.addEventListener('visibilitychange', schedule, { signal: watchers.signal })
  schedule()
  return { stop, move, look }
}
