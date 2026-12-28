import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise as mountainNoise } from './sea.mjs'
import { rng, tau } from '../paint.mjs'

const up = new T.Vector3(0, 1, 0)
const white = 0xefe6ce,
  scarlet = 0xaa341e,
  rock = 0x625446,
  iron = 0x202c2e,
  brass = 0xb47c34
// Compose small static landmarks into one indexed, coloured batch.
class Builder {
  parts = []
  piece(g, color, x, y, z, rot) {
    const c = new T.Color(color)
    const rgb = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    if (rot?.isQuaternion) g.applyQuaternion(rot)
    else if (rot) g.rotateY(rot)
    g.translate(x, y, z)
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
    this.parts.push(g)
  }
  box(x, y, z, w, h, d, color, angle = 0) {
    this.piece(new T.BoxGeometry(w, h, d), color, x, y, z, angle)
  }
  post(x, y, z, bottom, top, h, color, n = 24) {
    this.piece(new T.CylinderGeometry(top, bottom, h, n), color, x, y, z)
  }
  beam(a, b, r, color) {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b),
      dir = to.clone().sub(from)
    const mid = from.clone().lerp(to, 0.5)
    this.piece(
      new T.CylinderGeometry(r, r, dir.length(), 6),
      color,
      mid.x,
      mid.y,
      mid.z,
      new T.Quaternion().setFromUnitVectors(up, dir.normalize()),
    )
  }
  finish() {
    const geometry = mergeGeometries(this.parts)
    this.parts.forEach(g => g.dispose())
    this.parts.length = 0
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    )
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
function beacon() {
  const s = new Builder()
  s.post(0, 0, 0, 3.8, 3.8, 0.7, rock, 16)
  s.post(0, 0.5, 0, 2.4, 2.28, 0.6, iron, 32)
  for (let i = 0; i < 4; i++)
    s.post(0, 2.03 + 2.5 * i, 0, 2.22 - i * 0.2, 2.02 - i * 0.2, 2.5, i === 2 ? scarlet : white, 44)
  for (let i = 0; i < 10; i++) {
    const a = 1.0 + i * 1.1,
      r = 2.24 - 0.08 * i
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r
    s.box(x, 1.62 + 0.87 * i, z, 0.46, 0.88, 0.17, iron, a)
    s.box(x * 1.036, 1.65 + 0.87 * i, z * 1.036, 0.32, 0.61, 0.09, 0x457a87, a)
  }
  s.box(0.03, 1.52, 2.215, 1.07, 2.52, 0.23, scarlet)
  s.box(0.03, 1.54, 2.32, 0.81, 2.32, 0.18, 0x662a1b)
  s.post(0, 10.96, 0, 1.51, 2.19, 0.4, white, 36)
  s.post(0, 11.31, 0, 2.3, 2.3, 0.24, iron, 32)
  s.post(0, 11.61, 0, 1.23, 1.23, 0.44, scarlet)
  s.post(0, 12.77, 0, 0.91, 0.91, 1.84, 0x48677a, 12)
  s.post(0, 13.71, 0, 1.48, 1.48, 0.21, iron)
  s.post(0, 14.24, 0, 1.55, 0.16, 0.91, scarlet)
  s.post(0, 14.97, 0, 0.082, 0.048, 0.8, iron)
  s.post(0, 15.46, 0, 0.18, 0.01, 0.33, brass)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * tau,
      b = ((i + 1) / 18) * tau
    const x = 2.07 * Math.sin(a),
      z = 2.07 * Math.cos(a)
    s.post(x, 11.88, z, 0.04, 0.04, 0.98, iron, 5)
    for (const y of [11.77, 12.36])
      s.beam([x, y, z], [2.07 * Math.sin(b), y, 2.07 * Math.cos(b)], 0.033, iron)
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * tau
    s.post(1.11 * Math.sin(a), 12.71, 1.11 * Math.cos(a), 0.067, 0.067, 1.91, iron, 6)
  }
  s.box(3.55, 1.42, 0.09, 3.11, 2.46, 3.25, white)
  for (const sign of [-1, 1]) {
    const tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), sign * 0.51)
    s.piece(new T.BoxGeometry(3.74, 0.22, 2.23), scarlet, 3.55, 3.05, 0.09 + sign * 0.94, tilt)
  }
  s.box(3.35, 1.42, 1.74, 1.25, 1.27, 0.13, iron)
  s.box(3.35, 1.44, 1.83, 0.96, 1.06, 0.08, 0xffd37d)
  s.box(3.35, 1.44, 1.89, 0.068, 1.11, 0.07, iron)
  s.box(4.44, 3.79, -0.56, 0.54, 1.42, 0.66, rock)
  const lamp = s.finish()
  lamp.position.set(30, 27.35, 44)
  return lamp
}
function boat() {
  const s = new Builder()
  s.box(0, 0, 0, 4, 0.65, 1.54, scarlet)
  s.box(0, 0.38, 0, 4.2, 0.23, 1.62, white)
  s.box(-1.04, 0.81, 0, 1.36, 0.74, 1.29, white)
  s.box(-1.1, 1.02, 0, 1.32, 0.32, 1.3, iron)
  s.box(-1.1, 1.31, 0, 1.57, 0.14, 1.46, iron)
  s.post(0.38, 2.67, 0, 0.063, 0.042, 4.54, iron, 8)
  for (let i = 0; i < 13; i++) {
    const w = 2.61 * (1 - i / 13)
    s.box(
      0.31 - w / 2,
      1.27 + i * 0.278,
      0.18,
      w,
      0.282,
      0.047,
      i === 6 || i === 7 ? 0xf37837 : white,
    )
  }
  s.beam([0.42, 4.95, 0], [1.94, 0.37, 0], 0.022, rock)
  const ship = s.finish()
  ship.scale.setScalar(0.78)
  return ship
}

export function port(scene, grid, small) {
  const light = beacon(),
    ship = boat()
  scene.add(light, ship)
  const flare = new T.Mesh(
    new T.SphereGeometry(1.057, 18, 14),
    new T.MeshBasicMaterial({ color: new T.Color(4, 2.3, 0.44), toneMapped: false }),
  )
  flare.position.set(30, 40.04, 44)
  scene.add(flare)
  const ribbon = new T.Mesh(
    new T.ConeGeometry(4.3, 44, 32, 1, true).translate(0, -22, 0).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0xffe6a3,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  ribbon.position.copy(flare.position)
  scene.add(ribbon)
  const plants = new T.Group()
  scene.add(plants)
  const matrices = new T.Object3D()
  const needles = new T.ConeGeometry(1, 1, 7),
    branches = boughs()
  const pine = new T.InstancedMesh(
    needles,
    new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true, side: T.DoubleSide }),
    960,
  )
  const tuft = new T.InstancedMesh(
    new T.ConeGeometry(1, 1, 3),
    new T.MeshLambertMaterial(),
    small ? 3400 : 7500,
  )
  pine.castShadow = true
  pine.receiveShadow = tuft.receiveShadow = true
  plants.add(pine, tuft)
  function grow(style) {
    pine.geometry = style === 2 ? branches : needles
    pine.material.vertexColors = style === 2
    pine.material.needsUpdate = true
    const random = rng(64309)
    const { cells, density } = grid
    let tree = 0,
      grass = 0
    const color = new T.Color()
    const { width: w, depth: d, height: h } = grid.spec
    const stride = w * d
    function height(x, z) {
      const i = Math.round(x) + w * Math.round(z)
      for (let y = h - 1; y > 12; y--)
        if (cells[i + y * stride]) {
          if (cells[i + y * stride] !== 3) return 0
          if (style === 0) return y + 0.49
          const base = density[i + y * stride],
            top = density[i + (y + 1) * stride]
          return y + (base - 0.5) / (base - top)
        }
      return 0
    }
    function add(mesh, i, x, y, z, w, h, c, tilt) {
      matrices.position.set(x, y, z)
      matrices.rotation.set(tilt, random() * 6, tilt * 0.3)
      matrices.scale.set(w, h, w)
      matrices.updateMatrix()
      mesh.setMatrixAt(i, matrices.matrix)
      mesh.setColorAt(i, c)
    }
    for (let i = 0; i < 1300; i++) {
      const x = 7 + random() * 79,
        z = 21 + random() * 43
      if (
        (x - 30) ** 2 + (z - 44) ** 2 < 72 ||
        (z > 47 && x < 56) ||
        Math.sin(x * 0.32 - z * 0.19) < -0.12
      )
        continue
      const y = height(x, z)
      if (!y || Math.abs(height(x - 1, z) - y) > 1.65 || Math.abs(height(x, z + 1) - y) > 1.65)
        continue
      const ht = 1.2 + random() * 3.21
      const tint = random()
      for (let a = 0; a < 3 && tree < 960; a++) {
        color.setHSL(0.34 + tint * 0.07, 0.3 + tint * 0.16, 0.131 + tint * 0.073 + a * 0.024)
        add(
          pine,
          tree++,
          x,
          y + ht * (0.11 + 0.171 * a),
          z,
          ht * (0.3 - 0.048 * a),
          ht * 0.76,
          color,
          -0.076,
        )
      }
    }
    if (style === 2) {
      for (let j = 0; j < tuft.instanceMatrix.count * 4 && grass < tuft.instanceMatrix.count; j++) {
        const x = 6 + random() * 86,
          z = 14 + random() * 68
        const y = height(x, z)
        if (
          !y ||
          Math.abs(height(x + 0.72, z) - y) > 0.6 ||
          Math.abs(height(x, z - 0.72) - y) > 0.6
        )
          continue
        color.setHSL(0.16 + random() * 0.1, 0.37 + random() * 0.2, 0.21 + random() * 0.35)
        add(
          tuft,
          grass++,
          x,
          y + 0.07,
          z,
          0.032 + random() * 0.15,
          0.18 + random() * 0.56,
          color,
          -0.34,
        )
      }
    }
    for (const [mesh, count] of [
      [pine, tree],
      [tuft, grass],
    ]) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  const birds = new T.Group()
  scene.add(birds)
  for (let i = 0; i < 9; i++) {
    const flyer = new T.Group()
    for (const side of [-1, 1]) {
      const arm = new T.Group()
      const wing = new T.Mesh(
        new T.ConeGeometry(0.15, 0.83, 3),
        new T.MeshBasicMaterial({ color: i % 3 === 0 ? 0x202f37 : 0xfff9df }),
      )
      wing.position.x = side * 0.38
      wing.rotation.z = -side * Math.PI * 0.5
      wing.scale.z = 0.27
      arm.add(wing)
      flyer.add(arm)
    }
    birds.add(flyer)
  }
  function tick(t, angle, evening) {
    ship.position.set(
      50 + 11 * Math.sin(0.049 * t),
      9.46 + 0.085 * Math.cos(2 * t),
      72 + Math.cos(0.049 * t) * 4.7,
    )
    ship.rotation.set(
      Math.sin(t * 0.92) * 0.07,
      -0.24 + 0.19 * Math.sin(t * 0.132),
      0.057 * Math.cos(t * 1.53),
    )
    flare.material.color.setRGB(1 + 0.85 * evening, 0.86 + 0.18 * evening, 0.39)
    ribbon.visible = evening > 0.03
    ribbon.rotation.y = angle
    ribbon.material.opacity = 0.02 + 0.055 * evening
    birds.children.forEach((f, i) => {
      const a = i * 0.091 + 2.21 + t * 0.089
      f.position.set(
        44 + 24 * Math.cos(a) + Math.sin(i * 9.58) * 7,
        34 + (i % 3) * 1.1 + 3.1 * Math.sin(i * 2.7 + t * 0.24),
        47 + Math.sin(a) * 24 + Math.cos(i * 3.2) * 9,
      )
      f.rotation.y = Math.PI / 2 - a
      f.children.forEach(
        (arm, j) => (arm.rotation.z = (j ? -1 : 1) * (0.35 + Math.sin(t * 5 - i * 2.11) * 0.53)),
      )
    })
  }
  return { grow, tick }
}

// Two irregular headlands fade towards the horizon. Distinct near and
// distant coastlines keep mountain parallax when the player orbits.
export function ranges(scene) {
  for (let i = 0; i < 2; i++) {
    const far = 302 - 95 * i,
      cols = 790
    const positions = [],
      faces = [],
      colors = []
    const random = rng(7744 + i * 4925)
    for (let n = 0; n <= cols; n++) {
      const a = (tau * n) / cols
      const x = Math.sin(a),
        z = Math.cos(a)
      const ridge =
        0.82 +
        Math.sin(7 * a + 0.53 * i) * 0.29 +
        Math.sin(21 * a - 0.95 * i) * 0.17 +
        Math.sin(a * 43 + 1.3) * 0.1 +
        random() * 0.085
      const gap = 0.34 + 0.72 * Math.min(1, Math.abs(Math.sin(a * 2.7 + 0.05 - i * 0.28)))
      const h = (i === 0 ? 64 : 41) * ridge * gap - 6 - i * 5
      const d = (0.83 + 0.18 * Math.cos(a * 11)) * far
      const tint = new T.Color(i ? 0x486878 : 0x7d9ba4)
      for (let j = 0; j < 4; j++) {
        const k = d + 0.73 ** j * 31 + random() * 11
        const height = j === 0 ? h : j === 1 ? h * 0.78 - 2 : j === 2 ? h * 0.47 - 3 : -6
        positions.push(45 + x * k, height, 45 + z * k)
        const light = 0.54 + (0.74 - j * 0.09) * Math.max(0.06, Math.sin(a * 87 + random() * 0.96))
        colors.push(tint.r * light, tint.g * light, tint.b * light)
      }
      if (n) {
        for (let j = 0; j < 3; j++) {
          const v = n * 4 + j
          faces.push(v - 4, v - 3, v, v - 3, v + 1, v)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(faces)
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const m = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
    m.onBeforeCompile = shader => {
      shader.vertexShader =
        'varying vec3 ridgePos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n ridgePos=position;',
        )
      shader.fragmentShader =
        'varying vec3 ridgePos;\n' +
        mountainNoise +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 uv=vec2(ridgePos.x+ridgePos.z*.54 + ridgePos.y*.33,ridgePos.y);
          float strands=valueNoise(uv*vec2(.17,.067))*.53+valueNoise(uv*vec2(.42,.123))*.31+valueNoise(uv*vec2(1.7,.58))*.16;
          float snow=smoothstep(52.,60.,ridgePos.y+19.*strands+4.*valueNoise(uv*1.63)-8.);
          diffuseColor.rgb*=.57+.39*strands+.3*smoothstep(.35,.76,strands);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.78,.825),snow*.64);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.48,.64,.69),.59*exp(-abs(ridgePos.y-8.)*.20));
        `,
        )
    }
    scene.add(new T.Mesh(geo, m))
  }
}

function boughs() {
  const g = new T.BufferGeometry(),
    v = [],
    colors = []
  const random = rng(970)
  function triangle(a, b, c, light) {
    v.push(...a, ...b, ...c)
    for (const k of [0.43, 0.86, 0.92]) colors.push(light * k, light * k, light * k)
  }
  for (let i = 0; i < 5; i++) {
    const h = -0.46 + i * 0.141
    const r = 1 - 0.154 * i
    const n = 9 - i
    for (let k = 0; k < n; k++) {
      const angle = ((k + random() * 0.56) * tau) / n + i * 2.11
      const arc = 2.93 / n
      const root = [0, h + 0.25, 0],
        tip = [Math.cos(angle) * r, h + random() * 0.09, Math.sin(angle) * r]
      const b = [Math.cos(angle - arc) * r * 0.54, h + 0.175, Math.sin(angle - arc) * r * 0.54]
      const c = [Math.cos(angle + arc) * r * 0.54, h + 0.15, Math.sin(angle + arc) * r * 0.54]
      const peak = [Math.cos(angle) * r * 0.54, h + 0.222, Math.sin(angle) * r * 0.54]
      const light = 0.85 + random() * 0.53
      triangle(root, peak, b, light)
      triangle(tip, b, peak, light * 1.1)
      triangle(root, c, peak, light * 1.14)
      triangle(tip, peak, c, light * 0.87)
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}
