// The coins on the road: thick gold with a rover on one side and a bolt on the other,
// and three big ones of red gold on every circuit. They turn in a wave along their row,
// are pulled to the rover of the player, burst into sparks and fly to the counter.
//
// All of it is two draws: one for the metal and one for everything made of light, which
// is the shade under a coin, its glow on the road, the column over a big one, rings and
// sparks. What turns and falls is worked out on the card from a clock, so only coins
// that are on their way are written again.
//
// In the data of a race a coin is a 'cell' and a big one is a 'nut': see course/goods.mjs.
const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))

export const SIZE = { cell: 0.26, nut: 0.44 } // metres across
const OVER = { cell: 0.24, nut: 0.36 } // metres from the road to the middle
const FAR = 64 // metres: coins behind that are not drawn
const PULL = 1.7 // metres: from here on a coin comes to the rover
const FLIGHT = 0.52 // seconds from the road to the counter
const HOP = 0.13 // of them beside the rover
const SPIN = 2.5 // how fast they turn, in radians a second

// ---- the shape ----

/** A coin of radius 1. Its faces look along z; u is 0 to 1 in front, 1 to 2 behind, 3 on the rim. */
export function coinShape(T, fine) {
  const sides = fine ? 40 : 20
  // From the middle of the front over the rim to the middle of the back: radius, depth.
  const front = [
    [0, 0.1],
    [0.8, 0.1],
    [0.85, 0.145],
    [0.94, 0.15],
    [1, 0.105],
  ]
  const rows = [...front, ...[...front].reverse().map(([r, z]) => [r, -z])]
  const at = []
  const normal = []
  const uv = []
  const index = []
  let first = 0
  for (let j = 1; j < rows.length; j++) {
    const [a, b] = [rows[j - 1], rows[j]]
    const rim = j === front.length
    const back = j > front.length
    // The slope of this ring gives its normal.
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
    for (const [r, z] of [a, b])
      for (let i = 0; i <= sides; i++) {
        const u = (i / sides) * TAU
        const [x, y] = [Math.cos(u), Math.sin(u)]
        at.push(x * r, y * r, z)
        normal.push(x * n[0], y * n[0], n[1])
        if (rim) uv.push(3 + i / sides, z)
        else uv.push(back ? 1.5 - x * r * 0.498 : 0.5 + x * r * 0.498, 0.5 + y * r * 0.498)
      }
    for (let i = 0; i < sides; i++) {
      const [p, q] = [first + i, first + i + sides + 1]
      if (a[0]) index.push(p, q, p + 1)
      if (b[0]) index.push(p + 1, q, q + 1)
    }
    first += 2 * (sides + 1)
  }
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setAttribute('normal', new T.Attribute(new Float32Array(normal), 3))
  g.setAttribute('uv', new T.Attribute(new Float32Array(uv), 2))
  g.setIndex(new T.Attribute(new Uint16Array(index), 1))
  return g
}

// ---- the relief ----

const BOLT = 'M18-66L-40 10H-8L-20 66L42-14H8Z'
const grey = v => `rgb(${v},${v},${v})`

/** A rover from the side, 116 wide, around the point c, c. The brighter, the higher. */
function rover(pen, c, k) {
  const bar = (x, y, w, h, r, high) => {
    pen.fillStyle = grey(high)
    pen.beginPath()
    pen.roundRect(c + x * k, c + y * k, w * k, h * k, r * k)
    pen.fill()
  }
  const disc = (x, y, r, high) => {
    pen.fillStyle = grey(high)
    pen.beginPath()
    pen.arc(c + x * k, c + y * k, r * k, 0, TAU)
    pen.fill()
  }
  bar(-52, -72, 4, 48, 1, 150)
  pen.beginPath()
  pen.moveTo(c - 48 * k, c - 72 * k)
  pen.lineTo(c - 16 * k, c - 61 * k)
  pen.lineTo(c - 48 * k, c - 49 * k)
  pen.fill()
  bar(-58, -28, 116, 56, 15, 170)
  bar(-22, -40, 34, 16, 5, 150)
  bar(-58, 2, 116, 5, 0, 90)
  bar(22, -16, 26, 11, 5, 60)
  for (const x of [-39, 0, 39]) {
    disc(x, 31, 18, 70)
    disc(x, 31, 15.5, 225)
    disc(x, 31, 6.5, 110)
  }
}

/**
 * Four faces in one picture: rover and bolt for the gold, a star and a bolt in rays for
 * the red gold. Red and green are the slope, blue is the height, alpha how open it lies.
 */
function relief(W, size) {
  const n = size * 2
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, n, n)
  const k = size / 232
  const c = size / 2
  const face = (x, y, draw) => {
    pen.save()
    pen.translate(x * size, y * size)
    draw()
    // A string of pearls inside the rim.
    pen.fillStyle = grey(184)
    for (let q = 0; q < 44; q++) {
      const a = (q / 44) * TAU
      pen.beginPath()
      pen.arc(c + Math.cos(a) * size * 0.366, c + Math.sin(a) * size * 0.366, size * 0.0125, 0, TAU)
      pen.fill()
    }
    pen.restore()
  }
  const bolt = (high, scale) => {
    pen.save()
    pen.translate(c, c)
    pen.scale(k * scale, k * scale)
    pen.fillStyle = grey(high)
    pen.fill(new Path2D(BOLT))
    pen.restore()
  }
  const spikes = (count, from, to, wide, high) => {
    pen.fillStyle = grey(high)
    for (let q = 0; q < count; q++) {
      const a = (q / count) * TAU
      pen.beginPath()
      pen.moveTo(c + Math.cos(a - wide) * from * k, c + Math.sin(a - wide) * from * k)
      pen.lineTo(c + Math.cos(a) * to * k, c + Math.sin(a) * to * k)
      pen.lineTo(c + Math.cos(a + wide) * from * k, c + Math.sin(a + wide) * from * k)
      pen.fill()
    }
  }
  const star = (r, inner, high) => {
    pen.fillStyle = grey(high)
    pen.beginPath()
    for (let q = 0; q < 10; q++) {
      const a = (q / 10) * TAU - TAU / 4
      const l = (q % 2 ? inner : r) * k
      pen.lineTo(c + Math.cos(a) * l, c + Math.sin(a) * l)
    }
    pen.fill()
  }
  face(0, 0, () => rover(pen, c, k * 0.98))
  face(1, 0, () => bolt(200, 1.02))
  face(0, 1, () => {
    spikes(20, 62, 80, 0.07, 110)
    star(72, 33, 215)
    star(40, 18, 120)
  })
  face(1, 1, () => {
    spikes(24, 30, 80, 0.035, 90)
    bolt(230, 0.94)
  })
  const { data } = pen.getImageData(0, 0, n, n)
  const sharp = new Float32Array(n * n)
  for (let q = 0; q < sharp.length; q++) sharp[q] = data[q * 4] / 255
  // Soft edges: a small box three times is a bell.
  const blur = (from, r) => {
    for (let round = 0; round < 3; round++)
      for (const [a, b] of [
        [1, n],
        [n, 1],
      ]) {
        const to = new Float32Array(n * n)
        for (let j = 0; j < n; j++) {
          let sum = 0
          for (let i = -r; i <= r; i++) sum += from[j * b + clamp(i, 0, n - 1) * a]
          for (let i = 0; i < n; i++) {
            to[j * b + i * a] = sum / (2 * r + 1)
            sum +=
              from[j * b + Math.min(n - 1, i + r + 1) * a] - from[j * b + Math.max(0, i - r) * a]
          }
        }
        from = to
      }
    return from
  }
  const wide = blur(sharp, Math.round(size / 26))
  const high = blur(sharp, 1)
  const out = new Uint8Array(n * n * 4)
  const pixel = (x, y) => high[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)]
  const slope = v => Math.round(clamp(0.5 + v * 1.1) * 255)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const q = y * n + x
      out[q * 4] = slope(pixel(x - 1, y) - pixel(x + 1, y))
      out[q * 4 + 1] = slope(pixel(x, y + 1) - pixel(x, y - 1))
      out[q * 4 + 2] = Math.round(high[q] * 255)
      out[q * 4 + 3] = Math.round(clamp(0.78 + (high[q] - wide[q]) * 1.6, 0.25, 1) * 255)
    }
  const map = new W.Data(out, n, n)
  map.magFilter = 1006
  map.minFilter = 1008
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// ---- the metal ----

// `spot` is the middle and the radius. `how` is the turn of its own, how far it turned on
// top of that, 1 for a big one, and above 0 on its way to the counter.
const TURN_V = `
attribute vec4 spot; attribute vec4 how; uniform float coinTime;
varying vec2 vFace; varying vec3 vLocal; varying vec2 vTurn; varying vec4 vHow; varying vec3 vPlace;
`
const TURN_AT = `
  float coinTurn=coinTime*${SPIN.toFixed(2)}*mix(1.,.62,how.z)+how.x+how.y;
  vTurn=vec2(cos(coinTurn),sin(coinTurn)); vHow=how; vLocal=normal; vFace=uv;
  float coinFar=length(cameraPosition-spot.xyz);
  float coinSize=spot.w*(1.+smoothstep(8.,36.,coinFar)*(1.-step(.01,how.w)));
  vec3 coinAt=position*coinSize;
  vPlace=spot.xyz+vec3(coinAt.x*vTurn.x+coinAt.z*vTurn.y,coinAt.y,-coinAt.x*vTurn.y+coinAt.z*vTurn.x);
  vPlace.y+=(.028+.02*how.z)*sin(coinTime*2.1+how.x*1.7)*(1.-step(.01,how.w));
  transformed=vPlace;
`
const METAL = `
uniform sampler2D relief; uniform vec3 coinSun; uniform vec4 coinLight; uniform float coinTime;
varying vec2 vFace; varying vec3 vLocal; varying vec2 vTurn; varying vec4 vHow; varying vec3 vPlace;
vec3 coinWorld; float coinOpen;
vec3 coinLook(vec3 real){
  vec3 view=normalize(cameraPosition-vPlace); float facing=clamp(dot(coinWorld,view),0.,1.);
  vec3 r=reflect(-view,coinWorld);
  // What a coin mirrors: warm road, a bright strip at the horizon, the sky, the sun.
  vec3 env=mix(vec3(.15,.09,.05),vec3(.80,.64,.44),smoothstep(-.8,.0,r.y));
  env=mix(env,vec3(.46,.52,.62),smoothstep(.1,.8,r.y));
  env+=vec3(1.3,1.15,.92)*exp(-pow((r.y-.09)*7.,2.));
  env*=coinLight.x;
  env+=vec3(1.,.93,.8)*pow(max(dot(r,coinSun),0.),42.)*coinLight.y;
  vec3 gold=vec3(1.,.58,.085);
  float hue=facing*.8+vHow.x*.05+.12*sin(coinTime*.7);
  vec3 sheen=.5+.5*cos(6.2832*(hue+vec3(0.,.36,.62)));
  vec3 red=mix(vec3(1.,.13,.10),sheen*vec3(1.1,.34,1.),.2+.5*pow(1.-facing,1.5));
  vec3 tint=mix(gold,red,vHow.z);
  float rim=pow(1.-facing,3.);
  vec3 c=env*mix(tint,vec3(1.,.86,.62),rim*.55)*coinOpen;
  // In the dark places metal of this colour glows deeper, not greyer.
  c+=tint*tint*(.13+.12*rim)*coinLight.z;
  // A glint runs over the face now and then.
  if(vFace.x<2.5){
    vec2 q=fract(vFace)-.5; float run=fract(coinTime*.42-vHow.x*.13)*4.-1.4;
    float d=q.x*.8+q.y*.6-run; c+=vec3(1.,.88,.6)*(exp(-d*d*130.)+.5*exp(-pow((d+.13)*24.,2.)))*1.5*coinLight.x*coinOpen;
  }
  return mix(c,real,.22);
}
`

/** The metal: the light of the game a little, a small sky of its own for the most part. */
function metal(W, uniforms) {
  const m = new W.Standard({ color: 0xffb52e, metalness: 1, roughness: 0.26 })
  m.customProgramCacheKey = () => 'rally-coins'
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      TURN_V +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TURN_AT)
    s.fragmentShader =
      METAL +
      s.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `vec3 coinN=normalize(vLocal); coinOpen=1.;
          if(vFace.x>2.5){
            // The milled edge. Far away its grooves would only flicker.
            float g=(vFace.x-3.)*6.2832*64.; float near=smoothstep(2.4,.5,fwidth(g));
            coinN=normalize(coinN+vec3(-coinN.y,coinN.x,0.)*cos(g)*.8*near);
            coinOpen=1.-.35*near*(.5-.5*sin(g));
          } else {
            vec2 tile=vec2(vFace.x,1.-vFace.y+vHow.z)*.5; vec4 cut=texture2D(relief,tile);
            coinN=normalize(coinN+vec3((cut.r-.5)*2.6*(vFace.x>1.?-1.:1.),(cut.g-.5)*2.6,0.)); coinOpen=cut.a;
          }
          coinWorld=vec3(coinN.x*vTurn.x+coinN.z*vTurn.y,coinN.y,-coinN.x*vTurn.y+coinN.z*vTurn.x);
          normal=normalize((viewMatrix*vec4(coinWorld,0.)).xyz);`,
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight=coinLook(outgoingLight);\n#include <opaque_fragment>',
        )
  }
  return m
}

// ---- the light ----

// `place` is a point and a size, `form` the kind, the strength, a number of the kind and
// 1 for a big coin, `way` a direction and a time. The colours are multiplied already, so
// one draw can darken the road and light it.
const GROUND = 0
const HALO = 1
const COLUMN = 2
const SPARK = 3
const RING = 4
const LIGHT_V = `
attribute vec4 place; attribute vec4 form; attribute vec4 way; uniform float coinTime;
varying vec2 st; varying vec4 v; varying vec4 f;
void main(){
  st=position.xy*2.; f=form; v=vec4(0.); vec3 p=place.xyz; float size=place.w; vec4 eye;
  float far=length(cameraPosition-place.xyz);
  if(form.x<.5){
    // Flat on the road, which may lean and climb. The shade turns with the coin.
    float c=cos(way.x),s=sin(way.x); vec2 q=position.xy*size;
    p+=vec3(q.x*c-q.y*s,q.x*way.y-q.y*way.z,q.x*s+q.y*c);
    float t=coinTime*${SPIN.toFixed(2)}*mix(1.,.62,form.w)+way.w; v=vec4(cos(t+way.x),sin(t+way.x),far,0.);
    eye=viewMatrix*vec4(p,1.);
  } else if(form.x<1.5){
    eye=viewMatrix*vec4(p,1.); eye.xy+=position.xy*size*(1.+smoothstep(6.,40.,far)); eye.z+=.12;
    v=vec4(pow(.5+.5*sin(coinTime*1.7+way.w*3.),18.),far,way.w,0.);
  } else if(form.x<2.5){
    vec2 q=normalize(cameraPosition.xz-p.xz); p.xz+=vec2(q.y,-q.x)*position.x*size*(1.+smoothstep(10.,60.,far)); p.y+=(position.y+.5)*form.z;
    v=vec4(far,way.w,0.,0.); eye=viewMatrix*vec4(p,1.);
  } else {
    float t=coinTime-way.w; float k=t/form.z;
    if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    if(form.x<3.5){
      float slow=(1.-exp(-t*1.1))/1.1; p+=way.xyz*slow+vec3(0.,-3.4*t*t,0.);
      vec3 w=(viewMatrix*vec4(way.xyz*exp(-t*1.1)+vec3(0.,-6.8*t,0.),0.)).xyz; vec2 d=normalize(w.xy+vec2(1e-4));
      vec2 q=position.xy*size*(1.-k*k); eye=viewMatrix*vec4(p,1.);
      eye.xy+=d*q.x*(1.+length(w.xy)*.55)+vec2(-d.y,d.x)*q.y; v=vec4((1.-k)*smoothstep(.7,1.8,-eye.z),0.,0.,0.);
    } else {
      eye=viewMatrix*vec4(p+way.xyz*t,1.); eye.xy+=position.xy*size*mix(.25,1.,1.-pow(1.-k,3.)); v=vec4(k,smoothstep(1.,2.2,-eye.z),0.,0.);
    }
  }
  gl_Position=projectionMatrix*eye;
}`
const LIGHT_F = `
varying vec2 st; varying vec4 v; varying vec4 f; uniform vec4 coinLight; uniform float coinTime;
void main(){
  float r=length(st); vec3 c=vec3(0.); float a=0.;
  vec3 gold=vec3(1.,.56,.12); vec3 warm=vec3(1.,.72,.27); vec3 red=vec3(1.,.24,.16);
  if(f.x<.5){
    // Along the coin the shade is wide, across it is narrow.
    vec2 q=vec2(st.x*v.x+st.y*v.y,-st.x*v.y+st.y*v.x);
    float dark=smoothstep(1.,.0,length(q*vec2(2.5,5.2)))*.62*f.z;
    c=mix(gold,red,f.w)*pow(max(0.,1.-r),1.8)*f.y*coinLight.w*(1.-dark); a=dark*f.y;
  } else if(f.x<1.5){
    if(r>1.) discard;
    float g=pow(1.-r,2.6)*mix(.16,.5,smoothstep(3.,22.,v.y));
    // A star, when the face of the coin catches the light.
    vec2 q=abs(st); float ray=max(0.,1.-q.x*1.1)*exp(-q.y*34.)+max(0.,1.-q.y*1.1)*exp(-q.x*34.);
    c=mix(gold,red,f.w)*g*coinLight.w+warm*ray*v.x*.9;
    if(f.w>.5) for(int k=0;k<6;k++){
      float n=float(k); float t=fract(coinTime*.38+n*.171+v.z);
      vec2 m=vec2(sin(n*2.4+coinTime*(.6+n*.13))*.52,t*1.7-.85);
      c+=mix(warm,red,fract(n*.5))*smoothstep(.05,.0,length(st-m))*sin(t*3.14)*1.5;
    }
    c*=f.y;
  } else if(f.x<2.5){
    float up=st.y*.5+.5; float x=abs(st.x);
    float beam=exp(-x*x*22.)+.34*exp(-x*x*3.6)*(1.-x);
    float fade=pow(1.-up,1.5)*smoothstep(0.,.05,up)*(.82+.18*sin(up*22.-coinTime*3.));
    c=mix(red,vec3(1.,.62,.34),exp(-x*x*22.))*beam*fade*f.y*mix(.3,1.,smoothstep(3.,16.,v.x));
  } else if(f.x<3.5){
    float b=max(0.,1.-r); c=mix(mix(gold,warm,b),mix(red,warm,b),f.w)*b*b*v.x*3.2*f.y;
  } else {
    float w=mix(.10,.02,v.x); float ring=smoothstep(w,.0,abs(r-(1.-w)))*(1.-v.x)*(1.-v.x);
    c=mix(warm,vec3(1.,.5,.32),f.w)*(ring+pow(max(0.,1.-r),3.)*pow(1.-v.x,4.))*f.y*v.y;
  }
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`

const SPARKS = 72 // sparks and rings that live at the same time
const SHOWER = 14 // coins that rain down after a perfect row

/**
 * T and W are the parts of the engine from the game. `items` comes from layout(), with
 * the place on the road of each item in `at`. `counter()` says where the counter stands
 * on the screen: { x, y } from -1 to 1.
 */
export function coins(T, W, { root, items, camera, dark, quality, roll, sun, counter }) {
  const trash = []
  const keep = x => (trash.push(x), x)
  const fine = quality > 0
  const home = item => [item.at.x, item.at.y + (item.up ?? 0) + OVER[item.kind], item.at.z]
  const list = items.map((item, k) => ({
    ...item,
    k,
    big: item.kind === 'nut',
    p: home(item),
    size: 1, // how much of it is there, 0 to 1
    phase: item.kind === 'nut' ? k * 1.3 : (item.row ?? 0) * 1.1 - (item.step ?? 0) * 0.42,
    spin: 0, // how far it turned on top of the clock
    pull: 0, // how much the rover pulls, 0 to 1
    fly: 0, // seconds since the rover took it
    from: [0, 0, 0],
    wide: 0, // how large it looked then: radius over distance
    seen: false,
  }))
  const light = {
    relief: { value: keep(relief(W, fine ? 256 : 128)) },
    coinTime: { value: 0 },
    coinSun: { value: new T.V3(0.4, 0.7, 0.3) },
    // How bright its sky is, its sun, its own light, and the light it throws.
    coinLight: { value: dark ? new T.V4(0.6, 0.35, 1.5, 1) : new T.V4(1.06, 2.1, 1, 0.42) },
  }
  if (sun) light.coinSun.value.copy(sun).normalize()

  function mesh(geometry, material, count, names) {
    keep(geometry)
    const m = keep(new T.Instanced(geometry, keep(material), count))
    m.frustumCulled = false
    const one = new T.Matrix()
    for (let k = 0; k < count; k++) m.setMatrixAt(k, one)
    const attributes = names.map(name => {
      const a = new T.InstancedAttribute(new Float32Array(count * 4), 4)
      a.setUsage(35048)
      geometry.setAttribute(name, a)
      return a
    })
    m.count = 0
    root.add(m)
    return [m, attributes]
  }
  const [body, coin] = mesh(coinShape(T, fine), metal(W, light), list.length + SHOWER, [
    'spot',
    'how',
  ])
  body.name = 'Coins'
  const [glow, quad] = mesh(
    new T.Plane(1, 1),
    new T.Shader({
      vertexShader: LIGHT_V,
      fragmentShader: LIGHT_F,
      uniforms: light,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: 2,
      blending: 5,
      blendEquation: 100,
      blendSrc: 201,
      blendDst: 205,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    SPARKS + list.length * 2 + 6,
    ['place', 'form', 'way'],
  )
  glow.name = 'Light of the coins'
  glow.renderOrder = 3
  const [spot, how] = coin
  const [place, form, way] = quad
  for (let k = 0; k < SPARKS; k++) {
    form.setXYZW(k, SPARK, 0, 1, 0)
    way.setXYZW(k, 0, 0, 0, -99)
  }

  let clock = 0
  let next = 0
  let fresh = true // new sparks in this frame
  /** One quad that lives for `life` seconds. */
  function spark(kind, x, y, z, size, power, life, big, a = 0, b = 0, c = 0) {
    place.setXYZW(next, x, y, z, size)
    form.setXYZW(next, kind, power, life, big ? 1 : 0)
    way.setXYZW(next, a, b, c, clock)
    next = (next + 1) % SPARKS
    fresh = true
  }
  function burst(item, car) {
    const [x, y, z] = item.p
    const { big } = item
    const fx = Math.sin(car.yaw) * car.speed * 0.92
    const fz = -Math.cos(car.yaw) * car.speed * 0.92
    if (big) spark(RING, x, y, z, 2.6, 1.3, 0.6, true, fx, 0, fz)
    else spark(RING, x, y, z, 0.95, 0.9, 0.26, false, fx, 0, fz)
    const many = (big ? 26 : 9) * (fine ? 1 : 0.6)
    for (let k = 0; k < many; k++) {
      const a = roll() * TAU
      const f = (0.7 + roll() * 1.9) * (big ? 1.5 : 1)
      const size = (0.05 + roll() * 0.05) * (big ? 1.5 : 1)
      const life = 0.35 + roll() * (big ? 0.7 : 0.3)
      const v = [fx + Math.cos(a) * f, 0.8 + roll() * 2.4, fz + Math.sin(a) * f]
      spark(SPARK, x, y, z, size, 1, life, big, ...v)
    }
  }

  // Coins of the shower: they jump out of the rover and rain on the road.
  const rain = Array.from({ length: SHOWER }, () => ({ life: 0, p: [0, 0, 0], v: [0, 0, 0] }))
  let raining = 0
  function shower(car) {
    for (const o of rain) {
      const a = roll() * TAU
      const f = 0.5 + roll() * 1.5
      o.life = 1.05 + roll() * 0.25
      o.p = [car.x, car.y + 0.55, car.z]
      o.v = [
        Math.sin(car.yaw) * car.speed * 0.9 + Math.cos(a) * f,
        3 + roll() * 1.9,
        -Math.cos(car.yaw) * car.speed * 0.9 + Math.sin(a) * f,
      ]
      o.turn = roll() * TAU
      o.floor = car.y + 0.09
    }
    raining = SHOWER
    const { speed, yaw } = car
    const on = [Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed]
    spark(RING, car.x, car.y + 0.5, car.z, 1.7, 0.7, 0.4, false, ...on)
  }

  // ---- the way to the counter ----
  const goal = new T.V3()
  /** The counter as a point a bit more than a metre in front of the camera. */
  function aim() {
    const { x, y } = counter?.() ?? { x: 0.8, y: 0.8 }
    const m = camera.matrixWorld.elements
    const deep = 1.25
    const up = Math.tan((camera.fov * Math.PI) / 360) * deep
    const [a, b] = [x * up * camera.aspect, y * up]
    goal.set(
      m[12] + m[0] * a + m[4] * b - m[8] * deep,
      m[13] + m[1] * a + m[5] * b - m[9] * deep,
      m[14] + m[2] * a + m[6] * b - m[10] * deep,
    )
  }

  let slot = 0
  function write(x, y, z, r, phase, spin, big, gone) {
    spot.setXYZW(slot, x, y, z, r)
    how.setXYZW(slot++, phase, spin, big ? 1 : 0, gone)
  }
  let lit = SPARKS
  function shine(kind, x, y, z, size, power, a, big, yaw, bank, grade, phase) {
    place.setXYZW(lit, x, y, z, size)
    form.setXYZW(lit, kind, power, a, big ? 1 : 0)
    way.setXYZW(lit++, yaw, bank, grade, phase)
  }
  const send = (attributes, from, to) => {
    for (const a of attributes) {
      a.addUpdateRange(from * 4, (to - from) * 4)
      a.needsUpdate = true
    }
  }

  /** The rover has it: from where it is now it goes on. */
  function take(item, car, eye) {
    const t = smooth(item.pull) * 0.55
    const [x, y, z] = item.p
    // Beside the rover, never behind it: there the camera flies.
    const [dx, dz] = [mix(x, car.x, t) - car.x, mix(z, car.z, t) - car.z]
    const less = Math.min(1, 0.6 / (Math.hypot(dx, dz) || 1))
    item.from = [dx * less, mix(y, car.y + 0.42, t) - car.y, dz * less]
    item.p = [car.x + item.from[0], car.y + item.from[1], car.z + item.from[2]]
    const near = Math.hypot(eye.x - item.p[0], eye.y - item.p[1], eye.z - item.p[2])
    item.wide = SIZE[item.kind] / 2 / Math.max(1.6, near)
    item.fly = 1e-6
    burst(item, car)
  }

  /** One frame of a coin. True while it moves by itself. */
  function live(item, on, car, eye, dt) {
    const [x, y, z] = item.p
    if (!on) {
      if (item.size > 0.5 && Math.hypot(car.x - x, car.z - z) < 4) take(item, car, eye)
      item.size = 0
      if (item.fly) item.fly += dt
      if (item.fly > FLIGHT) item.fly = 0
    } else {
      if (!item.size) {
        item.p = home(item)
        item.pull = item.fly = 0
      }
      const far = item.big ? 9 : Math.hypot(car.x - x, car.z - z, (car.y + 0.2 - y) * 0.7)
      const want =
        far < PULL && Math.abs(car.speed) > 0.5 ? clamp(1 - (far - 0.35) / (PULL - 0.35)) : 0
      const was = item.pull
      item.pull = Math.max(0, was + (want - was) * (1 - Math.exp(-dt * 16)))
      if (item.pull < 0.004) item.pull = 0
      item.spin += item.pull * dt * 26
      if (!was && !item.pull && item.size === 1) return false
      item.size = Math.min(1, item.size + dt * 2.6)
    }
    return true
  }

  function flight(item, car, eye, dt) {
    const { big, from, fly } = item
    // First beside the rover, a little higher, then faster and faster to the counter.
    const t = clamp((fly - HOP) / (FLIGHT - HOP))
    const go = t * t * (1.8 - 0.8 * t)
    const hop = Math.sin(Math.min(1, fly / HOP) * 1.57) * (big ? 0.34 : 0.22)
    const x = mix(car.x + from[0], goal.x, go)
    const y = mix(car.y + from[1] + hop, goal.y, go)
    const z = mix(car.z + from[2], goal.z, go)
    // It never looks larger than when it was taken.
    const wide = mix(item.wide, Math.min(item.wide, big ? 0.026 : 0.019), smooth(t))
    item.spin += dt * 22
    const near = Math.hypot(eye.x - x, eye.y - y, eye.z - z)
    write(x, y, z, wide * near, item.phase, item.spin, big, 1)
  }

  function stand(item, car) {
    const { big, at, size, up = 0 } = item
    const r = SIZE[item.kind] / 2
    const t = smooth(item.pull) * 0.55
    const x = mix(item.p[0], car.x, t)
    const y = mix(item.p[1], car.y + 0.42, t)
    const z = mix(item.p[2], car.z, t)
    const grow = smooth(size * 1.6) * (1 + 0.35 * Math.sin(size * 3.14) * (1 - size))
    write(x, y, z, r * grow, item.phase, item.spin, big, 0)
    // High over the road the shade is weak.
    const low = clamp(1 - up * 0.45)
    if (low > 0.05) {
      const wide = r * (big ? 7 : 6)
      const lean = [at.yaw, at.bank ?? 0, at.grade ?? 0, item.phase + item.spin]
      shine(GROUND, x, at.y + 0.014, z, wide, grow * mix(0.4, 1, low), low, big, ...lean)
    }
    if (fine || big) shine(HALO, x, y, z, r * (big ? 5.6 : 4.2), grow, 0, big, 0, 0, 0, item.phase)
    if (big)
      shine(COLUMN, x, y - 0.2, z, 0.9, grow * (dark ? 0.5 : 0.75), 7, big, 0, 0, 0, item.phase)
  }

  function fall(dt) {
    raining = 0
    for (const o of rain) {
      if (o.life <= 0) continue
      raining++
      o.life -= dt
      o.v[1] -= 9.8 * dt
      for (let q = 0; q < 3; q++) o.p[q] += o.v[q] * dt
      if (o.p[1] < o.floor) {
        o.p[1] = o.floor
        o.v[1] = Math.abs(o.v[1]) * 0.45
        o.v[0] *= 0.7
        o.v[2] *= 0.7
      }
      o.turn += dt * 14
      write(...o.p, 0.085 * clamp(o.life * 4), o.turn, 0, false, 0.5)
    }
  }

  let busy = true // the lists must be written again
  return {
    meshes: [body, glow],
    shower,
    /** `ready(k)` tells whether item k is there for the player, whose rover is `car`. */
    update(car, dt, ready) {
      clock += dt
      light.coinTime.value = clock
      const eye = camera.position
      let moves = busy
      let flying = false
      for (const item of list) {
        if (live(item, ready ? !!ready(item.k) : true, car, eye, dt)) moves ||= item.seen
        const [x, , z] = item.p
        const seen = (item.size > 0 || item.fly > 0) && Math.hypot(eye.x - x, eye.z - z) < FAR
        if (seen !== item.seen) moves = true
        item.seen = seen
        flying ||= item.fly > 0
      }
      busy = raining > 0 || flying
      for (const a of quad) a.clearUpdateRanges()
      if (moves || busy) {
        slot = 0
        lit = SPARKS
        if (flying) aim()
        for (const item of list) {
          if (!item.seen) continue
          if (item.fly) flight(item, car, eye, dt)
          else stand(item, car)
        }
        fall(dt)
        for (const a of coin) a.clearUpdateRanges()
        if (slot) send(coin, 0, slot)
        if (lit > SPARKS) send(quad, SPARKS, lit)
        body.count = slot
        glow.count = lit
      }
      if (fresh) send(quad, 0, SPARKS)
      fresh = false
    },
    dispose() {
      for (const x of trash) x.dispose?.()
    },
  }
}
