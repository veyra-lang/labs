// Draws the rules' state and never changes it. All motion follows
// frame.time, so shot and record repeat every picture.
import {
  Bitmap,
  Flat,
  Fog,
  Geometry,
  FloatAttribute,
  Hemisphere,
  Instances,
  Mat4,
  Mesh,
  Perspective,
  PointLight,
  Quat,
  RGB,
  Renderer,
  Scene,
  Standard,
  Sun,
  Vec3,
  cylinder,
  icosahedron,
  lathe,
  roundedBox,
  sphere,
} from '@veyra-lang/engine/render'

const horizon = 0xefcdb4
// The same scatter on every start, without Math.random.
const scatter = n => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}

export function createView({ canvas, project, capture }) {
  const renderer = new Renderer({ canvas, antialias: true, preserveDrawingBuffer: capture })
  renderer.shadowMap.enabled = true
  const scene = new Scene()
  scene.background = new RGB(horizon)
  scene.fog = new Fog(horizon, 26, 74)
  const camera = new Perspective(42, 1, 0.1, 200)

  scene.add(sky(), new Hemisphere(0xcfe3ff, 0x8a6f86, 1.5))
  const sun = new Sun(0xffd2a0, 3.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 })
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  const stones = project.objects.filter(o => o.tag === 1)
  const lamps = project.objects.filter(o => o.tag === 2)
  scene.add(...stones.flatMap(island), clouds())
  const lights = lamps.map(o => lantern(o))
  scene.add(...lights.flatMap(l => l.nodes))
  // Everything that moves has a body. The picture lies between two poses.
  const movers = [marble(), ...project.objects.filter(o => o.tag === 3).map(crate)]
  for (const m of movers) {
    scene.add(m.mesh)
    m.from = { p: new Vec3(), q: new Quat() }
    m.to = { p: new Vec3(), q: new Quat() }
  }
  const read = (vm, side) => {
    const lane = name => vm.arrays['p3Body.' + name]
    for (const m of movers) {
      const id = m.index === undefined ? vm.exports.ball.value : vm.arrays['thing.body'][m.index]
      m.mesh.visible = id > 0
      m[side].p.set(lane('x')[id], lane('y')[id], lane('z')[id])
      m[side].q.set(lane('qx')[id], lane('qy')[id], lane('qz')[id], lane('qw')[id])
    }
  }
  return {
    resize(width, height, ratio) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      // A tall phone screen needs a wider view to show the next stone.
      camera.fov = width < height ? 58 : 42
      camera.updateProjectionMatrix()
    },
    before: sim => read(sim.vm, 'from'),
    draw({ vm, alpha, time, tick }) {
      read(vm, 'to')
      for (const { mesh, from, to } of movers) {
        // A fall teleports the marble. Do not draw the way back.
        const jump = tick === 0 || from.p.distanceTo(to.p) > 1
        mesh.position.copy(jump ? to.p : from.p).lerp(to.p, alpha)
        mesh.quaternion.copy(jump ? to.q : from.q).slerp(to.q, alpha)
      }
      const { eyeX, eyeY, eyeZ } = vm.exports
      camera.position.set(eyeX.value * 0.92, eyeY.value + 9.2, eyeZ.value + 11.5)
      camera.lookAt(eyeX.value, eyeY.value + 0.2, eyeZ.value - 1.6)
      sun.target.position.set(eyeX.value, 0, eyeZ.value - 3)
      sun.position.set(eyeX.value - 14, 17, eyeZ.value + 5)
      for (const light of lights) {
        const glow = vm.arrays['thing.glow'][light.index]
        light.lamp.intensity = glow * (13 + Math.sin(time * 7 + light.index) * 0.7)
        light.glass.emissiveIntensity = 0.15 + glow * 2.6
      }
      renderer.render(scene, camera)
    },
    dispose: () => renderer.dispose(),
  }

  function sky() {
    const dome = sphere(120, 24, 16)
    const { position } = dome.attributes
    const low = new RGB(horizon),
      high = new RGB(0x5d8fb8),
      colours = []
    for (let i = 0; i < position.count; i++) {
      const t = Math.max(0, Math.min(1, position.array[i * 3 + 1] / 70 + 0.12))
      const c = low.clone().lerp(high, t)
      colours.push(c.r, c.g, c.b)
    }
    dome.setAttribute('color', new FloatAttribute(colours, 3))
    const mesh = new Mesh(
      dome,
      new Flat({ vertexColors: true, side: 'back', fog: false, depthWrite: false }),
    )
    mesh.renderOrder = -1
    return mesh
  }

  // A moss slab on a tapering rock.
  function island(o, n) {
    const shade = scatter(n)
    const slab = new Mesh(
      roundedBox(o.width, 0.8, o.height, 4, 0.16),
      new Standard({ color: new RGB(0x7fa65a).lerp(new RGB(0x9dbb62), shade), roughness: 0.95 }),
    )
    slab.position.set(o.x, o.value - 0.4, o.y)
    const rock = new Mesh(
      cylinder(0.53, 0.14, 1, 9, 3),
      new Standard({ color: 0x8b7a86, roughness: 1, flatShading: true }),
    )
    chip(rock.geometry, n)
    const depth = 1.7 + shade * 1.8
    rock.scale.set(o.width * 0.94, depth, o.height * 0.94)
    rock.position.set(o.x, o.value - 0.62 - depth / 2, o.y)
    for (const mesh of [slab, rock]) mesh.castShadow = mesh.receiveShadow = true
    return [slab, rock, ...pebbles(o, n)]
  }
  function chip(geometry, n) {
    const p = geometry.attributes.position.array
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1] > 0.45) continue
      const k = 0.86 + 0.3 * scatter(Math.round(p[i] * 40) + Math.round(p[i + 2] * 40) * 7 + n)
      p[i] *= k
      p[i + 2] *= k
    }
    geometry.computeVertexNormals()
  }
  // Grass tufts and pebbles stay near the edges, off the rolling line.
  function pebbles(o, n) {
    const count = Math.round(o.width * o.height * 0.5)
    const grass = new Instances(
      cylinder(0, 0.055, 0.34, 4),
      new Standard({ color: 0x55803f, roughness: 1 }),
      count,
    )
    const m = new Mat4()
    for (let i = 0; i < count; i++) {
      const a = scatter(n * 31 + i),
        b = scatter(n * 17 + i * 3 + 5),
        side = i % 4
      const u = side < 2 ? a - 0.5 : (side === 2 ? 1 : -1) * (0.47 - b * 0.08),
        v = side < 2 ? (side ? 1 : -1) * (0.47 - b * 0.08) : a - 0.5
      m.makeTranslation(o.x + u * (o.width - 0.3), o.value + 0.1, o.y + v * (o.height - 0.3))
      grass.setMatrixAt(i, m)
    }
    grass.castShadow = true
    return [grass]
  }
  function clouds() {
    const count = 70
    const mesh = new Instances(
      icosahedron(1, 2),
      new Standard({ color: 0xffeedd, roughness: 1, emissive: 0xc9b8dc, emissiveIntensity: 0.3 }),
      count,
    )
    const m = new Mat4()
    for (let i = 0; i < count; i++) {
      const s = 3 + 5 * scatter(i + 90)
      m.compose(
        new Vec3((scatter(i) - 0.5) * 90, -10 - scatter(i + 40) * 3, (scatter(i + 7) - 0.65) * 90),
        new Quat(),
        new Vec3(s * 1.7, s * 0.55, s),
      )
      mesh.setMatrixAt(i, m)
    }
    return mesh
  }
  function lantern(o) {
    const iron = new Standard({ color: 0x3b4650, roughness: 0.5, metalness: 0.5 })
    const glass = new Standard({ color: 0xffe2b0, roughness: 0.3, emissive: 0xffa63d })
    const post = new Mesh(
      lathe(
        [
          [0, 0],
          [0.34, 0],
          [0.34, 0.1],
          [0.1, 0.24],
          [0.075, 1.3],
          [0.2, 1.42],
          [0, 1.42],
        ],
        12,
      ),
      iron,
    )
    const bulb = new Mesh(roundedBox(0.36, 0.44, 0.36, 3, 0.07), glass)
    const roof = new Mesh(
      lathe(
        [
          [0, 0.3],
          [0.08, 0.26],
          [0.36, 0.02],
          [0.34, 0],
          [0, 0],
        ].reverse(),
        4,
      ),
      iron,
    )
    const lamp = new PointLight(0xffb55e, 0, 9, 2)
    post.position.set(o.x, o.value, o.y)
    bulb.position.set(o.x, o.value + 1.64, o.y)
    roof.position.set(o.x, o.value + 1.86, o.y)
    roof.rotation.y = Math.PI / 4
    lamp.position.set(o.x, o.value + 1.7, o.y + 0.5)
    for (const mesh of [post, roof]) mesh.castShadow = true
    return { nodes: [post, bulb, roof, lamp], lamp, glass, index: project.objects.indexOf(o) }
  }
  // Painted bands make the rolling visible.
  function marble() {
    const paint = document.createElement('canvas')
    paint.width = 512
    paint.height = 256
    const g = paint.getContext('2d')
    g.fillStyle = '#f7efe0'
    g.fillRect(0, 0, 512, 256)
    for (const [y, h, colour] of [
      [70, 26, '#d9573f'],
      [104, 48, '#24616f'],
      [160, 26, '#d9573f'],
    ]) {
      g.fillStyle = colour
      g.fillRect(0, y, 512, h)
    }
    g.fillStyle = '#ffd27a'
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.arc(43 + i * 85.3, 128, 13, 0, 7)
      g.fill()
    }
    const map = new Bitmap(paint)
    map.colorSpace = 'srgb'
    const mesh = new Mesh(
      sphere(0.5, 40, 24),
      new Standard({ map, roughness: 0.22, metalness: 0.05 }),
    )
    mesh.castShadow = true
    return { mesh }
  }
  // A box of planks with a darker frame along its twelve edges.
  function crate(o) {
    const s = o.width
    const wood = new Standard({ color: 0xc08a55, roughness: 0.85 })
    const frame = new Standard({ color: 0x8f5f3a, roughness: 0.8 })
    const mesh = new Mesh(roundedBox(s * 0.94, s * 0.94, s * 0.94, 2, 0.02), wood)
    for (const [x, y, z] of [0, 1, 2, 3].flatMap(k => {
      const u = k & 1 ? 1 : -1,
        v = k & 2 ? 1 : -1
      return [
        [0, u, v],
        [u, 0, v],
        [u, v, 0],
      ]
    })) {
      const t = s * 0.14,
        at = (s - t) / 2
      const bar = new Mesh(roundedBox(x ? t : s, y ? t : s, z ? t : s, 1, 0.015), frame)
      bar.position.set(x * at, y * at, z * at)
      bar.castShadow = bar.receiveShadow = true
      mesh.add(bar)
    }
    mesh.castShadow = mesh.receiveShadow = true
    return { mesh, index: project.objects.indexOf(o) }
  }
}
