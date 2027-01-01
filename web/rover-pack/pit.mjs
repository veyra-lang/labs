// The view of the garage: how the rover turns, where the camera stands, the
// lights that a trail and an underglow throw on the floor, and the pennant.
// The camera orbits each parked chassis and rides a single rail in the shop.
import { whip, pennants } from './whip.mjs'
import { parking } from './parked.mjs'
import { displayCamera } from './bay-frame.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const near = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from))
const ease = t => 1 - (1 - t) ** 3
export const GLIDE = 0.7 // seconds from one view to the next

// see: which side faces the camera, in degrees. 0 = the nose, 90 = the right
// side, 180 = the tail. far: distance, high: camera height, aim: height of the middle.
export const VIEWS = {
  turbine: { see: 152, far: 2.5, high: 0.7, aim: 0.4 },
  tank: { see: 140, far: 2.55, high: 0.98, aim: 0.45 },
  intake: { see: -28, far: 2.6, high: 1.02, aim: 0.46 },
  engine: { see: -52, far: 2.6, high: 0.95, aim: 0.46 },
  gears: { see: -82, far: 2.75, high: 0.42, aim: 0.38 },
  springs: { see: -64, far: 2.8, high: 0.34, aim: 0.42 },
  wheels: { see: -58, far: 3.1, high: 0.4, aim: 0.42 },
  wing: { see: 132, far: 2.85, high: 0.86, aim: 0.5 },
  kit: { see: -40, far: 2.8, high: 0.5, aim: 0.44 },
  frame: { see: -58, far: 2.8, high: 0.8, aim: 0.47 },
  nose: { see: -24, far: 2.3, high: 0.42, aim: 0.36 },
  shell: { see: -62, far: 2.7, high: 0.85, aim: 0.46 },
  lights: { see: -20, far: 2.6, high: 0.6, aim: 0.48 },
  lidar: { see: -34, far: 2.6, high: 0.95, aim: 0.6 },
  tires: { see: -56, far: 2.9, high: 0.34, aim: 0.42 },
  trail: { see: 128, far: 3.5, high: 0.95, aim: 0.25 },
  glow: { see: -46, far: 3, high: 0.5, aim: 0.3 },
  flag: { see: -12, far: 1.75, high: 1.12, aim: 1.02 },
  horn: { see: -20, far: 2.9, high: 0.55, aim: 0.42 },
  rover: { see: -36, far: 3.16, high: 0.94, aim: 0.455 },
  repair: { see: -140, far: 2.9, high: 0.8, aim: 0.42 },
}

const FLAT_V = `
varying vec2 st;
void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
// Light on a floor that is a photograph: add colour, cover nothing.
const POOL_F = `
varying vec2 st; uniform vec3 colour; uniform float power;
void main(){
  vec2 p=(st-.5)*vec2(1.55,1.95);
  // The light comes from tubes along the edges of the belly.
  vec2 d=max(abs(p)-vec2(.2,.36),0.); float r=length(d);
  float a=pow(max(0.,1.-r/.5),2.4);
  // Under the middle of the belly it is darker than under the tubes.
  a*=mix(.45,1.,smoothstep(.25,1.,max(abs(p.x)/.2,abs(p.y)/.36)));
  gl_FragColor=vec4(colour*a*power*.8,a*power*.06);
  #include <colorspace_fragment>
}`
const TRAIL_F = `
varying vec2 st; uniform vec3 colour; uniform vec3 colour2; uniform float power; uniform float clock;
float hash(vec2 n){ return fract(sin(dot(n,vec2(91.7,37.3)))*4375.85); }
float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y); }
void main(){
  float along=1.-st.y;
  // Fire that streams away: a hot line under the wheel that sways, spreads and
  // tears into tongues further back.
  float loose=smoothstep(.02,.45,along);
  float big=noise(vec2(st.x*3.,along*5.-clock*5.2)); float small=noise(vec2(st.x*9.,along*17.-clock*11.));
  float side=abs(st.x-.5+(noise(vec2(along*6.-clock*4.,3.))-.5)*.3*loose)*2.;
  float wide=mix(.28,.95,smoothstep(.0,.5,along)); float e=clamp(1.-side/wide+(big-.5)*.7*loose,0.,1.);
  float torn=mix(1.,smoothstep(.22,.78,big*.6+small*.4)*1.5,loose);
  float a=(pow(e,1.6)*.8+pow(e,6.)*.8*(1.-along))*torn*pow(1.-along,.95)*smoothstep(0.,.025,along);
  // Sparks fly inside the stream.
  vec2 cell=vec2(st.x*11.,along*30.-clock*17.); vec2 id=floor(cell);
  float spark=step(.93,hash(id))*smoothstep(.34,.06,length(fract(cell)-.5))*(1.-along)*smoothstep(.02,.3,e)*loose;
  vec3 c=mix(colour,colour2*1.5,smoothstep(.08,.5,along));
  c=mix(c,vec3(1.),clamp(pow(e,8.)*.45*(1.-along)+spark*.5,0.,1.));
  a+=spark*.8;
  gl_FragColor=vec4(c*a*power*1.7,a*power*.2);
  #include <colorspace_fragment>
}`

export function pit(host, pack) {
  const { T } = host
  const flag = whip()
  const display = displayCamera(host)
  const bays = parking(host, pack)
  // ---- where the camera and the rover are ----
  let name = 'garage'
  let now = null // the numbers of the camera
  let from = null
  let to = null
  let t = 1
  let finalShot = false
  let wasTall = null
  let fresh = true // a new view: its numbers come with the next picture
  let auto = true // the rover turns by itself until the player takes it
  let yaw = 0
  let yawFrom = 0
  let yawTo = 0
  let place = null
  // ---- lights ----
  let lights = null
  let looks = { trail: null, glow: null }
  const power = { trail: 0, glow: 0 }
  let shine = 0
  let plain = null
  let clock = 0
  let stale = true
  let ticks = null

  const rgb = hex => {
    const c = new T.Color(hex)
    return [c.r, c.g, c.b]
  }

  function build() {
    const make = (w, h, fragmentShader, uniforms) => {
      const mesh = new T.Mesh(
        new T.Plane(w, h),
        new T.Shader({
          vertexShader: FLAT_V,
          fragmentShader,
          uniforms: { power: { value: 0 }, colour: { value: new T.V3() }, ...uniforms },
          transparent: true,
          premultipliedAlpha: true,
          depthWrite: false,
          blending: 2,
          side: 2,
          fog: false,
          toneMapped: false,
        }),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.renderOrder = -3
      return mesh
    }
    const root = new T.Group()
    root.name = 'Lights of the garage'
    const pool = make(1.55, 1.95, POOL_F, {})
    pool.position.y = 0.006
    root.add(pool)
    const trails = [-0.235, 0.235].map(x => {
      const m = make(0.36, 2, TRAIL_F, { colour2: { value: new T.V3() }, clock: { value: 0 } })
      m.position.set(x, 0.012, 0.31 + 1)
      root.add(m)
      return m
    })
    lights = { root, pool, trails }
  }

  const self = {
    room: bays.open,
    detach: bays.detach,
    park(list, id, stock) {
      bays.select(list, id, stock)
      if (name === 'rover') self.go('rover')
    },
    /** A screen of the game opens. Returns where the rover stands turned. */
    enter(mode, before, at) {
      if (!VIEWS[mode]) pack.garage?.rest?.()
      self.go(mode, at)
      if (!before) from = now = null
      return at
    },
    /** Draw the next picture even if nothing moves. */
    redraw() {
      stale = true
    },
    /** Turn to a view by its name: one of VIEWS or a screen of the game. */
    go(where, at = yaw) {
      name = where
      from = now
      yawFrom = yaw = at
      t = 0
      fresh = auto = true
    },
    get view() {
      return name
    },
    get yaw() {
      return yaw
    },
    /** fn({ tall, wide }) -> { x, y, zoom }: where a screen wants the rover on the picture. */
    frame(fn) {
      place = fn
      fresh = true
      from = now
      t = 0
    },
    /** fn(dt) -> true while a screen moves something of its own. */
    ticker(fn) {
      ticks = fn
    },
    /** The player takes the rover: it stops turning by itself. */
    grab() {
      auto = false
    },
    /** Called for every picture with the turn of the rover; returns the new one. */
    turn(b, dt) {
      yaw = b
      if (fresh) return b
      if (t < 1) {
        t = host.settings().reduced ? 1 : Math.min(1, t + dt / GLIDE)
        // turn() runs before the renderer checks gliding. Do not lose the
        // last frame, especially when reduced motion takes the whole step.
        finalShot = t === 1
      }
      if (auto) {
        yaw = yawFrom + (yawTo - yawFrom) * ease(t)
        if (t === 1) auto = false
      }
      return yaw
    },
    /** The numbers of the camera: distance, height, aim, angle, x, y, lens. */
    shot(mode, tall, shape, was) {
      if (mode.startsWith('edit-')) return was
      const [far, high, aim, angle, x, y, lens] = was
      const { back = 1, up = 0 } = pack.garage?.view?.() ?? {}
      const end = name === 'rover' && bays.first && !tall && shape > 1.32 && !pack.touch?.handheld
      const look = VIEWS[name] && (pack.garage?.look?.(name) ?? VIEWS[name])
      to = look
        ? {
            far: look.far * back,
            high: look.high + up,
            aim: look.aim + up * 0.6,
            angle: 0.662,
            x,
            y,
            lens: 23.8,
          }
        : { far, high, aim, angle, x, y, lens }
      if (look) {
        const put = place?.({ tall, wide: shape, look, pose: to, name }) ?? {}
        to.x = put.x ?? x
        to.y = put.y ?? y
        if (name === 'rover' && tall) to.y -= 0.024
        to.lens = put.lens ?? lens / (put.zoom ?? 1)
        // Let the leading corner of the second bay clear the right panel.
        // The other positions already show their neighbour on the far side.
        if (end) {
          to.x -= 0.02
          to.lens *= 1.07
        }
      }
      if (mode === 'home' && pack.touch?.handheld) {
        if (tall) {
          // Keep the flag below the wordmark and the wheels above Race now.
          to.x = 0.5
          to.y = pack.touch.home?.y ?? 0.45
          to.lens = Math.max(lens, pack.touch.home?.lens ?? 46)
        } else {
          to.x = 0.704
          to.y = 0.525
          to.lens = Math.max(lens, 26, 40 / shape)
        }
      }
      if (mode === 'garage' && bays.active) {
        to.angle = 0.805
        to.high = 0.67
      }
      if (mode === 'garage' && tall && pack.touch?.handheld) {
        to.y = 0.43
        to.lens = Math.max(lens, innerHeight < 680 ? 54 : 44)
      }
      if (mode === 'home' || mode === 'garage') Object.assign(to, display(mode, tall, to))
      if (fresh) {
        fresh = false
        // The nose looks along yaw 0 and the camera stands at -angle from it.
        yawTo = look
          ? near(yawFrom, -to.angle - ((look.see - (end ? 10 : 0)) * Math.PI) / 180)
          : near(yawFrom, 0)
        if (!from) {
          from = to
          t = 1
        }
      }
      // The starting position of a glide is in the old screen coordinates.
      if (host.settings().reduced || (wasTall !== null && wasTall !== tall)) t = 1
      wasTall = tall
      finalShot = false
      const k = ease(t)
      now = {}
      for (const key of Object.keys(to)) now[key] = from[key] + (to[key] - from[key]) * k
      return [now.far, now.high, now.aim, now.angle, now.x, now.y, now.lens]
    },
    /** True while the camera moves. */
    get gliding() {
      return fresh || t < 1 || finalShot
    },
    /** Once a picture, also when nothing is drawn. True when something moves. */
    step(b, dt, x) {
      clock = (clock + dt) % 1000
      const travel = bays.step(dt)
      let moves = flag.step({ yaw: bays.active ? 0 : b }, dt) || self.gliding || auto || travel
      const kit = host.stage()?.model?.kit
      for (const key of ['trail', 'glow']) {
        const before = power[key]
        power[key] = clamp(before + (looks[key] ? dt * 5 : -dt * 4))
        if (power[key] !== before) moves = true
      }
      if (power.trail > 0) {
        moves = true
        for (const w of x.wheels) w.spin = ((w.spin || 0) + dt * 46 * power.trail) % TAU
      }
      if (shine > 0) {
        shine = Math.max(0, shine - dt / 0.6)
        moves = true
      }
      // The pennant beats and waves.
      if (pack.flag?.idle(dt, host.stage()?.model)) moves = true
      if (stale) moves = true
      stale = false
      if (ticks?.(dt)) moves = true
      return moves || !!kit?.live
    },
    /** Before the rover is drawn. */
    pose(x) {
      x.steer = 0
      bays.pose(x)
      flag.wear(x)
    },
    draw(scene, sun) {
      bays.draw(scene, sun, now, yaw, name, clock)
      if (lights) {
        if (lights.root.parent !== scene) scene.add(lights.root)
        lights.root.position.x = bays.x
        lights.root.rotation.y = bays.active ? 0 : -yaw
        lights.pool.visible = power.glow > 0
        lights.pool.material.uniforms.power.value = power.glow
        for (const m of lights.trails) {
          m.visible = power.trail > 0
          m.material.uniforms.power.value = power.trail
          m.material.uniforms.clock.value = clock
        }
      }
      if (shine > 0) {
        plain ??= sun.intensity
        sun.intensity = plain * (1 + 1.2 * shine * shine)
      } else if (plain !== null) {
        sun.intensity = plain
        plain = null
      }
    },
    /** Trail and underglow to show: items of TRAILS and GLOWS, or nothing. */
    show({ trail, glow } = {}) {
      looks = { trail: trail?.colors ? trail : null, glow: glow?.color ? glow : null }
      if ((looks.trail || looks.glow) && !lights) build()
      if (looks.glow) lights.pool.material.uniforms.colour.value.set(...rgb(glow.color))
      if (looks.trail)
        for (const { material } of lights.trails) {
          material.uniforms.colour.value.set(...rgb(trail.colors[0]))
          material.uniforms.colour2.value.set(...rgb(trail.colors[trail.colors.length - 1]))
        }
    },
    /** A short light over the rover: a part was bought. */
    flash() {
      if (!host.settings().reduced) shine = 1
    },
    /** The scene becomes a circuit. */
    leave() {
      bays.clear()
      lights?.root.removeFromParent()
      looks = { trail: null, glow: null }
      power.trail = power.glow = shine = 0
      plain = null
    },
    /** The pennants of a running race: (cars, dt, cut). */
    race: pennants(),
  }
  return self
}
