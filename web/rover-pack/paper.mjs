// Confetti: sheets of paper from cannons at the finish line.
//
// Every sheet is a thin plate. The air holds it hard across and little along,
// so it glides, swings and tumbles by itself. It lands on the road, stays there,
// and flies up again in the wind of a rover that passes.
const TAU = Math.PI * 2
const G = 9.81
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** Sheets for a weak phone, a normal device and the high setting. */
export const SHEETS = [340, 900, 1300]
/** Paper colours of the game, front and back. */
export const PAPERS = [
  ['#ebff00', '#fffdf2'],
  ['#ebff00', '#ffc400'],
  ['#fffdf2', '#ff4a3c'],
  ['#ff4a3c', '#ebff00'],
  ['#ebff00', '#17181a'],
  ['#fffdf2', '#ffc400'],
]

/** Numbers that repeat for the same seed. */
export function dice(seed) {
  let v = seed | 0
  return () => {
    v = (Math.imul(1664525, v) + 1013904223) | 0
    return (v >>> 0) / 4294967296
  }
}

/** Which cannons fire, and how full they are, when rover i crosses the line. */
export function salvo({ i, me, order, field }) {
  if (i !== me) return order === 1 ? [{ at: 0, side: 0, fill: 0.3 }] : []
  if (order === 1 && field > 1)
    return [
      { at: 0, side: -1, fill: 0.27 },
      { at: 0.09, side: 1, fill: 0.27 },
      { at: 0.62, side: 0, fill: 0.46 },
    ]
  // A better place gets more paper, everybody who arrives gets some.
  if (order === 1) return [{ at: 0, side: 0, fill: 0.9 }]
  if (order === 2)
    return [
      { at: 0, side: 0, fill: 0.45 },
      { at: 0.4, side: 0, fill: 0.25 },
    ]
  return [{ at: 0, side: 0, fill: order === 3 ? 0.5 : 0.22 }]
}

/**
 * The flight of many sheets. `floor(x, z)` is the height of the ground,
 * `road` tells the wind of the rovers.
 */
export function flight(count, floor) {
  const p = new Float32Array(count * 3)
  const v = new Float32Array(count * 3)
  const psi = new Float32Array(count) // direction of the long side
  const theta = new Float32Array(count) // turn around the long side
  const omega = new Float32Array(count)
  const drift = new Float32Array(count)
  const whirl = new Float32Array(count) // tumbling sheets have a sense of rotation
  const cover = new Float32Array(count) // seconds in the packed shot, out of the wind
  const ground = new Float32Array(count)
  const state = new Uint8Array(count) // 0 empty, 1 in the air, 2 on the ground
  let next = 0
  let flying = 0

  return {
    p,
    psi,
    theta,
    state,
    get flying() {
      return flying
    },
    clear() {
      state.fill(0)
      next = flying = 0
    },
    /** Shoot n sheets from a tube at `from` along `aim`. */
    shoot(from, aim, n, speed, random) {
      for (let k = 0; k < n; k++) {
        const i = next
        next = (next + 1) % count
        if (state[i] !== 1) flying++
        state[i] = 1
        // Sheets at the mouth of the tube leave first and fastest.
        const deep = random()
        const s = speed * (0.5 + 0.55 * deep) * (0.9 + 0.2 * random())
        const spread = 0.17
        const a = random() * TAU
        const r = Math.sqrt(random()) * spread
        const len = Math.hypot(aim[0], aim[1], aim[2])
        const ax = aim[0] / len
        const ay = aim[1] / len
        const az = aim[2] / len
        const flat = Math.hypot(ax, az) || 1
        const [ux, uz] = [az / flat, -ax / flat]
        const [wx, wy, wz] = [-ax * (ay / flat), flat, -az * (ay / flat)]
        const c = Math.cos(a) * r
        const q = Math.sin(a) * r
        p[i * 3] = from[0] + ax * deep * 0.12
        p[i * 3 + 1] = from[1] + ay * deep * 0.12
        p[i * 3 + 2] = from[2] + az * deep * 0.12
        v[i * 3] = (ax + ux * c + wx * q) * s
        v[i * 3 + 1] = (ay + wy * q) * s
        v[i * 3 + 2] = (az + uz * c + wz * q) * s
        psi[i] = random() * TAU
        theta[i] = random() * TAU
        omega[i] = (random() - 0.5) * 30
        drift[i] = (random() - 0.5) * 2.4
        whirl[i] = random() < 0.55 ? (random() < 0.5 ? -1 : 1) * (6 + 5 * random()) : 0
        cover[i] = 0.1 + 0.26 * random()
        ground[i] = -1e3
      }
    },
    /** Move everything by dt. `wind(x, y, z, out)` is the speed of the air. */
    step(dt, wind) {
      const air = [0, 0, 0]
      flying = 0
      for (let i = 0; i < count; i++) {
        if (!state[i]) continue
        const k = i * 3
        air[0] = air[1] = air[2] = 0
        wind?.(p[k], p[k + 1], p[k + 2], air)
        if (state[i] === 2) {
          // On the road. A strong wind lifts it.
          if (air[0] * air[0] + air[2] * air[2] < 1.4) continue
          state[i] = 1
          v[k] = v[k + 1] = v[k + 2] = 0
          omega[i] = (i % 2 ? 1 : -1) * 14
          p[k + 1] += 0.012
          air[1] += 1.6
        }
        flying++
        if (cover[i] > 0) cover[i] -= dt
        const hold = cover[i] > 0 ? 0.05 : 1
        const sp = Math.sin(psi[i])
        const cp = Math.cos(psi[i])
        const st = Math.sin(theta[i])
        const ct = Math.cos(theta[i])
        // Normal and short side of the sheet.
        const nx = -sp * st
        const nz = cp * st
        const tx = -sp * ct
        const tz = cp * ct
        const rx = v[k] - air[0]
        const ry = v[k + 1] - air[1]
        const rz = v[k + 2] - air[2]
        const speed = Math.sqrt(rx * rx + ry * ry + rz * rz)
        const vn = rx * nx + ry * ct + rz * nz
        const vt = rx * tx - ry * st + rz * tz
        // Drag, solved so that it never overshoots.
        const across = vn * (1 / (1 + 12 * hold * speed * dt) - 1)
        const along = 1 / (1 + 1.3 * hold * speed * dt) - 1
        v[k] += across * nx + (rx - vn * nx) * along
        v[k + 1] += across * ct + (ry - vn * ct) * along - G * dt
        v[k + 2] += across * nz + (rz - vn * nz) * along
        if (whirl[i]) {
          // A tumbling sheet carries itself to the side.
          const lift = 0.16 * omega[i] * hold * dt
          v[k] += -sp * ry * lift
          v[k + 2] += cp * ry * lift
          omega[i] += (whirl[i] * Math.min(2, speed) - omega[i]) * Math.min(1, 2.2 * dt)
          omega[i] += clamp(34 * vn * vt, -60, 60) * dt
        } else {
          omega[i] += clamp(170 * vn * vt, -420, 420) * hold * dt
          omega[i] /= 1 + (1.1 + 0.9 * speed) * dt
        }
        omega[i] = clamp(omega[i], -45, 45)
        theta[i] += omega[i] * dt
        psi[i] += drift[i] * Math.min(1.5, speed) * dt
        p[k] += v[k] * dt
        p[k + 1] += v[k + 1] * dt
        p[k + 2] += v[k + 2] * dt
        if (v[k + 1] < 0 && p[k + 1] < ground[i] + 0.9) {
          if (p[k + 1] < ground[i] + 0.06 || ground[i] < -900) ground[i] = floor(p[k], p[k + 2])
          if (p[k + 1] <= ground[i] + 0.004) {
            state[i] = 2
            p[k + 1] = ground[i] + 0.004 + (i % 64) * 6e-5
            // It lies on the side that was closer.
            theta[i] = ct >= 0 ? 0 : Math.PI
            omega[i] = 0
          }
        } else if (ground[i] < -900 && v[k + 1] < 0) ground[i] = floor(p[k], p[k + 2])
      }
    },
  }
}

const VERTEX = `
attribute vec4 place;  // where, direction of the long side
attribute vec4 sheet;  // turn, half width, half length, bend
attribute vec3 front;
attribute vec3 back;
varying vec3 n;
varying vec3 eye;
varying vec3 one;
varying vec3 two;
varying float foil;
void main(){
  float s=sin(place.w),c=cos(place.w),a=sin(sheet.x),b=cos(sheet.x);
  vec3 up=vec3(-s*a,b,c*a),side=vec3(-s*b,-a,c*b),axis=vec3(c,0.,s);
  // Paper is never quite flat. A bend above one means foil.
  foil=step(1.,sheet.w);
  float bend=sheet.w-foil;
  float x=position.x*2.;
  // Far away the sheets are drawn larger, or they would be dark dots of one pixel.
  float size=clamp(length(cameraPosition-place.xyz)*.2,1.,2.);
  vec3 p=place.xyz+(side*position.x*2.*sheet.y+axis*position.y*2.*sheet.z+up*(x*x-.5)*bend*sheet.y)*size;
  n=normalize(up-side*x*bend*1.6);
  vec4 q=viewMatrix*vec4(p,1.);
  eye=cameraPosition-p;
  one=front; two=back;
  gl_Position=sheet.y>0.&&q.z<-.2?projectionMatrix*q:vec4(2.,2.,2.,1.);
}`
const FRAGMENT = `
uniform vec3 sun;
uniform vec3 skyLight;
uniform vec3 sunLight;
varying vec3 n;
varying vec3 eye;
varying vec3 one;
varying vec3 two;
varying float foil;
void main(){
  vec3 m=normalize(n),e=normalize(eye);
  bool top=dot(m,e)>0.;
  if(!top) m=-m;
  vec3 c=top?one:two;
  float lit=dot(m,sun);
  // Thin paper lets most of the sun through, so its dark side glows too.
  vec3 light=skyLight*(1.+.3*m.y)+sunLight*(.12+max(0.,lit)+.75*max(0.,-lit));
  if(!top) light+=.25*c*sunLight*max(0.,-lit);
  float shine=pow(max(0.,dot(m,normalize(e+sun))),mix(30.,60.,foil));
  // Foil mirrors the sky and flashes when it faces the sun.
  float up=smoothstep(-.2,.6,reflect(-e,m).y);
  light=mix(light,skyLight*(.35+1.5*up),foil*.7);
  gl_FragColor=vec4(c*light+sunLight*shine*mix(.45,3.2,foil)*mix(vec3(1.),c+.2,foil),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const TUBE_V = `
varying vec3 n; varying vec3 tint;
attribute vec3 colour;
void main(){ n=mat3(modelMatrix)*mat3(instanceMatrix)*normal; tint=colour; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`
const TUBE_F = `
uniform vec3 sun; uniform vec3 skyLight; uniform vec3 sunLight;
varying vec3 n; varying vec3 tint;
void main(){
  vec3 m=normalize(n); if(!gl_FrontFacing) m=-m;
  gl_FragColor=vec4(tint*(skyLight*(.6+.4*m.y)+sunLight*max(0.,dot(m,sun))),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const REACH = 0.4 // length of a tube

/** A tube with a band and a black mouth, along +y. */
function tube(T, rgb) {
  const at = []
  const normal = []
  const colour = []
  const N = 12
  const yellow = rgb('#ebff00')
  const black = rgb('#17181a')
  const ring = (y0, r0, y1, r1, c, inward = false) => {
    for (let k = 0; k < N; k++) {
      const a = (k * TAU) / N
      const b = ((k + 1) * TAU) / N
      const A = [Math.cos(a), Math.sin(a)]
      const B = [Math.cos(b), Math.sin(b)]
      const corner = [
        [A, y0, r0],
        [A, y1, r1],
        [B, y1, r1],
        [A, y0, r0],
        [B, y1, r1],
        [B, y0, r0],
      ]
      for (const [d, y, r] of corner) {
        at.push(d[0] * r, y, d[1] * r)
        const slope = r0 === r1 ? 0 : y0 === y1 ? 1 : 0.4
        const s = inward ? -1 : 1
        normal.push(d[0] * (1 - slope) * s, slope, d[1] * (1 - slope) * s)
        colour.push(...c)
      }
    }
  }
  ring(0, 0.05, 0.1, 0.05, black)
  ring(0.1, 0.045, 0.31, 0.045, yellow)
  ring(0.31, 0.049, REACH, 0.049, black)
  ring(REACH, 0.049, REACH, 0.038, black)
  ring(REACH, 0.038, 0.2, 0.038, [0.004, 0.004, 0.005], true)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setAttribute('normal', new T.Attribute(new Float32Array(normal), 3))
  g.setAttribute('colour', new T.Attribute(new Float32Array(colour), 3))
  return g
}

/** Cannons and paper of one stage. `puff` draws the gas of a shot. */
export function confetti(T, stage, { sky, light, rgb, puff, height }) {
  const { track, root, quality } = stage
  const { sunDir } = stage.style
  const count = SHEETS[quality] ?? SHEETS[1]
  const o = track.sample(0)
  const right = [Math.cos(o.yaw), Math.sin(o.yaw)]
  const ahead = [Math.sin(o.yaw), -Math.cos(o.yaw)]
  const wide = o.width
  // Close to the line the road is nearly straight: metres along and across.
  const floor = (x, z) => {
    const dx = x - o.x
    const dz = z - o.z
    let s = dx * ahead[0] + dz * ahead[1]
    let d = dx * right[0] + dz * right[1]
    const c = track.sample(s)
    const nx = x - c.x
    const nz = z - c.z
    s += (nx * Math.sin(c.yaw) - nz * Math.cos(c.yaw)) * 0.9
    const at = track.sample(s)
    d = (x - at.x) * Math.cos(at.yaw) + (z - at.z) * Math.sin(at.yaw)
    if (Math.abs(d) <= at.width) return track.sample(s, d).y
    return height?.(x, z, s, d, at) ?? at.y - 0.4
  }
  const sheets = flight(count, floor)
  const uniforms = {
    sun: { value: sunDir },
    skyLight: { value: new T.V3(...sky) },
    sunLight: { value: new T.V3(...light) },
  }

  // ---- cannons ----
  const tubes = []
  for (const side of [-1, 1])
    for (const row of [-1, 1]) {
      const d = side * (wide + 0.34)
      const s = row * 0.17
      const lean = -side * 0.36
      const aim = [
        // One tube of each pair shoots towards the camera, which stands before the line.
        right[0] * lean + ahead[0] * (row < 0 ? -0.62 : 0.2),
        1,
        right[1] * lean + ahead[1] * (row < 0 ? -0.62 : 0.2),
      ]
      const len = Math.hypot(...aim)
      const edge = track.sample(s, side * wide).y
      const from = [
        o.x + right[0] * d + ahead[0] * s,
        edge - 0.02,
        o.z + right[1] * d + ahead[1] * s,
      ]
      tubes.push({ side, from, aim: aim.map(v => v / len), kick: 0 })
    }
  const barrel = tube(T, rgb)
  const metal = new T.Shader({
    vertexShader: TUBE_V,
    fragmentShader: TUBE_F,
    uniforms,
    side: 2,
  })
  const guns = new T.Instanced(barrel, metal, tubes.length)
  guns.name = 'Confetti cannons'
  guns.frustumCulled = false
  const matrix = new T.Matrix()
  const aimGuns = () => {
    tubes.forEach((t, k) => {
      const [x, y, z] = t.aim
      const f = Math.hypot(x, z)
      const back = t.kick * 0.07
      // Columns: side, along the tube, the third side, the place.
      const e = [z / f, 0, -x / f, 0, x, y, z, 0, -(x * y) / f, f, -(z * y) / f, 0]
      e.push(t.from[0] - x * back, t.from[1] - y * back, t.from[2] - z * back, 1)
      for (let n = 0; n < 16; n++) matrix.elements[n] = e[n]
      guns.setMatrixAt(k, matrix)
    })
    guns.instanceMatrix.needsUpdate = true
  }
  aimGuns()
  root.add(guns)

  // ---- paper ----
  const shape = new T.Geometry()
  const corner = []
  const index = []
  const cuts = quality ? 3 : 2
  for (let k = 0; k < cuts; k++)
    corner.push(k / (cuts - 1) - 0.5, -0.5, 0, k / (cuts - 1) - 0.5, 0.5, 0)
  for (let k = 0; k + 1 < cuts; k++) {
    const q = k * 2
    index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3)
  }
  shape.setAttribute('position', new T.Attribute(new Float32Array(corner), 3))
  shape.setIndex(new T.Attribute(new Uint16Array(index), 1))
  const add = (name, size) => {
    const a = new T.InstancedAttribute(new Float32Array(count * size), size)
    shape.setAttribute(name, a)
    return a
  }
  const place = add('place', 4)
  const sheet = add('sheet', 4)
  const front = add('front', 3)
  const back = add('back', 3)
  place.setUsage(35048)
  sheet.setUsage(35048)
  const pick = dice(track.id * 77 + 5)
  for (let k = 0; k < count; k++) {
    const pair = PAPERS[Math.floor(pick() * PAPERS.length)]
    front.setXYZ(k, ...rgb(pair[0]))
    back.setXYZ(k, ...rgb(pair[1]))
    // Strips of 2 to 3.5 cm, two to three times as long. Every fourth is foil.
    const w = 0.01 + 0.0075 * pick()
    const foil = pick() < 0.25 ? 1 : 0
    sheet.setXYZW(k, 0, 0, w * (1.8 + 1.3 * pick()), 0.12 + 0.55 * pick() + foil)
    sheet.array[k * 4 + 1] = 0
    corner[k] = w
  }
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const paper = new T.Instanced(shape, material, count)
  for (let k = 0; k < count; k++) paper.setMatrixAt(k, matrix.identity())
  paper.name = 'Confetti'
  paper.frustumCulled = false
  paper.visible = false
  root.add(paper)
  const widths = Float32Array.from({ length: count }, (_, k) => corner[k])

  let random = dice(1)
  let queue = []
  const crossed = new Set()
  let calm = 0

  function fire(shot) {
    for (const t of tubes) {
      if (shot.side && t.side !== shot.side) continue
      const n = Math.round((count * shot.fill) / (shot.side ? 2 : 4))
      const mouth = t.from.map((v, k) => v + t.aim[k] * REACH)
      // A wide road needs a longer shot.
      sheets.shoot(mouth, t.aim, n, 11.5 + wide * 1.1 + random() * 1.5, random)
      t.kick = 1
      puff?.(mouth, t.aim)
    }
    paper.visible = true
    calm = 0
  }
  const wake = Array.from({ length: 6 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, v: 0 }))
  let near = 0 // rovers that stir the air at the line
  const wind = (x, y, z, out) => {
    out[0] = 0.16
    out[2] = 0.09
    for (let k = 0; k < near; k++) {
      const c = wake[k]
      const dx = x - c.x
      const dz = z - c.z
      const r = (dx * dx + dz * dz) / 0.3 + ((y - c.y - 0.15) * (y - c.y - 0.15)) / 0.12
      if (r > 1) continue
      const push = (1 - r) * 0.55
      out[0] += c.vx * push + dx * c.v * 0.5
      out[1] += c.v * push * 0.22
      out[2] += c.vz * push + dz * c.v * 0.5
    }
  }
  function advance(cars, dt) {
    near = 0
    for (const c of cars) {
      const v = Math.hypot(c.vx || 0, c.vz || 0)
      if (v < 0.8 || near > 5 || Math.hypot(c.x - o.x, c.z - o.z) > 14) continue
      const w = wake[near++]
      w.x = c.x
      w.y = c.y
      w.z = c.z
      w.vx = c.vx
      w.vz = c.vz
      w.v = v
    }
    if (!sheets.flying && !near && !queue.length) return
    for (let left = dt; left > 1e-5; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60)
      for (const shot of queue) {
        shot.at -= h
        if (shot.at <= 0) fire(shot)
      }
      queue = queue.filter(q => q.at > 0)
      sheets.step(h, wind)
      for (const t of tubes) t.kick *= Math.exp(-h * 9)
    }
  }
  function show() {
    const { p, psi, theta, state } = sheets
    for (let k = 0; k < count; k++) {
      place.array[k * 4] = p[k * 3]
      place.array[k * 4 + 1] = p[k * 3 + 1]
      place.array[k * 4 + 2] = p[k * 3 + 2]
      place.array[k * 4 + 3] = psi[k]
      sheet.array[k * 4] = theta[k]
      sheet.array[k * 4 + 1] = state[k] ? widths[k] : 0
    }
    place.needsUpdate = sheet.needsUpdate = true
  }

  return {
    sheets,
    tubes,
    reset() {
      sheets.clear()
      crossed.clear()
      queue = []
      paper.visible = false
      for (const t of tubes) t.kick = 0
      aimGuns()
    },
    /** Every frame. `time` is the time of the race in seconds. */
    update(cars, me, time, dt) {
      let late = 0
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i]
        if (!car.finished || crossed.has(i)) continue
        crossed.add(i)
        const order = 1 + cars.filter(c => c.finished && c.finished < car.finished).length
        random = dice(Math.round(car.finished * 120) * 31 + i + 1)
        const shots = salvo({ i, me, order, field: cars.length })
        // After a jump in the replay the paper is already in the air or on the road.
        const ago = clamp(time - car.finished, 0, 6)
        for (const shot of shots) queue.push({ ...shot, at: shot.at + 1e-4 })
        if (shots.length && ago > 0.25) late = Math.max(late, ago)
      }
      if (!paper.visible && !queue.length) return
      const busy = queue.length || sheets.flying
      if (late) advance([], late)
      else if (dt > 0) advance(cars, Math.min(dt, 0.1))
      if (paper.visible && (busy || sheets.flying || calm < 2)) {
        calm = sheets.flying || queue.length ? 0 : calm + 1
        show()
        aimGuns()
      }
    },
    dispose() {
      for (const m of [paper, guns]) {
        m.removeFromParent()
        m.dispose()
      }
      for (const x of [shape, material, barrel, metal]) x.dispose()
    },
  }
}
