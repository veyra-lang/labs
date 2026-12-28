import * as T from 'three'
import { rng, tau } from '../paint.mjs'

// A copper cage with a light stone inside. Draw each lit charge with a
// single instance, including its countdown glow. No external textures.
const wick = `
  varying vec2 cell;
  varying float spark;
  varying float light;
  void main() {
    vec2 d=abs(cell-.5);
    float m=max(d.x,d.y);
    float band=step(.29,m)*step(m,.39);
    float corner=step(.315,min(d.x,d.y));
    float crack=step(d.x+d.y,.25)*step(.15,d.x+d.y);
    vec3 coal=mix(vec3(.10,.19,.23),vec3(.18,.35,.37),step(m,.29));
    vec3 c=mix(coal,vec3(.85,.46,.17),band);
    c=mix(c,vec3(.99,.78,.39),corner);
    c=mix(c,vec3(1.,.79,.32),crack);
    gl_FragColor=vec4(mix(c*light,vec3(1.,.96,.79),spark),1.);
  }
`

// Small opaque faceted billows roll out of each impact. They thin out
// from the centre. The camera, foreground and nearby debris occlude them.
const vapour = `
  attribute vec4 spray;
  attribute vec4 burst;
  varying vec3 paint;
  varying float fade;
  void main(){
    float t=clamp(burst.w-spray.w,0.,.61);
    float expand=1.-exp(-t*9.);
    float collapse=1.-smoothstep(.20,.61,t);
    float size=(1.03+abs(spray.y)*.65)*expand*collapse;
    vec3 p=burst.xyz+spray.xyz*5.7*expand;
    p.y+=t*2.7;
    vec3 tint=mix(vec3(.57,.53,.49),vec3(.97,.89,.73),spray.y*.52+.48);
    tint=mix(tint,vec3(1.,.89,.59),1.-smoothstep(.03,.14,t));
    paint=tint*(.94+.14*normal.y+.10*normal.x);
    fade=1.-smoothstep(.20,.51,t);
    gl_Position=projectionMatrix*viewMatrix*vec4(p+position*size,1.);
  }
`

// Both renderers use the same positions and timing for the small billows.
export const puffCount = 19
export function sprayPattern() {
  const max = puffCount * 27
  const sprays = new Float32Array(max * 4)
  const random = rng(3874)
  for (let i = 0; i < max; i++) {
    const a = random() * tau
    const l = 0.23 + random() * 0.86
    sprays[i * 4] = Math.cos(a) * l
    sprays[i * 4 + 1] = random() * 1.34 - 0.32
    sprays[i * 4 + 2] = Math.sin(a) * l
    sprays[i * 4 + 3] = random() * 0.12
  }
  return sprays
}

export function lights(scene, app, reduce) {
  const { a, e } = app
  const charge = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.ShaderMaterial({
      vertexShader: `
      varying vec2 cell;
      varying float light;
      varying float spark;
      void main(){
        cell=uv;
        light=.84+.16*normal.y-.10*normal.x;
        spark=instanceColor.r;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: wick,
    }),
    12,
  )
  charge.frustumCulled = false
  const matrix = new T.Matrix4(),
    col = new T.Color()
  charge.setColorAt(0, col)
  scene.add(charge)
  const size = puffCount,
    max = size * 27
  const rock = new T.IcosahedronGeometry(1, 0)
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', rock.attributes.position)
  g.setAttribute('normal', rock.attributes.normal)
  const sprays = sprayPattern()
  const data = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  data.setUsage(T.DynamicDrawUsage)
  g.setAttribute('spray', new T.InstancedBufferAttribute(sprays, 4))
  g.setAttribute('burst', data)
  const plumes = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: vapour,
      fragmentShader: `varying vec3 paint;varying float fade;void main(){gl_FragColor=vec4(paint,fade*.84);}`,
    }),
  )
  plumes.frustumCulled = false
  scene.add(plumes)
  function light(i, x, y, z, t, h) {
    const beat = reduce ? 0.25 : 0.14 + 0.75 * Math.max(0, Math.sin(t * 18.8))
    const lift = h * Math.sin(Math.min(0.22, t) * 13) * 1.6
    matrix.makeScale(1.09, 1.09, 1.09)
    matrix.setPosition(x + 0.5, y + 0.51 + lift, z + 0.5)
    charge.setMatrixAt(i, matrix)
    charge.setColorAt(i, col.setRGB(beat, 0, 0))
  }
  function smoke(x, y, z, age) {
    if (age < 0 || age > 0.73) return
    for (let i = 0; i < size; i++) data.setXYZW(g.instanceCount++, x + 0.5, y + 1, z + 0.5, age)
  }
  return (age, global, preview = false) => {
    g.instanceCount = 0
    charge.count = 0
    if (global) {
      if (age < 0) light(charge.count++, e.blastX.value, e.blastY.value, e.blastZ.value, -age, 0)
      for (let i = 0; i < e.pockets.value; i++) {
        smoke(
          a['pocket.x'][i],
          a['pocket.y'][i],
          a['pocket.z'][i],
          age - a['pocket.trigger'][i] / 96,
        )
      }
    } else {
      for (let i = 0; i < e.fuses.value; i++)
        light(
          charge.count++,
          a['charge.x'][i],
          a['charge.y'][i],
          a['charge.z'][i],
          a['charge.time'][i],
          a['charge.hot'][i],
        )
      smoke(e.pulseX.value, e.pulseY.value, e.pulseZ.value, e.pulseAge.value)
    }
    if (preview) {
      light(charge.count++, 0, -180, 0, 0, 0)
      smoke(0, -180, 0, 0.2)
    }
    if (charge.count) charge.instanceMatrix.needsUpdate = charge.instanceColor.needsUpdate = true
    if (g.instanceCount) data.needsUpdate = true
  }
}

// Two packed words per actual voxel. There is one indexed cube for each
// launch, including the low-resolution mobile path. No sprite substitutes
// for nearby blocks when the renderer runs out of fill rate.
const pathVertex = `
  attribute vec4 origin;
  attribute vec4 launch;
  uniform float seconds;
  uniform vec3 palette[26];
  varying vec3 paint;
  varying vec3 worldPosition;
  void main(){
    float t=max(0.,seconds-launch.w/96.);
    vec3 v=(launch.xyz-128.)*.5;
    vec3 p=origin.xyz+.5+(v-vec3(0.,17.*t,0.))*t/(1.+.22*t);
    if(p.y< -32.) {
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float grain=fract(dot(origin.xyz,vec3(.0637,.731,.337)));
    float a=(.4+grain)*3.54*t;
    vec2 turn=vec2(cos(a),sin(a));
    paint=palette[int(origin.w+.5)]*(.94+grain*.12);
    paint+=vec3(.23,.095,.03)*max(0.,1.-t*8.);
    vec3 d=position*(1.-min(.10,t*.43));
    d.xy=mat2(turn.x,turn.y,-turn.y,turn.x)*d.xy;
    float b=t*(grain-.45)*5.7;
    d.zy=mat2(cos(b),sin(b),-sin(b),cos(b))*d.zy;
    worldPosition=p+d;
    gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.);
  }
`
const pathColour = `
  varying vec3 paint;
  varying vec3 worldPosition;
  void main(){
    vec3 n=normalize(cross(dFdx(worldPosition),dFdy(worldPosition)));
    float light=.7+.15*n.y+.37*max(0.,dot(n,vec3(.48,.76,-.44)));
    gl_FragColor=vec4(paint*light,1.);
  }
`
export function shards(scene, app, palette) {
  const { a, e } = app
  const paths = a._seq_paths_data
  const payload = new Uint8Array(paths.buffer, paths.byteOffset, paths.byteLength)
  const uniforms = { seconds: { value: 0 }, palette }
  const geometry = new T.InstancedBufferGeometry()
  const records = new T.InstancedInterleavedBuffer(payload, 8).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('origin', new T.InterleavedBufferAttribute(records, 4, 0))
  geometry.setAttribute('launch', new T.InterleavedBufferAttribute(records, 4, 4))
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1].map(
        n => n * 0.5,
      ),
      3,
    ),
  )
  geometry.setIndex([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1,
    5, 0, 5, 4,
  ])
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: pathVertex,
    fragmentShader: pathColour,
  })
  const stream = new T.Mesh(geometry, material)
  stream.frustumCulled = false
  scene.add(stream)
  let previous = 0
  return (first = false) => {
    const n = first ? 1 : e.moving.value ? e.birthCount.value : 0
    if (!n) previous = 0
    geometry.instanceCount = n
    uniforms.seconds.value = first ? 12 : e.blastAge.value
    if (n > previous) {
      records.clearUpdateRanges()
      records.addUpdateRange(previous * 8, (n - previous) * 8)
      records.needsUpdate = true
      previous = n
    }
    if (first) previous = 0
    return first ? 0 : geometry.instanceCount
  }
}
