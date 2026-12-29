import * as R from '../render/index.mjs'

const tau = Math.PI * 2
const up = new R.Vec3(0, 1, 0),
  v = new R.Vec3(),
  obj = new R.Node(),
  tint = new R.RGB(),
  local = new R.Mat4()
const anchor = new R.Vec3()
function panel() {
  const g = new R.Geometry()
  g.setAttribute('position', new R.FloatAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
  g.computeVertexNormals()
  return g
}
function cone(top, bottom, n = 12) {
  return R.cylinder(top, bottom, 1, n)
}
function wedge() {
  return R.extrude(
    [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0, 0.5],
    ],
    { depth: 1 },
  ).translate(0, 0, -0.5)
}
function fir() {
  const rings = [
    [0, -0.5],
    [0.41, -0.49],
    [0.51, -0.42],
    [0.46, -0.34],
    [0.32, -0.16],
    [0.27, -0.015],
    [0.15, 0.24],
    [0.048, 0.436],
    [0, 0.5],
  ]
  const g = R.lathe(
    rings.map(p => new R.Vec2(...p)),
    13,
  )
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = p.getY(i)
    p.setY(i, y + 0.067 * Math.sin(16 * x + 3 * z) * (0.43 - y))
  }
  g.computeVertexNormals()
  return g
}
function cloth() {
  const g = R.plane(1, 1, 10, 5),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i)
    p.setZ(i, 0.121 * Math.sin(x * 5.5 + y * 0.67))
  }
  g.computeVertexNormals()
  return g
}
function crop(g) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const f = 1 + 0.09 * Math.sin(x * 17 + z * 13) * Math.sin(y * 17 - z * 4)
    p.setXYZ(i, x * f, y * f, z * f)
  }
  g.computeVertexNormals()
  return g
}
function library(low) {
  const shapes = {
    block: R.box(),
    round: R.roundedBox(1, 1, 1, 1, 0.118),
    box: R.roundedBox(1, 1, 1, 1, 0.044),
    ball: R.sphere(0.5, low ? 12 : 18, low ? 8 : 12),
    bud: R.sphere(0.5, 8, 6),
    petal: R.icosahedron(0.51, 0),
    rock: crop(R.dodecahedron(0.56, 0)),
    rod: cone(0.5, 0.5, 10),
    bar: cone(0.5, 0.5, 6),
    taper: cone(0.32, 0.5),
    cone: cone(0.002, 0.5),
    brim: R.torus(0.426, 0.074, 6, 24),
    loop: R.torus(0.47, 0.03, 6, 32),
    dome: R.sphere(0.5, 16, 8, 0, tau, 0, Math.PI * 0.5).scale(1, 2, 1),
    gable: wedge(),
    fir: fir(),
    flag: cloth(),
    pipe: cone(0.5, 0.5, 16),
    ribbon: R.plane(1, 1),
    panel: panel(),
  }
  for (const [name, g] of Object.entries(shapes)) {
    const p = g.attributes.position,
      c = []
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i)
      let value = 0.91 + Math.min(0.5, y) * 0.19
      if (name === 'fir' || name === 'rock') value += 0.07 * Math.sin(x * 9 - z * 6)
      c.push(value * 0.998, value, value + 0.03 * (0.5 - y))
    }
    g.setAttribute('color', new R.FloatAttribute(c, 3))
  }
  const material = new R.Standard({ roughness: 0.82, metalness: 0.015, vertexColors: true })
  const two = material.clone()
  two.side = 'both'
  const lit = new R.Flat({ side: 'both', vertexColors: true })
  return {
    shapes,
    material,
    two,
    lit,
    dispose() {
      for (const g of Object.values(shapes)) g.dispose()
      for (const m of [material, two, lit]) m.dispose()
    },
  }
}
function matrix(out, x, y, z, yaw, pitch, roll, w, h, d) {
  obj.position.set(x, y, z)
  obj.rotation.set(pitch, yaw, roll, 'YXZ')
  obj.scale.set(w, h, d)
  obj.updateMatrix()
  out.copy(obj.matrix)
}
export function geometryLibrary(low = false) {
  return library(low)
}
export function parts(parent, lib, staticLayout = false) {
  const group = new R.Group()
  parent.add(group)
  const rows = [],
    buckets = new Map(),
    stack = Array.from({ length: 12 }, () => new R.Mat4())
  let count = 0,
    depth = 0,
    owner = -1
  const begin = () => {
    count = 0
    owner = -1
    depth = 0
    stack[0].identity()
    for (const b of buckets.values()) b.now = 0
  }
  function push(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, scale = 1) {
    matrix(local, x, y, z, yaw, pitch, roll, scale, scale, scale)
    stack[depth + 1].multiplyMatrices(stack[depth], local)
    depth++
  }
  function pop() {
    depth--
  }
  function write(shape, color, emissive) {
    const row = (rows[count] ??= { matrix: new R.Mat4() })
    count++
    const id = emissive ? 'lit:' + shape : shape
    let b = buckets.get(id)
    if (!b) {
      b = { now: 0, cap: 0, shape, emissive }
      buckets.set(id, b)
    }
    row.bucket = b
    row.id = b.now++
    row.tint = color
    row.owner = owner
    row.matrix.multiplyMatrices(stack[depth], local)
  }
  function add(shape, color, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0, emissive = false) {
    if (w <= 0.00001 || h <= 0.00001 || d <= 0.00001) return
    matrix(local, x, y, z, yaw, pitch, roll, w, h, d)
    write(shape, color, emissive)
  }
  function line(
    color,
    x,
    y,
    z,
    a,
    b,
    c,
    width,
    shape = 'rod',
    thickness = width,
    emissive = false,
  ) {
    v.set(a - x, b - y, c - z)
    const length = v.length()
    if (length < 0.00001) return
    obj.position.set((x + a) * 0.5, (y + b) * 0.5, (z + c) * 0.5)
    obj.quaternion.setFromUnitVectors(up, v.multiplyScalar(1 / length))
    obj.scale.set(width, length, thickness)
    obj.updateMatrix()
    local.copy(obj.matrix)
    write(shape, color, emissive)
  }
  function triangle(color, p, q, r) {
    const ax = q[0] - p[0],
      ay = q[1] - p[1],
      az = q[2] - p[2]
    const bx = r[0] - p[0],
      by = r[1] - p[1],
      bz = r[2] - p[2]
    anchor.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize()
    local.set(ax, bx, anchor.x, p[0], ay, by, anchor.y, p[1], az, bz, anchor.z, p[2], 0, 0, 0, 1)
    write('panel', color, false)
  }
  function finish() {
    for (const b of buckets.values()) {
      if (b.now > b.cap) {
        if (b.mesh) {
          b.mesh.removeFromParent()
          b.mesh.dispose()
        }
        b.cap = Math.max(2, Math.ceil(b.now * (staticLayout ? 1 : 1.13)))
        const material = b.emissive
          ? lib.lit
          : ['flag', 'ribbon', 'panel'].includes(b.shape)
            ? lib.two
            : lib.material
        const mesh = new R.Instances(lib.shapes[b.shape], material, b.cap)
        mesh.userData.owners = new Int16Array(b.cap)
        mesh.name = (staticLayout ? 'Course ' : 'Actor ') + b.shape
        mesh.frustumCulled = false
        mesh.castShadow = !b.emissive
        mesh.receiveShadow = !b.emissive
        if (!staticLayout) mesh.instanceMatrix.setUsage(R.DynamicDrawUsage)
        group.add(mesh)
        b.mesh = mesh
      }
      if (b.mesh) {
        b.mesh.count = b.now
        b.mesh.visible = b.now > 0
      }
    }
    for (let j = 0; j < count; j++) {
      const r = rows[j],
        m = r.bucket.mesh
      m.setMatrixAt(r.id, r.matrix)
      m.setColorAt(r.id, tint.set(r.tint))
      m.userData.owners[r.id] = r.owner
    }
    for (const b of buckets.values())
      if (b.now) {
        const mesh = b.mesh
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
        mesh.boundingSphere = null
      }
    if (staticLayout) rows.length = 0
  }
  function dispose() {
    group.removeFromParent()
    for (const b of buckets.values()) b.mesh?.dispose()
    buckets.clear()
    rows.length = 0
  }
  return {
    group,
    begin,
    push,
    pop,
    add,
    line,
    triangle,
    finish,
    dispose,
    set owner(value) {
      owner = value
    },
    get count() {
      return count
    },
  }
}
