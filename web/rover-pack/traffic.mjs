// Lightweight scenery for large starts. The main body is merged from one
// real chassis per kind. Beyond it the small silhouette costs only a few
// hundred triangles. Both share the drivers' actual livery and number sheets.
import { dayShape } from './day-models.mjs'
import { MOUNTS, kindOf } from './kinds.mjs'
import { colours } from './flag.mjs'
import { shellOf, spot } from './paint/shell.mjs'
import { bake } from './paint/sheet.mjs'
import { NUMBERS } from './plates.mjs'

/** One bounded atlas, with an entire two-to-one paint sheet per entrant.
 * The canvas origin is top-left, the texture origin is bottom-left. */
export function atlasSize(count, small, maximum = 4096) {
  const columns = Math.ceil(Math.sqrt(count * 0.5))
  const rows = Math.ceil(count / columns)
  // Spend unused space in smaller grids on the numbers and painted panels.
  const compact = Math.min(224, 2 * Math.floor(Math.sqrt(1.5e6 / (columns * rows))))
  const tile = Math.min(
    small ? compact : 256,
    2 * Math.floor(maximum / Math.max(2 * columns, rows)),
  )
  return { columns, rows, tile, w: columns * tile, h: (rows * tile) / 2 }
}

function paint(host, players, me, small, max) {
  const { columns, rows, tile, w, h } = atlasSize(players.length, small, max)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false })
  const sample = document.createElement('canvas')
  const cells = new Array(players.length)
  for (let i = 0; i < players.length; i++) {
    if (i === me) continue
    const { loadout, art } = players[i]
    const kind = kindOf(loadout)
    const { plate, skin = 0, build, flag } = loadout
    const text = plate ?? NUMBERS[skin] ?? NUMBERS[0]
    bake(sample, tile, {
      skin,
      text,
      shell: shellOf(kind),
      jets: Math.min(2, build?.turbine ?? 0),
      design: art?.design,
      pics: art?.pics,
      room: art?.room,
    })
    const x = i % columns,
      row = Math.floor(i / columns)
    ctx.drawImage(sample, tile * x, tile * 0.5 * row)
    const ink = new host.T.Color(colours(flag, skin).glow)
    cells[i] = { kind, text, x: x / columns, y: 1 - (row + 1) / rows, ink }
  }
  sample.width = sample.height = 0
  const atlas = new host.paint3d.Canvas(canvas)
  atlas.name = 'Competition liveries'
  atlas.colorSpace = host.paint3d.space
  atlas.anisotropy = small ? 2 : 4
  const dispose = () => {
    atlas.dispose()
    canvas.width = canvas.height = 0
  }
  return { cells, atlas, columns, rows, w, h, dispose }
}

// Small vehicles use the same axle layout, tyre count and paint panels as
// their close-up. A lid, dark front, red stop strip and lamps remain separate.
function miniature(T, kind) {
  const { positions, parts } = dayShape(kind)
  const m = MOUNTS[kind],
    shell = shellOf(kind)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(positions, 3))
  g.computeVertexNormals()
  const n = g.attributes.normal.array
  const colors = new Float32Array(parts.length * 3)
  const finish = new Float32Array(parts.length * 4)
  const uv = new Float32Array(parts.length * 2).fill(-1)
  for (let j = 0; j < parts.length; j++) {
    const k = j * 3,
      region = parts[j]
    const base = region === 0 ? 0.016 : region === 3 ? 0.18 : region === 5 ? 0.07 : 0.92
    colors[k] = colors[k + 1] = colors[k + 2] = base
    finish[j * 4] = 0.54
    finish[j * 4 + 2] = region === 5 ? -1 : region === 4 ? -2 : 0
    finish[j * 4 + 3] =
      region === 1 || region === 2
        ? region
        : region === 4 && positions[k + 1] > m.lid.y + 0.12
          ? 30
          : 8
    if (region !== 1 && region !== 2) continue
    const x = positions[k],
      y = positions[k + 1],
      z = positions[k + 2]
    const side =
      Math.abs(n[k + 1]) > 0.7
        ? 'lid'
        : Math.abs(n[k]) > Math.abs(n[k + 2])
          ? x < 0
            ? 'left'
            : 'right'
          : z < 0
            ? 'front'
            : 'back'
    const [lo, hi, v0, v1] = shell.span[side]
    const [u, v] = shell.place(
      side,
      region === 2 ? 'lid' : 'tub',
      [x, y, z],
      [n[k], n[k + 1], n[k + 2]],
    )
    const xy = spot(side, Math.min(hi, Math.max(lo, u)), Math.min(v1, Math.max(v0, v)), shell)
    uv[j * 2] = xy[0]
    uv[j * 2 + 1] = 1 - xy[1]
  }
  g.setAttribute('color', new T.Attribute(colors, 3))
  g.setAttribute('finish', new T.Attribute(finish, 4))
  g.setAttribute('uv', new T.Attribute(uv, 2))
  return g
}

const VERTEX = `
attribute vec4 finish, driver, beacon;
uniform vec2 tile;
uniform vec3 sunlight, sun, sky, mist;
uniform vec3 lamp, direction;
uniform float dusk;
uniform vec2 range;
varying vec2 ink;
varying vec3 tint, glow;
varying vec2 air;
void main(){
  vec4 p=instanceMatrix*vec4(position,1.);
  vec3 n=normalize(mat3(instanceMatrix)*normal);
  vec3 eye=cameraPosition-p.xyz;
  float distance=length(eye);
  float region=finish.w;
  // A negative region carries a mechanical pivot in uv, never paint.
  ink=(region>-.5&&region<3.5&&uv.x>-.5)?driver.xy+uv*tile:vec2(-1.);
  vec3 shade=sky*(.72+.28*n.y)+sunlight*max(0.,dot(n,sun));
  shade+=vec3(.115,.125,.16)*(.6+.4*n.y);
  // The nearest beam and broad street light evaluated at the vertices.
  if(dusk>.02){
    vec3 delta=p.xyz-lamp;
    float z=dot(delta,direction);
    if(z>.15 && z<38.){
      float across=dot(delta,vec3(direction.z,0.,-direction.x));
      float cone=1./(1.+(10.*across*across+5.*delta.y*delta.y)/(z*z));
      float facing=max(.0,dot(n,-direction)*.74+.26);
      shade+=vec3(1.,.94,.81)*(dusk*2.35*cone*facing/(1.+.012*z*z));
    }
    shade+=vec3(.27,.16,.075)*(dusk*(.4+.6*max(.0,n.y)));
  }
  float gleam=pow(max(0.,dot(n,normalize(sun+normalize(eye)))),18.);
  tint=color*shade;
  glow=vec3(.14*gleam*(1.-clamp(finish.x,.0,1.)));
  if(finish.z>0.)glow+=color*finish.z*(.58+1.72*dusk);
  if(region>29.5){
    tint=beacon.rgb*.15;
    glow=beacon.rgb*beacon.a;
  }else if(abs(region-19.)<.5){
    glow+=vec3(1.9,1.7,1.55)*step(.22,abs(uv.x-.5))*step(abs(uv.y-.5),.23);
  }else if(finish.z<-.5){
    if(finish.z>-1.5)glow+=vec3(.24+max(0.,driver.w)*2.8+dusk*.47,.003,.001);
    else if(finish.z>-5.5)glow+=vec3(.62,.54,.35);
    else if(driver.w<0.)glow+=vec3(.45,.66,2.1);
  }
  air=vec2(smoothstep(range.x,range.y,distance),driver.z);
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const FRAGMENT = `
uniform sampler2D sheets;
uniform vec3 mist;
varying vec2 ink, air;
varying vec3 tint, glow;
void main(){
  if(air.y<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=air.y)discard;
  vec3 c=tint;
  if(ink.x>-.5)c*=texture2D(sheets,ink).rgb;
  gl_FragColor=vec4(mix(c+glow,mist,air.x),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// A shared soft patch sits under grounded tyres outside the contact map.
const grounded = wheel => wheel.load > 0.03
const FLOOR_V = `
varying vec2 p;
void main(){
 p=position.xy*2.;
 gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position.x,.012,-position.y,1.);
}`
const FLOOR_F = `
varying vec2 p;
void main(){
 gl_FragColor=vec4(.012,.011,.015,.52*(1.-smoothstep(.15,1.,dot(p,p))));
}`

function instanced(T, scene, geometry, material, count, name) {
  const mesh = new T.Instanced(geometry, material, count)
  mesh.instanceMatrix.setUsage(35048)
  mesh.frustumCulled = false
  mesh.name = name
  mesh.count = 0
  mesh.visible = false
  scene.add(mesh)
  return mesh
}

function dirty(mesh) {
  mesh.visible = mesh.count > 0
  if (!mesh.visible) return
  const update = buffer => {
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0, mesh.count * buffer.itemSize)
    buffer.needsUpdate = true
  }
  update(mesh.instanceMatrix)
  const a = mesh.geometry.attributes
  if (a.driver) {
    update(a.driver)
    update(a.beacon)
  }
}

// Keep full bodies in the camera pass. The shadow pass substitutes a single
// instanced silhouette for each chassis. Hooks must be reversible even when
// a pass is nested or an object was hidden by another subsystem.
export function gridPass(groups, casters) {
  const hidden = []
  return mode => {
    const shade = mode === 'shade'
    if (shade) {
      for (const root of casters)
        if (root.visible) {
          hidden.push(root)
          root.visible = false
        }
    } else while (hidden.length) hidden.pop().visible = true
    for (const g of groups.values()) {
      g.shadow.visible = shade && g.shadow.count > 0
      g.near.geometry = mode ? g.shadow.geometry : g.shell
    }
  }
}

export function traffic(host, pack, scene, players, me, small, make) {
  const T = host.T
  const sheet = paint(host, players, me, small, pack.perf.budget.maximum)
  const { cells, columns, rows } = sheet
  const sun = scene.children.find(c => c.isDirectionalLight)
  const hemi = scene.children.find(c => c.isHemisphereLight)
  const vec = () => ({ value: new T.V3() })
  const uniforms = {
    sheets: { value: sheet.atlas },
    tile: { value: new T.V2(1 / columns, 1 / rows) },
    sun: vec(),
    lamp: vec(),
    direction: vec(),
    dusk: { value: 0 },
    sunlight: vec(),
    sky: vec(),
    mist: vec(),
    range: { value: new T.V2(44, 95) },
  }
  const material = new T.Shader({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    vertexColors: true,
  })
  const shadow = new T.Shader({
    vertexShader: FLOOR_V,
    fragmentShader: FLOOR_F,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: 2,
  })
  const floor = instanced(
    T,
    scene,
    new T.Plane(1, 1),
    shadow,
    players.length,
    'Grid contact shadows',
  )
  const groups = new Map(),
    instances = []
  for (const c of cells)
    if (c) {
      let group = groups.get(c.kind)
      if (!group) groups.set(c.kind, (group = { count: 0, kind: c.kind, example: c }))
      group.count++
      c.group = group
    }
  for (const group of groups.values()) {
    function create(g, near) {
      const size = group.count
      for (const name of ['driver', 'beacon']) {
        const attr = new T.InstancedAttribute(new Float32Array(4 * size), 4)
        attr.setUsage(35048)
        g.setAttribute(name, attr)
      }
      const mesh = instanced(
        T,
        scene,
        g,
        material,
        size,
        'Grid ' + (near ? 'pack ' : 'distance ') + group.kind,
      )
      mesh.castShadow = near && !small && pack.perf.ultra
      instances.push(mesh)
      return mesh
    }
    const example = cells.indexOf(group.example)
    const shell = make(example)
    group.quick = !!shell && shell.attributes.position.count <= 11500
    group.near = create(shell ?? miniature(T, group.kind), true)
    group.far = create(miniature(T, group.kind), false)
    // The reflection is much smaller and blurred by the water. It needs
    // the silhouette and original livery, not every tread and bolt. The
    // instance attributes belong to the real near row, not to the far one.
    group.shell = group.near.geometry
    const shape = miniature(T, group.kind)
    for (const key of ['driver', 'beacon']) shape.setAttribute(key, group.shell.attributes[key])
    group.shadow = instanced(T, scene, shape, material, group.count, 'Grid shadow ' + group.kind)
    group.shadow.castShadow = true
    const m = MOUNTS[group.kind]
    group.width = 2.7 * (m.wheel.x + m.wheel.w)
    group.length = 1.36 * (m.hull.z1 - m.hull.z0)
  }
  const target = new T.Group()
  const casters = []
  const meshes = [...instances, floor, ...Array.from(groups.values(), g => g.shadow)]
  const set = (v, c, power) => v.value.set(c.r * power, c.g * power, c.b * power)
  let nearCount = 0,
    farCount = 0
  return {
    pass: gridPass(groups, casters),
    caster(i, root) {
      const proxy = cells[i].group.shadow
      root.updateMatrix()
      proxy.setMatrixAt(proxy.count++, root.matrix)
      casters.push(root)
    },
    quick: i => cells[i].group.quick,
    begin(car) {
      const yaw = car.yaw
      uniforms.lamp.value.set(car.x, car.y + 0.42, car.z)
      uniforms.direction.value.set(Math.sin(yaw), 0, -Math.cos(yaw))
      uniforms.dusk.value = pack.light?.day?.heads ?? 0
      nearCount = farCount = 0
      casters.length = 0
      for (const mesh of meshes) mesh.count = 0
      if (sun) {
        uniforms.sun.value.subVectors(sun.position, sun.target.position).normalize()
        set(uniforms.sunlight, sun.color, sun.intensity * 0.28)
      }
      if (hemi) set(uniforms.sky, hemi.color, 0.34 + hemi.intensity * 0.24)
      if (scene.fog) {
        set(uniforms.mist, scene.fog.color, 1)
        uniforms.range.value.set(scene.fog.near ?? 44, scene.fog.far ?? 95)
      }
    },
    place(i, car, near, amount, light) {
      if (amount <= 0) return
      const c = cells[i]
      const g = c.group
      const mesh = near ? g.near : g.far
      const count = mesh.count++
      if (near) nearCount++
      else farCount++
      target.position.set(car.x, car.y, car.z)
      target.rotation.set(car.pitch || 0, -car.yaw, car.roll || 0, 'YXZ')
      target.scale.setScalar(1)
      target.updateMatrix()
      mesh.setMatrixAt(count, target.matrix)
      const { driver, beacon } = mesh.geometry.attributes
      // A negative brake value lights the exhaust while boosting.
      driver.setXYZW(count, c.x, c.y, amount, car.boost > 0 ? -1 : car.brake || 0)
      beacon.setXYZW(count, c.ink.r, c.ink.g, c.ink.b, light)
      if (!car.tipped && amount > 0.5 && car.wheels?.some(grounded)) {
        target.scale.set(g.width, 1, g.length)
        target.updateMatrix()
        floor.setMatrixAt(floor.count++, target.matrix)
      }
    },
    end() {
      for (const mesh of instances) dirty(mesh)
      dirty(floor)
      for (const { shadow } of groups.values()) {
        if (shadow.count) {
          const poses = shadow.instanceMatrix
          poses.clearUpdateRanges()
          poses.addUpdateRange(0, shadow.count * 16)
          poses.needsUpdate = true
        }
      }
    },
    report: () => ({
      batches: instances.length,
      near: nearCount,
      far: farCount,
      atlas: [sheet.w, sheet.h],
    }),
    dispose() {
      this.pass(null)
      for (const mesh of meshes) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.dispose()
      }
      shadow.dispose()
      material.dispose()
      sheet.dispose()
    },
  }
}
