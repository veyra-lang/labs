import * as R from '../../packages/engine/render/index.mjs'
// Each petal uses independent face vertices from the geodesic generator.
// A single draw can therefore read the packed position and normal arrays.
function combineParts(shapes) {
  const count = shapes.reduce((total, g) => total + g.attributes.position.count, 0)
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  let offset = 0
  for (const g of shapes) {
    positions.set(g.attributes.position.array, offset)
    normals.set(g.attributes.normal.array, offset)
    offset += g.attributes.position.array.length
  }
  return new R.Geometry({ positions, normals })
}
const tau = 2 * Math.PI
const xyz = new R.Node(),
  color = new R.RGB()
function simple(list) {
  const g = new R.Geometry()
  g.setAttribute('position', new R.FloatAttribute(list.flat(2), 3))
  g.computeVertexNormals()
  return g
}
function roof() {
  const a = [-0.5, -0.5, -0.5],
    b = [-0.5, -0.5, 0.5],
    c = [-0.5, 0.5, 0]
  const d = [0.5, -0.5, -0.5],
    e = [0.5, -0.5, 0.5],
    f = [0.5, 0.5, 0]
  return simple([
    [a, b, c],
    [d, f, e],
    [b, e, f],
    [b, f, c],
    [a, c, f],
    [a, f, d],
    [b, a, d],
    [b, d, e],
  ])
}
function hull() {
  const triangles = []
  function ring(i) {
    const z = i / 10 - 0.5,
      r = (0.092 + 0.417 * Math.sin((Math.PI * i) / 10)) * (1 - 0.18 * z)
    const y = 0.42 + 0.83 * z * z
    return [
      [-r, y, z],
      [r, y, z],
      [0.53 * r, -0.42 + 0.4 * z * z, z],
      [-0.53 * r, -0.42 + 0.4 * z * z, z],
    ]
  }
  for (let i = 0; i < 10; i++) {
    const a = ring(i),
      b = ring(i + 1)
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      triangles.push([a[j], b[j], b[k]], [a[j], b[k], a[k]])
    }
  }
  for (const i of [0, 10]) {
    const r = ring(i)
    triangles.push([r[0], r[1], r[2]], [r[0], r[2], r[3]])
  }
  return simple(triangles)
}
function sail() {
  const triangles = []
  const pt = (i, j) => {
    const y = i / 9,
      z = j / 8
    return [
      Math.sin(Math.PI * z) * (0.84 - 0.52 * y) + 0.21 * Math.sin(Math.PI * y),
      y,
      z * (1 - y),
    ]
  }
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 8; j++) {
      triangles.push([pt(i, j), pt(i + 1, j), pt(i, j + 1)])
      if (i < 8) triangles.push([pt(i, j + 1), pt(i + 1, j), pt(i + 1, j + 1)])
    }
  return simple(triangles)
}
function cloth() {
  const t = tau / 24,
    x = 0.5 * Math.sin(t),
    z = 0.5 * Math.cos(t)
  return simple([
    [
      [-x, 0, z],
      [x, 0, z],
      [0, 1, 0],
    ],
  ])
}
function topiary() {
  const profile = [
    [0, -0.5],
    [0.29, -0.48],
    [0.45, -0.39],
    [0.5, -0.22],
    [0.46, -0.08],
    [0.36, 0.1],
    [0.21, 0.31],
    [0.096, 0.45],
    [0, 0.5],
  ]
  return R.lathe(
    profile.map(p => new R.Vec2(...p)),
    10,
  )
}
function clump() {
  const g = R.icosahedron(0.5, 2)
  const p = g.attributes.position
  const col = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const f =
      1 +
      0.06 * Math.sin(13 * x + 4 * z) * Math.sin(17 * y - 3 * x) +
      0.048 * Math.cos(23 * z - 7 * y)
    p.setXYZ(i, x * f, y * f, z * f)
    const n = 0.84 + 0.26 * y + 0.11 * Math.sin(11 * z - 13 * x)
    col.push(n * 0.95, n, n * 0.97)
  }
  g.computeVertexNormals()
  const n = g.attributes.normal
  const w = new R.Vec3(),
    a = new R.Vec3()
  for (let i = 0; i < n.count; i++) {
    a.set(p.getX(i), p.getY(i), p.getZ(i)).normalize()
    w.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(a, 0.61).normalize()
    n.setXYZ(i, w.x, w.y, w.z)
  }
  g.setAttribute('color', new R.FloatAttribute(col, 3))
  return g
}
function garden(petal) {
  const list = []
  const bloom = petal ? 5 : 6
  for (let k = 0; k < bloom; k++) {
    const t = (k * tau) / bloom
    const g = R.icosahedron(0.5, 0)
    if (petal) g.scale(0.48, 0.45, 0.67).rotateX(-0.36).translate(0, 0.15, 0.26)
    else
      g.scale(0.34, 0.24, 0.89)
        .rotateX(-0.67 - k * 0.108)
        .translate(0, 0.08, 0.28)
    g.rotateY(t)
    list.push(g)
  }
  if (petal) list.push(R.icosahedron(0.24, 0).translate(0, 0.24, 0))
  const result = combineParts(list)
  for (const g of list) g.dispose()
  return result
}
function marble() {
  const g = R.dodecahedron(0.55, 0),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const d = 1 + 0.17 * Math.sin(z * 12 + x * 9) * Math.cos(14 * y + 8 * x)
    p.setXYZ(i, x * d, y * d, z * d)
  }
  g.computeVertexNormals()
  return g
}
// The shore texture carries coast distance in red. Green and blue carry
// the brightness and elevation of the local light field from eveningLight().
function patchLight(lighting, cut = null, wave = false, edge = false) {
  function prefix(shader, declarations) {
    return shader.replace(/^(?:#version[^\n]*\n)?/, first => first + declarations + '\n')
  }
  return shader => {
    shader.uniforms.lightGrid = lighting.map
    shader.uniforms.firelight = lighting.strength
    shader.uniforms.windTime = lighting.time
    if (cut) shader.uniforms.cut = cut
    const outputs = 'highp float spillAmount;'
    const material = cut ? 'highp float eyeDistance; out highp vec3 localP;' : ''
    const buffers = 'out ' + outputs + (cut ? ' out ' + material : '')
    const flags = 'uniform highp sampler2D lightGrid; uniform highp float firelight,windTime;'
    const deform = wave
      ? `
        float phase = windTime * 1.7 + worldPosition.x * 1.07 + worldPosition.z * .56;
        worldPosition.x += (.011 * sin(phase) + .008 * sin(phase*1.88)) * (position.y + .54);
    `
      : ''
    const extra = cut
      ? `
        eyeDistance = -(viewMatrix * worldPosition).z;
        localP = localPosition;
    `
      : ''
    shader.vertex = prefix(shader.vertex, flags + '\n' + buffers).replace(
      '// world-position',
      deform +
        extra +
        `
        spillAmount = 0.;
        if(firelight > .001) {
          vec2 pos = (worldPosition.xz / .34 + vec2(48.5,40.5)) / vec2(97.,81.);
          vec2 texel = texture(lightGrid,pos).gb;
          float lift = worldPosition.y - texel.y * 12.75;
          spillAmount = firelight * texel.x * (1.-smoothstep(.2,3.8,abs(lift)));
        }
      `,
    )
    const surface = cut
      ? `
        if(cut.z > 0. && eyeDistance < cut.z){
          vec2 d=(gl_FragCoord.xy-cut.xy*.5)/cut.y;
          float gap=smoothstep(.22,.38,length(d*vec2(1.38,1.)));
          if(gap<=fract(dot(floor(gl_FragCoord.xy),vec2(.754877,.56984)))) discard;
        }
        albedo *= mix(vec3(.79,.81,.9),vec3(1.02,1.012,.98),smoothstep(-.57,.29,localP.y));
    `
      : ''
    const mineral = edge
      ? `
        float variation = sin(localP.x*32.+localP.z*54.) * sin(localP.y*58.+localP.x*24.);
        albedo *= .995+.014*variation;
    `
      : ''
    shader.fragment = prefix(
      shader.fragment,
      buffers.replaceAll('out highp', 'in highp') + (cut ? ' uniform highp vec3 cut;' : ''),
    ).replace(
      '// surface',
      surface +
        mineral +
        `
         emission += vec3(.69,.304,.081) * (.081 + albedo) * spillAmount;
      `,
    )
    return shader
  }
}
export function geometrySet(lighting) {
  const cut = { value: new R.Vec3(0, 0, 0) }
  const shapes = [
    R.box(),
    R.cylinder(0.5, 0.5, 1, 12),
    R.sphere(0.5, 8, 6),
    marble(),
    R.cylinder(0.35, 0.5, 1, 16),
    clump(),
    topiary(),
    R.sphere(0.5, 18, 8, 0, tau, 0, Math.PI * 0.5).scale(1, 2, 1),
    roof(),
    R.box(),
    R.sphere(0.5, 9, 7),
    garden(true),
    garden(false),
    cloth(),
    R.cylinder(0.5, 0.5, 1, 10),
    R.cylinder(0.5, 0.5, 1, 6),
    R.roundedBox(1, 1, 1, 1, 0.027),
    hull(),
    sail(),
  ]
  const materials = shapes.map((_, k) => {
    const m = new R.Diffuse({
      vertexColors: k === 5,
      side: k === 8 || k === 13 || k >= 17 ? 'both' : 'front',
    })
    if (k === 14 || k === 9) m.emissive.set(0xff9a32)
    if (k === 10) m.emissive.set(0xffe898)
    const wave = [5, 6, 11, 12].includes(k),
      edge = k === 0 || k === 16
    m.patch = patchLight(lighting, cut, wave, edge)
    return m
  })
  function weather(time, glow, lit) {
    lighting.strength.value = glow
    lighting.time.value = time
    materials[9].emissiveIntensity = glow * 1.95
    materials[14].emissiveIntensity = 0.1 + glow * 2.7 + (lit ? 0.38 : 0)
    materials[10].emissiveIntensity = 0.2 + glow * 2
  }
  return {
    shapes,
    materials,
    weather,
    cut,
    dispose() {
      for (const g of shapes) g.dispose()
      for (const m of materials) m.dispose()
    },
  }
}
export class Instances {
  constructor(root, library, fixed) {
    this.root = root
    this.library = library
    this.fixed = fixed
    this.buckets = library.shapes.map(() => ({ used: 0, length: 0, mesh: null }))
    this.kind = new Uint8Array(24576)
    this.pickable = []
  }
  fill(p, from, end) {
    const { buckets, library, root, fixed } = this
    for (const b of buckets) b.used = 0
    for (let i = from; i < end; i++) {
      const n = p.kind[i] === 0 && p.sx[i] > 0.7 && p.sy[i] > 0.6 && p.sz[i] > 0.7 ? 16 : p.kind[i]
      this.kind[i] = n
      buckets[n].used++
    }
    for (let n = 0; n < buckets.length; n++) {
      const b = buckets[n]
      if (b.used > b.length) {
        if (b.mesh) {
          b.mesh.removeFromParent()
          b.mesh.dispose()
        }
        b.length = Math.max(8, Math.ceil(b.used * 1.22))
        const m = new R.Instances(library.shapes[n], library.materials[n], b.length)
        m.name = (fixed ? 'Village' : 'Life') + ' ' + n
        m.instanceMatrix.setUsage(fixed ? R.DynamicDrawUsage : R.StreamDrawUsage)
        m.frustumCulled = false
        m.castShadow = fixed && ![9, 10, 11, 12, 14].includes(n)
        m.receiveShadow = true
        m.userData.owners = new Int16Array(b.length)
        root.add(m)
        b.mesh = m
      }
      if (b.mesh) {
        b.mesh.count = b.used
        b.mesh.visible = b.used > 0
      }
      b.used = 0
    }
    for (let i = from; i < end; i++) {
      const b = buckets[this.kind[i]],
        m = b.mesh,
        j = b.used++
      xyz.position.set(p.x[i], p.y[i], p.z[i])
      xyz.rotation.set(p.pitch[i], p.yaw[i], p.roll[i], 'YXZ')
      xyz.scale.set(p.sx[i], p.sy[i], p.sz[i])
      xyz.updateMatrix()
      m.setMatrixAt(j, xyz.matrix)
      m.setColorAt(j, color.setHex(p.color[i]))
      m.userData.owners[j] = p.owner[i]
    }
    this.pickable.length = 0
    for (const b of buckets)
      if (b.mesh && b.used) {
        b.mesh.instanceMatrix.needsUpdate = true
        b.mesh.instanceColor.needsUpdate = true
        b.mesh.boundingSphere = null
        if (fixed) this.pickable.push(b.mesh)
      }
  }
  dispose() {
    for (const { mesh } of this.buckets)
      if (mesh) {
        mesh.removeFromParent()
        mesh.dispose()
      }
  }
}
export function terrain(a) {
  const nx = 97,
    nz = 81,
    n = nx * nz,
    pos = new Float32Array(3 * n),
    tint = new Float32Array(3 * n)
  const grid = new R.Geometry()
  grid.setAttribute('position', new R.Attribute(pos, 3))
  grid.setAttribute('color', new R.Attribute(tint, 3))
  const indices = []
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = i + j * nx
      indices.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1)
    }
  grid.setIndex(indices)
  const mat = new R.Diffuse({ vertexColors: true, flatShading: false })
  const mesh = new R.Mesh(grid, mat)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = 'Limestone'
  const pixels = new Uint8Array(n * 4)
  const shore = new R.Texture(pixels, nx, nz)
  const lighting = { time: { value: 0 }, map: { value: shore }, strength: { value: 0 } }
  mat.patch = patchLight(lighting)
  shore.minFilter = shore.magFilter = 'linear'
  shore.needsUpdate = true
  function sync() {
    for (let i = 0; i < n; i++) {
      const x = i % nx,
        j = Math.floor(i / nx)
      pos[i * 3] = (x - 48) * 0.34
      pos[i * 3 + 1] = a.soil.height[i]
      pos[i * 3 + 2] = (j - 40) * 0.34
      const u = Math.floor(x / 2),
        v = Math.floor(j / 2)
      const k = u + 48 * v
      let ao = 1
      if (u > 0 && v > 0 && u < 47 && v < 39) {
        for (const z of [-1, 0])
          for (const x of [-1, 0]) {
            const cell = k + x + z * 48
            if (a.busy[cell]) ao *= 0.79
            if (a.ink[cell] >= 4 && a.ink[cell] <= 6) ao *= 0.87
          }
      }
      color
        .setHex(a.soil.tint[i])
        .multiplyScalar(ao)
        .toArray(tint, i * 3)
      pixels[i * 4] = Math.max(0, Math.min(255, Math.round(a.soil.shore[i] * 20 + 128)))
      pixels[i * 4 + 1] = Math.round(a.soil.warmth[i] * 255)
      pixels[i * 4 + 2] = Math.min(255, Math.round(a.soil.lightY[i] * 20))
      pixels[i * 4 + 3] = 255
    }
    grid.attributes.position.needsUpdate = true
    grid.attributes.color.needsUpdate = true
    grid.computeVertexNormals()
    grid.computeBoundingSphere()
    shore.needsUpdate = true
  }
  return {
    mesh,
    shore,
    lighting,
    sync,
    dispose() {
      grid.dispose()
      mat.dispose()
      shore.dispose()
    },
  }
}
