// Things the pack adds to a circuit: cells, nuts, flames, trails, lights,
// sparks, fireflies and the night sky. One object per race.
import { DARK, lightning } from './skies.mjs'
import { dice } from './race.mjs'

const ADD = 2
const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const LIVERY = [
  '#ebff00',
  '#ff4a3c',
  '#5b93ff',
  '#b6ec4e',
  '#2adbff',
  '#c274ff',
  '#ffa03e',
  '#ff9a4a',
]

function solid(T, faces) {
  const at = []
  const normal = []
  for (const [a, b, c] of faces) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n) || 1
    for (const p of [a, b, c]) {
      at.push(...p)
      normal.push(n[0] / l, n[1] / l, n[2] / l)
    }
  }
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setAttribute('normal', new T.Attribute(new Float32Array(normal), 3))
  return g
}
const quadFaces = (a, b, c, d) => [
  [a, b, c],
  [a, c, d],
]

// A battery: a six-sided cell with two caps.
function cellShape(T) {
  const faces = []
  const ring = (r, y) =>
    Array.from({ length: 6 }, (_, k) => [
      Math.cos((k * TAU) / 6) * r,
      y,
      Math.sin((k * TAU) / 6) * r,
    ])
  const rows = [ring(0.045, 0.15), ring(0.075, 0.115), ring(0.075, -0.115), ring(0.045, -0.15)]
  for (let k = 0; k + 1 < rows.length; k++)
    for (let q = 0; q < 6; q++)
      faces.push(
        ...quadFaces(rows[k][q], rows[k][(q + 1) % 6], rows[k + 1][(q + 1) % 6], rows[k + 1][q]),
      )
  for (let q = 1; q < 5; q++)
    faces.push([rows[0][0], rows[0][q + 1], rows[0][q]], [rows[3][0], rows[3][q], rows[3][q + 1]])
  return solid(T, faces)
}
function nutShape(T) {
  const faces = []
  const n = 24
  const out = k => {
    const a = (k * TAU) / n
    const wedge = ((a % (TAU / 6)) + TAU / 6) % (TAU / 6)
    const r = (0.17 * Math.cos(TAU / 12)) / Math.cos(wedge - TAU / 12)
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  const hole = k => [Math.cos((k * TAU) / n) * 0.085, Math.sin((k * TAU) / n) * 0.085]
  const z = 0.05
  for (let k = 0; k < n; k++) {
    const [ax, ay] = out(k)
    const [bx, by] = out(k + 1)
    const [cx, cy] = hole(k)
    const [dx, dy] = hole(k + 1)
    faces.push(
      ...quadFaces([ax, ay, -z], [bx, by, -z], [bx, by, z], [ax, ay, z]),
      ...quadFaces([dx, dy, -z], [cx, cy, -z], [cx, cy, z], [dx, dy, z]),
      ...quadFaces([cx, cy, z], [ax, ay, z], [bx, by, z], [dx, dy, z]),
      ...quadFaces([ax, ay, -z], [cx, cy, -z], [dx, dy, -z], [bx, by, -z]),
    )
  }
  return solid(T, faces)
}

const GEM_V = `
varying vec3 n; varying vec3 v;
void main(){
  vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
  n=normalize(normalMatrix*mat3(instanceMatrix)*normal); v=-p.xyz; gl_Position=projectionMatrix*p;
}`
const GEM_F = `
varying vec3 n; varying vec3 v; uniform vec3 colour; uniform vec3 hot; uniform float power;
void main(){
  vec3 m=normalize(n); vec3 e=normalize(v); float f=pow(1.-clamp(dot(m,e),0.,1.),2.4);
  vec3 h=normalize(e+vec3(.35,.8,.3)); float s=pow(max(0.,dot(m,h)),42.);
  float sky=.5+.5*m.y;
  gl_FragColor=vec4((colour*(.34+.72*sky)+hot*(f*.95+s*2.4))*power,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const HALO_V = `
attribute vec3 colour; attribute vec4 place; varying vec2 st; varying vec3 c; uniform float flat2;
void main(){
  st=position.xy*2.; c=colour;
  vec4 p=viewMatrix*vec4(place.xyz,1.); p.xy+=position.xy*place.w; p.z+=.06;
  gl_Position=projectionMatrix*p;
}`
const HALO_F = `
varying vec2 st; varying vec3 c;
void main(){ float r=length(st); float a=pow(max(0.,1.-r),2.6); gl_FragColor=vec4(c*a,a); 
  #include <colorspace_fragment>
}`

// Flat light on the road: underglow, headlights and brake lights.
const POOL_V = `
attribute vec3 colour; attribute vec2 shape; varying vec2 st; varying vec3 c; varying vec2 sh;
void main(){ st=position.xy*2.; c=colour; sh=shape; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position.x,.0,position.y,1.)*step(1e-4,colour.r+colour.g+colour.b); }`
const POOL_F = `
varying vec2 st; varying vec3 c; varying vec2 sh;
void main(){
  float a;
  if(sh.x>.5){
    // A pair of headlights: narrow near the bumper, wide on the road ahead.
    float d=(1.-st.y)*.5; float w=.16+.84*d; float x=abs(st.x)/w;
    a=smoothstep(1.,.15,x)*smoothstep(.0,.12,d)*pow(1.-d,1.35)*(.72+.28*smoothstep(.5,.0,abs(x-.42)));
  } else { float r=length(st); a=pow(max(0.,1.-r),1.7); }
  gl_FragColor=vec4(c*a,a);
  #include <colorspace_fragment>
}`

const FLAME_V = `
attribute vec4 fire; varying float t; varying vec3 c; attribute vec3 colour; uniform float seconds;
void main(){
  t=-position.z; float wob=sin(seconds*61.+fire.x*7.+t*9.)*.5+sin(seconds*37.+fire.x*3.)*.5;
  vec3 p=position; p.xy*=1.+.16*wob*t; p.z*=fire.y*(1.+.14*wob); c=colour;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
}`
const FLAME_F = `
varying float t; varying vec3 c;
void main(){
  // A thin blue root, then the colour of the fire, with the bands of a fast jet.
  float band=.72+.28*cos(t*30.); float a=pow(1.-t,1.7)*band*.8;
  vec3 core=mix(c*1.7,vec3(.5,.85,1.9),smoothstep(.3,.02,t)); gl_FragColor=vec4(core*a,a*.55);
  #include <colorspace_fragment>
}`

const TRAIL_V = `attribute vec4 colour; varying vec4 c; varying float e; attribute float edge; void main(){ c=colour; e=edge; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const TRAIL_F = `varying vec4 c; varying float e; void main(){ float a=c.a*(1.-e*e*.75); gl_FragColor=vec4(c.rgb*a,a);
  #include <colorspace_fragment>
}`

const SPARK_V = `
attribute vec4 origin; attribute vec4 speed; attribute vec4 colour; attribute vec2 kind; varying vec2 st; varying vec4 c; uniform float now; varying float paper;
void main(){
  float t=now-origin.w; float life=speed.w; float k=t/life; paper=kind.y;
  if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float g=mix(-7.5,-1.5,paper); float slow=mix(1.,(1.-exp(-t*2.4))/2.4/max(t,.001),paper);
  vec3 p=origin.xyz+speed.xyz*t*slow+vec3(0.,.5*g*t*t*mix(1.,.55,paper),0.);
  p.x+=paper*.09*sin(t*5.+origin.w*9.); p.y=max(p.y,colour.a);
  vec4 v=viewMatrix*vec4(p,1.);
  float size=kind.x*mix(1.-k*k,smoothstep(1.,.86,k),paper);
  vec2 q=position.xy*size;
  if(paper>.5){ float r=t*7.+origin.w*40.; q.x*=sin(r); q=mat2(cos(r*.4),-sin(r*.4),sin(r*.4),cos(r*.4))*q; }
  else { vec3 w=(viewMatrix*vec4(speed.xyz+vec3(0.,g*t,0.),0.)).xyz; vec2 d=normalize(w.xy+vec2(1e-4)); q=d*q.x*(1.+length(w.xy)*.5)+vec2(-d.y,d.x)*q.y*.34; }
  v.xy+=q; st=position.xy*2.; c=vec4(colour.rgb,1.-k); gl_Position=projectionMatrix*v;
}`
const SPARK_F = `
varying vec2 st; varying vec4 c; varying float paper;
void main(){
  if(paper>.5){ gl_FragColor=vec4(c.rgb,min(1.,c.a*6.)); }
  else { float a=max(0.,1.-length(st)); gl_FragColor=vec4(c.rgb*a*c.a*3.,a*c.a); }
  #include <colorspace_fragment>
}`

const DOME_V = `varying vec3 ray; void main(){ ray=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`
const DOME_F = `
varying vec3 ray; uniform vec3 moon; uniform float seconds; uniform float stars; uniform float aurora; uniform float flash; uniform vec3 flashAt;
float hash(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=hash(vec3(i,1.)),b=hash(vec3(i+vec2(1.,0.),1.)),c=hash(vec3(i+vec2(0.,1.),1.)),d=hash(vec3(i+1.,1.)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void main(){
  vec3 r=normalize(ray); vec3 c=vec3(0.); float up=smoothstep(.015,.3,r.y);
  if(stars>0.){
    for(int k=0;k<2;k++){
      float s=k==0?74.:142.; vec3 q=r*s; vec3 id=floor(q); float h=hash(id);
      vec3 o=vec3(hash(id+3.),hash(id+7.),hash(id+11.))*.6+.2; float d=length(fract(q)-o);
      float on=step(k==0?.955:.972,h); float tw=.62+.38*sin(seconds*(1.+h*3.)+h*90.);
      vec3 t=mix(vec3(.72,.84,1.),vec3(1.,.87,.7),hash(id+5.));
      c+=t*on*tw*smoothstep(.16,.0,d)*(k==0?2.1:1.05)*up*stars;
    }
    float m=dot(r,moon); c+=vec3(.93,.96,1.)*(smoothstep(.99955,.99968,m)*3.6*(.84+.16*noise(r.xz*70.))+.32*pow(max(0.,m),700.)+.07*pow(max(0.,m),60.))*stars;
  }
  if(aurora>0.&&r.y>.03){
    vec2 p=r.xz/(r.y+.24); float glow=0.; vec3 a=vec3(0.);
    for(int k=0;k<3;k++){
      float f=float(k); float w=noise(p*vec2(.7,.9)+vec2(seconds*.021+f*7.,f*3.1))*2.4+noise(p*2.1+seconds*.03+f)*.55;
      float line=abs(p.y*.55+w-1.25-f*.42); float ray2=.55+.45*noise(vec2(p.x*15.+w*4.,seconds*.35+f));
      float band=pow(max(0.,1.-line*1.9),3.)*ray2;
      a+=band*mix(vec3(.12,1.35,.72),vec3(.62,.32,1.5),clamp(line*2.1+f*.26,0.,1.));
    }
    c+=a*aurora*smoothstep(.03,.2,r.y)*smoothstep(1.02,.55,r.y);
  }
  if(flash>.003){ float d=max(0.,dot(r,flashAt)); c+=flash*(vec3(.7,.8,1.)*(.32+1.9*pow(d,9.))*smoothstep(-.05,.2,r.y)); }
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const MOTE_V = `
attribute vec4 origin; varying vec2 st; varying float a; uniform float seconds; uniform float size; uniform vec4 colour;
void main(){
  float f=origin.w; vec3 p=origin.xyz+vec3(sin(seconds*.41+f*30.),.4*sin(seconds*.63+f*17.),cos(seconds*.37+f*23.))*(.5+f*.6);
  vec4 v=viewMatrix*vec4(p,1.); v.xy+=position.xy*size*(.6+.8*f); st=position.xy*2.;
  a=colour.a*(.25+.75*pow(.5+.5*sin(seconds*(1.1+f*1.7)+f*50.),3.))*smoothstep(26.,9.,-v.z)*smoothstep(.4,1.2,-v.z); gl_Position=projectionMatrix*v;
}`
const MOTE_F = `varying vec2 st; varying float a; uniform vec4 colour; void main(){ float r=length(st); float g=pow(max(0.,1.-r),3.)+.9*smoothstep(.22,.05,r); gl_FragColor=vec4(colour.rgb*g*a*2.2,g*a);
  #include <colorspace_fragment>
}`

const SPARKS = 520
const POINTS = 46

export function scenery(
  T,
  { scene, camera, track, quality, players, me, looks, sky, items, sunDir, hemi },
) {
  const root = new T.Group()
  root.name = 'Rally pack'
  scene.add(root)
  const trash = []
  const keep = x => (trash.push(x), x)
  const shader = (vertexShader, fragmentShader, uniforms = {}, options = {}) =>
    keep(
      new T.Shader({
        vertexShader,
        fragmentShader,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: ADD,
        fog: false,
        ...options,
      }),
    )
  const quad = keep(new T.Plane(1, 1))
  const n = players.length
  const rgb = hex => {
    const c = new T.Color(hex)
    return [c.r, c.g, c.b]
  }
  const dark = DARK.has(sky)
  const matrix = new T.Matrix()
  const e = matrix.elements

  function mesh(geometry, material, count, attributes = {}) {
    const m = new T.Instanced(geometry, material, count)
    m.frustumCulled = false
    for (const [name, size] of Object.entries(attributes)) {
      const a = new T.InstancedAttribute(new Float32Array(count * size), size)
      a.setUsage(35048)
      m.geometry.setAttribute(name, a)
    }
    root.add(m)
    keep(m)
    return m
  }
  /** One geometry can carry different instance attributes only once. */
  const own = () => keep(new T.Plane(1, 1))

  // ---- pickups ----
  const cells = items.map((item, k) => ({ ...item, k })).filter(i => i.kind === 'cell')
  const nuts = items.map((item, k) => ({ ...item, k })).filter(i => i.kind === 'nut')
  const spot = item => track.sample(item.s, item.d)
  for (const i of [...cells, ...nuts]) i.at = spot(i)
  const gem = (colour, hot, power) =>
    shader(
      GEM_V,
      GEM_F,
      {
        colour: { value: new T.V3(...rgb(colour)) },
        hot: { value: new T.V3(...rgb(hot)) },
        power: { value: power },
      },
      { transparent: false, depthWrite: true, blending: 1 },
    )
  const cellMesh = cells.length
    ? mesh(keep(cellShape(T)), gem('#c8f000', '#ffffd0', 1.7), cells.length)
    : null
  const nutMesh = nuts.length
    ? mesh(keep(nutShape(T)), gem('#ffae1c', '#fff0b0', 1.5), nuts.length)
    : null
  const halo =
    cells.length + nuts.length
      ? mesh(own(), shader(HALO_V, HALO_F), cells.length + nuts.length, { colour: 3, place: 4 })
      : null
  const show = new Float32Array(items.length).fill(1)

  // ---- cars ----
  const tints = players.map((p, i) => {
    if (i === me && looks?.trail?.colors) return looks.trail.colors.map(rgb)
    const c = rgb(LIVERY[p.loadout.skin % 8])
    return [c, c]
  })
  const cone = keep(
    (() => {
      const faces = []
      const N = 9
      const ring = (z, r) =>
        Array.from({ length: N }, (_, k) => [
          Math.cos((k * TAU) / N) * r,
          Math.sin((k * TAU) / N) * r,
          z,
        ])
      const rows = [ring(0, 0.021), ring(-0.18, 0.03), ring(-0.5, 0.019), ring(-1, 0.001)]
      for (let k = 0; k < 3; k++)
        for (let q = 0; q < N; q++)
          faces.push(
            ...quadFaces(
              rows[k][q],
              rows[k][(q + 1) % N],
              rows[k + 1][(q + 1) % N],
              rows[k + 1][q],
            ),
          )
      return solid(T, faces)
    })(),
  )
  const seconds = { value: 0 }
  const flames = mesh(cone, shader(FLAME_V, FLAME_F, { seconds }, { side: 2 }), n * 2, {
    fire: 4,
    colour: 3,
  })
  const pools = mesh(
    own(),
    shader(
      POOL_V,
      POOL_F,
      {},
      { side: 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
    ),
    n * 3,
    { colour: 3, shape: 2 },
  )
  pools.renderOrder = 3
  const power = new Float32Array(n)

  const ribbons = n * 2
  const trailGeometry = keep(new T.Geometry())
  const verts = ribbons * POINTS * 2
  const trailAt = new T.Attribute(new Float32Array(verts * 3), 3)
  const trailColour = new T.Attribute(new Float32Array(verts * 4), 4)
  const trailEdge = new T.Attribute(new Float32Array(verts), 1)
  trailAt.setUsage(35048)
  trailColour.setUsage(35048)
  const index = []
  for (let r = 0; r < ribbons; r++)
    for (let k = 0; k < POINTS; k++) {
      const v = (r * POINTS + k) * 2
      trailEdge.array[v] = -1
      trailEdge.array[v + 1] = 1
      if (k + 1 < POINTS) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
    }
  trailGeometry.setAttribute('position', trailAt)
  trailGeometry.setAttribute('colour', trailColour)
  trailGeometry.setAttribute('edge', trailEdge)
  trailGeometry.setIndex(new T.Attribute(new Uint16Array(index), 1))
  const trailMesh = new T.Mesh(
    trailGeometry,
    shader(
      TRAIL_V,
      TRAIL_F,
      {},
      { side: 2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 },
    ),
  )
  trailMesh.frustumCulled = false
  trailMesh.renderOrder = 4
  root.add(trailMesh)
  const paths = Array.from({ length: ribbons }, () => [])
  // Only a trail that the player chose is drawn. Nobody else leaves light on the road.
  const ribbon = players.map((p, i) => i === me && !!looks?.trail?.colors)

  // ---- sparks and paper ----
  const now = { value: 0 }
  const sparks = mesh(own(), shader(SPARK_V, SPARK_F, { now }, { side: 2 }), SPARKS, {
    origin: 4,
    speed: 4,
    colour: 4,
    kind: 2,
  })
  const paper = mesh(own(), shader(SPARK_V, SPARK_F, { now }, { side: 2, blending: 1 }), 260, {
    origin: 4,
    speed: 4,
    colour: 4,
    kind: 2,
  })
  for (const m of [sparks, paper]) m.geometry.attributes.origin.array.fill(-1e4)
  const roll = dice(77)
  const next = new Map([
    [sparks, 0],
    [paper, 0],
  ])
  /** Until when something of a set is in the air. */
  const flying = new Map([
    [sparks, 0],
    [paper, 0],
  ])
  function emit(to, x, y, z, vx, vy, vz, life, size, colour, floor) {
    const k = next.get(to)
    next.set(to, (k + 1) % to.count)
    flying.set(to, Math.max(flying.get(to), now.value + life))
    const a = to.geometry.attributes
    a.origin.setXYZW(k, x, y, z, now.value)
    a.speed.setXYZW(k, vx, vy, vz, life)
    a.colour.setXYZW(k, colour[0], colour[1], colour[2], floor)
    a.kind.setXY(k, size, to === paper ? 1 : 0)
    for (const key of ['origin', 'speed', 'colour', 'kind']) a[key].needsUpdate = true
  }
  function burst(x, y, z, colour, count, force, base = [0, 0, 0]) {
    for (let k = 0; k < count; k++) {
      const a = roll() * TAU
      const up = roll()
      const f = force * (0.4 + roll() * 0.8)
      emit(
        sparks,
        x,
        y,
        z,
        base[0] + Math.cos(a) * f,
        up * f * 1.1 + 0.6,
        base[2] + Math.sin(a) * f,
        0.28 + roll() * 0.5,
        0.05 + roll() * 0.05,
        colour,
        y - 0.12,
      )
    }
  }
  function confetti(x, y, z, count = 170) {
    const set = ['#ebff00', '#ff4a3c', '#2adbff', '#fffdf2', '#ff8ae2', '#7dff6a'].map(rgb)
    for (let k = 0; k < count; k++) {
      const a = roll() * TAU
      const f = 0.6 + roll() * 2.4
      emit(
        paper,
        x + Math.cos(a) * 0.7,
        y + 0.4 + roll() * 0.4,
        z + Math.sin(a) * 0.7,
        Math.cos(a) * f,
        2.2 + roll() * 3.6,
        Math.sin(a) * f,
        2 + roll() * 1.6,
        0.028 + roll() * 0.032,
        set[Math.floor(roll() * set.length)],
        y - 0.2,
      )
    }
  }

  // ---- night and weather ----
  let dome
  if (dark) {
    dome = new T.Mesh(
      keep(new T.Sphere(1, 24, 14)),
      shader(
        DOME_V,
        DOME_F,
        {
          moon: { value: sunDir },
          seconds,
          stars: { value: sky === 'storm' ? 0 : 1 },
          aurora: { value: sky === 'aurora' ? 1.1 : 0 },
          flash: { value: 0 },
          flashAt: { value: new T.V3(0.4, 0.3, -0.86) },
        },
        { side: 1 },
      ),
    )
    dome.frustumCulled = false
    dome.renderOrder = 100
    root.add(dome)
  }
  const lamp = dark ? new T.Light(0xfff0d2, 0, 7.5, 1.35) : null
  if (lamp) scene.add(lamp)
  let motes
  const swarm = {
    night: ['#ffd76a', 0.12, 0.95],
    aurora: ['#bfefff', 0.05, 0.8],
    gold: ['#ffdfa0', 0.05, 0.55],
    mist: ['#ffffff', 0.05, 0.35],
  }[sky]
  if (swarm && quality > 0) {
    motes = mesh(
      own(),
      shader(MOTE_V, MOTE_F, {
        seconds,
        size: { value: swarm[1] },
        colour: { value: new T.V4(...rgb(swarm[0]), swarm[2]) },
      }),
      220,
      { origin: 4 },
    )
    const a = motes.geometry.attributes.origin
    const place = dice(track.id + 401)
    for (let k = 0; k < 220; k++) {
      const s = place() * track.length
      const w = track.sample(s).width
      const at = track.sample(s, (place() < 0.5 ? -1 : 1) * w * (0.75 + place() * 0.9))
      a.setXYZW(k, at.x, at.y + 0.25 + place() * 1.4, at.z, place())
    }
  }
  const power0 = hemi?.intensity ?? 1

  // Position and direction of a point fixed to a rover.
  const point = new T.V3()
  function onCar(car, x, y, z) {
    const cy = Math.cos(car.yaw)
    const sy = Math.sin(car.yaw)
    const sp = Math.sin(car.pitch || 0)
    const cp = Math.cos(car.pitch || 0)
    const sr = Math.sin(car.roll || 0)
    const px = x - y * sr
    const py = y + x * sr
    const h = py * cp + z * sp
    const f = z * cp - py * sp
    return point.set(car.x + px * cy + f * sy, car.y + h, car.z + px * sy - f * cy)
  }
  function basis(car, sx, sy2, sz, at) {
    const cy = Math.cos(car.yaw)
    const sy = Math.sin(car.yaw)
    const p = car.pitch || 0
    e[0] = cy * sx
    e[1] = Math.sin(car.roll || 0) * sx
    e[2] = sy * sx
    e[3] = 0
    e[4] = 0
    e[5] = sy2
    e[6] = 0
    e[7] = 0
    // Local +z points backwards.
    e[8] = -sy * Math.cos(p) * sz
    e[9] = -Math.sin(p) * sz
    e[10] = cy * Math.cos(p) * sz
    e[11] = 0
    e[12] = at.x
    e[13] = at.y
    e[14] = at.z
    e[15] = 1
    return matrix
  }

  let lastBump = 0
  let clock = 0
  let trailUntil = 0
  const glow = looks?.glow?.color ? rgb(looks.glow.color) : null

  return {
    root,
    burst,
    confetti,
    /** Called when the player picks something up. */
    took(kind, car) {
      const c = kind === 'nut' ? rgb('#ffc23a') : rgb('#dcff3a')
      burst(car.x, car.y + 0.3, car.z, c, kind === 'nut' ? 46 : 14, kind === 'nut' ? 2.6 : 1.7, [
        Math.sin(car.yaw) * car.speed * 0.7,
        0,
        -Math.cos(car.yaw) * car.speed * 0.7,
      ])
    },
    update(cars, time, dt, state) {
      clock += dt
      seconds.value = time
      now.value = clock
      const spin = time * 2.4
      let h = 0
      if (cellMesh) {
        const at = halo.geometry.attributes
        cells.forEach((c, k) => {
          const on = state.ready ? +state.ready(c.k) : 1
          show[c.k] += clamp(on - show[c.k], -dt * 7, dt * 3)
          const s = show[c.k]
          const a = spin + c.k * 0.7
          const y = c.at.y + 0.3 + Math.sin(time * 2.2 + c.k) * 0.03
          e[0] = Math.cos(a) * s
          e[1] = 0
          e[2] = -Math.sin(a) * s
          e[3] = 0
          e[4] = 0.28 * s
          e[5] = 0.96 * s
          e[6] = 0
          e[7] = 0
          e[8] = Math.sin(a) * s
          e[9] = 0
          e[10] = Math.cos(a) * s
          e[11] = 0
          e[12] = c.at.x
          e[13] = y
          e[14] = c.at.z
          e[15] = 1
          cellMesh.setMatrixAt(k, matrix)
          at.colour.setXYZ(h, 0.42 * s, 0.56 * s, 0.02)
          at.place.setXYZW(h++, c.at.x, y, c.at.z, 0.85 * s)
        })
        cellMesh.instanceMatrix.needsUpdate = true
      }
      if (nutMesh) {
        const at = halo.geometry.attributes
        nuts.forEach((c, k) => {
          const had = state.had?.(c.index)
          const on = state.ready ? +state.ready(c.k) : 1
          show[c.k] += clamp(on - show[c.k], -dt * 6, dt * 3)
          const s = show[c.k] * (had ? 0.72 : 1)
          const a = time * 1.7 + k
          const y = c.at.y + 0.42 + Math.sin(time * 1.8 + k) * 0.04
          e.fill(0)
          e[0] = Math.cos(a) * s
          e[2] = -Math.sin(a) * s
          e[5] = s
          e[8] = Math.sin(a) * s
          e[10] = Math.cos(a) * s
          e[12] = c.at.x
          e[13] = y
          e[14] = c.at.z
          e[15] = 1
          nutMesh.setMatrixAt(k, matrix)
          at.colour.setXYZ(h, had ? 0.12 : 0.75 * s, had ? 0.12 : 0.42 * s, had ? 0.12 : 0.06)
          at.place.setXYZW(h++, c.at.x, y, c.at.z, 1.25 * s)
        })
        nutMesh.instanceMatrix.needsUpdate = true
      }
      if (halo)
        halo.geometry.attributes.colour.needsUpdate =
          halo.geometry.attributes.place.needsUpdate = true

      const fire = flames.geometry.attributes
      const pool = pools.geometry.attributes
      for (let i = 0; i < n; i++) {
        const car = cars[i]
        const burn = car.boost > 0 ? 1 : 0
        power[i] += clamp(burn - power[i], -dt * 5, dt * 9)
        const [a, b] = [tints[i][0], tints[i][tints[i].length - 1]]
        for (const side of [0, 1]) {
          const k = i * 2 + side
          const at = onCar(car, side ? 0.13 : -0.13, 0.27, -0.41)
          const s = power[i]
          basis(car, 1.5 * s, 1.5 * s, -1, at)
          flames.setMatrixAt(k, matrix)
          fire.fire.setXYZW(k, k, 0.62 * s, 0, 0)
          fire.colour.setXYZ(k, ...(i === me && looks?.trail?.colors ? a : [1, 0.42, 0.08]))

          // A short ribbon follows each rear wheel while the turbo burns.
          if (!ribbon[i]) continue
          const path = paths[k]
          const wheel = car.wheels?.[4 + side]
          const p = onCar(car, side ? 0.235 : -0.235, 0.02, -0.3)
          const y = (wheel?.contactY ?? car.y) + 0.018
          const want = ribbon[i] ? power[i] * ((wheel?.load ?? 1) > 0.02 ? 1 : 0.35) : 0
          const head = path[0]
          const gap = head ? Math.hypot(p.x - head.x, p.z - head.z) : 9
          if (gap > 2.5) path.length = 0
          if (dt > 0 && (gap > 0.13 || !head)) {
            path.unshift({
              x: p.x,
              y,
              z: p.z,
              w: want,
              nx: Math.cos(car.yaw),
              nz: Math.sin(car.yaw),
              t: clock,
            })
            if (path.length > POINTS) path.length = POINTS
          }
          const start = k * POINTS * 2
          for (let q = 0; q < POINTS; q++) {
            const node = path[Math.min(q, path.length - 1)]
            const v = start + q * 2
            if (!node) {
              trailColour.array[v * 4 + 3] = trailColour.array[v * 4 + 7] = 0
              continue
            }
            const age = clamp((clock - node.t) / 0.42)
            const w = 0.03 * (1 - age * 0.7)
            const m = clamp(q / 22)
            const alpha = q >= path.length ? 0 : node.w * (1 - age) ** 2 * 0.7
            for (const s2 of [0, 1]) {
              const o = (v + s2) * 3
              trailAt.array[o] = node.x + node.nx * (s2 ? w : -w)
              trailAt.array[o + 1] = node.y
              trailAt.array[o + 2] = node.z + node.nz * (s2 ? w : -w)
              const c = (v + s2) * 4
              trailColour.array[c] = (a[0] + (b[0] - a[0]) * m) * 1.6
              trailColour.array[c + 1] = (a[1] + (b[1] - a[1]) * m) * 1.6
              trailColour.array[c + 2] = (a[2] + (b[2] - a[2]) * m) * 1.6
              trailColour.array[c + 3] = alpha
            }
          }
        }
        // Underglow and headlights lie on the road.
        const y = car.y + 0.012
        const g = i === me && glow ? glow : null
        basis(car, 1.15, 1, 1.5, point.set(car.x, y, car.z))
        pools.setMatrixAt(i * 2, matrix)
        pool.shape.setXY(i * 2, 0, 0)
        const base = g ? (dark ? 1.15 : 0.75) : 0
        const heat = power[i] * 0.5
        pool.colour.setXYZ(
          i * 2,
          (g?.[0] ?? 0) * base + heat,
          (g?.[1] ?? 0) * base + heat * 0.4,
          (g?.[2] ?? 0) * base + heat * 0.08,
        )
        const near = onCar(car, 0, 0.02, 2.05)
        near.y = car.y + 0.016 + 2.05 * Math.sin(car.pitch || 0)
        basis(car, 2.5, 1, 3.5, near)
        pools.setMatrixAt(i * 2 + 1, matrix)
        pool.shape.setXY(i * 2 + 1, 1, 0)
        const beam = dark ? (i === me ? 0.62 : 0.34) : 0
        pool.colour.setXYZ(i * 2 + 1, beam, beam * 0.9, beam * 0.68)
        // The brake light falls on the road behind.
        const behind = onCar(car, 0, 0.02, -0.8)
        behind.y = car.y + 0.014 - 0.8 * Math.sin(car.pitch || 0)
        basis(car, 1.9, 1, 1.3, behind)
        pools.setMatrixAt(n * 2 + i, matrix)
        pool.shape.setXY(n * 2 + i, 0, 0)
        const stop = clamp(car.brake || 0) * (dark ? 0.6 : 0.28)
        pool.colour.setXYZ(n * 2 + i, stop, stop * 0.03, stop * 0.01)
      }
      flames.instanceMatrix.needsUpdate = pools.instanceMatrix.needsUpdate = true
      fire.fire.needsUpdate =
        fire.colour.needsUpdate =
        pool.colour.needsUpdate =
        pool.shape.needsUpdate =
          true
      // What cannot be seen is not sent and not drawn.
      if (power[me] > 0 && ribbon[me]) trailUntil = clock + 0.45
      trailMesh.visible = clock < trailUntil
      if (trailMesh.visible) {
        for (const a of [trailAt, trailColour]) {
          a.clearUpdateRanges()
          a.addUpdateRange(me * 4 * POINTS * a.itemSize, 4 * POINTS * a.itemSize)
          a.needsUpdate = true
        }
      }
      flames.visible = power.some(p => p > 0)
      for (const [m, until] of flying) m.visible = clock < until

      const car = cars[me]
      if (lamp) {
        const at = onCar(car, 0, 0.46, 1.7)
        lamp.position.copy(at)
        lamp.intensity = 9
      }
      if (car.bump > lastBump + 0.28 && dt > 0) {
        const at = onCar(car, 0, 0.2, 0.35)
        burst(at.x, at.y, at.z, [1, 0.62, 0.2], Math.min(26, Math.round(car.bump * 22)), 2.4, [
          car.vx * 0.4,
          0,
          car.vz * 0.4,
        ])
      }
      lastBump = car.bump
      let flash = 0
      if (sky === 'storm') {
        flash = lightning(time)
        dome.material.uniforms.flash.value = flash
        if (hemi) hemi.intensity = power0 * (1 + flash * 2.6)
      }
      return flash
    },
    reset() {
      for (const p of paths) p.length = 0
      power.fill(0)
    },
    dispose() {
      root.removeFromParent()
      lamp?.removeFromParent()
      if (hemi) hemi.intensity = power0
      for (const x of trash) x.dispose?.()
    },
  }
}
