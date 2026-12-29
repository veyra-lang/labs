// The terrain is the actual triangle mesh returned by Reef.mesh. The water,
// projected shadow and seabirds are scenery and never enter a model export.
import * as R from '../../packages/engine/render/index.mjs'
import { TerrainView } from '../../packages/engine/terrain.mjs'

const chalk = new R.RGB(0xf7deaa)
const ochre = new R.RGB(0xb77343)
const sheared = new R.RGB(0x935037)
const leaf = new R.RGB(0x839641)
const olive = new R.RGB(0x395c37)
function limestone(x, y, z, normal, id, out) {
  const wave = y + 0.9 * Math.sin(x / 4) + 1.2 * Math.sin(z / 3)
  const stripe = 0.5 + 0.5 * Math.sin(wave * 2.8)
  const seam = Math.pow(stripe, 4)
  const ambient = 0.63 + 0.37 * Math.min(1, Math.hypot(x - 23, z - 16) / 11)
  const moss = id === 2
  if (moss) out.copy(leaf).lerp(olive, stripe * 0.34 + 0.4 * (1 - normal.y))
  else
    out
      .copy(chalk)
      .lerp(ochre, 0.15 + 0.42 * stripe)
      .lerp(sheared, seam * 0.35)
  out.multiplyScalar(ambient * (y < 6 ? 0.68 : 1))
}

// Reuse the renderer’s depth pass. Only the occluded fraction contributes
// to this overlay, so the water below retains its procedural colour.
function shadowReceiver() {
  const film = new R.Diffuse({
    color: 0x082b36,
    opacity: 0.31,
    transparent: true,
    depthWrite: false,
  })
  film.patch = shader => {
    shader.fragment = shader.fragment.replace(
      '// lighting',
      `
      #ifdef LIGHT_DEPTH
        rgba.a *= 1. - litAt(baseNormal);
        radiance = albedo;
      #else
        discard;
      #endif
    `,
    )
    return shader
  }
  return film
}

function makeSea() {
  const mesh = new R.Mesh(
    R.plane(340, 340),
    new R.Program({
      vertexShader: `varying vec3 world;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.);
          world = p.xyz;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: `varying vec3 world;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(23.1, 34.21))) * 9813.53);
        }
        void main() {
          vec2 uv = world.xz - vec2(23., 16.);
          float d = length(uv);
          float sea = .50 + .50 * sin(.14*uv.x + .21*uv.y + .5*sin(uv.y*.99));
          float soft = smoothstep(13., 65., d);
          vec3 tone = mix(vec3(.047,.368,.397), vec3(.188,.594,.584), soft + .06*sea);
          float coast = 1. - smoothstep(4., 15., d);
          tone = mix(tone, vec3(.098,.695,.54), coast * .8);
          float shadow = length((uv-vec2(8.,-3.))*vec2(.73,1.08));
          tone *= 1. - .47*(1.-smoothstep(10.,15.,shadow));
          vec2 grid = vec2(uv.x*0.115, uv.y*.76 + .22*sin(.9*uv.x) + .13*cos(.6*uv.y));
          vec2 cell = fract(grid);
          float shine = smoothstep(.835, .94, hash(floor(grid))) *
            (1.-smoothstep(.0,.044,abs(cell.y-.48))) *
            (1.-smoothstep(.12,.43,abs(cell.x-.45)));
          tone += vec3(.56,.51,.37)*shine;
          gl_FragColor = vec4(tone,1.);
          #include <colorspace_fragment>
        }`,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(23, 3.2, 16)
  return mesh
}

// A lightweight painter keeps the lesson and its tools usable on machines
// without WebGL2. Mesh coordinates and ray picking are identical in both paths.
function flatView(canvas, terrain, camera) {
  const ctx = canvas.getContext('2d')
  const normal = new R.Vec3(),
    point = new R.Vec3(),
    tint = new R.RGB()
  const key = new R.Vec3(-0.7, 0.73, 0.35).normalize()
  return () => {
    const w = canvas.width,
      h = canvas.height,
      triangles = []
    const water = ctx.createLinearGradient(0, 0, 0, h)
    water.addColorStop(0, '#83c8c0')
    water.addColorStop(1, '#237e84')
    ctx.fillStyle = water
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e7f7d8aa'
    for (let i = 0; i < 190; i++)
      ctx.fillRect(
        ((i * 19.113) % 1) * w,
        ((i * 33.579) % 1) * h,
        w * 0.014 * ((i % 4) + 1),
        Math.max(1, w * 0.001),
      )
    ctx.fillStyle = '#12576180'
    ctx.beginPath()
    ctx.ellipse(w * 0.55, h * 0.72, w * 0.205, h * 0.093, 0, 0, 2 * Math.PI)
    ctx.fill()
    for (const { mesh } of terrain.chunks.values()) {
      const { attributes: a, index } = mesh.geometry
      const count = index?.count ?? a.position.count
      for (let j = 0; j < count; j += 3) {
        const coords = []
        let depth = 0,
          visible = false
        for (let s = 0; s < 3; s++) {
          const i = index ? index.getX(j + s) : j + s
          point.fromBufferAttribute(a.position, i)
          visible ||= point.y > 3.2
          point.project(camera)
          coords.push((point.x + 1) * w * 0.5, (1 - point.y) * h * 0.5)
          depth += point.z
          if (s === 0) {
            normal.fromBufferAttribute(a.normal, i)
            tint.setRGB(a.color.getX(i), a.color.getY(i), a.color.getZ(i))
            tint.multiplyScalar(0.47 + 0.79 * Math.max(0, normal.dot(key)))
          }
        }
        if (visible) triangles.push([depth, coords, '#' + tint.getHexString()])
      }
    }
    triangles.sort((a, b) => b[0] - a[0])
    ctx.lineWidth = 0.85
    for (const [, p, color] of triangles) {
      ctx.beginPath()
      ctx.moveTo(p[0], p[1])
      ctx.lineTo(p[2], p[3])
      ctx.lineTo(p[4], p[5])
      ctx.closePath()
      ctx.fillStyle = ctx.strokeStyle = color
      ctx.fill()
      ctx.stroke()
    }
  }
}

export function archView(canvas, reef) {
  const terrain = new TerrainView(reef, { color: limestone })
  const scene = new R.Scene()
  const camera = new R.Orthographic(-28, 28, 16, -16, 0.1, 250)
  const ray = new R.Raycaster()
  const aim = new R.Vec3(23, 14.15, 16)
  const sea = makeSea()
  const sun = new R.Sun(0xffedc4, 2.65)
  sun.target.position.copy(aim)
  sun.position.set(-11, 46, 42)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.04
  Object.assign(sun.shadow.camera, {
    left: -30,
    right: 30,
    top: 30,
    bottom: -30,
    near: 1,
    far: 115,
  })
  const shadow = new R.Mesh(R.plane(175, 175), shadowReceiver())
  shadow.position.set(23, 3.221, 16)
  shadow.rotation.x = -Math.PI / 2
  shadow.receiveShadow = true
  scene.add(sea, terrain.group, sun, sun.target, shadow, new R.Hemisphere(0xf7ffff, 0xa0e0ec, 1.47))
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true })
  const renderer = gl
    ? new R.Renderer({ canvas, context: gl, alpha: false, antialias: true })
    : null
  if (renderer) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = 'pcf'
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
  }
  canvas.dataset.surface = gl ? 'webgl' : 'canvas'
  const draw = gl ? () => renderer.render(scene, camera) : flatView(canvas, terrain, camera)
  let yaw = -0.33,
    pitch = 0.27
  function pose() {
    const c = Math.cos(pitch)
    camera.position.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c)
    camera.position.multiplyScalar(86).add(aim)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    draw()
  }
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(
      2.5,
      Math.max(1, devicePixelRatio),
      Math.sqrt(2359296 / (width * height)),
    )
    const w = Math.round(width * ratio),
      h = Math.round(height * ratio)
    if (renderer) renderer.setSize(w, h, false)
    else {
      canvas.width = w
      canvas.height = h
    }
    camera.top = Math.max(16.4, (17.2 * height) / width)
    camera.bottom = -camera.top
    camera.right = (camera.top * width) / height
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    pose()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  if (gl) canvas.addEventListener('webglcontextrestored', resize)
  resize()
  return {
    terrain,
    turn(dx, dy) {
      yaw -= dx * 0.009
      pitch = Math.min(1.36, Math.max(0.075, pitch + dy * 0.009))
      pose()
    },
    home() {
      yaw = -0.33
      pitch = 0.27
      pose()
    },
    pick(u, v) {
      ray.setFromCamera({ x: 2 * u - 1, y: 1 - 2 * v }, camera)
      const hit = ray.intersectObjects(terrain.group.children, false)[0]
      return hit && hit.point.y >= 3.2 ? hit.point : null
    },
    render() {
      if (renderer) renderer.shadowMap.needsUpdate = true
      draw()
    },
    dispose() {
      observer.disconnect()
      if (gl) canvas.removeEventListener('webglcontextrestored', resize)
      terrain.dispose()
      for (const obj of [sea, shadow]) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
      sun.shadow.dispose()
      renderer?.dispose()
    },
  }
}
