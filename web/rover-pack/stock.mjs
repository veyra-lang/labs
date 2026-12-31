// Draws everything that stands, falls and lies about: one mesh for all things.
//
// Every board and every parcel has its own points in one buffer and a place in
// a small picture of numbers (where it is, how it is turned, how it bends).
// Breaking a crate changes numbers, not meshes. The list of triangles holds
// only what is close to the camera, the nearest first, so the shadow pass can
// stop early.
import { ASLEEP, AWAKE, BROKEN, BURST, GONE, LOOSE, STANDING, spin, times } from './yard.mjs'
import { model, setOf, sheet, tintOf } from './wares.mjs'

const ROW = 64 // slots in a row of the picture
const TEXELS = 3 // for one slot
const STRIDE = TEXELS * 4
//                phone  laptop  best
const REACH = [38, 60, 85] // metres
const FACES = [11000, 32000, 60000] // triangles in the picture
const SHADE = [3000, 12000, 20000] // triangles in the shadow
const SHADE_REACH = [7, 11, 16]

const GLSL = /* glsl */ `
  attribute float slot;
  uniform highp sampler2D poses;
  uniform float wind;
  vec4 poseAt, poseTurn, poseBend;
  void readPose() {
    int i = int(slot + 0.5);
    ivec2 at = ivec2((i % ${ROW}) * ${TEXELS}, i / ${ROW});
    poseAt = texelFetch(poses, at, 0);
    poseTurn = texelFetch(poses, at + ivec2(1, 0), 0);
    poseBend = texelFetch(poses, at + ivec2(2, 0), 0);
  }
  vec3 turned(vec3 v) {
    vec3 t = 2.0 * cross(poseTurn.xyz, v);
    return v + poseTurn.w * t + cross(poseTurn.xyz, t);
  }
  // The wind moves cloth in waves and leaves a little.
  vec3 blown(vec3 p, float soft) {
    float up = max(0.0, p.y + poseBend.z);
    p.xz += poseBend.xy * up * up;
    float shake = 0.012 + poseBend.w;
    float t = wind * (1.0 + poseBend.w * 9.0);
    if (soft > 0.0) {
      float cloth = step(0.004, abs(soft - 0.349));
      float wave = sin(p.x * 17.0 - t * 7.0 + slot) * soft;
      p.z += cloth * wave * 0.055;
      p += (1.0 - cloth) * shake * vec3(sin(t * 3.1 + p.y * 23.0), 0.4 * sin(t * 2.3 + p.x * 31.0), cos(t * 2.7 + p.x * 19.0)) * 0.6;
    }
    return p;
  }
`

/** Paint, metal and cloth in one material. */
function materials(kit, poses, size) {
  const map = new kit.Canvas(sheet(size))
  map.colorSpace = kit.space
  map.anisotropy = 4
  const shared = { poses: { value: poses }, wind: { value: 0 }, snowy: { value: 0 } }
  const paint = new kit.Standard({ map, side: kit.Double, roughness: 1, metalness: 1 })
  paint.name = 'Loose things'
  paint.customProgramCacheKey = () => 'rover-loose-things'
  paint.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 tint;\nattribute vec4 gloss;\nvarying vec3 vTint;\nvarying vec3 vGloss;\n' +
          GLSL,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'readPose();\nvTint = tint * tint;\nvGloss = vec3(gloss.xy, gloss.z * 4.0);\nvec3 objectNormal = turned(normal);',
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = poseAt.xyz + turned(blown(position, gloss.w) * poseAt.w);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vTint;\nvarying vec3 vGloss;\nuniform float snowy;',
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vGloss.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vGloss.y;')
      // Leaves are sheets. Both sides are lit like the bush they belong to.
      .replace(
        '#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;\nfloat faceDirection = 1.0;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb * vGloss.z;',
      )
  }
  const depth = new kit.Depth({ side: kit.Double })
  depth.customProgramCacheKey = () => 'rover-loose-things-depth'
  depth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 gloss;\n' + GLSL)
      .replace(
        '#include <begin_vertex>',
        'readPose();\nvec3 transformed = poseAt.xyz + turned(blown(position, gloss.w) * poseAt.w);',
      )
  }
  return { paint, depth, map, shared }
}

export function stock(host, scene, start, quality) {
  let field = start
  const { T, yard3d: kit } = host
  const level = Math.max(0, Math.min(2, quality))
  const fine = level > 0
  const props = field.props
  const bent = new Uint8Array(props.length)
  const flat = new Uint8Array(props.length)
  // ---- points ----
  const slots = [] // { k, model, at, turn, when, piece }
  const first = props.map((p, k) => {
    const from = slots.length
    for (const [name, at, turn, when, piece] of setOf(p.kind.name)) {
      // Things far down the list are small: the phone draws the simple model.
      const m = model(name, fine)
      if (m) slots.push({ k, m, name, at, turn, when, piece })
    }
    return from
  })
  first.push(slots.length)
  let points = 0
  let faces = 0
  for (const s of slots) {
    s.point = points
    s.face = faces
    s.faces = s.m.index.length
    points += s.m.count
    faces += s.faces
  }
  const at = new Float32Array(points * 3)
  const nor = new Int8Array(points * 3)
  const uv = new Uint16Array(points * 2)
  const tint = new Uint8Array(points * 3)
  const gloss = new Uint8Array(points * 4)
  const slot = new Uint16Array(points)
  const master = new Uint32Array(faces)
  slots.forEach((s, i) => {
    const { m, point, face } = s
    at.set(m.at, point * 3)
    nor.set(m.nor, point * 3)
    uv.set(m.uv, point * 2)
    gloss.set(m.gloss, point * 4)
    slot.fill(i, point, point + m.count)
    const c = tintOf(s.name, s.k, s.piece)
    for (let v = 0; v < m.count * 3; v++)
      tint[point * 3 + v] = Math.round(Math.sqrt(Math.min(1, m.tone[v] * c[v % 3])) * 255)
    for (let v = 0; v < m.index.length; v++) master[face + v] = m.index[v] + point
  })
  const geometry = new T.Geometry()
  const put = (name, list, size, unit) =>
    geometry.setAttribute(name, new T.Attribute(list, size, unit))
  put('position', at, 3)
  put('normal', nor, 3, true)
  put('uv', uv, 2, true)
  put('tint', tint, 3, true)
  put('gloss', gloss, 4, true)
  put('slot', slot, 1)
  const most = Math.min(faces, FACES[level] * 3)
  const index = new T.Attribute(new Uint32Array(Math.max(3, most)), 1)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  // ---- numbers ----
  const rows = Math.max(1, Math.ceil(slots.length / ROW))
  const poses = new Float32Array(ROW * STRIDE * rows)
  const picture = new kit.Data(poses, ROW * TEXELS, rows, kit.rgba, kit.float)
  const dirty = new Uint8Array(rows)
  const stuff = materials(kit, picture, level ? 1024 : 512)
  const mesh = new T.Mesh(geometry, stuff.paint)
  mesh.name = 'Loose things'
  mesh.userData.loose = true
  mesh.customDepthMaterial = stuff.depth
  mesh.frustumCulled = false // the list of triangles is the culling
  mesh.matrixAutoUpdate = false
  mesh.castShadow = mesh.receiveShadow = true
  let shade = 0
  let shown = 0
  mesh.onBeforeShadow = () => geometry.setDrawRange(0, shade)
  mesh.onAfterShadow = () => geometry.setDrawRange(0, shown)
  scene.add(mesh)

  function place(i, x, y, z, q, scale, bx = 0, bz = 0, foot = 0, shake = 0) {
    const o = i * STRIDE
    poses[o] = x
    poses[o + 1] = y
    poses[o + 2] = z
    poses[o + 3] = scale
    poses[o + 4] = q[0]
    poses[o + 5] = q[1]
    poses[o + 6] = q[2]
    poses[o + 7] = q[3]
    poses[o + 8] = bx
    poses[o + 9] = bz
    poses[o + 10] = foot
    poses[o + 11] = shake
    dirty[(i / ROW) | 0] = 1
  }
  const hide = i => {
    const o = i * STRIDE
    if (poses[o + 3]) {
      poses[o + 3] = 0
      dirty[(i / ROW) | 0] = 1
    }
  }
  const PS = field.PSIZE
  const BS = field.SIZE
  const mode = new Int8Array(props.length).fill(-1)
  const asleep = new Uint8Array(1024)
  const Q = [0, 0, 0, 1]

  /** Things that stand, bend or have burst. */
  function stand(k) {
    const p = props[k]
    const o = k * PS
    const t = field.things
    const kind = p.kind
    let lx = t[o + 2]
    let lz = t[o + 3]
    let q = p.q
    let shake = 0
    if (kind.sway) {
      const reach = Math.hypot(lx, lz)
      shake = Math.min(0.12, Math.hypot(t[o + 4], t[o + 5]) * 0.012)
      if (reach > 1e-4) {
        // Lean about the foot, in the frame of the thing.
        const a = Math.min(1.2, reach) * (kind.whole || !kind.pieces.length ? 0.45 : 1)
        const s = Math.sin(a / 2) / reach
        q = times(q, [lz * s, 0, -lx * s, Math.cos(a / 2)])
      }
    }
    for (let i = first[k]; i < first[k + 1]; i++) {
      const s = slots[i]
      if (s.when === 'flat' || s.when === 'piece') {
        hide(i)
        continue
      }
      const r = spin(q, s.at[0] * p.scale, s.at[1] * p.scale, s.at[2] * p.scale)
      let turn = times(q, s.turn)
      if (s.name === 'lamp' && (lx || lz)) {
        // The lamp hangs on its hook and swings on.
        const hook = 0.13
        const a = Math.max(-1.1, Math.min(1.1, -1.7 * lx))
        const b = Math.max(-1.1, Math.min(1.1, 1.7 * lz))
        turn = times(times(turn, [Math.sin(b / 2), 0, 0, Math.cos(b / 2)]), [
          0,
          0,
          Math.sin(-a / 2),
          Math.cos(a / 2),
        ])
        const h = spin(turn, 0, -hook * p.scale, 0)
        const top = spin(q, 0, hook * p.scale, 0)
        r[0] += top[0] + h[0]
        r[1] += top[1] + h[1]
        r[2] += top[2] + h[2]
      }
      const soft = kind.sway && s.when === 'whole' ? 0.55 : 0
      const y = s.at[1]
      place(i, p.x + r[0], p.y + r[1], p.z + r[2], turn, p.scale, lx * soft, lz * soft, y, shake)
    }
  }
  function burst(k, now) {
    const p = props[k]
    const age = Math.max(0, (now - field.things[k * PS + 1]) / 120)
    for (let i = first[k]; i < first[k + 1]; i++) {
      const flat = slots[i].when === 'flat'
      const g = Math.min(1, age / 0.22)
      const size = flat ? 0.35 + 0.65 * (1 - (1 - g) ** 3) : 1 - g * 1.02
      if (size <= 0) hide(i)
      else place(i, p.x, p.y - (flat ? 0 : g * 0.05), p.z, p.q, size * p.scale)
    }
    return age < 0.3
  }
  /** Things that fly, roll and lie. `ahead` is the time to the drawn moment. */
  function loose(k, ahead, all) {
    const o = k * PS
    const t = field.things
    const from = t[o + 6]
    const many = t[o + 7]
    const whole = t[o] === LOOSE
    const b = field.bodies
    for (let i = first[k]; i < first[k + 1]; i++) {
      const s = slots[i]
      if (whole ? s.when === 'piece' : s.when === 'whole') {
        hide(i)
        continue
      }
      const n = whole ? 0 : s.piece
      if (n >= many) {
        hide(i)
        continue
      }
      const id = from + n
      const a = id * BS
      const state = b[a + 17]
      if (state === GONE) {
        hide(i)
        continue
      }
      if (state === ASLEEP && asleep[id] && !all) continue
      const dt = state === AWAKE ? ahead : 0
      // Turn on by the spin of the body.
      const wx = b[a + 10] * dt * 0.5
      const wy = b[a + 11] * dt * 0.5
      const wz = b[a + 12] * dt * 0.5
      const x = b[a + 3]
      const y = b[a + 4]
      const z = b[a + 5]
      const w = b[a + 6]
      let qx = x + wx * w + wy * z - wz * y
      let qy = y + wy * w + wz * x - wx * z
      let qz = z + wz * w + wx * y - wy * x
      let qw = w - wx * x - wy * y - wz * z
      const l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw)
      Q[0] = qx * l
      Q[1] = qy * l
      Q[2] = qz * l
      Q[3] = qw * l
      const px = b[a] + b[a + 7] * dt
      const py = b[a + 1] + b[a + 8] * dt
      const pz = b[a + 2] + b[a + 9] * dt
      const scale = b[a + 18]
      if (whole) {
        const low = field.forms[b[a + 15]].low
        const r = spin(Q, s.at[0] * scale, (s.at[1] - low) * scale, s.at[2] * scale)
        place(i, px + r[0], py + r[1], pz + r[2], times(Q, s.turn), scale)
      } else place(i, px, py, pz, Q, scale)
    }
  }

  // ---- which triangles ----
  const order = []
  const close = new Float32Array(slots.length)
  let wait = 0
  let lastX = 1e9
  let lastZ = 0
  let lastD = 0
  function pick(camera, car) {
    const e = camera.matrixWorld.elements
    const x = camera.position.x
    const y = camera.position.y
    const z = camera.position.z
    const turned = e[8] * lastX + e[10] * lastZ + 1 * lastD
    if (--wait > 0 && turned > 0.985) return
    wait = 5
    const flat = Math.hypot(e[8], e[10]) || 1
    lastX = e[8]
    lastZ = e[10]
    lastD = e[9] * e[9]
    const dx = -e[8] / flat
    const dz = -e[10] / flat
    order.length = 0
    const reach = REACH[level]
    for (let i = 0; i < slots.length; i++) {
      const o = i * STRIDE
      const scale = poses[o + 3]
      if (scale <= 0) continue
      const rx = poses[o] - x
      const ry = poses[o + 1] - y
      const rz = poses[o + 2] - z
      const ahead = rx * dx + rz * dz
      const d = Math.sqrt(rx * rx + ry * ry + rz * rz)
      const size = slots[i].m.size * scale
      const nearCar = Math.hypot(poses[o] - car.x, poses[o + 2] - car.z)
      // Small things vanish first. Things behind the camera only cast shadows.
      if (d > reach * Math.min(1, 0.25 + size * 2.4)) continue
      if (flat > 0.35 && ahead < -1.6 && nearCar > 4) continue
      close[i] = nearCar < SHADE_REACH[level] && size > 0.09 ? nearCar : 100 + d
      order.push(i)
    }
    order.sort((a, b) => close[a] - close[b])
    const list = index.array
    let n = 0
    shade = 0
    for (let q = 0; q < order.length; q++) {
      const s = slots[order[q]]
      if (n + s.faces > most) break
      for (let v = 0; v < s.faces; v++) list[n + v] = master[s.face + v]
      n += s.faces
      if (close[order[q]] < 100 && n < SHADE[level] * 3) shade = n
    }
    shown = n
    geometry.setDrawRange(0, shown)
    index.clearUpdateRanges()
    index.addUpdateRange(0, n)
    index.needsUpdate = true
    mesh.visible = n > 0
  }

  let last = -1
  return {
    mesh,
    slots,
    geometry,
    /** `now` is the drawn tick of the race. */
    update(yard, camera, car, now, time, fresh) {
      const jump = fresh || yard !== field || yard.clock < last || yard.clock - last > 60
      field = yard
      last = field.clock
      const t = field.things
      const ahead = Math.max(-0.02, Math.min(0.02, (now - field.clock) / 120))
      stuff.shared.wind.value = time % 600
      for (let k = 0; k < props.length; k++) {
        const o = k * PS
        const m = t[o]
        const change = jump || mode[k] !== m
        if (change) wait = 0
        mode[k] = m
        if (m === STANDING) {
          if (change || t[o + 2] || t[o + 3] || t[o + 4] || bent[k]) {
            stand(k)
            bent[k] = t[o + 2] || t[o + 3] ? 1 : 0
          }
        } else if (m === BURST) {
          if (change || !flat[k]) flat[k] = burst(k, now) ? 0 : 1
        } else if (m === BROKEN || m === LOOSE) loose(k, ahead, change)
      }
      const b = field.bodies
      for (let i = 0; i < field.count; i++) asleep[i] = b[i * BS + 17] === ASLEEP ? 1 : 0
      let any = 0
      for (let r = 0; r < rows; r++)
        if (dirty[r]) {
          picture.addUpdateRange(r * ROW * STRIDE, ROW * STRIDE)
          dirty[r] = 0
          any++
        }
      if (any) picture.needsUpdate = true
      pick(camera, car)
    },
    get triangles() {
      return [shown / 3, shade / 3]
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      picture.dispose()
      stuff.map.dispose()
      stuff.paint.dispose()
      stuff.depth.dispose()
    },
  }
}
