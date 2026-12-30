// What moves at Frost Fair: garlands in the wind, bulbs and glass balls on the
// tree, smoke and fireworks. Snowmen and crates are things of smash.mjs. The meshes hang on the
// scenery of the game, so they leave the memory together with it.
const TAU = Math.PI * 2
const mix = (a, b, t) => a + (b - a) * t

// A point on a wire between two posts. The wind moves the middle the most.
export const HANG = `
attribute vec3 from; attribute vec3 to; attribute vec4 hang; uniform float seconds;
vec3 wire(out vec3 along, out vec3 side){
  along=to-from; side=normalize(vec3(-along.z,0.,along.x)+vec3(1e-5,0.,0.));
  float t=hang.x; float belly=4.*t*(1.-t);
  vec3 p=mix(from,to,t); p.y-=hang.y*belly;
  float wind=sin(seconds*1.25+hang.z)*.6+sin(seconds*2.3+hang.z*1.7+t*3.)*.25;
  p+=side*hang.y*.42*belly*wind; p.y+=hang.y*.05*belly*wind*wind; return p;
}`
export const BULB_V = `${HANG}
attribute vec3 tint; attribute float beat; varying vec2 st; varying vec3 c;
void main(){
  vec3 a,b; vec3 p=wire(a,b); vec4 v=viewMatrix*vec4(p,1.);
  float far=clamp(-v.z/30.,0.,1.); float size=hang.w*mix(1.,2.3,far);
  c=tint*(beat<0.?.9:.62+.38*sin(seconds*(1.1+beat*1.9)+beat*60.))*mix(1.,.55,far);
  v.z+=hang.w*.7; v.xy+=position.xy*size*7.; st=position.xy*2.; gl_Position=projectionMatrix*v;
}`
export const BULB_F = `
varying vec2 st; varying vec3 c;
void main(){ float r=length(st); if(r>1.) discard; float g=pow(1.-r,3.); float core=smoothstep(.3,.18,r);
  gl_FragColor=vec4(c*(g*.8+core*3.)+vec3(core*.8),g);
  #include <colorspace_fragment>
}`
export const ROPE_V = `${HANG}
attribute vec3 tint; varying vec3 c;
void main(){
  vec3 a,b; vec3 p=wire(a,b); vec3 up=vec3(0.,1.,0.);
  p+=b*position.x+up*position.y; c=tint*(.42+.5*clamp(position.y/max(.001,length(position.xy))*.5+.5,0.,1.));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
export const ROPE_F = `varying vec3 c; void main(){ gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const SPRIG_V = `${HANG}
attribute vec3 tint; varying vec2 st; varying float c;
void main(){
  vec3 a,b; vec3 p=wire(a,b); vec3 d=normalize(a); float r=tint.x;
  vec3 o=cos(r)*b+sin(r)*vec3(0.,1.,0.); vec3 w=cross(d,o); vec3 f=normalize(o*.8+d*.75*tint.z);
  p+=f*position.y*hang.w+w*position.x*hang.w*.62; st=vec2(uv.x*.5+tint.y,1.-uv.y); c=.5+.35*o.y+.35*uv.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const SPRIG_F = `
uniform sampler2D map; varying vec2 st; varying float c;
void main(){ vec4 t=texture2D(map,st); if(t.a<.36) discard; gl_FragColor=vec4(t.rgb*c*.75,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const STAR_V = `${HANG}
attribute vec3 tint; attribute float facet; varying vec3 c;
void main(){
  vec3 a,b; vec3 p=wire(a,b); vec3 d=normalize(a);
  float turn=.5*sin(seconds*.8+hang.z*3.+hang.x*9.); vec3 f=normalize(d*cos(turn)+b*sin(turn)); vec3 s=vec3(-f.z,0.,f.x);
  p+=f*position.x*hang.w+s*position.z*hang.w+vec3(0.,position.y*hang.w-hang.w*1.25,0.);
  c=tint*facet; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const SMOKE_V = `
attribute vec4 source; attribute float puff; uniform float seconds; varying vec2 st; varying float a; varying float warm;
void main(){
  float life=9.; float t=fract(seconds/life+puff); float age=t*life;
  float n=puff*40.+source.w*13.;
  vec3 p=source.xyz+vec3(.17*age+.12*sin(n+age*.9)*t*2.,.52*age*(1.-.3*t),.1*age+.16*cos(n*1.3+age*.7)*t*2.);
  vec4 v=viewMatrix*vec4(p,1.); float size=mix(.32,1.9,pow(t,.8)); float r=n+age*.12;
  v.xy+=mat2(cos(r),-sin(r),sin(r),cos(r))*position.xy*size; st=position.xy*2.;
  a=smoothstep(0.,.07,t)*pow(1.-t,1.5)*.42; warm=1.-smoothstep(0.,.24,t); gl_Position=projectionMatrix*v;
}`
const SMOKE_F = `
varying vec2 st; varying float a; varying float warm;
void main(){ float r=length(st*vec2(1.,1.12)); float s=smoothstep(1.,.1,r); float lit=.5+.5*st.y;
  vec3 c=mix(vec3(.23,.26,.42),vec3(.62,.66,.86),lit*.8)+warm*vec3(.38,.18,.05); gl_FragColor=vec4(c,a*s*s);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
// A rocket: sparks that fly out from one point, slow down and fall.
const FIRE_V = `
attribute vec4 origin; attribute vec4 speed; attribute vec4 tint; uniform float now; varying vec2 st; varying vec4 c;
void main(){
  float t=now-origin.w; float k=t/speed.w;
  if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float drag=2.1; float s=(1.-exp(-drag*t))/drag;
  vec3 p=origin.xyz+speed.xyz*s-vec3(0.,.72*t*t*.6,0.);
  vec3 w=speed.xyz*exp(-drag*t)-vec3(0.,.86*t,0.);
  vec4 v=viewMatrix*vec4(p,1.); vec2 d=(viewMatrix*vec4(w,0.)).xy; float l=length(d); d=l>1e-3?d/l:vec2(1.,0.);
  float size=tint.w*(1.-.55*k); vec2 q=position.xy*size;
  v.xy+=d*q.x*(1.2+min(5.,l*.55))+vec2(-d.y,d.x)*q.y; st=position.xy*2.;
  float blink=k>.55?.45+.55*sin(now*47.+origin.x*91.+speed.x*37.):1.;
  c=vec4(mix(vec3(1.4,1.3,1.1),tint.rgb,smoothstep(0.,.16,k)),pow(1.-k,1.35)*blink); gl_Position=projectionMatrix*v;
}`
const FIRE_F = `
varying vec2 st; varying vec4 c;
void main(){ float r=length(st); float a=pow(max(0.,1.-r),1.6); gl_FragColor=vec4(c.rgb*(a*2.6+smoothstep(.3,.0,r)*1.6)*c.a,a*c.a);
  #include <colorspace_fragment>
}`
const WARM = [2.3, 1.18, 0.38]
const FIRES = 1500

export function fest(T, W, n, fair) {
  const { quality } = n
  const root = new T.Group()
  root.name = 'Fair'
  n.root.add(root)
  const roll = W.dice(9119)
  const seconds = n.clock
  const now = { value: 0 }
  const additive = { transparent: true, depthWrite: false, blending: 2, fog: false }
  const shader = (vertexShader, fragmentShader, uniforms, options = {}) =>
    new T.Shader({ vertexShader, fragmentShader, uniforms, fog: false, ...options })

  function crowd(geometry, material, count, attributes) {
    const m = new T.Instanced(geometry, material, count)
    m.frustumCulled = false
    for (const [name, [size, fill]] of Object.entries(attributes)) {
      const a = new T.InstancedAttribute(new Float32Array(count * size), size)
      if (fill) a.array.set(fill)
      geometry.setAttribute(name, a)
    }
    root.add(m)
    return m
  }

  // ---- garlands and bulbs ----
  const bulbs = []
  const stars = []
  const sprigs = []
  const ropes = []
  const add = (list, a, b, hang, tint, beat = roll()) => list.push({ a, b, hang, tint, beat })
  fair.wires.forEach((w, q) => {
    const phase = q * 1.7
    const long = w.a.distanceTo(w.b)
    ropes.push({ ...w, phase })
    const step = w.kind === 1 ? 0.52 : 0.3
    const count = Math.round(long / step)
    for (let k = 1; k < count; k++) {
      const t = k / count
      add(bulbs, w.a, w.b, [t, w.sag + (w.kind === 2 ? 0.05 : 0.03), phase, 0.04], WARM)
    }
    if (w.kind === 2)
      for (let k = 0, many = Math.round(long * (quality ? 24 : 11)); k < many; k++) {
        const way = k % 2 ? 1 : -1
        const size = 0.17 + roll() * 0.09
        const look = [roll() * TAU, k % 3 ? 0.5 : 0, way]
        add(sprigs, w.a, w.b, [(k + 0.5) / many, w.sag, phase, size], look)
      }
    if (w.kind === 1)
      for (let k = 1; k < 6; k += 2)
        add(
          stars,
          w.a,
          w.b,
          [k / 6, w.sag, phase, k === 3 ? 0.36 : 0.25],
          k === 3 ? [2.1, 1.1, 0.42] : [1.75, 0.4, 0.2],
        )
  })
  const palette = { 0xffc46a: WARM }
  for (const b of fair.bulbs)
    add(bulbs, b.p, b.p, [0, 0, 0, b.size], palette[b.colour] ?? WARM, b.beat)
  const flat = (list, key) =>
    list.flatMap(o => (o[key].x === undefined ? o[key] : [o[key].x, o[key].y, o[key].z]))
  const shared = list => ({
    from: [3, flat(list, 'a')],
    to: [3, flat(list, 'b')],
    hang: [4, flat(list, 'hang')],
    tint: [3, flat(list, 'tint')],
  })
  const lights = crowd(
    new T.Plane(1, 1),
    shader(BULB_V, BULB_F, { seconds }, additive),
    bulbs.length,
    {
      ...shared(bulbs),
      beat: [1, bulbs.map(b => b.beat)],
    },
  )
  lights.renderOrder = 5
  if (stars.length)
    crowd(
      starShape(T),
      shader(STAR_V, ROPE_F, { seconds }, { side: 2 }),
      stars.length,
      shared(stars),
    )
  if (sprigs.length) {
    const one = new T.Plane(1, 1)
    const at = one.attributes.position.array
    for (let k = 1; k < at.length; k += 3) at[k] += 0.5
    const map = { value: n.materials.fir.map }
    crowd(
      one,
      shader(SPRIG_V, SPRIG_F, { seconds, map }, { side: 2 }),
      sprigs.length,
      shared(sprigs),
    )
  }
  rope(T, ropes, root, shader(ROPE_V, ROPE_F, { seconds }, { side: 2 }), roll, quality)

  // ---- glass balls on the tree ----
  if (fair.balls.length) {
    const balls = new T.Instanced(
      new T.Sphere(1, quality ? 14 : 8, quality ? 10 : 6),
      new W.Standard({ metalness: 0.62, roughness: 0.16, envMapIntensity: 1.6 }),
      fair.balls.length,
    )
    const m = new T.Matrix()
    const c = new T.Color()
    fair.balls.forEach((b, k) => {
      balls.setMatrixAt(k, m.makeScale(b.r, b.r, b.r).setPosition(b.p.x, b.p.y, b.p.z))
      balls.setColorAt(k, c.set(b.colour).multiplyScalar(1.5))
    })
    balls.frustumCulled = false
    root.add(balls)
  }

  // ---- smoke ----
  smoke(T, root, fair.smoke, quality, seconds)

  // ---- fireworks ----
  const fires = crowd(new T.Plane(1, 1), shader(FIRE_V, FIRE_F, { now }, additive), FIRES, {
    origin: [4],
    speed: [4],
    tint: [4],
  })
  fires.renderOrder = 7
  fires.geometry.attributes.origin.array.fill(-1e4)
  let fire = 0
  const spark = (x, y, z, at, vx, vy, vz, life, colour, size) => {
    const a = fires.geometry.attributes
    a.origin.setXYZW(fire, x, y, z, at)
    a.speed.setXYZW(fire, vx, vy, vz, life)
    a.tint.setXYZW(fire, colour[0], colour[1], colour[2], size)
    fire = (fire + 1) % FIRES
  }
  const COLOURS = [
    [2, 1.1, 0.3],
    [2, 0.28, 0.2],
    [0.35, 0.8, 2.2],
    [1.7, 1.7, 1.9],
    [0.4, 1.7, 0.7],
    [1.5, 0.45, 1.7],
  ]
  const bangs = []
  /** One rocket. x and z are where it opens, `wait` seconds from now. */
  function rocket(x, z, top, wait) {
    const rise = 1.15
    const start = now.value + wait
    const y0 = 1
    // The tail climbs first.
    for (let k = 0; k < 9; k++) {
      const t = k / 9
      spark(
        x,
        mix(y0, top, 1 - (1 - t) ** 2),
        z,
        start + rise * t * 0.8,
        0,
        2.4 * (1 - t),
        0,
        0.5,
        [1.6, 0.9, 0.35],
        0.3,
      )
    }
    const kind = Math.floor(roll() * 3)
    const main = COLOURS[Math.floor(roll() * COLOURS.length)]
    const other = COLOURS[Math.floor(roll() * COLOURS.length)]
    const count = quality ? 105 : 60
    const force = 11 + roll() * 6
    for (let k = 0; k < count; k++) {
      // Even directions on a ball, or a ring with a heart.
      const h = 1 - (2 * (k + 0.5)) / count
      const a = k * 2.39996
      const r = Math.sqrt(1 - h * h)
      let v = [Math.cos(a) * r, h, Math.sin(a) * r]
      let f = force * (0.92 + roll() * 0.16)
      if (kind === 1 && k % 3) f *= 0.55
      if (kind === 2) v = [Math.cos(a), h * 0.24, Math.sin(a)]
      const c = kind === 1 && k % 3 ? other : main
      spark(x, top, z, start + rise, v[0] * f, v[1] * f, v[2] * f, 1.5 + roll() * 0.9, c, 0.42)
    }
    bangs.push({ at: start + rise, colour: main })
    for (const key of ['origin', 'speed', 'tint']) fires.geometry.attributes[key].needsUpdate = true
  }

  let party = 0
  let next = 0
  return {
    root,
    rocket,
    /** Fireworks for some seconds. */
    celebrate(time = 24) {
      party = Math.max(party, time)
    },
    calm() {
      party = 0
    },
    /** Returns true when a rocket opens in this frame. */
    update(cars, me, dt) {
      now.value += dt
      let bang = false
      const glow = n.fairLight
      if (glow) {
        glow.x *= Math.exp(-dt * 3.4)
        glow.y *= Math.exp(-dt * 3.4)
        glow.z *= Math.exp(-dt * 3.4)
      }
      while (bangs.length && bangs[0].at <= now.value) {
        const { colour } = bangs.shift()
        bang = true
        if (glow)
          glow.set(glow.x + colour[0] * 0.09, glow.y + colour[1] * 0.09, glow.z + colour[2] * 0.09)
      }
      if (party > 0 && dt > 0) {
        party -= dt
        next -= dt
        if (next <= 0) {
          next = 0.45 + roll() * 0.75
          // Over the roofs and the lake, all round the finish.
          const car = cars[me]
          const a = roll() * TAU
          const r = 24 + roll() * 22
          rocket(car.x + Math.cos(a) * r, car.z + Math.sin(a) * r, 15 + roll() * 10, 0)
          bangs.sort((p, q) => p.at - q.at)
        }
      }
      return bang
    },
  }
}

/** Smoke over chimneys, one point each. */
export function smoke(T, root, from, quality, seconds) {
  const each = quality ? 11 : 6
  const puffs = from.flatMap((p, k) =>
    Array.from({ length: each }, (_, q) => [p.x, p.y, p.z, k, (q + (k % 7) / 7) / each]),
  )
  if (!puffs.length) return
  const g = new T.Plane(1, 1)
  const put = (name, size, list) =>
    g.setAttribute(name, new T.InstancedAttribute(new Float32Array(list.flat()), size))
  put(
    'source',
    4,
    puffs.map(s => s.slice(0, 4)),
  )
  put(
    'puff',
    1,
    puffs.map(s => s[4]),
  )
  const look = { transparent: true, depthWrite: false, fog: false, uniforms: { seconds } }
  const m = new T.Instanced(
    g,
    new T.Shader({ vertexShader: SMOKE_V, fragmentShader: SMOKE_F, ...look }),
    puffs.length,
  )
  m.frustumCulled = false
  m.renderOrder = 6
  m.name = 'Smoke'
  root.add(m)
}

/** Thin tubes for wires, thick green ones for garlands of fir. */
export function rope(T, wires, root, material, roll, quality, detail) {
  const [parts, sides] = detail ?? (quality ? [22, 5] : [12, 5])
  const list = { position: [], from: [], to: [], hang: [], tint: [] }
  const index = []
  for (const w of wires) {
    const thick = w.kind === 2
    const first = list.position.length / 3
    for (let k = 0; k <= parts; k++)
      for (let q = 0; q < sides; q++) {
        const a = (q / sides) * TAU + k * 0.4
        const r = thick ? 0.035 : 0.011
        list.position.push(Math.cos(a) * r, Math.sin(a) * r, 0)
        list.from.push(w.a.x, w.a.y, w.a.z)
        list.to.push(w.b.x, w.b.y, w.b.z)
        list.hang.push(k / parts, w.sag, w.phase, 0)
        const v = 0.75 + roll() * 0.5
        list.tint.push(...(thick ? [0.02 * v, 0.05 * v, 0.03 * v] : [0.02, 0.02, 0.03]))
        if (k < parts) {
          const p = first + k * sides
          const next = (q + 1) % sides
          index.push(p + q, p + next, p + sides + next, p + q, p + sides + next, p + sides + q)
        }
      }
  }
  const g = new T.Geometry()
  for (const [name, values] of Object.entries(list))
    g.setAttribute(name, new T.Attribute(new Float32Array(values), name === 'hang' ? 4 : 3))
  g.setIndex(new T.Attribute(new Uint32Array(index), 1))
  const m = new T.Mesh(g, material)
  m.frustumCulled = false
  root.add(m)
}

/** A folded paper star with eight points, bright on one side of each fold. */
function starShape(T) {
  const at = []
  const facet = []
  for (let q = 0; q < 8; q++) {
    const a = (q * TAU) / 8
    const r = q % 2 ? 0.6 : 1
    for (const z of [-1, 1])
      for (const side of [-1, 1]) {
        const b = a + (side * TAU) / 16
        at.push(
          0,
          0,
          z * 0.24,
          Math.sin(a) * r,
          Math.cos(a) * r,
          0,
          Math.sin(b) * 0.36,
          Math.cos(b) * 0.36,
          0,
        )
        const v = side > 0 ? 1.15 : 0.62
        facet.push(v * 1.25, v * 0.55, v)
      }
  }
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setAttribute('facet', new T.Attribute(new Float32Array(facet), 1))
  return g
}
