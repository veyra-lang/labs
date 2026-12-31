// What flies through the air: drops, flakes, sand, their splashes, dust and
// powder near the ground, the front of a storm, a bolt, drops on the camera.
//
// The graphics card moves everything. A drop belongs to a box around the
// camera that wraps, so it stays in the world while one drives past it.
import { tube } from './pipe.mjs'
import { dice } from './race.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ROOFS = 6
/**
 * Drops, flakes, grains. Speeds in m/s, sizes in metres. `open` is how long a
 * piece draws its streak (seconds), `box` the space around the camera, `drift`
 * how much of the wind it takes. The sheets are for the distance.
 */
const PIECES = [
  {
    fall: 8.4,
    drift: 0.5,
    box: 12,
    wide: 0.0034,
    long: 0.9,
    open: 1 / 26,
    power: 0.8,
    sheet: 0.62,
    sheetLong: 2.1,
    sheetPower: 0.4,
  },
  {
    fall: 1.15,
    drift: 0.85,
    box: 10.5,
    wide: 0.012,
    long: 0.32,
    open: 1 / 60,
    power: 0.95,
    sheet: 0.9,
    sheetLong: 1.5,
    sheetPower: 0.34,
  },
  {
    fall: 0.35,
    drift: 1.15,
    box: 11,
    wide: 0.0042,
    long: 0.5,
    open: 1 / 40,
    power: 0.62,
    sheet: 0.7,
    sheetLong: 3.4,
    sheetPower: 0.15,
  },
]

/** Pieces near, veils further away, clouds near the ground, splashes. */
const MANY = [
  { near: 480, far: 110, puffs: 14, hits: 50, lens: 0 },
  { near: 1700, far: 340, puffs: 34, hits: 130, lens: 15 },
  { near: 2600, far: 480, puffs: 44, hits: 190, lens: 20 },
]

const HEAD = `
uniform vec4 roofs[${ROOFS}]; // both ends of a piece of roof on the map
uniform vec4 roofSize;        // half width, height of the top, how many
bool sheltered(vec3 p){
  if(p.y>roofSize.y) return false;
  for(int k=0;k<${ROOFS};k++){
    if(float(k)>=roofSize.z) break;
    vec2 a=roofs[k].xy,b=roofs[k].zw-a,q=p.xz-a;
    float t=clamp(dot(q,b)/max(1e-4,dot(b,b)),0.,1.);
    if(length(q-b*t)<roofSize.x) return true;
  }
  return false;
}`

// ---- drops, flakes, grains ----
const FALL_V = `
attribute vec4 seed;
uniform vec3 box;
uniform vec3 shift;    // way of a piece since the start
uniform vec3 speed;    // against the ground
uniform vec3 ride;     // speed of the camera
uniform vec4 form;     // width, longest, seconds of exposure, 0 drop 1 flake 2 grain
uniform vec4 haze;     // first seen, fully seen, starts to fade, gone (metres)
uniform float beat;
uniform float veil;    // 1 when one quad holds several streaks
uniform float ground;
varying vec2 st;
varying float strength;
varying float kind;
varying float seat;
${HEAD}
void main(){
  float own=.82+.36*seed.w;
  vec3 way=shift*own;
  if(form.w>.5&&form.w<1.5){
    // A flake sways.
    way.x+=.22*sin(beat*(.9+seed.w)+seed.x*40.);
    way.z+=.22*cos(beat*(.8+seed.x)+seed.y*40.);
  }
  vec3 at=mod(seed.xyz*box+way-cameraPosition+box*.5,box)-box*.5;
  vec3 world=at+cameraPosition;
  float away=length(at);
  strength=smoothstep(haze.x,haze.y,away)*(1.-smoothstep(haze.z,haze.w,away));
  // Pieces fade in and out at the top and the bottom of the box.
  strength*=smoothstep(.5,.40,abs(at.y)/box.y);
  if(strength<.004||world.y<ground-.4||sheltered(world)){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 v=speed*own;
  vec3 seen=v-ride;
  float len=min(form.y,length(seen)*form.z);
  vec4 a=viewMatrix*vec4(world,1.);
  vec4 b=viewMatrix*vec4(world+normalize(seen)*max(len,form.x),1.);
  vec2 dir=b.xy/min(-.02,b.z)-a.xy/min(-.02,a.z);
  float l=length(dir);
  dir=l>1e-5?-dir/l:vec2(0.,1.);
  // Never thinner than a pixel: then fainter instead.
  float px=-a.z*2./(projectionMatrix[1][1]*720.);
  float w=form.x*(.7+.6*seed.y);
  float wide=max(w,px*1.25);
  strength*=mix(1.,w/wide,veil>.5?0.:.8);
  if(form.w>.5&&form.w<1.5) strength=min(1.,strength*1.2);
  vec4 p=mix(a,b,position.y+.5);
  p.xy+=vec2(-dir.y,dir.x)*position.x*wide*(veil>.5?1.:2.);
  if(b.z>-.03||a.z>-.03){ gl_Position=vec4(2.,2.,2.,1.); return; }
  st=position.xy*2.;
  kind=form.w; seat=seed.x*91.+seed.z*37.;
  gl_Position=projectionMatrix*p;
}`
const FALL_F = `
varying vec2 st;
varying float strength;
varying float kind;
varying float seat;
uniform vec3 tone;
uniform float power;
uniform float veil;
void main(){
  float a;
  if(veil>.5){
    // Seven thin streaks of different length in one sheet.
    float x=(st.x*.5+.5)*7.,id=floor(x);
    float h=fract(sin(id*17.3+seat)*4375.5),h2=fract(h*57.31);
    float line=smoothstep(.30,.0,abs(fract(x)-.3-.4*h2));
    float y=st.y*.5+.5;
    a=line*smoothstep(h*.55,h*.55+.12,y)*smoothstep(h*.55+.45,h*.55+.30,y)*(.4+.6*h2);
    a*=1.-st.x*st.x;
  } else if(kind<.5) a=(1.-abs(st.x))*smoothstep(1.,.55,abs(st.y))*(.75+.25*st.y);
  else { float r=length(st); a=smoothstep(1.,kind<1.5?.25:.5,r); }
  a*=strength*power;
  if(a<.004) discard;
  gl_FragColor=vec4(tone,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- dust, powder and mist near the ground ----
const PUFF_V = `
attribute vec4 seed;
uniform vec3 box;
uniform vec3 shift;
uniform float ground;
uniform float size;
uniform float beat;
varying vec2 st;
varying float strength;
varying vec2 turn;
varying float high;
${HEAD}
void main(){
  vec3 at=mod(seed.xyz*box+shift*(.7+.6*seed.w)-cameraPosition+box*.5,box)-box*.5;
  vec3 world=vec3(at.x+cameraPosition.x,ground+size*(.10+.62*seed.y*seed.y),at.z+cameraPosition.z);
  float away=length(at.xz);
  strength=smoothstep(1.6,4.5,away)*(1.-smoothstep(box.x*.34,box.x*.5,away))*(.55+.45*sin(beat*.7+seed.w*40.));
  if(strength<.01||sheltered(world)){ gl_Position=vec4(2.,2.,2.,1.); return; }
  st=position.xy*2.;
  float s=size*(.7+.8*seed.w);
  vec4 p=viewMatrix*vec4(world,1.);
  p.xy+=position.xy*vec2(s*1.7,s);
  turn=seed.xz*7.;
  high=position.y+.5;
  gl_Position=projectionMatrix*p;
}`
const PUFF_F = `
varying vec2 st;
varying float strength;
varying vec2 turn;
varying float high;
uniform sampler2D cloud;
uniform vec3 tone;
uniform float power;
uniform float beat;
void main(){
  float n=texture2D(cloud,st*vec2(.13,.09)+turn+vec2(beat*.021,0.)).g*.62+texture2D(cloud,st*.31-turn-vec2(beat*.03,0.)).r*.38;
  float a=smoothstep(1.,.1,length(st)+(.55-n)*1.15);
  a*=strength*power*smoothstep(0.,.30,high);
  if(a<.004) discard;
  gl_FragColor=vec4(tone*(.82+.36*n),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- the front of a storm ----
const WALL_V = `
varying vec2 at;
varying float away;
void main(){
  at=uv;
  vec4 p=modelViewMatrix*vec4(position,1.);
  away=-p.z;
  gl_Position=projectionMatrix*p;
}`
const WALL_F = `
varying vec2 at;
varying float away;
uniform sampler2D cloud;
uniform vec3 tone;
uniform vec3 deep;
uniform float power;
uniform float beat;
uniform float streaks;
void main(){
  vec2 p=vec2(at.x*5.,at.y);
  float a,b;
  if(streaks>.5){
    // Rain or snow hangs from the clouds like a curtain.
    a=texture2D(cloud,p*vec2(.9,.05)+vec2(0.,beat*.012)).g*.6+texture2D(cloud,p*vec2(3.1,.11)+vec2(.3,beat*.03)).r*.4;
    b=smoothstep(.22,.75,a)*smoothstep(1.,.62,at.y)*.8;
  } else {
    // Dust boils up: lumps that roll over their own top.
    float roll=texture2D(cloud,p*vec2(.24,.30)+vec2(beat*.004,-beat*.011)).r;
    a=texture2D(cloud,p*vec2(.62,.66)+vec2(roll*.18,-beat*.026)).g*.58+roll*.42;
    float top=.50+.42*texture2D(cloud,vec2(p.x*.21+beat*.002,.3)).g+.14*(a-.5);
    b=smoothstep(top,top-.16-.10*a,at.y);
  }
  float sides=smoothstep(0.,.16,at.x)*smoothstep(1.,.84,at.x);
  float alpha=b*sides*power*smoothstep(2.,26.,away);
  if(alpha<.004) discard;
  vec3 c=mix(deep,tone,clamp(a*1.5-.35+.35*at.y,0.,1.));
  gl_FragColor=vec4(c,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- splashes ----
const HIT_V = `
attribute vec4 born;  // where and when
attribute vec4 look;  // size, seed, how long
uniform float beat;
varying vec2 st;
varying vec2 age;
void main(){
  float k=(beat-born.w)/look.z;
  if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec4 p=viewMatrix*vec4(born.xyz,1.);
  float near=smoothstep(.35,.9,-p.z);
  p.xy+=vec2(position.x*2.1*(.4+.8*k),position.y+.42)*look.x;
  st=vec2(position.x*2.,position.y+.5);
  age=vec2(k,look.y);
  if(near<.01){ gl_Position=vec4(2.,2.,2.,1.); return; }
  gl_Position=projectionMatrix*p;
}`
const HIT_F = `
varying vec2 st;
varying vec2 age;
uniform vec3 tone;
uniform float power;
void main(){
  // Five drops jump up in a crown and fall back.
  float a=0.,k=age.x;
  for(int q=0;q<5;q++){
    float f=float(q),h=fract(sin(f*12.9+age.y*78.2)*4375.5);
    vec2 at=vec2((f-2.)*.40*(.35+.65*k)+(h-.5)*.2,(.45+.5*h)*4.*k*(1.-k)*(1.-.12*abs(f-2.)));
    a+=smoothstep(.15,.03,length((st-at)*vec2(1.,.8)));
  }
  a+=.55*smoothstep(.22,.0,abs(st.y-.04)*4.+max(0.,abs(st.x)-k)*3.)*(1.-k);
  a=min(1.,a)*power*(1.-k*k);
  if(a<.01) discard;
  gl_FragColor=vec4(tone,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- drops on the camera ----
const LENS_V = `
attribute vec4 seed;
uniform float beat;
uniform float amount;
uniform float aspect;
varying vec2 st;
varying float strength;
void main(){
  // Each drop lands, sits, and some run down.
  float life=2.6+3.4*seed.w,t=beat/life+seed.z*7.,n=floor(t),k=fract(t);
  vec3 r=fract(sin(vec3(1.7,2.9,4.1)*(n+seed.x*91.)+seed.y*17.)*4375.5);
  strength=step(r.z,amount)*smoothstep(0.,.03,k)*smoothstep(1.,.75,k);
  if(strength<.01){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec2 at=vec2(r.x,r.y)*2.-1.;
  // The middle of the picture stays clear.
  at+=normalize(at+vec2(.001))*.38*smoothstep(.75,.0,length(at));
  float runs=step(.62,seed.y);
  at.y-=runs*k*k*(.5+.5*seed.w);
  float s=(.016+.030*seed.w*seed.w)*(1.+.25*runs);
  st=position.xy*2.;
  gl_Position=vec4(at.x+position.x*s*2./aspect,at.y+position.y*s*2.*(1.+runs*.7),0.,1.);
}`
const LENS_F = `
varying vec2 st;
varying float strength;
uniform vec3 above;
uniform vec3 below;
void main(){
  float r=length(st*vec2(1.,1.+.12*st.y));
  float a=smoothstep(1.,.82,r);
  // A drop shows the world upside down: sky below, ground above.
  float up=st.y+.25*st.x;
  vec3 c=mix(above,below,smoothstep(-.55,.45,up));
  c*=.72+.42*smoothstep(.2,.95,r);
  c+=above*1.6*smoothstep(.20,.05,length(st-vec2(-.32,.42)));
  a*=strength*mix(.30,.78,smoothstep(.15,1.,r));
  if(a<.01) discard;
  gl_FragColor=vec4(c,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const BOLT_V = `attribute float fade; varying float f; void main(){ f=fade; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const BOLT_F = `varying float f; uniform float power; void main(){ gl_FragColor=vec4(vec3(.75,.85,1.)*power*f*3.,power*f); 
  #include <colorspace_fragment>
}`

/** Pieces of roof near a place: tunnels as short straight lines on the map. */
export function roofsOf(track) {
  const out = []
  for (const f of track.features ?? []) {
    if (f.type !== 'tunnel') continue
    const n = Math.max(1, Math.round(f.length / 3))
    const high = track.theme === 'glass' ? 2.9 : tube(track, f).top + 0.4
    for (let k = 0; k < n; k++) {
      const a = track.sample(f.s - f.length / 2 + (k * f.length) / n)
      const b = track.sample(f.s - f.length / 2 + ((k + 1) * f.length) / n)
      const y = (a.y + b.y) / 2
      out.push({ line: [a.x, a.z, b.x, b.z], y, width: a.width, high })
    }
  }
  return out
}

export function rainfall(T, { scene, camera, track, quality, clouds }) {
  const many = MANY[quality] ?? MANY[1]
  const root = new T.Group()
  root.name = 'Weather'
  scene.add(root)
  const trash = []
  const keep = x => (trash.push(x), x)
  let draw = 4919
  const random = () => {
    draw = (Math.imul(1664525, draw) + 1013904223) | 0
    return (draw >>> 0) / 4294967296
  }
  const roofs = roofsOf(track)
  const roofLines = Array.from({ length: ROOFS }, () => new T.V4())
  const shared = {
    beat: { value: 0 },
    roofs: { value: roofLines },
    roofSize: { value: new T.V4(0, -99, 0, 0) },
    ground: { value: 0 },
  }
  /** Quads with one seed each, drawn in one call. */
  function swarm(count, vertexShader, fragmentShader, uniforms, attributes = { seed: 4 }) {
    const g = keep(new T.Geometry())
    const q = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]
    g.setAttribute('position', new T.Attribute(new Float32Array(q), 3))
    g.setIndex(new T.Attribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1))
    // The page has no class for this, but the renderer asks for the flag only.
    g.isInstancedBufferGeometry = true
    g.instanceCount = 0
    for (const [name, size] of Object.entries(attributes)) {
      const a = new T.InstancedAttribute(new Float32Array(count * size), size)
      if (name === 'seed') for (let k = 0; k < a.array.length; k++) a.array[k] = random()
      else a.setUsage(35048)
      g.setAttribute(name, a)
    }
    const m = new T.Mesh(
      g,
      keep(
        new T.Shader({
          vertexShader,
          fragmentShader,
          uniforms: { ...shared, ...uniforms },
          transparent: true,
          depthWrite: false,
          side: 2,
        }),
      ),
    )
    m.frustumCulled = false
    m.matrixAutoUpdate = false
    m.visible = false
    root.add(m)
    return m
  }
  const own = extra => ({
    box: { value: new T.V3(1, 1, 1) },
    shift: { value: new T.V3() },
    speed: { value: new T.V3() },
    ride: { value: new T.V3() },
    form: { value: new T.V4() },
    haze: { value: new T.V4() },
    veil: { value: 0 },
    tone: { value: new T.V3() },
    power: { value: 1 },
    ...extra,
  })
  const near = swarm(many.near, FALL_V, FALL_F, own())
  const far = swarm(many.far, FALL_V, FALL_F, own({ veil: { value: 1 } }))
  near.renderOrder = 7
  far.renderOrder = 6
  const puffs = swarm(many.puffs, PUFF_V, PUFF_F, {
    box: { value: new T.V3(30, 1, 30) },
    shift: { value: new T.V3() },
    size: { value: 2 },
    cloud: { value: clouds },
    tone: { value: new T.V3() },
    power: { value: 0 },
  })
  puffs.renderOrder = 6
  const hits = swarm(
    many.hits,
    HIT_V,
    HIT_F,
    { tone: { value: new T.V3() }, power: { value: 0 } },
    { born: 4, look: 4 },
  )
  hits.renderOrder = 5
  const lens = swarm(many.lens, LENS_V, LENS_F, {
    amount: { value: 0 },
    aspect: { value: 1 },
    above: { value: new T.V3() },
    below: { value: new T.V3() },
  })
  lens.material.depthTest = false
  lens.renderOrder = 60

  // The front: a curved wall that comes from upwind.
  const wide = 40
  const wallShape = keep(new T.Geometry())
  {
    const at = []
    const uv = []
    const index = []
    for (let k = 0; k <= wide; k++) {
      const a = (k / wide - 0.5) * 2.1
      for (const y of [0, 1]) {
        at.push(Math.sin(a) * 130, y * 34 - 4, 130 - Math.cos(a) * 130)
        uv.push(k / wide, y)
      }
      if (k) index.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2)
    }
    wallShape.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
    wallShape.setAttribute('uv', new T.Attribute(new Float32Array(uv), 2))
    wallShape.setIndex(new T.Attribute(new Uint16Array(index), 1))
  }
  const wall = new T.Mesh(
    wallShape,
    keep(
      new T.Shader({
        vertexShader: WALL_V,
        fragmentShader: WALL_F,
        uniforms: {
          beat: shared.beat,
          cloud: { value: clouds },
          tone: { value: new T.V3() },
          deep: { value: new T.V3() },
          power: { value: 0 },
          streaks: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: 2,
      }),
    ),
  )
  wall.frustumCulled = false
  wall.visible = false
  wall.renderOrder = 3
  root.add(wall)
  const centre = track.nodes.reduce(
    (c, q) => [c[0] + q.x / track.nodes.length, c[1] + q.z / track.nodes.length],
    [0, 0],
  )

  // A bolt: a bent ribbon that forks twice.
  const LINKS = 26
  const boltShape = keep(new T.Geometry())
  const boltAt = new T.Attribute(new Float32Array(LINKS * 3 * 4 * 3), 3)
  const boltFade = new T.Attribute(new Float32Array(LINKS * 3 * 4), 1)
  {
    const index = []
    for (let k = 0; k < LINKS * 3; k++) {
      const v = k * 4
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
    }
    boltShape.setAttribute('position', boltAt)
    boltShape.setAttribute('fade', boltFade)
    boltShape.setIndex(new T.Attribute(new Uint16Array(index), 1))
  }
  const bolt = new T.Mesh(
    boltShape,
    keep(
      new T.Shader({
        vertexShader: BOLT_V,
        fragmentShader: BOLT_F,
        uniforms: { power: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: 2,
        side: 2,
      }),
    ),
  )
  bolt.frustumCulled = false
  bolt.visible = false
  bolt.renderOrder = 2
  root.add(bolt)
  let struck = null
  function strike(b, eye) {
    const seeds = dice(Math.round(b.t * 1000) + 7)
    const far2 = 150 + 60 * (1 - b.near)
    const len = Math.hypot(b.x, b.z) || 1
    const [dx, dz] = [b.x / len, b.z / len]
    let link = 0
    const at = boltAt.array
    const fade = boltFade.array
    at.fill(0)
    fade.fill(0)
    const run = (x, y, z, width, steps, down, lean) => {
      const points = []
      for (let k = 0; k < steps; k++) {
        points.push([x, y, z])
        const jump = (seeds() - 0.5) * 9 + lean
        x += -dz * jump
        z += dx * jump
        y -= down * (0.6 + 0.8 * seeds())
      }
      for (let k = 0; k + 1 < points.length && link < LINKS * 3; k++, link++) {
        const [p, q] = [points[k], points[k + 1]]
        const w = width * (1 - (0.6 * k) / steps)
        const o = link * 4
        ;[
          [p, -1],
          [p, 1],
          [q, -1],
          [q, 1],
        ].forEach(([c, side], n) => {
          at[(o + n) * 3] = c[0] - dz * w * side
          at[(o + n) * 3 + 1] = c[1]
          at[(o + n) * 3 + 2] = c[2] + dx * w * side
          fade[o + n] = 1 - (0.75 * (k + (n > 1 ? 1 : 0))) / steps
        })
      }
      return points
    }
    const x = eye.x + dx * far2
    const z = eye.z + dz * far2
    const main = run(x, 78, z, 0.42, LINKS, 3.4, 0)
    for (const from of [6, 12]) {
      const p = main[from + Math.floor(seeds() * 4)]
      if (p) run(p[0], p[1], p[2], 0.2, 12, 2.4, seeds() < 0.5 ? -3 : 3)
    }
    boltAt.needsUpdate = boltFade.needsUpdate = true
  }

  const last = new T.V3()
  const ride = new T.V3()
  let started = false
  let nextHit = 0
  let owed = 0

  /** Put the nearest roofs into the shader. The list changes slowly. */
  const shelterAt = new T.V3(1e9, 0, 0)
  function shelter(eye) {
    if (shelterAt.distanceToSquared(eye) < 4) return
    shelterAt.copy(eye)
    for (const r of roofs)
      r.away =
        ((r.line[0] + r.line[2]) / 2 - eye.x) ** 2 + ((r.line[1] + r.line[3]) / 2 - eye.z) ** 2
    roofs.sort((a, b) => a.away - b.away)
    let n = 0
    let top = -99
    while (n < ROOFS && n < roofs.length && roofs[n].away < 1600) {
      const { line, y, high } = roofs[n]
      roofLines[n++].set(line[0], line[1], line[2], line[3])
      top = Math.max(top, y + high)
    }
    shared.roofSize.value.set(n ? roofs[0].width + 0.25 : 0, top, n, 0)
  }
  function covered(x, y, z) {
    const r = shared.roofSize.value
    if (y > r.y) return false
    for (let k = 0; k < r.z; k++) {
      const l = roofLines[k]
      const bx = l.z - l.x
      const bz = l.w - l.y
      const t = clamp(((x - l.x) * bx + (z - l.y) * bz) / (bx * bx + bz * bz))
      if (Math.hypot(x - l.x - bx * t, z - l.y - bz * t) < r.x) return true
    }
    return false
  }
  near.material.uniforms.haze.value.set(0.3, 1, 4, 5.8)
  far.material.uniforms.haze.value.set(4, 8, 14, 20)
  far.material.uniforms.box.value.set(40, 15, 40)

  /** The road and the lids answer the rain. */
  function splash(now, light, cars, car, dt, inside) {
    const u = hits.material.uniforms
    u.tone.value.copy(light.drop)
    u.power.value = 0.62
    hits.geometry.instanceCount = many.hits
    const { born, look } = hits.geometry.attributes
    const wet = now.rain * smooth(0.02, 0.3, now.wet + now.rain * 0.3)
    owed = Math.min(30, owed + (dt * many.hits * wet) / 0.2)
    const first = nextHit
    let fresh = 0
    while (owed >= 1) {
      owed--
      let x
      let y
      let z
      let size = 0.022 + 0.03 * random()
      if (random() < 0.16) {
        const c = cars[Math.floor(random() * cars.length)] ?? car
        const a = (random() - 0.5) * 0.4
        const b = (random() - 0.5) * 0.62
        const cy = Math.cos(c.yaw)
        const sy = Math.sin(c.yaw)
        x = c.x + cy * a - sy * b
        z = c.z + sy * a + cy * b
        y = c.y + 0.585
        size *= 0.6
      } else {
        const s = car.s + (inside ? 0 : -1.5) + random() ** 1.4 * 9
        const at = track.sample(s, (random() * 2 - 1) * track.sample(s, 0).width)
        x = at.x
        y = at.y
        z = at.z
      }
      if (roofs.length && covered(x, y, z)) continue
      const k = nextHit
      nextHit = (nextHit + 1) % many.hits
      born.setXYZW(k, x, y, z, shared.beat.value + random() * dt)
      look.setXYZW(k, size, random(), 0.13 + 0.09 * random(), 0)
      fresh++
    }
    if (!fresh) return
    for (const a of [born, look]) {
      a.clearUpdateRanges()
      const part = Math.min(fresh, many.hits - first)
      a.addUpdateRange(first * 4, part * 4)
      if (fresh > part) a.addUpdateRange(0, (fresh - part) * 4)
      a.needsUpdate = true
    }
  }

  return {
    root,
    /**
     * `now` is pack.weather.now, `light` { drop, dust, fog, ground } are colours of the
     * scene in linear light, `me` the rover of the player.
     */
    update(now, light, cars, me, dt, { calm, inside }) {
      const eye = camera.position
      if (!started || last.distanceToSquared(eye) > 25) {
        started = true
        ride.set(0, 0, 0)
      } else if (dt > 0) {
        const k = 1 - Math.exp(-dt * 14)
        ride.x += ((eye.x - last.x) / dt - ride.x) * k
        ride.y += ((eye.y - last.y) / dt - ride.y) * k
        ride.z += ((eye.z - last.z) / dt - ride.z) * k
      }
      last.copy(eye)
      shared.beat.value += dt
      const car = cars[me]
      if (roofs.length) shelter(eye)
      shared.ground.value = car.y
      const wx = now.wind[0]
      const wz = now.wind[1]

      // One kind of piece at a time: the strongest.
      const kind =
        now.rain >= Math.max(now.snowfall, now.dust) ? 0 : now.snowfall >= now.dust ? 1 : 2
      const much = kind === 0 ? now.rain : kind === 1 ? now.snowfall : now.dust
      near.visible = far.visible = much > 0.01
      if (near.visible) {
        const p = PIECES[kind]
        const u = near.material.uniforms
        const v = far.material.uniforms
        u.speed.value.set(wx * p.drift, -p.fall, wz * p.drift)
        u.shift.value.addScaledVector(u.speed.value, dt)
        u.ride.value.copy(ride)
        u.box.value.set(p.box, p.box * 0.62, p.box)
        u.form.value.set(p.wide, p.long, p.open, kind)
        u.power.value = p.power * (0.6 + 0.4 * much)
        v.speed.value.copy(u.speed.value)
        v.shift.value.copy(u.shift.value)
        v.ride.value.copy(ride)
        v.form.value.set(p.sheet, p.sheetLong, 1, kind)
        v.power.value = p.sheetPower * (0.45 + 0.75 * much + 0.4 * now.gale)
        const tone = kind === 2 ? light.dust : light.drop
        u.tone.value.copy(tone)
        v.tone.value.copy(tone)
        near.geometry.instanceCount = Math.round(many.near * clamp(0.12 + much))
        far.geometry.instanceCount = Math.round(many.far * clamp((much - 0.1) * 1.3))
      }

      // Dust, powder and mist creep along the ground.
      const low = Math.max(now.dust * 1.1, now.snowfall * now.gale * 1.2, now.fogbank * 0.75)
      puffs.visible = low > 0.03
      if (puffs.visible) {
        const u = puffs.material.uniforms
        const drift = now.fogbank > 0.05 && now.dust < 0.05 ? 0.3 : 0.75
        u.shift.value.x += wx * drift * dt
        u.shift.value.z += wz * drift * dt
        u.size.value = now.dust > 0.05 ? 2.5 : now.fogbank > 0.05 ? 2.1 : 1.3
        u.power.value = Math.min(0.42, low * 0.4)
        u.tone.value.copy(now.dust > 0.05 ? light.dust : light.fog)
        puffs.geometry.instanceCount = many.puffs
      }

      hits.visible = now.rain > 0.02
      if (hits.visible && dt > 0) splash(now, light, cars, car, dt, inside)

      const u = lens.material.uniforms
      const glass = calm || inside || !many.lens ? 0 : now.rain * 0.95
      u.amount.value += clamp(glass - u.amount.value, -dt * 0.5, dt * 0.16)
      lens.visible = u.amount.value > 0.02
      if (lens.visible) {
        lens.geometry.instanceCount = many.lens
        u.aspect.value = camera.aspect
        u.above.value.copy(light.fog)
        u.below.value.copy(light.ground)
      }

      // The front of the storm comes from where the wind comes from.
      const f = now.front
      wall.visible = f.power > 0.01
      if (wall.visible) {
        const x = f.way[0]
        const z = f.way[1]
        wall.position.set(centre[0] - x * f.away, car.y, centre[1] - z * f.away)
        wall.rotation.set(0, Math.atan2(x, z), 0)
        wall.scale.set(1, f.high, 1)
        const w = wall.material.uniforms
        const dusty = f.kind === 'dust'
        w.power.value = f.power
        w.streaks.value = dusty ? 0 : 1
        w.tone.value.copy(dusty ? light.dust : light.fog)
        w.deep.value.copy(w.tone.value).multiplyScalar(dusty ? 0.52 : 0.72)
      }

      const b = now.bolt
      bolt.visible = !!b && now.flash > 0.03 && !calm
      if (bolt.visible) {
        if (struck !== b) strike((struck = b), eye)
        bolt.material.uniforms.power.value = Math.min(1, now.flash * 1.3)
      }
    },
    reset() {
      started = false
      shelterAt.set(1e9, 0, 0)
      hits.geometry.attributes.born.array.fill(-1e4)
      hits.geometry.attributes.born.needsUpdate = true
    },
    dispose() {
      root.removeFromParent()
      for (const x of trash) x.dispose?.()
    },
  }
}

const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}
