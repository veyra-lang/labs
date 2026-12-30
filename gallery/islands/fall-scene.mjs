// The picture of the Falling isles: cracked ground, falling rock, wind columns,
// seeds, hoops, the ship and the sail over the flyer's head. The rules are in
// extension.vey. Nothing here changes them.
import * as R from '../../packages/engine/render/index.mjs'
import { clamp, rng, tau } from '../paint.mjs'
import { calm, chase, ease } from '../juice.mjs'
import { Boxes, dispose } from './boxes.mjs'
import { airship, colors } from './scene.mjs'

const W = 160,
  PIECES = 12
const at = new R.Vec3(),
  size = new R.Vec3(),
  axis = new R.Vec3(),
  quat = new R.Quat(),
  matrix = new R.Mat4()
const tints = ['#7dffc8', '#ffc93d', '#ff9fe2']
const still = new R.Quat()

function windPaint(time) {
  return new R.Program({
    transparent: true,
    depthWrite: false,
    blending: 'add',
    // Only the far wall: it shows from outside and from within.
    side: 'back',
    uniforms: { time },
    vertexShader: `attribute mat4 instanceMatrix;attribute vec3 instanceColor;uniform float time;
      varying vec2 st;varying float high,power,seed,rim,away;
      void main(){
        st=uv;power=instanceColor.r;seed=instanceColor.g*40.;
        vec4 w=instanceMatrix*vec4(position,1.);
        high=w.y;
        float lean=smoothstep(0.,1.,uv.y);
        w.x+=sin(w.y*.17+time*1.1+seed)*.55*lean;
        w.z+=cos(w.y*.13+time*.9+seed)*.55*lean;
        vec3 n=normalize(vec3(position.x,0.,position.z));
        vec3 toEye=cameraPosition-w.xyz;
        away=length(toEye);
        rim=abs(dot(n,normalize(vec3(toEye.x,.0001,toEye.z))));
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `uniform float time;varying vec2 st;varying float high,power,seed,rim,away;
      void main(){
        float turn=st.x*6.28318;
        float a=sin(turn*2.+high*.34-time*6.2+seed);
        float b=sin(turn*3.-high*.21-time*4.1+seed*2.3);
        float band=smoothstep(.76,1.,a)*.85+smoothstep(.86,1.,b)*.6;
        float ends=smoothstep(0.,.07,st.y)*(1.-smoothstep(.66,1.,st.y));
        float glow=(band*(.2+.36*rim)+pow(1.-rim,3.)*.2+.035)*ends*power;
        glow*=smoothstep(.4,6.,away)*mix(1.,.3,smoothstep(14.,70.,away));
        vec3 tone=mix(vec3(.34,.98,.86),vec3(1.,.98,.86),band*.75);
        if(glow<.004)discard;
        gl_FragColor=vec4(tone,glow);
      }`,
  })
}
// The thread of light over a seed. It ends below the numbers at the top.
function threadPaint(band) {
  return new R.Program({
    transparent: true,
    depthWrite: false,
    blending: 'add',
    uniforms: { band },
    vertexShader: `attribute mat4 instanceMatrix;attribute vec3 instanceColor;varying vec3 tone;varying vec4 spot;
      void main(){tone=instanceColor;spot=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);gl_Position=spot;}`,
    fragmentShader: `uniform float band;varying vec3 tone;varying vec4 spot;
      void main(){gl_FragColor=vec4(tone,.5*(1.-smoothstep(band-.16,band,spot.y/spot.w)));}`,
  })
}
// A soft round glow that always faces the camera.
function glowPaint() {
  return new R.Program({
    transparent: true,
    depthWrite: false,
    blending: 'add',
    vertexShader: `attribute mat4 instanceMatrix;attribute vec3 instanceColor;varying vec2 st;varying vec3 tone;
      void main(){st=position.xy*2.;tone=instanceColor;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;varying vec3 tone;
      void main(){float d=length(st);float k=max(0.,1.-d);gl_FragColor=vec4(tone,k*k*.85);}`,
  })
}

export function fallStage(app, view) {
  const { a, e, get } = app,
    { scene, camera, shared, mood } = view
  const root = new R.Group(),
    rand = rng(5521),
    time = { value: 0 },
    band = { value: 1 }
  scene.add(root)
  const cube = R.box(),
    tone = new R.RGB()
  const put = (mesh, i, x, y, z, w, h, d, q = still) => {
    mesh.setMatrixAt(i, matrix.compose(at.set(x, y, z), q, size.set(w, h, d)))
  }
  const paintAt = (mesh, i, hex) => mesh.setColorAt(i, tone.set(hex))
  function pool(geometry, paint, n, shadow = false) {
    const mesh = new R.Instances(geometry, paint, n)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(R.DynamicDrawUsage)
    mesh.setColorAt(0, tone.set('#ffffff'))
    mesh.castShadow = shadow
    root.add(mesh)
    return mesh
  }
  const winds = pool(R.cylinder(1, 1, 1, 14, 9, true), windPaint(time), 27)
  const seeds = tints.map(color =>
    pool(
      R.octahedron(1),
      new R.Standard({ color, flatShading: true, emissive: color, emissiveIntensity: 0.62 }),
      48,
    ),
  )
  const threads = pool(cube, threadPaint(band), 48)
  const glows = pool(R.plane(1, 1), glowPaint(), 90)
  const dust = pool(cube, new R.Diffuse(), 520, true)
  const leaves = pool(cube, new R.Diffuse(), 27 * 6)
  const bolt = pool(
    cube,
    new R.Flat({ color: '#ffef9e', fog: false, transparent: true, blending: 'add' }),
    40,
  )
  const streaks = new R.Instances(
    cube,
    new R.Flat({
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: 'add',
      fog: false,
    }),
    44,
  )
  streaks.frustumCulled = false
  camera.add(streaks)
  const stone = view.looseStone()
  const grains = Array.from({ length: 520 }, () => ({ left: 0 }))
  let next = 0
  const lines = Array.from({ length: 44 }, () => {
    const turn = rand() * tau,
      r = 1.7 + rand() * 4.5
    return [Math.cos(turn) * r, Math.sin(turn) * r * 0.8, rand(), 0.6 + rand() * 0.7]
  })
  let falling = [],
    beds = [],
    rings = [],
    ship = null,
    roll = 0,
    fov = 70,
    open = 0,
    speed = 0,
    shipY = 120,
    kick = 0,
    flash = 0,
    lift = 0,
    clock = 0,
    lastYaw = 0

  // The sail: two cloth wings, struts, a bar and two gloves.
  const sail = new R.Group(),
    cloth = new Boxes(),
    frame = new Boxes()
  for (let i = 7; i >= 0; i--)
    for (const s of [-1, 1]) {
      const x = 0.075 + i * 0.135,
        y = 0.52 - i * 0.021 - i * i * 0.0016,
        long = 0.62 - i * 0.05
      const color = i === 7 ? '#c4432c' : i % 3 === 1 ? '#e8683a' : '#fff0c9'
      cloth.add(s * x, y, -0.62 + i * 0.026, 0.142, 0.014, long, color, -s * (0.15 + i * 0.012))
      cloth.add(
        s * x,
        y + 0.006,
        -0.62 + i * 0.026 - long / 2,
        0.142,
        0.03,
        0.022,
        '#7b4327',
        -s * 0.17,
      )
    }
  frame.add(0, 0.5, -0.62, 0.02, 0.022, 0.68, '#7b4327')
  for (const s of [-1, 1]) {
    frame.add(s * 0.145, 0.07, -0.6, 0.009, 0.9, 0.009, '#8f5733', s * 0.33)
    frame.add(s * 0.46, 0.45, -0.52, 0.52, 0.01, 0.012, '#8f5733', -s * 0.2)
  }
  frame.add(0, -0.352, -0.6, 0.62, 0.02, 0.02, '#a5673b')
  for (const s of [-1, 1]) {
    frame.add(s * 0.215, -0.362, -0.585, 0.075, 0.066, 0.074, '#2f5148')
    frame.add(s * 0.215, -0.42, -0.555, 0.066, 0.1, 0.07, '#e8683a')
    frame.add(s * 0.215, -0.352, -0.552, 0.079, 0.018, 0.02, '#ffcf73')
  }
  for (const part of [cloth.mesh(sail, true, false), frame.mesh(sail, true, false)]) {
    part.material.depthTest = false
    part.material.depthWrite = false
    part.renderOrder = 200
    part.frustumCulled = false
  }
  camera.add(sail)
  sail.visible = streaks.visible = root.visible = false

  function paintSeams() {
    const data = shared.seams.value.data
    for (let i = 0; i < W * W; i++) {
      const id = a.piece[i],
        k = id ? Math.floor((id - 1) / PIECES) + 1 : 0
      data[i * 4] = id ? ((id * 73) % 251) + 1 : 0
      data[i * 4 + 1] = k
      data[i * 4 + 3] = 255
    }
    shared.seams.value.needsUpdate = true
  }
  // Grass and flowers of one island. A piece that fell takes its share along.
  function grow(k) {
    if (beds[k]) {
      dispose(beds[k])
      root.remove(beds[k])
    }
    beds[k] = null
    const random = rng(811 + k * 17),
      green = new Boxes(),
      reach = a['isle.r'][k] + 5,
      cx = a['isle.x'][k],
      cz = a['isle.z'][k]
    for (let x = Math.max(0, cx - reach); x <= Math.min(159, cx + reach); x++)
      for (let z = Math.max(0, cz - reach); z <= Math.min(159, cz + reach); z++) {
        const r1 = random(),
          r2 = random(),
          r3 = random(),
          r4 = random()
        const id = a.piece[x + W * z]
        if (!id || Math.floor((id - 1) / PIECES) !== k || r1 < 0.42) continue
        const y = view.world.top(x, z)
        if (y < 1 || view.world.get(x, y, z) !== 1) continue
        for (let j = 0; j < 2; j++) {
          const h = 0.16 + 0.34 * (j ? r2 : r3)
          green.add(
            x + (j ? r3 : r4),
            y + 1 + h / 2,
            z + (j ? r4 : r2),
            0.09,
            h,
            0.09,
            r2 > 0.5 ? '#b9d33f' : '#7fa737',
            r3 - 0.5,
          )
        }
        if (r4 < 0.16) {
          green.add(x + 0.5, y + 1.24, z + 0.5, 0.075, 0.48, 0.075, '#538731')
          green.add(
            x + 0.5,
            y + 1.52,
            z + 0.5,
            0.25,
            0.22,
            0.25,
            r3 > 0.6 ? '#fff5a8' : r3 > 0.3 ? '#fa5c35' : '#ffb1d8',
          )
        }
      }
    if (!green.objects.length) return
    beds[k] = new R.Group()
    green.mesh(beds[k], true, false)
    root.add(beds[k])
  }
  function hang() {
    for (const ring of rings) {
      dispose(ring.group)
      root.remove(ring.group)
    }
    rings = []
    for (let i = 0; i < get('hoops'); i++) {
      const group = new R.Group(),
        parts = new Boxes()
      for (let j = 0; j < 16; j++) {
        const turn = (j / 16) * tau
        parts.add(
          Math.cos(turn) * 3.1,
          Math.sin(turn) * 3.1,
          0,
          0.42,
          1.3,
          0.42,
          j % 2 ? '#fff3cf' : '#ff7f3b',
          turn,
        )
        if (j % 4 === 0)
          parts.add(Math.cos(turn) * 3.55, Math.sin(turn) * 3.55, 0, 0.5, 0.5, 0.7, '#ffcf52', turn)
      }
      const mesh = parts.mesh(group, true, false)
      mesh.material.emissive.set('#5a2a12')
      group.position.set(a['hoop.x'][i], a['hoop.y'][i], a['hoop.z'][i])
      group.rotation.y = -a['hoop.turn'][i]
      root.add(group)
      rings.push({ group, gone: 0 })
    }
  }
  // Take a new sky from the rules. It is the slow part, so it runs behind a veil.
  function build() {
    for (const piece of falling) drop(piece)
    falling = []
    for (const g of grains) g.left = 0
    view.meadow(false)
    view.redraw(true)
    paintSeams()
    for (let k = 0; k < 27; k++) {
      if (k < get('isles')) grow(k)
      else if (beds[k]) {
        dispose(beds[k])
        root.remove(beds[k])
        beds[k] = null
      }
    }
    hang()
    if (!ship) {
      ship = airship()
      const lights = new Boxes()
      for (let j = 0; j < 7; j++) {
        lights.add(1.5, -3.2, j * 0.8 - 2, 0.16, 0.26, 0.26, '#ffe08a')
        lights.add(-1.5, -3.2, j * 0.8 - 2, 0.16, 0.26, 0.26, '#ffe08a')
      }
      lights.mesh(ship, false, false)
      root.add(ship)
    }
    shipY = 92
    lift = open = flash = kick = 0
    lastYaw = get('yaw')
    root.visible = true
    shared.molten.value = 1
  }
  function drop(piece) {
    piece.mesh.geometry.dispose()
    root.remove(piece.mesh)
  }
  const mask = new Uint8Array(W * W * 80)
  const ways = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ]
  // The blocks of one piece become one loose rock with the same paint.
  function tumble(first, count) {
    const cells = a.rubble.slice(first, first + count)
    const spot = (x, y, z) => x + W * (z + W * y)
    let mx = 0,
      my = 0,
      mz = 0
    for (const c of cells) {
      const x = c & 255,
        y = (c >> 8) & 255,
        z = (c >> 16) & 255
      mask[spot(x, y, z)] = 1
      mx += x
      my += y
      mz += z
    }
    mx = Math.round(mx / count)
    my = Math.round(my / count)
    mz = Math.round(mz / count)
    const p = [],
      home = [],
      face = [],
      ids = [],
      shade = [],
      index = []
    for (const c of cells) {
      const x = c & 255,
        y = (c >> 8) & 255,
        z = (c >> 16) & 255
      for (let w = 0; w < 6; w++) {
        const [dx, dy, dz] = ways[w]
        const nx = x + dx,
          ny = y + dy,
          nz = z + dz
        if (nx >= 0 && nx < W && nz >= 0 && nz < W && ny >= 0 && ny < 80 && mask[spot(nx, ny, nz)])
          continue
        const base = p.length / 3
        for (let i = 0; i < 4; i++) {
          const u = i === 1 || i === 2 ? 1 : 0,
            v = i >= 2 ? 1 : 0
          const wx = x + (dx ? (dx + 1) / 2 : u),
            wy = y + (dy ? (dy + 1) / 2 : v),
            wz = z + (dz ? (dz + 1) / 2 : dx ? u : v)
          p.push(wx - mx, wy - my, wz - mz)
          home.push(wx, wy, wz)
          face.push(dx, dy, dz)
          ids.push(c >>> 24)
          shade.push(dy > 0 ? 1 : dy < 0 ? 0.62 : 0.9)
        }
        const flip = dx > 0 || dy > 0 || dz < 0
        if (flip) index.push(base, base + 2, base + 1, base, base + 3, base + 2)
        else index.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
    }
    for (const c of cells) mask[spot(c & 255, (c >> 8) & 255, (c >> 16) & 255)] = 0
    const geometry = new R.Geometry()
    geometry.setAttribute('position', new R.Attribute(new Float32Array(p), 3))
    geometry.setAttribute('normal', new R.Attribute(new Float32Array(face), 3))
    geometry.setAttribute('home', new R.Attribute(new Float32Array(home), 3))
    geometry.setAttribute('face', new R.Attribute(new Float32Array(face), 3))
    geometry.setAttribute('blockId', new R.Attribute(new Uint8Array(ids), 1))
    geometry.setAttribute('ao', new R.Attribute(new Float32Array(shade), 1))
    geometry.setIndex(new R.Attribute(new Uint32Array(index), 1))
    geometry.computeBoundingSphere()
    const mesh = new R.Mesh(geometry, stone)
    mesh.castShadow = true
    mesh.receiveShadow = false
    mesh.position.set(mx, my, mz)
    root.add(mesh)
    const turn = rand() * tau
    falling.push({ mesh, x: mx, y: my, z: mz, age: 0, turn, spin: 0.1 + rand() * 0.16 })
    // Dust bursts from the broken sides.
    const step = Math.max(1, Math.floor(count / 100))
    for (let i = 0; i < count; i += step) {
      const c = cells[i],
        x = (c & 255) + rand(),
        y = ((c >> 8) & 255) + rand(),
        z = ((c >> 16) & 255) + rand()
      if (Math.abs(x - mx) + Math.abs(z - mz) < 3 && rand() < 0.6) continue
      const pale = rand() < 0.5
      spray(x, y, z, {
        speed: pale ? 2 : 5,
        up: pale ? 2.4 : 3.5,
        size: pale ? 0.3 + rand() * 0.42 : 0.2 + rand() * 0.3,
        life: pale ? 1.3 : 2.1,
        weight: pale ? 0.6 : 15,
        color: pale ? '#cbbda4' : colors[c >>> 24],
      })
    }
  }
  function spray(x, y, z, { speed, up, size: s, life, weight, color }) {
    const g = grains[next]
    next = (next + 1) % grains.length
    const turn = rand() * tau,
      v = speed * (0.3 + rand())
    Object.assign(g, {
      x,
      y,
      z,
      vx: Math.cos(turn) * v,
      vy: up * (0.4 + rand()),
      vz: Math.sin(turn) * v,
      size: s,
      left: life * (0.6 + rand() * 0.5),
      life,
      weight,
      color,
      turn,
    })
  }
  function burst(x, y, z, color, n = 16) {
    for (let i = 0; i < n; i++)
      spray(x, y, z, {
        speed: 6,
        up: 5,
        size: 0.05 + rand() * 0.07,
        life: 0.8,
        weight: 11,
        color: i % 3 ? color : '#fffbe3',
      })
  }
  function motes(dt) {
    let n = 0
    for (const g of grains) {
      if (g.left <= 0) continue
      g.left -= dt
      g.vy -= g.weight * dt
      const slow = Math.exp(-(g.weight < 2 ? 1.6 : 0.4) * dt)
      g.vx *= slow
      g.vz *= slow
      g.x += g.vx * dt
      g.y += g.vy * dt
      g.z += g.vz * dt
      const f = Math.max(0, g.left / g.life),
        s =
          g.size *
          (g.weight < 2 ? Math.sin(Math.min(1, f) * Math.PI) * 1.2 + 0.05 : Math.min(1, f * 2.4))
      quat.setFromAxisAngle(axis.set(0.6, 0.64, 0.48), g.turn + (1 - f) * 5)
      put(dust, n, g.x, g.y, g.z, s, s, s, quat)
      paintAt(dust, n, g.color)
      n++
    }
    dust.count = n
    if (n) dust.instanceMatrix.needsUpdate = dust.instanceColor.needsUpdate = true
  }
  function currents(t) {
    const floor = get('cloudTop'),
      eye = camera.position
    let n = 0
    for (let i = 0; i < get('vents'); i++) {
      const foot = Math.max(floor - 2, a['vent.y'][i] - 1),
        bare = view.world.top(Math.floor(a['vent.x'][i]), Math.floor(a['vent.z'][i])) < 0
      const y = bare ? floor - 2 : foot,
        tall = a['vent.top'][i] + 4 - y,
        on = e.blowing(i) ? 1 : 0.16
      put(winds, i, a['vent.x'][i], y + tall / 2, a['vent.z'][i], 2.75, tall, 2.75)
      winds.setColorAt(i, tone.setRGB(on, (i * 0.37) % 1, 0))
      // Beyond this a leaf is smaller than a pixel.
      if (Math.hypot(a['vent.x'][i] - eye.x, a['vent.z'][i] - eye.z) > 42) continue
      for (let j = 0; j < 6; j++) {
        const phase = (t * (0.2 + 0.03 * j) + j * 0.17 + i * 0.31) % 1,
          turn = t * 2.4 + j * 2.1 + i
        const k = on === 1 ? Math.sin(phase * Math.PI) : 0
        quat.setFromAxisAngle(axis.set(0.6, 0.64, 0.48), turn * 1.6)
        const lx = a['vent.x'][i] + Math.cos(turn) * (1.1 + 0.2 * j),
          ly = y + phase * tall * 0.85,
          lz = a['vent.z'][i] + Math.sin(turn) * (1.1 + 0.2 * j)
        // Leaves shrink before they fill the view of a flyer in the column.
        const near = Math.hypot(lx - eye.x, ly - eye.y, lz - eye.z)
        const z = k * clamp((near - 1.6) / 3)
        put(leaves, n, lx, ly, lz, 0.34 * z, 0.05 * z, 0.22 * z, quat)
        paintAt(leaves, n, ['#ffd166', '#ff8a5c', '#b7e36a'][j % 3])
        n++
      }
    }
    winds.count = get('vents')
    leaves.count = n
    for (const m of [winds, leaves])
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
  }
  // Grass is as fine as a pixel far away, and the mist covers it.
  function mow() {
    const eye = camera.position
    for (let k = 0; k < beds.length; k++)
      if (beds[k])
        beds[k].visible =
          Math.hypot(a['isle.x'][k] - eye.x, a['isle.z'][k] - eye.z) < 46 + a['isle.r'][k]
  }
  function treasure(t) {
    const count = [0, 0, 0]
    let n = 0,
      g = 0
    const eye = camera.position
    for (let i = 0; i < get('gems'); i++) {
      if (!a['gem.here'][i]) continue
      const kind = a['gem.kind'][i],
        x = a['gem.x'][i],
        y = a['gem.y'][i] + 0.16 * Math.sin(t * 2.1 + i),
        z = a['gem.z'][i]
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z)
      // A far seed does not shine through the numbers at the top.
      at.set(x, y, z).project(camera)
      const low = d < 7 || Math.abs(at.z) > 1 ? 1 : clamp((band.value - at.y) * 9)
      const s = (kind === 1 ? 0.56 : 0.46) * low
      quat.setFromAxisAngle(axis.set(0, 1, 0), t * 1.7 + i)
      put(seeds[kind], count[kind]++, x, y, z, s, s * 1.45, s, quat)
      const wide = Math.max(0.05, d * 0.0021),
        tall = 13
      put(threads, n, x, y + tall / 2 + 0.6, z, wide, tall, wide)
      paintAt(threads, n++, tints[kind])
      const halo = (2.5 + 0.35 * Math.sin(t * 3 + i) + d * 0.014) * low
      put(glows, g, x, y, z, halo, halo, halo, camera.quaternion)
      paintAt(glows, g++, tints[kind])
    }
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i]
      if (!a['hoop.here'][i]) ring.gone += 0.03
      const k = Math.min(1, ring.gone)
      ring.group.visible = k < 1
      ring.group.scale.setScalar(1 + ease.out(k) * 0.9)
      ring.group.rotation.z = t * 0.5 + i
      if (!ring.gone) {
        put(
          glows,
          g,
          a['hoop.x'][i],
          a['hoop.y'][i],
          a['hoop.z'][i],
          7.5,
          7.5,
          7.5,
          camera.quaternion,
        )
        paintAt(glows, g++, '#7a4a18')
      }
    }
    // Lanterns of the ship, and the light at the end of the sky.
    if (ship) {
      put(
        glows,
        g,
        ship.position.x,
        ship.position.y - 3,
        ship.position.z,
        17,
        17,
        17,
        camera.quaternion,
      )
      paintAt(glows, g++, get('dockOpen') ? '#c99a3f' : '#4d3a1c')
    }
    if (get('boltIn') >= 0) {
      const k = 1 - get('boltIn') / 168,
        s = 9 + 3 * Math.sin(t * 22)
      put(glows, g, get('boltX'), get('boltY') + 0.8, get('boltZ'), s, s, s, camera.quaternion)
      paintAt(glows, g++, k > 0.6 ? '#fff6b0' : '#8a8dff')
    }
    seeds.forEach((m, i) => {
      m.count = count[i]
      m.instanceMatrix.needsUpdate = true
    })
    threads.count = n
    glows.count = g
    for (const m of [threads, glows])
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
  }
  function thunder(t) {
    let n = 0
    if (get('boltIn') >= 0) {
      const k = 1 - get('boltIn') / 168
      for (let j = 0; j < 20; j++) {
        const turn = (j / 20) * tau + t * 1.6,
          r = 3.45
        quat.setFromAxisAngle(axis.set(0, 1, 0), -turn)
        put(
          bolt,
          n++,
          get('boltX') + Math.cos(turn) * r,
          get('boltY') + 0.18,
          get('boltZ') + Math.sin(turn) * r,
          0.09 + 0.1 * k,
          0.05 + 0.3 * k * (j % 2),
          0.68,
          quat,
        )
      }
    }
    if (flash > 0.35) {
      let x = strike.x,
        z = strike.z
      for (let j = 0; j < 20; j++) {
        const y = strike.y + j * 3.1,
          nx = strike.x + Math.sin(j * 2.7 + strike.seed) * (0.6 + j * 0.16),
          nz = strike.z + Math.cos(j * 3.3 + strike.seed) * (0.6 + j * 0.16)
        const dx = nx - x,
          dz = nz - z,
          long = Math.hypot(dx, 3.1, dz)
        quat.setFromUnitVectors(at.set(0, 1, 0), axis.set(dx / long, 3.1 / long, dz / long))
        put(bolt, n++, (x + nx) / 2, y + 1.55, (z + nz) / 2, 0.34, long + 0.2, 0.34, quat)
        x = nx
        z = nz
      }
    }
    bolt.count = n
    if (n) bolt.instanceMatrix.needsUpdate = true
  }
  const strike = { x: 0, y: 0, z: 0, seed: 0 }
  function advance(dt) {
    clock += dt
    time.value = clock
    shared.pulse.value = clock
    for (let k = 0; k < 27; k++) shared.heat.value[k + 1] = e.heat(k)
    for (const piece of falling) {
      piece.age += dt
      const t = piece.age,
        { mesh } = piece
      mesh.position.set(
        piece.x + Math.cos(piece.turn) * t * 1.1,
        piece.y - 6.2 * t * t,
        piece.z + Math.sin(piece.turn) * t * 1.1,
      )
      quat.setFromAxisAngle(
        axis.set(Math.sin(piece.turn), 0, -Math.cos(piece.turn)),
        piece.spin * t * t,
      )
      mesh.quaternion.copy(quat)
      if (t > 4 && !piece.over) {
        piece.over = true
        drop(piece)
      }
    }
    falling = falling.filter(p => !p.over)
    motes(dt)
    flash = Math.max(0, flash - dt * 2.4)
    kick = Math.max(0, kick - dt * 1.6)
    const night = get('weather') === 4 ? 1 : 0
    mood.moon = night
    mood.haze =
      Math.min(1, 0.25 + get('skyTick') / Math.max(1, get('skyLast'))) * (night ? 0.3 : 0.8)
    mood.flash = flash ** 2
    mood.sea(Math.max(0, get('cloudTop') - 9))
    // The sail opens with a snap and leans into a turn.
    const glide = get('sail') || (get('inVent') && !get('onGround'))
    open = chase(open, glide ? 1 : 0, glide ? 15 : 10, dt)
    speed = chase(speed, Math.hypot(get('vx'), get('vy') * 0.7, get('vz')), 6, dt)
    let bend = get('yaw') - lastYaw
    lastYaw = get('yaw')
    bend -= Math.round(bend / tau) * tau
    roll = chase(
      roll,
      calm() ? 0 : Math.max(-0.16, Math.min(0.16, (dt ? bend / dt : 0) * 0.05)) * open,
      5,
      dt,
    )
    fov = chase(
      fov,
      70 + open * 7 + (get('puff') > 0 ? 9 : 0) + Math.max(0, -get('vy') - 6) * 0.35,
      5,
      dt,
    )
    if (ship) {
      shipY = chase(shipY, get('dockOpen') ? 52 : 74, 0.9, dt)
      const near = get('dockOpen') ? 0 : 13
      ship.position.set(
        get('dockX') + Math.cos(clock * 0.17) * near,
        shipY + Math.sin(clock * 0.8) * 0.5,
        get('dockZ') + Math.sin(clock * 0.17) * near,
      )
      ship.rotation.y = 0.6 - clock * 0.17 * (near ? 1 : 0.1)
    }
  }
  return {
    root,
    build,
    tumble,
    burst,
    grow,
    shake: n => (kick = Math.min(1, kick + n)),
    // The bolt itself, a moment after its mark on the ground.
    hit() {
      Object.assign(strike, { x: get('boltX'), y: get('boltY'), z: get('boltZ'), seed: clock * 9 })
      flash = 1
      for (let i = 0; i < 14; i++) burst(strike.x, strike.y + 0.5, strike.z, '#fff2a0', 2)
    },
    set lift(v) {
      lift = v
    },
    // The part of the height that the numbers at the top take, 0 to 1.
    set band(v) {
      band.value = 1 - 2 * v
    },
    advance,
    // The scene asks for the camera of this frame.
    draw(t) {
      const x = get('px'),
        y = get('py'),
        z = get('pz')
      const walk = Math.min(1, Math.hypot(get('vx'), get('vz')) / 4) * +get('onGround')
      const s = get('stride'),
        k = calm() ? 0 : kick ** 2
      camera.rotation.order = 'YXZ'
      if (lift > 0) {
        // Leave the ground and look back at the ship and the sky that is left.
        const f = ease.inOut(Math.min(1, lift)),
          dx = get('dockX'),
          dz = get('dockZ')
        const out = Math.hypot(dx - 80, dz - 80) || 1,
          ox = (dx - 80) / out,
          oz = (dz - 80) / out
        const tx = dx + ox * 21 - oz * 15,
          tz = dz + oz * 21 + ox * 15
        // From far away the path swings around the hull of the ship.
        const swing = Math.sin(f * Math.PI) * 30 * clamp((Math.hypot(dx - x, dz - z) - 8) / 30)
        camera.position.set(
          x + (tx - x) * f - oz * swing,
          y + 1.6 + (61 - y) * f,
          z + (tz - z) * f + ox * swing,
        )
        const far = Math.hypot(dx - tx, dz - tz)
        const want = Math.atan2(dx - ox * 14 - tx, -(dz - oz * 14 - tz))
        let bend = want - get('yaw')
        bend -= Math.round(bend / tau) * tau
        const down = Math.atan2(47 - 61, far)
        camera.rotation.set(get('pitch') * (1 - f) + down * f, -(get('yaw') + bend * f), 0)
        camera.fov = 70 + 12 * f
      } else {
        camera.position.set(
          x + k * 0.5 * Math.sin(t * 61),
          y + 1.57 + Math.sin(s * 3.1) * 0.05 * walk + k * 0.4 * Math.sin(t * 73),
          z,
        )
        camera.rotation.set(get('pitch') + k * 0.03 * Math.sin(t * 47), -get('yaw'), -roll)
        camera.fov = fov
      }
      sail.visible = open > 0.03 && !lift
      if (sail.visible) {
        const w = Math.min(1, camera.aspect * 0.82),
          flap = Math.sin(t * 13) * 0.006 * Math.min(1, speed / 12)
        sail.scale.set(w * ease.out(open), 0.4 + 0.6 * open, 1)
        sail.position.set(0, (1 - open) * 0.3 + flap, (1 - open) * 0.2)
        sail.rotation.set(0.05 * Math.sin(t * 1.7) * open, 0, roll * 1.5)
      }
      const rush = Math.max(0, (speed - 8.5) / 14)
      streaks.visible = rush > 0.05 && !lift && !calm()
      if (streaks.visible) {
        // Lines run against the flight, in the frame of the camera.
        axis.set(get('vx'), get('vy'), get('vz')).normalize()
        const turned = axis.applyQuaternion(quat.copy(camera.quaternion).invert())
        const dx = turned.x,
          dy = turned.y,
          dz = turned.z
        quat.setFromUnitVectors(at.set(0, 0, 1), axis.set(dx, dy, dz))
        lines.forEach(([u, v, phase, pace], i) => {
          const f = 1 - ((phase + t * pace * (1 + rush)) % 1),
            m = (f - 0.4) * 17
          put(streaks, i, u + dx * m, v + dy * m, -5 + dz * m, 0.012, 0.012, 0.5 + rush * 2.2, quat)
        })
        streaks.material.opacity = Math.min(0.5, 0.12 + rush * 0.5)
        streaks.instanceMatrix.needsUpdate = true
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld?.()
      mow()
      currents(t)
      treasure(t)
      thunder(t)
      return at.set(x, y, z)
    },
    hide() {
      root.visible = sail.visible = streaks.visible = false
      for (const piece of falling) drop(piece)
      falling = []
      shared.molten.value = 0
      shared.heat.value.fill(0)
      mood.flash = mood.moon = mood.haze = 0
      mood.sea(0)
      view.meadow(true)
    },
  }
}
