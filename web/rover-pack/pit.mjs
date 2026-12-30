// The view of the garage: how the rover turns, where the camera stands, the
// lights that a trail and an underglow throw on the floor, and the pennant.
//
// The camera of the garage stands still and the rover turns, because the room
// behind it is a photograph. A screen names a view; rover and camera glide there.
import { whip, pennants } from './whip.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const near = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from))
const ease = t => 1 - (1 - t) ** 3
const GLIDE = 0.7 // seconds from one view to the next

// see: which side faces the camera, in degrees. 0 = the nose, 90 = the right
// side, 180 = the tail. far: distance, high: camera height, aim: height of the middle.
export const VIEWS = {
  turbine: { see: 152, far: 2.5, high: 0.7, aim: 0.4 },
  tank: { see: 140, far: 2.55, high: 0.98, aim: 0.45 },
  intake: { see: -28, far: 2.6, high: 1.02, aim: 0.46 },
  engine: { see: -52, far: 2.6, high: 0.95, aim: 0.46 },
  gears: { see: -82, far: 2.3, high: 0.42, aim: 0.3 },
  springs: { see: -64, far: 2.35, high: 0.3, aim: 0.29 },
  wing: { see: 132, far: 2.8, high: 0.86, aim: 0.48 },
  kit: { see: -40, far: 2.7, high: 0.5, aim: 0.37 },
  frame: { see: -58, far: 2.7, high: 0.8, aim: 0.42 },
  tires: { see: -56, far: 2.35, high: 0.3, aim: 0.25 },
  trail: { see: 128, far: 3.5, high: 0.95, aim: 0.25 },
  glow: { see: -46, far: 3, high: 0.5, aim: 0.3 },
  horn: { see: -20, far: 2.9, high: 0.55, aim: 0.42 },
  rover: { see: -38, far: 3.05, high: 0.55, aim: 0.42 },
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
  float a=pow(max(0.,1.-r/.55),2.6);
  gl_FragColor=vec4(colour*a*power*1.2,a*power*.1);
  #include <colorspace_fragment>
}`
const TRAIL_F = `
varying vec2 st; uniform vec3 colour; uniform vec3 colour2; uniform float power; uniform float clock;
float hash(float n){ return fract(sin(n*91.7)*4375.85); }
void main(){
  float along=1.-st.y; float side=abs(st.x-.5)*2.;
  // A hot line under the wheel that spreads and tears into strips further back.
  float wide=mix(.3,1.,smoothstep(.0,.5,along)); float e=clamp(1.-side/wide,0.,1.);
  float lane=floor(st.x*7.); float run=fract(along*1.6-clock*(2.1+hash(lane)*1.3)+hash(lane+3.));
  float strip=mix(1.,.38+.9*smoothstep(.0,.55,run)*smoothstep(1.,.72,run),smoothstep(.08,.55,along));
  float a=(pow(e,1.7)*.95+pow(e,7.)*.8*(1.-along))*strip*pow(1.-along,1.25)*smoothstep(0.,.025,along);
  vec3 c=mix(colour,colour2,smoothstep(.1,.8,along));
  c=mix(c,vec3(1.),pow(e,9.)*.45*(1.-along));
  gl_FragColor=vec4(c*a*power*1.8,a*power*.25);
  #include <colorspace_fragment>
}`

export function pit(host, pack) {
  const { T } = host
  const flag = whip()
  // ---- where the camera and the rover are ----
  let name = 'garage'
  let now = null // the numbers of the camera
  let from = null
  let to = null
  let t = 1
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
  let lamp = -1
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
      const m = make(0.34, 2.3, TRAIL_F, { colour2: { value: new T.V3() }, clock: { value: 0 } })
      m.position.set(x, 0.012, 0.31 + 1.15)
      root.add(m)
      return m
    })
    lights = { root, pool, trails }
  }

  const self = {
    /** A screen of the game opens. Returns where the rover stands turned. */
    enter(mode, before, at) {
      if (!VIEWS[mode]) pack.garage?.rest?.()
      self.go(mode, at)
      if (!before) from = now = null
      return at
    },
    /** Draw the next picture even if nothing moves. */
    redraw() {
      lamp = -1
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
      if (t < 1) t = host.settings().reduced ? 1 : Math.min(1, t + dt / GLIDE)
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
        const put = place?.({ tall, wide: shape }) ?? {}
        to.x = put.x ?? x
        to.y = put.y ?? y
        to.lens = lens / (put.zoom ?? 1)
      }
      if (fresh) {
        fresh = false
        // The nose looks along yaw 0 and the camera stands at -angle from it.
        yawTo = look ? near(yawFrom, -to.angle - (look.see * Math.PI) / 180) : near(yawFrom, 0)
        if (!from) {
          from = to
          t = 1
        }
      }
      const k = ease(t)
      now = {}
      for (const key of Object.keys(to)) now[key] = from[key] + (to[key] - from[key]) * k
      return [now.far, now.high, now.aim, now.angle, now.x, now.y, now.lens]
    },
    /** True while the camera moves. */
    get gliding() {
      return fresh || t < 1
    },
    /** Once a picture, also when nothing is drawn. True when something moves. */
    step(b, dt, x) {
      clock = (clock + dt) % 1000
      let moves = flag.step({ yaw: b }, dt) || self.gliding || auto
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
      // The lamp in the pennant blinks: draw when it changes.
      const lit = pack.blink ? Math.round(pack.blink(x) * 10) : 0
      if (lit !== lamp) moves = true
      lamp = lit
      if (ticks?.(dt)) moves = true
      return moves || !!kit?.live
    },
    /** Before the rover is drawn. */
    pose(x) {
      x.steer = 0
      flag.wear(x)
    },
    draw(scene, sun) {
      if (lights) {
        if (lights.root.parent !== scene) scene.add(lights.root)
        lights.root.rotation.y = -yaw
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
