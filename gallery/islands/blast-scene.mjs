import * as R from '../../packages/engine/render/index.mjs'
import { lights, shards } from './blast-light.mjs'
import { rasterScene, softwareDriver } from './blast-raster.mjs'
import { clamp, rng, tau } from '../paint.mjs'

// A single, hand-drawn sky texture. The long ridges are deliberately softer
// than the stepped edges of the islands. No image downloads or render targets.
function evening() {
  const sky = document.createElement('canvas')
  const w = (sky.width = 1536)
  const h = (sky.height = 864)
  const ctx = sky.getContext('2d')
  const rand = rng(42172)
  const band = ctx.createLinearGradient(0, 0, 0, h)
  for (const [at, colour] of [
    [0, '#37748a'],
    [0.19, '#80bdb9'],
    [0.34, '#ffefc8'],
    [0.56, '#fbd0a0'],
    [0.89, '#5e92ae'],
    [1, '#294966'],
  ])
    band.addColorStop(at, colour)
  ctx.fillStyle = band
  ctx.fillRect(0, 0, w, h)
  const glow = ctx.createRadialGradient(1080, 235, 0, 1080, 235, 560)
  glow.addColorStop(0, '#ffeca2')
  glow.addColorStop(0.52, '#fff0bd70')
  glow.addColorStop(1, '#ffd89d00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)
  function oval(x, y, rx, ry, paint) {
    ctx.fillStyle = paint
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, tau)
    ctx.fill()
  }
  oval(1080, 235, 65, 65, '#fffbe3')
  for (let i = 0; i < 50; i++) {
    const x = rand() * w
    const y = 81 + rand() * 206
    const len = 17 + rand() * 110
    oval(x, y, len, 1 + rand() * 3, '#fff3cf50')
    oval(x + len * 0.6, y + 6, len * 0.45, 1.15, '#fff9dc6e')
  }
  for (let row = 0; row < 3; row++) {
    ctx.fillStyle = ['#dcb69987', '#bc9d95a2', '#728996a6'][row]
    ctx.beginPath()
    ctx.moveTo(-50, h)
    for (let x = -50; x <= w + 90; x += 8 + rand() * 46) {
      const t = x * 0.015 + row * 7
      const y = 324 + row * 74 + Math.sin(t * 0.39) * 55 + Math.cos(t) * 23
      ctx.lineTo(x, y + (rand() - 0.5) * 33)
    }
    ctx.lineTo(w + 90, h)
    ctx.fill()
  }
  for (let row = 0; row < 5; row++) {
    const base = 332 + row * 110
    const paint = ['#ffe2b7', '#ffedca', '#eec2aa', '#99adba', '#7498ad'][row]
    const lit = ['#fff0c8', '#fff4d6', '#ffe8c8', '#dbd1c5', '#b6c4ca'][row]
    const veil = ctx.createLinearGradient(0, base, 0, base + 194)
    veil.addColorStop(0, paint)
    veil.addColorStop(1, '#7991a5')
    ctx.fillStyle = veil
    ctx.fillRect(0, base, w, h - base)
    for (let x = -170; x < w + 170; x += 48 + rand() * 50) {
      const y = base + 35 * Math.sin(x / 113 + row) - 15
      const r = 63 + 80 * rand()
      oval(x, y - 10, r, r * 0.33, lit)
      oval(x, y, r + 8, r * 0.36, paint)
      oval(x - r * 0.63, y - 9, r * 0.54, r * 0.23, lit)
      oval(x - r * 0.63 + 3, y - 2, r * 0.56, r * 0.22, paint)
      oval(x, y + 27, r * 1.7, 5, paint)
    }
  }
  for (let i = 0; i < 98; i++) {
    const x = rand() * w
    const y = 346 + rand() * 410
    oval(x, y, 4 + rand() * 65, rand() * 1.7, '#fffada53')
  }
  const texture = new R.Bitmap(sky)
  texture.colorSpace = 'srgb'
  texture.generateMipmaps = false
  texture.minFilter = 'linear'
  return texture
}

const tint = `
  uniform vec3 palette[26];
  varying vec3 vPaint;
  varying vec2 vUV;
  float noise3(vec3 p) {
    p=fract(p*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  vec3 colour(float id, vec3 n, float grain) {
    vec3 paint = palette[int(id+.5)];
    float sun = max(dot(n,vec3(.48,.76,-.44)),0.);
    vec3 light = vec3(.64,.66,.77)+n.y*.12+sun*vec3(.54,.44,.32);
    if(id==1. && n.y<.5) paint=mix(palette[2],paint,.17);
    if(id==8. || id==24. || id==14.) light+=vec3(.36,.29,.12);
    return paint * light * (.89+grain*.19);
  }
`
const faceShader =
  tint +
  `
  attribute vec4 packedFace;
  attribute float releaseTick;
  uniform float tileSize;
  uniform vec3 centre;
  uniform vec3 target;
  uniform float wave;
  uniform float ember;
  uniform sampler2D hills;
  varying float vId;
  float roof(vec2 p) {
    return texture2D(hills, p*(1./160.)).r*255.;
  }
  void main() {
    float dir = floor(packedFace.w/32.);
    float id = packedFace.w - dir*32.;
    vec3 n = vec3(dir==0.?1.:dir==1.?-1.:0.,dir==2.?1.:dir==3.?-1.:0.,dir==4.?1.:dir==5.?-1.:0.);
    vec3 along = abs(n.y)>.5 ? vec3(1.,0.,0.) : vec3(n.z,0.,-n.x);
    vec3 up = cross(n,along);
    vec3 base = packedFace.xyz;
    vec3 p = base+tileSize*(.5+n*.5+position.x*along+position.y*up);

    vUV = uv;
    vId = id;
    if(wave>releaseTick) {
      gl_Position=vec4(0.,0.,2.,1.);
      vPaint=vec3(0.);
      return;
    }
    vec2 sampleAt=base.xz+.5;
    float shade = clamp(roof(sampleAt+vec2(2.,-1.)) - base.y - 2.,0.,1.);
    shade += clamp((roof(sampleAt+vec2(1.,0.)) - base.y - 1.)*.7,0.,1.);
    vec3 c = colour(id,n,noise3(base));
    c *= 1.-.145*shade;
    c = mix(c,vec3(.93,.75,.62),.56*smoothstep(42.,157.,distance(p,cameraPosition)));
    float fire = wave<0.?ember*max(0.,1.-distance(base,centre)*.093):max(0.,1.-(releaseTick-wave)/3.)*.25;
    c += vec3(.51,.21,.08)*fire;
    if(distance(base,target)<.1) c=mix(c,vec3(1.,.99,.63),.88);
    vPaint=c;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`
const rockShader =
  tint +
  `
  attribute vec4 pose;
  attribute vec4 rotation;
  mat2 rot(float a) {float c=cos(a), s=sin(a);return mat2(c,s,-s,c);}
  void main() {
    vec3 p = position*pose.w;
    vec3 n = normal;
    mat2 x = rot(rotation.x);
    mat2 y = rot(rotation.y);
    p.xz=x*p.xz; n.xz=x*n.xz;
    p.yz=y*p.yz; n.yz=y*n.yz;
    p+=pose.xyz;
    float ember=rotation.w;
    vPaint=colour(rotation.z,n,.59) + vec3(.46,.22,.07)*ember;
    vUV=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`
const painted = `
  varying vec3 vPaint;
  varying vec2 vUV;
  #ifdef LAND
    varying float vId;
  #endif
  void main() {
    vec2 q=abs(vUV-.5);
    float edge=max(q.x,q.y);
    vec3 ink=vPaint;
    ink *= 1.-.086*smoothstep(.455,.5,edge);
    #ifdef LAND
      float grain=fract(dot(floor(vUV*5.),vec2(.297,.783)));
      ink*=.958+.075*grain;
      if(vId==7. && grain<.36) ink*=.60;
      if(vId==9. || vId==15. || vId==22.) ink*=.79+.21*step(.08,fract(vUV.y*3.));
      if(vId==8. || vId==24.) ink+=vec3(.18,.22,.11)*step(.81,grain);
    #endif
    gl_FragColor=vec4(ink,1.);
  }
`
function batch(scene, shape, vertexShader, uniforms, defines = {}) {
  const g = new R.Geometry()
  g.index = shape.index
  for (const key of ['position', 'normal', 'uv']) g.setAttribute(key, shape.attributes[key])
  const mesh = new R.Mesh(
    g,
    new R.Program({ vertexShader, fragmentShader: painted, uniforms, defines }),
  )
  mesh.frustumCulled = false
  mesh.geometry.instanceCount = 0
  scene.add(mesh)
  return g
}

function accelerated(app, view, colors, sky, reduce) {
  const { renderer } = view
  const { a, e } = app
  const scene = new R.Scene()
  // Clip-space sky follows the same crop as the software rasterizer.
  const horizon = new R.Mesh(
    R.plane(2, 2),
    new R.Program({
      uniforms: { sky: { value: sky }, span: { value: sky.repeat }, start: { value: sky.offset } },
      depthWrite: false,
      vertexShader: `varying vec2 sampleAt;
      uniform vec2 span, start;
      void main() {
        sampleAt = uv * span + start;
        gl_Position = vec4(position.xy, 1., 1.);
      }`,
      fragmentShader: `varying vec2 sampleAt;
      uniform sampler2D sky;
      void main() {
        gl_FragColor = vec4(displayRGB(texture(sky, sampleAt).rgb), 1.);
      }`,
    }),
  )
  horizon.renderOrder = -10
  horizon.frustumCulled = false
  scene.add(horizon)
  const activate = lights(scene, app, reduce)
  const hills = new R.Texture(a.skyline, 160, 160, 'red')
  hills.minFilter = hills.magFilter = 'nearest'
  const surface = {
    palette: {
      value: new Float32Array(
        colors.flatMap(hex => {
          const { r, g, b } = new R.RGB(hex).convertLinearToSRGB()
          return [r, g, b]
        }),
      ),
    },
    centre: { value: null },
    target: { value: null },
    tileSize: { value: 1 },
    hills: { value: hills },
    wave: { value: -1 },
    ember: { value: 0 },
  }
  const terrain = batch(scene, R.plane(), faceShader, surface, { LAND: 1 })
  const rubble = batch(scene, R.box(), rockShader, { palette: surface.palette })
  const cells = new R.InstanceAttribute(
    new Uint8Array(a.crust.buffer, a.crust.byteOffset, 4 * a.crust.length),
    4,
  ).setUsage(R.DynamicDrawUsage)
  terrain.setAttribute('packedFace', cells)
  const instances = new R.InstanceBuffer(a.fragment, 8).setUsage(R.StreamDrawUsage)
  rubble.setAttribute('pose', instances.field(4, 0))
  rubble.setAttribute('rotation', instances.field(4, 4))
  const launch = shards(scene, app, surface.palette)
  const release = new R.InstanceAttribute(a.departure, 1).setUsage(R.DynamicDrawUsage)
  terrain.setAttribute('releaseTick', release)
  let lastTime = -1,
    first = true,
    seen = false,
    submitted = 0
  let budget
  function size(_w, _h, pixels) {
    budget = pixels
    view.fit(budget)
  }
  function ground() {
    terrain.instanceCount = e.crustCount.value
    surface.tileSize.value = e.crustStep.value
    hills.needsUpdate = true
    cells.clearUpdateRanges()
    if (terrain.instanceCount) cells.addUpdateRange(0, terrain.instanceCount * 4)
    cells.needsUpdate = true
  }
  function reset() {
    lastTime = -1
    seen = false
    terrain.instanceCount = rubble.instanceCount = 0
  }
  function draw(camera, centre, target) {
    const age = e.blastAge.value
    const wave = e.blastRadius.value
    const local = e.pulseAge.value
    surface.centre.value = centre
    surface.target.value = target
    if (e.waveReady.value && !seen) {
      release.needsUpdate = true
      seen = true
    }
    surface.wave.value = e.waveReady.value ? wave : -1
    surface.ember.value = reduce ? 0 : Math.max(0, 1 - local * 6.4)
    if (wave >= 0 && !e.blastActive.value) terrain.instanceCount = 0
    rubble.instanceCount = e.airborne.value
    if (rubble.instanceCount && (local !== lastTime || local === 0)) {
      instances.clearUpdateRanges()
      instances.addUpdateRange(0, rubble.instanceCount * 8)
      instances.needsUpdate = true
    }
    lastTime = local
    activate(age, wave >= 0, first)
    submitted = launch(first)
    view.fit(budget)
    renderer.render(scene, camera)
    first = false
  }
  function dispose() {
    hills.dispose()
    scene.traverse(m => {
      m.geometry?.dispose()
      m.material?.dispose()
      if (m.isInstancedMesh) m.dispose()
    })
    scene.clear()
  }
  return {
    size,
    ground,
    reset,
    draw,
    dispose,
    backend: 'webgl',
    get calls() {
      return renderer.info.render.calls
    },
    get submitted() {
      return submitted
    },
    get canvas() {
      return app.c
    },
  }
}

export function blastScene(app, view, colors) {
  const { a, e } = app
  const renderer = view.renderer
  const camera = new R.Perspective(44, 1, 0.4, 560)
  const sky = evening()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const centre = new R.Vec3()
  const target = new R.Vec3(-3, -3, -3)
  let device = softwareDriver(renderer)
    ? rasterScene(app, colors, sky, reduce)
    : accelerated(app, view, colors, sky, reduce)
  const memory = a.crust.buffer
  const pathLength = a._seq_paths_data.length
  const ray = new R.Vec3()
  const eye = new R.Vec3()
  const focus = new R.Vec3(80, 31, 80)
  let yaw = 0,
    elevation = 0,
    zoom = 1,
    limit = 0
  let overview = false
  function move(dx, dy) {
    yaw -= dx
    elevation = clamp(elevation + dy, overview ? 0.06 : -1.32, 1.48)
  }
  function magnify(ratio) {
    if (overview) zoom = clamp(zoom * ratio, 0.22, 2.45)
    else travel(0, -Math.log(ratio) * 9, 0)
  }
  function travel(dx, dz, dy) {
    if (overview) {
      zoom = clamp(zoom - 0.008 * dz, 0.22, 2.4)
      move(dx * 0.014, dy * 0.01)
      return
    }
    const ny = clamp(eye.y + dy, 3, 106)
    const nx = clamp(eye.x + dx * Math.cos(yaw) - dz * Math.sin(yaw), -60, 220)
    const nz = clamp(eye.z - dx * Math.sin(yaw) - dz * Math.cos(yaw), -60, 220)
    if (!e.Land_overlaps(nx - 0.21, ny - 0.21, nz - 0.21, nx + 0.21, ny + 0.21, nz + 0.21))
      eye.set(nx, ny, nz)
    else if (!e.Land_overlaps(nx - 0.21, ny + 0.9, nz - 0.21, nx + 0.21, ny + 1.4, nz + 0.21))
      eye.set(nx, ny + 1.1, nz)
  }
  function changeView(next) {
    overview = next
    yaw = overview ? 0.54 : 0.68
    elevation = overview ? 0.59 : 0.134
    zoom = 1
    clear()
  }
  function size(pixels = limit) {
    limit = pixels
    const w = app.px,
      h = app.py
    camera.aspect = w / h
    device.size(w, h, pixels)
    sky.repeat.x = Math.min(1, camera.aspect * (9 / 16))
    sky.repeat.y = Math.min(1, 16 / 9 / camera.aspect)
    sky.offset.y = (1 - sky.repeat.y) * 0.64
  }
  function ground() {
    device.ground()
  }
  function reset() {
    device.reset()
    eye.set(77.8, 38.2, 81.4)
    changeView(false)
  }
  function draw() {
    const age = e.blastAge.value
    const wave = e.blastRadius.value
    const local = e.pulseAge.value
    centre.set(e.pulseX.value + 0.5, e.pulseY.value + 0.5, e.pulseZ.value + 0.5)
    const r = (app.phone ? 239 : 139) * zoom
    const tilt = elevation
    const angle = yaw
    if (overview) {
      camera.position.set(
        focus.x + r * Math.cos(tilt) * Math.sin(angle),
        focus.y + r * Math.sin(tilt),
        focus.z + r * Math.cos(tilt) * Math.cos(angle),
      )
    } else {
      camera.position.copy(eye)
      if (!reduce) {
        const power = wave < 0 ? clamp(1 - eye.distanceTo(centre) / 22, 0, 1) : 0.74
        const elapsed = wave < 0 ? local : age - 0.064
        if (elapsed > 0 && elapsed < 0.28)
          camera.position.y += power * 0.26 * Math.sin(56 * elapsed) * Math.exp(-elapsed * 11)
      }
    }
    camera.rotation.set(-tilt, angle, 0, 'YXZ')
    camera.fov = overview ? (app.phone ? 63 : 51) : app.phone ? 79 : 66
    camera.updateProjectionMatrix()
    sky.offset.x = (1 - sky.repeat.x) * (0.58 + Math.sin(angle) * 0.17)
    device.draw(camera, centre, target)
  }
  function hit(p) {
    ray.set((2 * p.x) / app.w - 1, 1 - (2 * p.y) / app.h, 0.5).unproject(camera)
    ray.sub(camera.position)
    const c = camera.position
    if (e.Land_pick(c.x, c.y, c.z, ray.x, ray.y, ray.z, 650)) {
      target.set(e.Land_hitX.value, e.Land_hitY.value, e.Land_hitZ.value)
      return true
    }
    clear()
    return false
  }
  function clear() {
    target.set(-3, -3, -3)
  }
  function dispose() {
    sky.dispose()
    device.dispose()
  }
  // Privacy-restricted browsers may omit the driver name. Switch once,
  // preserving the exact pose, all trajectories, the wave and the camera.
  function fallback() {
    if (device.backend === 'raster') return
    const next = rasterScene(app, colors, sky, reduce)
    device.dispose()
    device = next
    size()
    device.reset()
    ground()
  }
  return {
    fallback,
    get device() {
      return device
    },
    hide() {
      device.hide?.()
    },
    move,
    travel,
    changeView,
    magnify,
    ground,
    reset,
    size,
    draw,
    hit,
    clear,
    camera,
    dispose,
    usable() {
      return memory === a.crust.buffer && pathLength === a._seq_paths_data.length
    },
    get overview() {
      return overview
    },
  }
}
