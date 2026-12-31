// Birds that sit on the road and fly off when a rover comes, and a few delivery
// rovers that wait beside the start. There are no people in this game.
//
// All motion is in the shader. A frame sends a few numbers, not a buffer.
import { Mold } from './mold.mjs'
import { gather, middle, watch } from './birds/flock.mjs'
import { above as soaring, body, cards, course } from './birds/shader.mjs'
import { farShape, joints, plumage } from './birds/shape.mjs'
import { above, species } from './birds/species.mjs'

const TAU = Math.PI * 2
const mix = (a, b, t) => a + (b - a) * t
/** At most so many flocks live on one circuit. */
const FLOCKS = 4
/** Metres from the camera: up to here birds have all their feathers, beyond FAR none are drawn. */
const FINE = 20
const FAR = 85

// ---- shapes ----

/** The simplest bird, for the sky far above. */
export const birdShape = T => farShape(T)

/** A delivery rover that waits: simpler than the ones in the race. +z is its front. */
export function parkedShape(T) {
  const m = new Mold(T)
  const WHITE = 0xf4f5f3
  const DARK = 0x17191c
  // A body with round corners: four corners of three points each, so that the
  // sides stay flat. Rows go from the bottom to the lid: [y, half width, half length].
  const around = (k, w, l) => {
    const corner = Math.floor(k / 3) % 4
    const a = (corner + (k % 3) / 2) * (TAU / 4)
    const r = Math.min(0.07, w, l)
    const sx = corner === 0 || corner === 3 ? 1 : -1
    const sz = corner < 2 ? 1 : -1
    return [sx * (w - r) + Math.cos(a) * r, sz * (l - r) + Math.sin(a) * r]
  }
  const body = (rows, colour) => {
    for (let q = 0; q + 1 < rows.length; q++) {
      m.part++
      m.sheet(12, 1, (u, v) => {
        const [y, w, l] = rows[q + Math.round(v)]
        const [x, z] = around(12 - Math.round(u * 12), w, l)
        return [[x, y, z], 0, 0, colour]
      })
    }
  }
  body(
    [
      [0.17, 0.215, 0.34],
      [0.225, 0.25, 0.385],
      [0.5, 0.26, 0.39],
      [0.56, 0.235, 0.36],
      [0.585, 0.17, 0.29],
      [0.587, 0.001, 0.001],
    ],
    WHITE,
  )
  // The dark face with two lamps.
  const panel = (x, y, w, h, z, colour, shade = 1) => {
    m.part++
    m.sheet(1, 1, (u, v) => [[x + (u - 0.5) * w, y + (v - 0.5) * h, z], 0, 0, colour, shade])
  }
  panel(0, 0.365, 0.42, 0.24, 0.397, DARK)
  for (const s of [-1, 1]) panel(s * 0.12, 0.37, 0.035, 0.15, 0.402, 0xffffff, 1.9)
  // Six wheels, a mast with a dark head and the pennant.
  for (const s of [-1, 1])
    for (const z of [-0.25, 0, 0.25])
      for (const [x0, r0, x1, r1, colour] of [
        [0.31, 0.098, 0.225, 0.098, DARK],
        [0.316, 0.05, 0.31, 0.098, DARK],
        [0.312, 0, 0.312, 0.05, 0x6a6f75],
      ]) {
        m.part++
        m.sheet(12, 1, (u, v) => {
          const a = u * TAU * s
          const r = mix(r0, r1, v)
          const p = [s * mix(x0, x1, v), 0.1 + Math.cos(a) * r, z + Math.sin(a) * r]
          return [p, 0, 0, colour]
        })
      }
  const pole = (x, z, y0, y1, r, colour) => {
    m.part++
    m.sheet(5, 1, (u, v) => {
      const p = [x + Math.sin(-u * TAU) * r, mix(y0, y1, v), z + Math.cos(-u * TAU) * r]
      return [p, 0, 0, colour]
    })
  }
  pole(-0.1, 0.1, 0.58, 0.72, 0.03, DARK)
  pole(-0.1, 0.1, 0.72, 0.8, 0.055, DARK)
  pole(0.2, -0.3, 0.55, 1.15, 0.006, DARK)
  m.part++
  m.sheet(2, 1, (u, v) => [
    [0.2, 1.02 + v * 0.13 * (1 - u * 0.55), -0.3 - u * 0.17],
    0,
    0,
    0xff5a2a,
  ])
  return m.bake()
}

// ---- looks ----

/** A lit material for things that are placed by their own code in the shader. */
function lit(W, name, code, call, uniforms, { paint = '', glow = '', ...how } = {}) {
  const m = new W.Lambert({ side: 2, vertexColors: true, ...how })
  m.name = name
  m.customProgramCacheKey = () => name
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      code +
      '\n' +
      s.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>\nvec3 made=${call}(objectNormal);`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=made;')
    s.fragmentShader =
      HEAD +
      s.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + paint)
        .replace('#include <opaque_fragment>', glow + '\n#include <opaque_fragment>')
  }
  return m
}
const HEAD = `
uniform float ownLight; uniform vec3 sheenA; uniform vec3 sheenB;
uniform vec3 underWing; varying float vOpen;
varying vec4 vSkin; varying float vFar; varying vec2 vAt; varying vec2 vKind; varying vec3 vCloth;
float ramp(float a,float b,float v){v=clamp((v-a)/(b-a),0.,1.); return v*v*(3.-2.*v);}
`
// Down is a net of small round scales; a feather has a shaft, and its edge is darker.
const DOWN = `
vec3 toEye=normalize(vViewPosition); float facing=clamp(dot(toEye,normal),0.,1.);
float gloss=vSkin.w, close=1.-vFar;
if(vSkin.z<.5){
  vec2 q=vSkin.xy; q.x+=.5*mod(floor(q.y),2.); vec2 c=vec2(abs(fract(q.x)-.5),fract(q.y));
  float edge=ramp(.62,.98,length(vec2(c.x*1.5,c.y)));
  diffuseColor.rgb*=1.+close*(.07+.25*vSkin.z)*(edge-.45);
} else if(vSkin.z<1.5){
  // Wings are pale below.
  if(vOpen>.5&&gl_FrontFacing) diffuseColor.rgb=mix(diffuseColor.rgb,underWing,.6*max(KEEP,ramp(.03,.2,diffuseColor.g)));
  float a=abs(vSkin.x), barb=sin((vSkin.y*46.-a*9.))*.5;
  diffuseColor.rgb*=1.-close*(.26*ramp(.62,1.,a)+.05*barb)-.06*vFar;
  diffuseColor.rgb*=1.+close*.3*ramp(.1,.03,a);
}
// The neck of a pigeon and the wing of a crow change their colour with the direction.
float turn_=facing*2.1+normal.y*.9;
vec3 shine=mix(sheenA,sheenB,.5+.5*sin(turn_*3.6));
diffuseColor.rgb=mix(diffuseColor.rgb,shine*.62,gloss*.6*ramp(.15,.75,facing)*SHINE);
`
const RIM = `
vec3 lightHere=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.015));
float rim=pow(1.-facing,3.);
outgoingLight+=lightHere*(rim*(.07+.05*gloss)*(1.-2.*fract(vSkin.z))+diffuseColor.rgb*.05);
outgoingLight+=lightHere*gloss*mix(vec3(.4),shine,.45)*.085*pow(clamp(facing*.35+normal.y*.65,0.,1.),5.);
if(vSkin.z>2.5) outgoingLight+=lightHere*1.1*ramp(.93,.985,dot(normalize(normal*.8+toEye*.2),normalize(vec3(-.25,.75,.65))));
else if(vSkin.z>1.5) outgoingLight+=lightHere*.09*pow(clamp(normal.y*.7+facing*.5,0.,1.),6.);
outgoingLight+=diffuseColor.rgb*ownLight;
`

/** Rovers that wait beside the start. */
function waiters(T, W, n, root, roll) {
  const { track } = n
  const waiting = []
  const colour = new T.Color()
  for (let q = 0; q < 40 && waiting.length < 4; q++) {
    const s = 6 + roll() * 9
    const side = q % 2 ? 1 : -1
    const verge = n.verge(s, side)
    if (n.covered(s) || verge === 'quay' || verge === 'rail' || verge === 'planter') continue
    const p = n.edge(s, side, 1.7 + roll() * 0.5)
    if (!n.clear(p, 1.1) || waiting.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 1.1)) continue
    p.y = n.height(p.x, p.z)
    if (p.y < n.seaLevel + 0.25) continue
    p.face = Math.atan2(-Math.cos(p.yaw) * side, -Math.sin(p.yaw) * side) + (roll() - 0.5) * 0.9
    waiting.push(p)
  }
  if (waiting.length) {
    const m = new T.Instanced(
      parkedShape(T),
      new W.Lambert({ side: 2, vertexColors: true }),
      waiting.length,
    )
    const matrix = new T.Matrix()
    const spin = new T.Quat()
    const one = new T.V3(1, 1, 1)
    waiting.forEach((p, k) => {
      spin.setFromAxisAngle(new T.V3(0, 1, 0), p.face)
      m.setMatrixAt(k, matrix.compose(p, spin, one))
      m.setColorAt(k, colour.set([0xffffff, 0xffd9a8, 0xcfe6ff, 0xffffff][k]))
    })
    m.receiveShadow = true
    m.frustumCulled = false
    m.name = 'Waiting rovers'
    root.add(m)
  }
}

const CARD = `
diffuseColor.rgb=vCloth;
if(vKind.x<.5){ float r=length(vAt); diffuseColor.a=vKind.y*pow(max(0.,1.-r*r),1.6); }
else {
  float a=abs(vAt.x), l=vAt.y*.5+.5, wide=pow(max(0.,sin(3.1416*pow(l,.7))),.6);
  diffuseColor.a=vKind.y*max(ramp(wide,wide-.18,a),.8*ramp(.12,.05,a)*step(l,.96));
  diffuseColor.rgb*=1.+.35*ramp(.14,.05,a)+.25*(1.-l);
}
`

/** Gives the instances of a mesh what the shader has to know about each bird. */
function seat(list, g, all) {
  list(
    g,
    'place',
    all.flatMap(b => [b.p.x, b.p.y, b.p.z, b.seed]),
    4,
  )
  list(
    g,
    'look',
    all.flatMap(b => [b.flock, b.slot, b.size, b.seat]),
    4,
  )
  list(
    g,
    'lay',
    all.flatMap(b => b.lay),
    2,
  )
}

const QUAD = [-0.5, -0.5, 0.5, -0.5, -0.5, 0, 0.5, 0, -0.5, 0.5, 0.5, 0.5]

/**
 * Put birds and waiting rovers on the island. `dark` is true at night, `snow(s, d)`
 * tells how deep the snow lies on the road. The result has `update(cars, time)`.
 */
export function birds(T, W, n, { dark = false, snow } = {}) {
  const { track, quality } = n
  const roll = W.dice(track.id * 977 + 31)
  const root = new T.Group()
  root.name = 'Birds and waiting rovers'
  n.root.add(root)
  waiters(T, W, n, root, roll)

  const kind = species(track)
  const { flocks, sitting } = gather(n, kind, roll, snow)
  const flat = () => ({ value: new Array(FLOCKS * 4).fill(0) })
  const own = { value: dark ? 0.14 : 0.03 }
  const [flight, heed, roost] = [flat(), flat(), flat()]
  flocks.forEach((o, k) => roost.value.splice(k * 4, 4, o.x, o.z, o.y + o.high, o.away))
  const tone = hex => ({ value: new T.Color(hex) })
  const shared = {
    seconds: n.clock,
    flight,
    heed,
    roost,
    ownLight: own,
    sheenA: tone(kind.sheen[0]),
    sheenB: tone(kind.sheen[1]),
    underWing: tone(kind.paint.under),
  }
  const list = (g, name, values, size) =>
    g.setAttribute(name, new T.InstancedAttribute(new Float32Array(values), size))
  const many = (g, material, count, name, to) => {
    const mesh = new T.Instanced(g, material, count)
    const matrix = new T.Matrix()
    for (let k = 0; k < count; k++) mesh.setMatrixAt(k, matrix)
    mesh.frustumCulled = false
    mesh.name = name
    to.add(mesh)
    return mesh
  }
  const drawn = []
  let eye = null
  if (sitting.length) {
    const path = course(kind, FLOCKS)
    const anatomy = joints(kind)
    const move = path + body(kind, anatomy)
    const shade = path + body(kind, anatomy, true)
    const looks = lit(W, 'rally-bird-' + kind.name, move, 'bird', shared, {
      paint: DOWN.replace('SHINE', kind.name === 'pigeon' ? '1.' : '.015').replace(
        'KEEP',
        kind.name === 'gull' || kind.name === 'magpie' ? '0.' : '1.',
      ),
      glow: RIM,
    })
    // The sun draws their real shadow, too. The game has the class for it here.
    const Depth = quality > 0 && n.materials?.branchDepth?.constructor
    const depth = Depth && new Depth({ side: 2 })
    if (depth) {
      depth.customProgramCacheKey = () => 'rally-bird-shade-' + kind.name
      depth.onBeforeCompile = s => {
        Object.assign(s.uniforms, shared)
        s.vertexShader =
          shade +
          '\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvec3 bent=normal; transformed=bird(bent);',
          )
      }
    }
    // Each flock is drawn by itself: only the one beside the camera needs the fine shape.
    const shapes = quality ? [plumage(T, kind, 1), plumage(T, kind, 0)] : [plumage(T, kind, 0)]
    flocks.forEach((_, k) => {
      const own_ = sitting.filter(b => b.flock === k)
      drawn.push(
        shapes.map((shape, q) => {
          const g = new T.Geometry()
          for (const name in shape.attributes) g.setAttribute(name, shape.attributes[name])
          g.setIndex(shape.index)
          seat(list, g, own_)
          const mesh = many(g, looks, own_.length, q ? 'Birds afar' : 'Birds', root)
          mesh.receiveShadow = quality > 0
          if (depth) {
            mesh.customDepthMaterial = depth
            mesh.castShadow = true
          }
          return mesh
        }),
      )
    })

    // Soft spots under them, and some feathers of each flock: one more mesh.
    const loose = new T.Group()
    loose.name = 'Feathers and high birds'
    n.root.add(loose)
    const lost = quality ? 7 : 4
    const extra = flocks.flatMap((_, k) => {
      const own_ = sitting.filter(b => b.flock === k)
      return Array.from({ length: lost }, (_, q) => ({ ...own_[q % own_.length], feather: q + 1 }))
    })
    const all = [...sitting, ...extra]
    const c = new T.Geometry()
    const at = []
    const uv = []
    for (let k = 0; k < QUAD.length; k += 2) {
      at.push(QUAD[k], QUAD[k + 1], 0)
      uv.push(QUAD[k] + 0.5, QUAD[k + 1] + 0.5)
    }
    c.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
    c.setAttribute('normal', new T.Attribute(new Float32Array(at), 3))
    c.setAttribute('uv', new T.Attribute(new Float32Array(uv), 2))
    c.setIndex(new T.Attribute(new Uint16Array([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]), 1))
    seat(list, c, all)
    list(
      c,
      'part',
      all.flatMap(b => [b.feather ? 1 : 0, b.feather ?? 0]),
      2,
    )
    const sun = n.style?.sunDir ?? { x: 0, y: 1, z: 0 }
    const spots = many(
      c,
      lit(
        W,
        'rally-bird-cards-' + kind.name,
        path + cards(kind, [sun.x, sun.y, sun.z], quality ? 0.5 : 0.6),
        'card',
        { ...shared, plume: tone(kind.paint.secondary({ i: 0.5, t: 0.3 })[0]) },
        {
          vertexColors: false,
          transparent: true,
          depthWrite: false,
          paint: CARD,
          glow: 'outgoingLight+=diffuseColor.rgb*ownLight;',
        },
      ),
      all.length,
      'Bird shadows and feathers',
      loose,
    )
    // This one is always drawn, so it knows where the camera is.
    spots.onBeforeRender = (_, __, camera) => (eye = camera.matrixWorld.elements)
    high(loose)
  }

  /** A few birds that circle far above. */
  function high(to) {
    const what = above(track, dark)
    if (!what) return
    const [name, count] = what
    const g = farShape(T, name)
    const { x, y, z, wide } = middle(track)
    const lift = { swift: 21, gull: 19, buzzard: 34 }[name]
    list(
      g,
      'look',
      Array.from({ length: count }, (_, k) => [
        roll(),
        roll(),
        roll(),
        name === 'buzzard' ? k * 2.6 : k * 0.23 + roll() * 0.4,
      ]).flat(),
      4,
    )
    many(
      g,
      lit(
        W,
        'rally-high-bird',
        soaring,
        'soar',
        {
          seconds: n.clock,
          ownLight: own,
          ring: { value: [x, y + lift, z, Math.min(38, Math.max(18, wide * 0.7))] },
          wind: {
            value: { swift: [11, 6, 0.1], gull: [7, 2.4, 0.55], buzzard: [6, 1.8, 0.85] }[name],
          },
        },
        { glow: 'outgoingLight+=diffuseColor.rgb*ownLight;' },
      ),
      count,
      'High birds',
      to,
    )
  }

  const decide = watch(flocks, flight.value, heed.value)
  return {
    birds: sitting.length,
    update(cars, time) {
      decide(cars, time)
      if (!eye) return
      drawn.forEach((meshes, k) => {
        const far = Math.hypot(eye[12] - flocks[k].x, eye[14] - flocks[k].z)
        const best = far > FAR ? -1 : far > FINE ? meshes.length - 1 : 0
        meshes.forEach((mesh, q) => (mesh.visible = q === best))
      })
    },
  }
}
