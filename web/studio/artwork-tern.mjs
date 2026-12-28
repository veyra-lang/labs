import { packGLB } from '../../packages/engine/assets/embedded.mjs'
// An original harbour courier for the clip inspector. Build an ordinary
// downloadable GLB with the same vertex, skin and sampler data a user
// would supply. No special rendering path is used by this character.
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'

const pi = Math.PI
const vec = (x = 0, y = 0, z = 0) => [x, y, z]
export function harbourTern() {
  const doc = {
    asset: { version: '2.0', generator: 'Veyra Studio · Harbour tern' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: 'Tern', children: [1] },
      { name: 'Courier', mesh: 0, skin: 0 },
    ],
    meshes: [],
    bufferViews: [],
    accessors: [],
    animations: [],
    materials: [
      {
        name: 'Painted wood',
        pbrMetallicRoughness: { metallicFactor: 0.045, roughnessFactor: 0.78 },
      },
    ],
  }
  const pieces = []
  let bytes = 0
  function buffer(data, type, { range = false, normalized = false, target } = {}) {
    // Decimal authoring precision also removes cross-engine trig noise
    // around zero. Coordinates agree when the file is rebuilt in Node.
    if (data instanceof Float32Array)
      for (let i = 0; i < data.length; i++) data[i] = Math.round(data[i] * 1e5) / 1e5 || 0
    const index = doc.accessors.length
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    const componentType =
      data instanceof Uint8Array ? 5121 : data instanceof Uint16Array ? 5123 : 5126
    const spec = { bufferView: index, count: data.length / width, type, componentType }
    if (range) {
      const min = Array(width).fill(Infinity),
        max = Array(width).fill(-Infinity)
      for (let i = 0; i < data.length; i++) {
        const axis = i % width
        min[axis] = Math.min(min[axis], data[i])
        max[axis] = Math.max(max[axis], data[i])
      }
      Object.assign(spec, { min, max })
    }
    if (normalized) spec.normalized = true
    doc.accessors.push(spec)
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: bytes,
      byteLength: data.byteLength,
      ...(target ? { target } : {}),
    })
    pieces.push([bytes, new Uint8Array(data.buffer, data.byteOffset, data.byteLength)])
    bytes += (data.byteLength + 3) & ~3
    return index
  }

  const bones = [],
    inverse = []
  function joint(name, p, parent) {
    const id = bones.length
    const node = doc.nodes.length
    const translation = p.map((v, k) => v - (parent?.p[k] ?? 0))
    doc.nodes.push({ name, translation })
    const link = doc.nodes[parent?.node ?? 0]
    ;(link.children ??= []).push(node)
    const bone = { id, node, p, translation }
    bones.push(bone)
    inverse.push(...new Matrix4().makeTranslation(-p[0], -p[1], -p[2]).elements)
    return bone
  }
  const root = joint('Hips', vec(0, 0.72, 0))
  const chest = joint('Chest', vec(0, 1.02, 0), root)
  const head = joint('Head', vec(0, 1.53, 0.04), chest)
  const eyes = joint('Eyes', vec(0, 1.94, 0.37), head)
  const tail = joint('Tail', vec(0, 0.88, -0.37), chest)
  const scarf = joint('Scarf', vec(0.22, 1.55, -0.33), chest)
  const sides = [-1, 1].map(side => {
    const hand = side === 1 ? 'Left ' : 'Right '
    const wing = joint(hand + 'wing', vec(0.42 * side, 1.39, -0.03), chest)
    const quills = joint(hand + 'quills', vec(0.57 * side, 0.99, -0.11), wing)
    const leg = joint(hand + 'leg', vec(0.2 * side, 0.71, 0), root)
    const boot = joint(hand + 'boot', vec(0.2 * side, 0.2, 0), leg)
    return { side, wing, quills, leg, boot }
  })

  const xyz = [],
    normal = [],
    paint = [],
    joints = [],
    weights = [],
    indices = []
  const one = vec(1, 1, 1),
    zero = vec(),
    at = new Vector3()
  function shape(geometry, bone, color, centre, scale = one, turn = zero, soften = null) {
    geometry.scale(...scale)
    geometry.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...turn)))
    geometry.translate(...centre)
    const position = geometry.getAttribute('position')
    const normals = geometry.getAttribute('normal')
    const ink = new Color(color)
    const base = xyz.length / 3
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i)
      xyz.push(at.x, at.y, at.z)
      normal.push(normals.getX(i), normals.getY(i), normals.getZ(i))
      const [other, weight] = soften?.(at) ?? [0, 0]
      const shift = Math.round(255 * Math.max(0, Math.min(1, weight)))
      joints.push(bone.id, shift ? other.id : 0, 0, 0)
      weights.push(255 - shift, shift, 0, 0)
      paint.push(ink.r, ink.g, ink.b)
    }
    const order = geometry.getIndex()
    for (let i = 0; i < order.count; i++) indices.push(base + order.getX(i))
    geometry.dispose()
  }
  const sphere = (...args) => shape(new SphereGeometry(1, 14, 9), ...args)
  const bead = (...args) => shape(new SphereGeometry(1, 9, 6), ...args)
  const box = (...args) => shape(new BoxGeometry(1, 1, 1), ...args)
  const cone = (...args) => shape(new CylinderGeometry(0.06, 1, 1, 10), ...args)
  const rim = (...args) => shape(new TorusGeometry(1, 0.15, 6, 18), ...args)
  const navy = '#102834',
    dark = '#141720',
    white = '#fff0d6',
    gold = '#ffbd36',
    coral = '#e84925'
  const ocean = '#17647a',
    teal = '#26929a',
    bootColor = '#b53722',
    leather = '#7d3b26'
  // Body, double-breasted life jacket, short forked tail and canvas satchel.
  sphere(chest, ocean, vec(0, 1.06, 0), vec(0.49, 0.57, 0.45), zero, v => [root, (0.93 - v.y) * 2])
  sphere(chest, white, vec(0, 1.16, 0.17), vec(0.39, 0.42, 0.35))
  sphere(chest, navy, vec(0, 0.78, 0.01), vec(0.42, 0.24, 0.4))
  sphere(chest, teal, vec(0, 0.9, 0.03), vec(0.47, 0.1, 0.45))
  for (const k of [-1, 1]) {
    bead(tail, navy, vec(0.16 * k, 0.98, -0.53), vec(0.13, 0.105, 0.37), vec(0.39, -0.3 * k, 0))
    bead(tail, white, vec(0.221 * k, 1.055, -0.73), vec(0.074, 0.074, 0.2), vec(0.39, -0.3 * k, 0))
    for (const y of [0.98, 1.19])
      bead(chest, gold, vec(0.13 * k, y, 0.47), vec(0.037, 0.037, 0.025))
  }
  box(chest, leather, vec(0, 1.13, 0.495), vec(0.082, 0.82, 0.055), vec(0, 0, 0.61))
  box(chest, leather, vec(0.28, 0.92, 0.405), vec(0.34, 0.26, 0.18), vec(0.22, 0.38, 0.06))
  box(chest, '#db873f', vec(0.294, 0.971, 0.456), vec(0.36, 0.15, 0.13), vec(0.14, 0.38, 0.04))
  bead(chest, gold, vec(0.317, 0.925, 0.526), vec(0.035, 0.035, 0.023))
  // Cream face, cheek markings and two-piece bill. The eyelids share a
  // separate scale track so an idle glance can blink without a morph.
  sphere(head, white, vec(0, 1.91, 0.068), vec(0.5, 0.46, 0.463))
  sphere(head, navy, vec(0, 2.095, 0.015), vec(0.518, 0.333, 0.468))
  for (const k of [-1, 1]) {
    bead(head, white, vec(k * 0.28, 1.89, 0.22), vec(0.233, 0.214, 0.226))
    bead(
      head,
      '#e98a53',
      vec(k * 0.342, 1.805, 0.378),
      vec(0.091, 0.046, 0.026),
      vec(0, k * 0.46, 0),
    )
    bead(
      eyes,
      navy,
      vec(k * 0.232, 1.951, 0.449),
      vec(0.091, 0.119, 0.047),
      vec(0, k * 0.45, -0.08 * k),
    )
    bead(eyes, '#fffdf4', vec(k * 0.234 - 0.015, 1.995, 0.489), vec(0.027, 0.031, 0.018))
  }
  cone(head, gold, vec(0, 1.85, 0.615), vec(0.145, 0.435, 0.099), vec(pi / 2 + 0.058, 0, 0))
  cone(head, '#e15a25', vec(0, 1.783, 0.584), vec(0.136, 0.35, 0.075), vec(pi / 2 - 0.078, 0, 0))
  cone(head, dark, vec(0, 1.835, 0.808), vec(0.031, 0.091, 0.022), vec(pi / 2 + 0.058, 0, 0))
  // A low maritime cap with a brass rosette and blue ribbon.
  sphere(head, '#185572', vec(0, 2.286, 0.021), vec(0.48, 0.223, 0.43), vec(0, 0, -0.12))
  sphere(head, navy, vec(0, 2.202, 0.157), vec(0.445, 0.055, 0.445), vec(0.073, 0, -0.06))
  rim(head, gold, vec(0, 2.257, 0.025), vec(0.42, 0.401, 0.101), vec(pi / 2, 0, -0.06))
  bead(head, gold, vec(0.034, 2.329, 0.426), vec(0.095, 0.09, 0.03))
  bead(head, ocean, vec(0.034, 2.329, 0.45), vec(0.05, 0.05, 0.02))
  box(head, '#fff6d6', vec(0.034, 2.329, 0.475), vec(0.024, 0.075, 0.016), vec(0, 0, -0.37))
  sphere(chest, coral, vec(0, 1.543, 0.073), vec(0.46, 0.129, 0.421))
  bead(chest, '#ff7b32', vec(0.315, 1.523, 0.319), vec(0.135, 0.115, 0.12))
  box(scarf, coral, vec(0.22, 1.497, -0.652), vec(0.2, 0.07, 0.69), vec(-0.14, 0.02, 0.08))
  box(scarf, gold, vec(0.216, 1.464, -0.857), vec(0.203, 0.072, 0.077), vec(-0.14, 0.02, 0.08))
  for (const { side: k, wing, quills, leg, boot } of sides) {
    // Hinged wings narrow into three staggered flight feathers.
    sphere(
      wing,
      ocean,
      vec(k * 0.5, 1.19, -0.038),
      vec(0.155, 0.338, 0.307),
      vec(0.24, -0.05 * k, 0.19 * k),
      p => [quills, (1.085 - p.y) * 3],
    )
    bead(wing, teal, vec(k * 0.554, 1.28, 0.092), vec(0.101, 0.203, 0.19), vec(0.1, 0, 0.14 * k))
    for (let i = 0; i < 3; i++) {
      const dz = 0.117 - i * 0.16
      const y = 0.909 - i * 0.031
      bead(
        quills,
        navy,
        vec(k * (0.575 - 0.015 * i), y, dz),
        vec(0.088, 0.285, 0.113),
        vec(0.21 + i * 0.09, 0, 0.18 * k),
      )
      bead(
        quills,
        white,
        vec(k * (0.601 - 0.015 * i), y - 0.143, dz - 0.041),
        vec(0.079, 0.139, 0.081),
        vec(0.21 + i * 0.09, 0, 0.18 * k),
      )
    }
    box(wing, gold, vec(k * 0.65, 1.174, 0.044), vec(0.024, 0.052, 0.247), vec(0.25, 0, 0.1 * k))
    bead(leg, gold, vec(0.2 * k, 0.474, 0), vec(0.106, 0.262, 0.111))
    bead(leg, navy, vec(0.2 * k, 0.608, 0), vec(0.149, 0.154, 0.159))
    bead(boot, bootColor, vec(0.2 * k, 0.194, 0.012), vec(0.146, 0.17, 0.155))
    bead(boot, coral, vec(0.2 * k, 0.148, 0.113), vec(0.168, 0.129, 0.258))
    bead(boot, leather, vec(0.2 * k, 0.074, 0.123), vec(0.174, 0.071, 0.26))
    bead(boot, gold, vec(0.2 * k, 0.306, 0.01), vec(0.154, 0.05, 0.162))
  }
  const attribute = (data, size, options = {}) =>
    buffer(data, 'VEC' + size, { target: 34962, ...options })
  const attributes = {
    POSITION: attribute(new Float32Array(xyz), 3, { range: true }),
    NORMAL: attribute(new Float32Array(normal), 3),
    COLOR_0: attribute(new Float32Array(paint), 3),
    JOINTS_0: attribute(new Uint8Array(joints), 4),
    WEIGHTS_0: attribute(new Uint8Array(weights), 4, { normalized: true }),
  }
  doc.meshes.push({
    name: 'Harbour tern',
    primitives: [
      {
        attributes,
        indices: buffer(new Uint16Array(indices), 'SCALAR', { target: 34963 }),
        material: 0,
      },
    ],
  })
  doc.skins = [
    {
      name: 'Courier rig',
      joints: bones.map(b => b.node),
      skeleton: root.node,
      inverseBindMatrices: buffer(new Float32Array(inverse), 'MAT4'),
    },
  ]

  function clip(name, duration, count, build) {
    const phase = Array.from({ length: count }, (_, i) => i / (count - 1))
    const times = buffer(
      Float32Array.from(phase, t => t * duration),
      'SCALAR',
      { range: true },
    )
    const animation = { name, channels: [], samplers: [] }
    function add(bone, path, from) {
      const coords = phase.flatMap(t => from(t * 2 * pi, t))
      const output = buffer(new Float32Array(coords), path === 'rotation' ? 'VEC4' : 'VEC3')
      const sampler = animation.samplers.length
      animation.samplers.push({ input: times, output, interpolation: 'LINEAR' })
      animation.channels.push({ sampler, target: { node: bone.node, path } })
    }
    const turn = (bone, from) =>
      add(bone, 'rotation', (a, t) =>
        new Quaternion().setFromEuler(new Euler(...from(a, t))).toArray(),
      )
    const move = (bone, from) =>
      add(bone, 'translation', (a, t) => from(a, t).map((v, i) => v + bone.translation[i]))
    const size = (bone, from) => add(bone, 'scale', from)
    build(turn, move, size)
    doc.animations.push(animation)
  }
  const { sin, cos } = Math
  clip('Lookout', 3, 41, (turn, move, size) => {
    move(chest, a => vec(0, 0.034 * sin(2 * a), 0))
    turn(head, a => vec(0.06 * cos(a * 2), 0.36 * sin(a), 0.089 * sin(2 * a)))
    turn(tail, a => vec(0.16 * cos(a * 3), 0.12 * sin(a * 2), 0))
    turn(scarf, a => vec(0.18 * sin(a * 4), 0.15 * cos(3 * a), 0))
    size(eyes, (a, t) => vec(1, 1 - 0.94 * Math.max(0, 1 - Math.abs(t - 0.45) * 32), 1))
    for (const { side: k, wing } of sides)
      turn(wing, a => vec(0.04 * sin(2 * a), 0, k * 0.05 * (1 - cos(2 * a))))
  })
  clip('Run', 0.6, 21, (turn, move) => {
    move(root, a => vec(0, 0.09 * sin(a) ** 2, 0))
    turn(chest, a => vec(0.25 + 0.035 * cos(a * 2), 0.09 * cos(a), 0.07 * sin(a)))
    turn(head, a => vec(-0.24 + 0.04 * sin(a * 2), -0.09 * cos(a), -0.04 * sin(a)))
    turn(scarf, a => vec(0.37 + 0.17 * sin(a * 2), 0.18 * cos(a), 0.16 * sin(a * 2)))
    turn(tail, a => vec(0.2 * sin(2 * a), 0.16 * cos(a), 0))
    for (const { side: k, wing, quills, leg, boot } of sides) {
      turn(leg, a => vec(k * 0.79 * sin(a), 0, 0))
      move(leg, a => vec(0, 0.18 * Math.max(0, -k * cos(a)), 0))
      turn(boot, a => vec(-k * 0.49 * sin(a) + 0.21 * Math.max(0, -k * cos(a)), 0, 0))
      turn(wing, a => vec(0.52 - k * 0.56 * sin(a), 0, k * (0.31 + 0.1 * cos(2 * a))))
      turn(quills, a => vec(0.16 + 0.27 * k * cos(a), 0, k * 0.36))
    }
  })
  clip('Glide', 1.25, 25, (turn, move) => {
    move(root, a => vec(0, 0.085 * sin(a * 2), 0))
    turn(chest, a => vec(0.42, 0, 0.11 * cos(a)))
    turn(head, a => vec(-0.37, 0.14 * sin(a), 0))
    turn(scarf, a => vec(0.54 + 0.28 * cos(a * 2), 0.24 * sin(a * 2), 0.09 * cos(a)))
    turn(tail, a => vec(0.21 + 0.08 * sin(2 * a), 0, 0))
    for (const { side: k, wing, quills, leg, boot } of sides) {
      turn(wing, a => vec(0.22, 0.18 * k, k * (1.38 + 0.39 * sin(2 * a))))
      turn(quills, a => vec(0.23, -0.21 * k, k * (0.11 + 0.41 * sin(2 * a - 0.9))))
      turn(leg, a => vec(0.74 + 0.12 * k * cos(2 * a), 0, -0.09 * k))
      turn(boot, a => vec(0.37, 0, 0))
    }
  })
  clip('Signal', 1.8, 31, (turn, move) => {
    move(chest, a => vec(0, 0.07 * (1 - cos(a)), 0))
    turn(head, a => vec(0.11 * sin(2 * a), 0.26 * sin(a), -0.19 * (1 - cos(a))))
    turn(sides[1].wing, a => vec(-0.25 * sin(a), 0, 1.21 * (1 - cos(a))))
    turn(sides[1].quills, a => vec(0, 0, 0.37 * sin(5 * a) * (1 - cos(a))))
    turn(sides[0].wing, a => vec(0.15 * sin(a), 0, -0.23 * (1 - cos(a))))
    turn(scarf, a => vec(0.13 * sin(3 * a), 0.12 * cos(3 * a), 0))
  })
  doc.buffers = [{ byteLength: bytes }]
  return packGLB(doc, pieces)
}
