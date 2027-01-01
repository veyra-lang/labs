// What the wheels throw up: grains and clods, drops of water, powder, dust, smoke.
//
// The graphics card moves the pieces. A piece is written once, when it leaves the
// wheel, with its speed, its drag and the moment it lands. Its speed comes from
// the tread of the tire: a wheel that rolls lifts material, a wheel that spins
// throws it back, a wheel that slides ploughs it to the side.
import { WHEELS, burnt, hubAhead, hubRight } from './treads.mjs'

import { nearest } from './nearby.mjs'

const [SAND, MUD, SNOW, ICE, WET] = [3, 4, 5, 6, 7]
const DROP = 0
const CLOD = 1
const PUFF = 2
const G = 9.81
const DIG = {}
const CROWN = { kind: DROP, small: 0.004, large: 0.012, name: 'dirty' }
const LUMP = { kind: CLOD, small: 0.016, large: 0.03, name: 'snow' }
const round = wheel => wheel.radius ?? 0.105
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** Numbers of pieces and their share, by quality. */
const POOL = [420, 1300, 2200]
const SHARE = [0.45, 1, 1.5]

/**
 * How the tread moves against the ground under one wheel, in metres a second:
 * `spin` forward is wheel spin, `across` is the slide to the right.
 * `work` says how much ground is moved: load times the ways to move it.
 */
export function dig(speed, roll, skew, load, out = {}) {
  const along = speed * Math.cos(skew)
  const across = speed * Math.sin(skew)
  const spin = roll - along
  const slide = Math.hypot(spin, across)
  out.along = along
  out.across = across
  out.spin = spin
  out.slide = slide
  out.work = load * (Math.abs(roll) * 0.3 + slide)
  return out
}

/** Seconds until a piece with drag k falls from y to the floor. The floor may slope. */
export function fall(y, vy, k, floor, slope = 0) {
  const end = -G / k
  let t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * Math.max(0, y - floor)))) / G
  t = Math.max(0.02, t)
  for (let n = 0; n < 4; n++) {
    const f = Math.exp(-k * t)
    const h = y + end * t + ((vy - end) * (1 - f)) / k - floor - slope * t
    const v = end + (vy - end) * f - slope
    if (v > -0.05) t += 0.05
    else t -= h / v
    t = clamp(t, 0.01, 4)
  }
  return t
}

// The list is used again for every wheel, so a frame leaves no garbage.
const LIST = Array.from({ length: 8 }, () => ({ kind: 0, many: 0, small: 0, large: 0, name: '' }))
let used = 0
function put(kind, many, small, large, name) {
  const to = LIST[used++]
  to.kind = kind
  to.many = many
  to.small = small
  to.large = large
  to.name = name
}

/**
 * Pieces per second and what they are, for a wheel on a surface. Fills LIST and
 * returns how many kinds there are. Colours: sand, mud, snow, water, dirty
 * water, smoke, dust, mist.
 */
export function mix(surface, d, mud, snow, rubber, depth, deep, bank) {
  used = 0
  const v = Math.abs(d.along) + Math.abs(d.across)
  const w = d.work
  if (surface === SAND) {
    put(CLOD, 26 * w, 0.0025, 0.0065, 'sand')
    put(PUFF, 1.1 * w + 2.6 * d.slide, 0.05, 0.15, 'dust')
  } else if (surface === MUD) {
    const dry = clamp(1 - depth / 5)
    put(CLOD, 15 * w * (0.35 + 0.65 * dry), 0.004, 0.015, 'mud')
    put(DROP, 9 * w, 0.003, 0.007, 'dirty')
    if (depth > 0) put(DROP, clamp(depth / 9) * v * v * 2.4, 0.004, 0.01, 'dirty')
  } else if (surface === SNOW) {
    // The deeper the snow, the more of it a wheel has to move away.
    const more = 0.35 + 16 * deep
    put(CLOD, 15 * w * more, 0.003, 0.009 + 0.07 * deep, 'snow')
    put(
      PUFF,
      (0.9 * w + 3 * d.slide + (v * Math.max(0, deep - 0.03)) / 0.02) * more,
      0.05,
      0.13 + deep,
      'snow',
    )
  } else if (surface === ICE) {
    // Only a sliding tire scrapes ice.
    put(CLOD, 24 * d.slide, 0.0015, 0.0045, 'snow')
    put(PUFF, 2.2 * Math.max(0, d.slide - 0.6), 0.03, 0.08, 'snow')
  } else if (surface === WET) {
    put(DROP, 1.5 * v * v * (0.3 + 0.7 * clamp(w / 2)), 0.0025, 0.0065, 'water')
    // The tread tears the water into mist, a fan that grows with speed.
    if (v > 1) put(PUFF, (v - 1) * 2.1, 0.035, 0.11, 'mist')
  }
  if (bank > 0) {
    // The wheel tears the snow bank open: lumps and a cloud.
    put(CLOD, 34 * bank * v, 0.006, 0.034, 'snow')
    put(PUFF, 7 * bank * v, 0.08, 0.2, 'snow')
  }
  if (surface < SAND || surface > ICE) {
    // A dirty tire cleans itself on hard road, faster at speed.
    if (mud > 0.12) put(CLOD, mud * v * 3.2, 0.003, 0.011, 'mud')
    if (snow > 0.12) put(CLOD, snow * v * 3.2, 0.003, 0.01, 'snow')
    if (rubber > 0.3 && surface !== WET) put(PUFF, (rubber - 0.3) * 34, 0.045, 0.1, 'smoke')
  }
  return used
}

const VERTEX = `
attribute vec4 born;   // where and when
attribute vec4 fling;  // speed, time until it lands or fades
attribute vec4 look;   // size, kind, seed, drag
attribute vec4 paint;  // colour, strength
uniform float now;
uniform vec3 sun;
varying vec2 st;
varying vec4 tone;
varying vec4 way;      // kind, seed, age from 0 to 1, near the camera
varying vec3 sunSide;
void main(){
  float age=now-born.w,kind=look.y,k=look.w,life=fling.w;
  float rest=kind==1.?life+.5+1.6*look.z:life;
  st=position.xy*2.;
  tone=paint;
  if(age<0.||age>rest){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float t=min(age,life),f=exp(-k*t);
  vec3 end=kind==2.?vec3(0.,.10+.12*look.z,0.):vec3(0.,-${G}/k,0.);
  vec3 p=born.xyz+end*t+(fling.xyz-end)*(1.-f)/k;
  vec3 v=end+(fling.xyz-end)*f;
  vec4 eye=viewMatrix*vec4(p,1.);
  float near=smoothstep(.16,.5,-eye.z);
  float size=look.x;
  vec2 at=position.xy;
  if(kind==0.){
    // A drop is a short streak along its way.
    vec2 dir=(viewMatrix*vec4(v,0.)).xy;
    float l=length(dir);
    dir=l>.01?dir/l:vec2(0.,1.);
    at=vec2(at.x*size*.7,at.y*size*(1.4+min(7.,l*1.1)));
    at=vec2(at.x*dir.y+at.y*dir.x,at.y*dir.y-at.x*dir.x);
  } else {
    float turn=look.z*6.283+(kind==1.?(look.z-.5)*30.*t:(look.z-.5)*1.2*t);
    if(kind==2.) size*=1.+4.2*(1.-exp(-2.2*age));
    else size*=age>life?.92*smoothstep(rest,rest-.3,age):1.;
    float c=cos(turn),s=sin(turn);
    at=mat2(c,s,-s,c)*at*size;
  }
  eye.xy+=at*2.;
  sunSide=normalize((viewMatrix*vec4(sun,0.)).xyz);
  if(kind!=0.){
    float turn=look.z*6.283+(kind==1.?(look.z-.5)*30.*t:(look.z-.5)*1.2*t);
    sunSide.xy=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*sunSide.xy;
  }
  way=vec4(kind,look.z,clamp(age/life,0.,1.),near);
  gl_Position=projectionMatrix*eye;
}`

const FRAGMENT = `
uniform sampler2D cloud;
uniform vec3 skyLight;
uniform vec3 sunLight;
varying vec2 st;
varying vec4 tone;
varying vec4 way;
varying vec3 sunSide;
void main(){
  float r=length(st),a;
  vec3 c=tone.rgb;
  if(way.x<.5){
    a=smoothstep(1.,.35,r)*tone.a*(1.-way.z*way.z*.5);
    float high=smoothstep(.55,.0,length(st-vec2(.12,.25)));
    // Clear water mirrors the sky. Muddy drops are as dark as the wet ground.
    float clear=smoothstep(.85,.6,tone.a);
    c=c*(skyLight*.7+sunLight*.18)*(.75+.25*clear)+(skyLight*.5+sunLight*.5)*high*mix(.012,.42,clear);
  } else if(way.x<1.5){
    // A lump with a broken outline.
    float ang=atan(st.y,st.x);
    float rim=.80+.11*sin(ang*3.+way.y*40.)+.08*sin(ang*7.+way.y*91.);
    a=smoothstep(rim,rim-.18,r);
    vec3 n=vec3(st/rim,sqrt(max(0.,1.-r*r/(rim*rim))));
    c*=skyLight*(.62+.38*n.z)+sunLight*max(0.,dot(n,sunSide));
    c*=.72+.5*fract(way.y*17.3);
  } else {
    float soft=texture2D(cloud,st*.17+way.y*vec2(3.7,8.1)).g*.6+texture2D(cloud,st*.36-way.y*vec2(5.1,2.3)).r*.4;
    a=smoothstep(1.,.15,r+(.55-soft)*.95);
    a*=tone.a*smoothstep(0.,.06,way.z)*pow(1.-way.z,1.6);
    vec3 n=normalize(vec3(st,.8));
    c*=skyLight+sunLight*(.38+.45*max(0.,dot(n,sunSide)));
  }
  a*=way.w;
  if(a<.004) discard;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*a,a);
}`

/**
 * One draw call for everything the wheels of all rovers throw up.
 * `wet(x, z)` tells the depth of a puddle in millimetres, `splash` is called
 * when a wheel runs into one.
 */
export function spray(
  T,
  scene,
  quality,
  camera,
  { cloud, sun, sky, light, paints, wet, deep, bank, splash, seconds },
) {
  const size = POOL[quality]
  const share = SHARE[quality]
  const shape = new T.Geometry()
  const quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]
  shape.setAttribute('position', new T.Attribute(new Float32Array(quad), 3))
  shape.setIndex(new T.Attribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1))
  const names = ['born', 'fling', 'look', 'paint']
  const parts = names.map(name => {
    const a = new T.InstancedAttribute(new Float32Array(size * 4), 4)
    a.setUsage(35048)
    shape.setAttribute(name, a)
    return a
  })
  const [born, fling, look, paint] = parts.map(p => p.array)
  born.fill(-1e4)
  const now = { value: 0 }
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      now,
      cloud: { value: cloud },
      sun: { value: sun },
      skyLight: { value: new T.V3(...sky) },
      sunLight: { value: new T.V3(...light) },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  })
  const mesh = new T.Instanced(shape, material, size)
  const one = new T.Matrix()
  for (let k = 0; k < size; k++) mesh.setMatrixAt(k, one)
  mesh.name = 'Wheel spray'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  scene.add(mesh)

  let next = 0
  let fresh = 0
  let full = false
  let replaying = false
  let seed = 17032
  const close = nearest(6, 26)
  let debt = new Float32Array(6 * WHEELS * 4)
  let air = new Float32Array(6 * WHEELS)
  let under = new Float32Array(6 * WHEELS)
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }

  function write(x, y, z, vx, vy, vz, kind, size0, colour, strength, floor, slope, late, hang = 1) {
    const k = kind === PUFF ? 2.6 + 1.6 * random() : kind === DROP ? 1.1 : 0.7
    const life = kind === PUFF ? hang * (0.55 + 0.75 * random()) : fall(y, vy, k, floor, slope)
    const i = next * 4
    next = (next + 1) % size
    fresh++
    born[i] = x
    born[i + 1] = y
    born[i + 2] = z
    born[i + 3] = now.value - late
    fling[i] = vx
    fling[i + 1] = vy
    fling[i + 2] = vz
    fling[i + 3] = life
    look[i] = size0
    look[i + 1] = kind
    look[i + 2] = random()
    look[i + 3] = k
    paint[i] = colour[0]
    paint[i + 1] = colour[1]
    paint[i + 2] = colour[2]
    paint[i + 3] = strength
  }

  /** One piece from the tread of wheel w. `kick` adds a push to all sides. */
  function piece(car, wheel, w, d, entry, late, kick = 0, wading = false) {
    const { kind, small, large, name } = entry
    const radius = round(wheel)
    const hub = hubRight(wheel, w)
    const side = Math.sign(hub) || 1
    const cy = Math.cos(car.yaw)
    const sy = Math.sin(car.yaw)
    // The tire lets go somewhere on its way up behind the contact.
    const free = 0.12 + 1.15 * random() ** 1.6
    const roll = d.along + d.spin
    const hold = 0.4 + 0.5 * random()
    // Under the body there is no room to fly high.
    const room = w < car.wheels.length - 2 ? 0.45 : 1
    let forward = d.along - roll * Math.cos(free) * (0.55 + 0.45 * hold)
    let up = Math.abs(roll) * Math.sin(free) * hold * room
    let right = (random() - 0.5) * (0.3 + 0.16 * Math.abs(roll)) + side * 0.05 * Math.abs(roll)
    // A sliding wheel pushes a wave of ground ahead of it.
    right += d.across * (0.25 + 0.75 * random())
    up += Math.abs(d.across) * (0.12 + 0.45 * random())
    if (wading && name === 'dirty') {
      // Water leaves a narrow gap: sideways, low and fast.
      right += side * Math.abs(d.along) * (0.18 + 0.4 * random())
      up += Math.abs(d.along) * 0.22 * random()
    }
    if (kick) {
      const a = random() * Math.PI * 2
      forward += Math.cos(a) * kick
      right += Math.sin(a) * kick
      up += kick * (0.4 + 0.9 * random())
    }
    const back = radius * Math.sin(free)
    const px = hub + (random() - 0.5) * 0.07
    const pz = back - hubAhead(wheel, w)
    const floor = wheel.contactY ?? car.y
    const y = floor + 0.012 + radius * (1 - Math.cos(free)) * room
    if (kind === PUFF) {
      forward = d.along * 0.22 + forward * 0.25
      right *= 0.4
      up = 0.15 + up * 0.22
    }
    const vx = forward * sy + right * cy
    const vz = -forward * cy + right * sy
    const x = car.x + px * cy - pz * sy - (car.vx || 0) * late
    const z = car.z + px * sy + pz * cy - (car.vz || 0) * late
    const slope = (wheel.bank || 0) * right - (wheel.grade || 0) * -forward
    const s = small + (large - small) * random() ** 1.7
    const strength =
      kind === PUFF
        ? name === 'smoke'
          ? 0.34
          : name === 'mist'
            ? 0.1
            : 0.3
        : name === 'water'
          ? 0.55
          : 0.92
    write(
      x,
      y,
      z,
      vx,
      up,
      vz,
      kind,
      s,
      paints[name],
      strength,
      floor,
      slope,
      late,
      name === 'dust' ? 1.7 : 1,
    )
  }

  function send() {
    if (!fresh) return
    const count = full ? size : Math.min(size, fresh)
    full = false
    const from = (next - count + size) % size
    for (const p of parts) {
      if (p.updateRanges.length > 6) p.clearUpdateRanges()
      if (count === size) p.clearUpdateRanges()
      else {
        const first = Math.min(count, size - from)
        p.addUpdateRange(from * 4, first * 4)
        if (count > first) p.addUpdateRange(0, (count - first) * 4)
      }
      p.needsUpdate = true
    }
    fresh = 0
  }

  function reset() {
    born.fill(-1e4)
    for (const p of parts) {
      p.clearUpdateRanges()
      p.needsUpdate = true
    }
    debt.fill(0)
    air.fill(0)
    under.fill(0)
    next = fresh = 0
    seed = 17032
    full = true
  }

  const api = {
    mesh,
    reset,
    /** The gas of a shot, from a point along a direction. */
    gas(from, aim) {
      for (let k = 0; k < 9; k++) {
        const v = 1.2 + 5 * random()
        const side = () => (random() - 0.5) * 0.9
        const [vx, vy, vz] = aim.map(a => a * v + side())
        write(...from, vx, vy, vz, PUFF, 0.05 + 0.05 * random(), paints.smoke, 0.26, -1e3, 0, 0)
      }
      send()
    },
    get count() {
      let n = 0
      for (let k = 0; k < size; k++) if (now.value - born[k * 4 + 3] < fling[k * 4 + 3]) n++
      return n
    },
    set visible(v) {
      mesh.visible = v
    },
    // Render a bounded contact window on a cut. One GPU upload includes
    // newly emitted pieces and clears all particles from the previous shot.
    // Replays follow simulation seconds, independent of video FPS and rate.
    review({ samples, cars, focus, step, at }) {
      replaying = true
      try {
        if (samples) {
          reset()
          now.value = 0
          for (let i = 0; i < samples.length; i++) {
            const point = samples[i]
            if (i) advance(point.cars, 0, (point.at - samples[i - 1].at) / 120)
          }
          // Contact pressure belongs to the newly selected wheel, not the
          // rover that happened to occupy index zero while seeding.
          if (focus && focus * WHEELS < air.length) {
            for (const [buffer, stride] of [
              [debt, 4],
              [air, 1],
              [under, 1],
            ]) {
              buffer.copyWithin(focus * WHEELS * stride, 0, WHEELS * stride)
              buffer.fill(0, 0, WHEELS * stride)
            }
          }
        }
        if (at > 0) advance(cars, focus, step)
        send()
      } finally {
        replaying = false
      }
    },
    update(cars, me, dt) {
      if (dt <= 0) return
      if (dt > 0.2) reset()
      dt = Math.min(replaying ? 0.18 : 0.06, dt)
      now.value += dt
      const eye = camera.position
      const slots = cars.length > 6 ? close(cars, me, eye, seconds?.()) : null
      // A jumping wheel keeps its own debt when two drivers swap places.
      if (cars.length * WHEELS > air.length) {
        const n = cars.length * WHEELS
        debt = new Float32Array(n * 4)
        air = new Float32Array(n)
        under = new Float32Array(n)
      }
      for (let lane = 0; lane < (slots?.length ?? cars.length); lane++) {
        const i = slots ? slots[lane] : lane
        const car = cars[i]
        const away = Math.hypot(car.x - eye.x, car.z - eye.z)
        if (away > 26) continue
        const weight =
          share * (i === me ? (replaying ? 1.35 : 1) : 0.8) * clamp(5 / Math.max(1, away))
        const speed = Math.hypot(car.vx || 0, car.vz || 0) || Math.abs(car.speed)
        const skew =
          speed > 0.3 && car.vx !== undefined
            ? Math.atan2(
                (car.vx * Math.cos(car.yaw) + car.vz * Math.sin(car.yaw)) / speed,
                (car.vx * Math.sin(car.yaw) - car.vz * Math.cos(car.yaw)) / speed,
              )
            : 0
        for (let w = 0; w < car.wheels.length && w < WHEELS; w++) {
          const wheel = car.wheels[w]
          const n = i * WHEELS + w
          if (wheel.load < 0.04) {
            air[n] += dt
            continue
          }
          const roll = Number.isFinite(wheel.omega)
            ? wheel.omega * round(wheel)
            : speed * Math.cos(skew)
          const d = dig(speed, roll, skew - (wheel.turn || 0), Math.min(1.6, wheel.load), DIG)
          const cy = Math.cos(car.yaw)
          const sy = Math.sin(car.yaw)
          const side = hubRight(wheel, w)
          const pz = -hubAhead(wheel, w)
          const x = car.x + side * cy - pz * sy
          const z = car.z + side * sy + pz * cy
          const depth = wheel.surface === MUD && wet ? wet(x, z) : 0
          const hit = air[n] > 0.07 ? Math.min(1.6, air[n] * 5) : 0
          air[n] = 0
          const snow = wheel.surface === SNOW && deep ? deep(car, w) : 0.04
          const rubber = burnt(speed, roll, skew - (wheel.turn || 0), wheel.load, wheel.surface)
          const torn = bank && speed > 0.8 ? bank(car, w) : 0
          const kinds = mix(
            wheel.surface,
            d,
            wheel.mud || 0,
            wheel.snow || 0,
            // Gentle scrubbing by a travelling tyre does not make a
            // smoke plume. Hard drifts still burn rubber on a dry road.
            replaying && d.slide < 1.8 ? 0 : rubber,
            depth,
            snow,
            torn,
          )
          // Into a puddle: the faster, the larger the crown of water.
          if (depth > 0.6 && under[n] <= 0 && speed > 0.8) {
            const many = Math.min(26, (3 + speed * 2.4) * Math.min(1, depth / 5) * weight)
            for (let q = 0; q < many; q++) piece(car, wheel, w, d, CROWN, 0, 0.35 + speed * 0.22)
            splash?.(x, z, Math.min(1, speed / 6))
          }
          under[n] = depth
          for (let e = 0; e < kinds; e++) {
            const entry = LIST[e]
            const slot = n * 4 + Math.min(3, e)
            debt[slot] += entry.many * weight * dt + hit * weight * (entry.kind === PUFF ? 2 : 9)
            const many = Math.min(entry.kind === PUFF ? 4 : 14, Math.floor(debt[slot]))
            debt[slot] -= Math.floor(debt[slot])
            for (let q = 0; q < many; q++)
              piece(car, wheel, w, d, entry, (dt * (q + 0.5)) / many, hit, depth > 0)
          }
          // A lump of snow falls out of the wheel arch.
          if (wheel.shed > 0.2 && random() < Math.min(1, wheel.shed * dt * 14))
            piece(car, wheel, w, d, LUMP, 0)
        }
      }
      if (!replaying) send()
    },
    dispose() {
      mesh.removeFromParent()
      shape.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
  // Keep the original contact emitter. The live pass can be wrapped by
  // weather; history already sampled the weather at each earlier tick.
  const advance = api.update
  return api
}
