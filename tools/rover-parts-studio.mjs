// Camera angles and lighting for a square contact sheet of actual kit parts.
import { shape, running } from '../web/rover-pack/parts/kit.mjs'
import { Forge, stuff } from '../web/rover-pack/parts/forge.mjs'
import { hub } from '../web/rover-pack/parts/rims.mjs'
import { motor } from '../web/rover-pack/parts/engines.mjs'
import { DARK, STEEL, BLACK, LIME } from '../web/rover-pack/parts/metal.mjs'
import { plain, engine } from '../web/rover-pack/upgrades.mjs'
import { subjects, SIDE } from '../web/rover-pack/part-pictures.mjs'

const TILE = 144
const model = f => ({
  position: new Float32Array(f.p),
  normal: new Float32Array(f.n),
  color: new Float32Array(f.c),
  finish: new Float32Array(f.f),
  index: new Uint32Array(f.i),
})

// Inside the unmodified rover the motor is covered. Expose its windings for
// the stock thumbnail. The shell is a finish, demonstrated on four swatches.
function sample(id, step) {
  const f = new Forge(3)
  if (id === 'gears') hub(f, step, LIME)
  if (id === 'electric') {
    motor(f, 0.041, 0.144, 0.25)
    if (step === 1)
      for (let n = -2; n <= 2; n++)
        f.box(0.009 * n, 0.09, 0, 0.006, 0.01, 0.063, stuff('#f56f18'), 0.002)
  }
  if (id === 'shell') {
    const enamel = [
      null,
      stuff('#f1efe1', 0.18),
      STEEL,
      stuff('#373d46', 0.35, 0.5),
      stuff('#9e9ab5', 0.27, 0.93),
    ][step]
    f.box(0, 0, 0, 0.27, 0.13, 0.33, enamel, 0.027)
    f.box(0, 0.063, 0, 0.27, 0.018, 0.33, DARK, 0.006)
    f.box(0, 0.079, 0, 0.27, 0.027, 0.33, enamel, 0.013)
    f.box(0, 0.093, -0.104, 0.239, 0.004, 0.021, LIME)
    for (const x of [-0.077, 0, 0.077]) f.box(x, 0, -0.164, 0.037, 0.069, 0.008, BLACK, 0.004)
    if (step === 3)
      for (let i = -5; i <= 5; i++) f.box(0.021 * i, 0.093, 0.036, 0.011, 0.003, 0.19, DARK)
  }
  return model(f)
}

function arrange(key) {
  const [id, tier] = key.split(':')
  const n = Number(tier)
  const build = plain()
  if (id === 'tires' || id === 'wheels' || id === 'springs') {
    if (id === 'tires') build.tire = tier
    else build[id] = n
    return id === 'springs'
      ? [[running('leg', 3, build)], [0.45, 0.22, -1]]
      : [[running('wheel', 3, build)], id === 'wheels' ? [0.45, 1, 0.12] : [1, 0.8, 0.15]]
  }
  if (id === 'gears' || id === 'shell' || (id === 'electric' && n < 2))
    return [[sample(id, n)], id === 'gears' ? [0.52, 1, 0.3] : [0.81, 0.63, -1]]
  const isMotor = engine(id).id === id
  if (isMotor) Object.assign(build, { engine: id, stage: n })
  else build[id] = n
  if (id === 'tank' || id === 'intake') build.turbine = 1
  const { body, lid } = shape(build, 3)
  const section = isMotor ? 'engine' : id
  const result = []
  for (const obj of [body, lid]) {
    const parts = obj.parts.filter(
      part => part.line === section && !/^(cradle|lips|cooler|battery-)/.test(part.name),
    )
    if (!parts.length) continue
    const indices = parts.flatMap(p => Array.from(obj.index.subarray(p.start, p.end)))
    result.push({ ...obj, index: new Uint32Array(indices) })
  }
  if (!result.length) throw Error('Missing part ' + key)
  const angle = {
    v6: [0.72, 0.84, -0.95],
    v10: [0.61, 0.88, -0.84],
    v12: [0.94, 0.89, -0.76],
    turbine: [0.56, 0.34, 1],
    tank: [0.54, 0.86, 1],
    kit: [0.52, 0.96, -1],
    frame: [0.67, 1, -1],
    wing: [0.69, 0.56, 1],
    nose: [0.5, 0.25, -1],
  }
  return [result, angle[id] ?? [0.75, 0.53, -1]]
}

const vertex = `#version 300 es
  layout(location=0) in vec3 p;
  layout(location=1) in vec3 n;
  layout(location=2) in vec3 c;
  layout(location=3) in vec4 finish;
  uniform mat3 basis;
  uniform vec4 crop;
  out vec3 normal, albedo, surface;
  void main(){
    vec3 eye=basis*p;
    gl_Position=vec4((eye-crop.xyz)*crop.w*vec3(1.,1.,-.28),1.);
    normal=basis*n; albedo=c; surface=finish.xyz;
  }`
const fragment = `#version 300 es
  precision highp float;
  in vec3 normal, albedo, surface;
  out vec4 pixel;
  void main(){
    vec3 n=normalize(normal);
    if(n.z<0.)n=-n;
    vec3 sun=normalize(vec3(-.48,.75,.5));
    vec3 h=normalize(sun+vec3(0,0,1));
    float gloss=pow(max(dot(n,h),0.),mix(110.,6.,surface.x));
    float rim=pow(1.-n.z,3.);
    vec3 base=albedo*(.47+max(0.,dot(n,sun))*1.25+max(0.,n.y)*.27);
    base+=mix(vec3(.22),albedo,surface.y)*gloss*1.32;
    base+=rim*vec3(.29,.36,.45)+.07*pow(max(0.,dot(n,normalize(vec3(.83,.3,.55)))),12.);
    if(surface.z>0.)base+=albedo*surface.z;
    pixel=vec4(pow(max(base,vec3(0.)),vec3(.45)),1.);
  }`

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const unit = v => v.map(x => x / Math.hypot(...v))
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]

export function render() {
  if (Math.ceil(Math.sqrt(subjects.length)) !== SIDE) throw Error('Atlas dimensions changed')
  const out = document.createElement('canvas')
  out.width = out.height = TILE * SIDE
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const tile = document.createElement('canvas')
  tile.width = tile.height = TILE * 3
  const gl = tile.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  for (const [i, name] of subjects.entries()) {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const [pieces, angle] = arrange(name)
    const z = unit(angle),
      x = unit(cross([0, 1, 0], z)),
      y = cross(z, x)
    const basis = [x, y, z]
    gl.uniformMatrix3fv(
      gl.getUniformLocation(program, 'basis'),
      false,
      [0, 1, 2].flatMap(k => basis.map(axis => axis[k])),
    )
    const lo = [9, 9, 9],
      hi = [-9, -9, -9]
    for (const g of pieces)
      for (const id of new Set(g.index)) {
        const pos = g.position.subarray(id * 3, id * 3 + 3)
        for (let k = 0; k < 3; k++) {
          const t = dot(basis[k], pos)
          lo[k] = Math.min(lo[k], t)
          hi[k] = Math.max(hi[k], t)
        }
      }
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1])
    gl.uniform4f(
      gl.getUniformLocation(program, 'crop'),
      ...lo.map((v, j) => (v + hi[j]) / 2),
      1.83 / size,
    )
    for (const g of pieces) {
      const buffers = []
      for (const [j, attr] of ['position', 'normal', 'color', 'finish', 'index'].entries()) {
        const b = gl.createBuffer()
        buffers.push(b)
        const target = j === 4 ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER
        gl.bindBuffer(target, b)
        gl.bufferData(target, g[attr], gl.STATIC_DRAW)
        if (j === 4) continue
        gl.vertexAttribPointer(j, j === 3 ? 4 : 3, gl.FLOAT, false, 0, 0)
        gl.enableVertexAttribArray(j)
      }
      gl.drawElements(
        gl.TRIANGLES,
        g.index.length,
        g.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
        0,
      )
      for (const b of buffers) gl.deleteBuffer(b)
    }
    if (gl.getError()) throw Error('Render failed for ' + name)
    ctx.drawImage(tile, (i % SIDE) * TILE, Math.floor(i / SIDE) * TILE, TILE, TILE)
  }
  return { count: subjects.length, asset: out.toDataURL('image/webp', 0.93) }
}
