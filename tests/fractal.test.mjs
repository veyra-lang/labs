import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, Diagnostic } from '../src/index.mjs'
import { compileShader, ShaderError } from '../packages/shader/index.mjs'
import { buildFractalShaders } from '../tools/fractal-compiler.mjs'
import {
  scenes as charts,
  valid as validChart,
  scaleAt,
  coordinateAt,
  minimum,
  maximum,
} from '../gallery/coral/state.mjs'
import {
  scenes as models,
  valid as validModel,
  parameters,
  copy,
  move,
  changeCamera,
  pose,
} from '../gallery/bulb/state.mjs'

const source = id => read(new URL('../gallery/' + id + '/sim.vey', import.meta.url), 'utf8')
function near(a, b, tolerance = 1e-5) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tolerance, a + ' versus ' + b)
}

test('GLSL emits only reachable checked scalars and preserves paired writes', () => {
  const text = `
    buffer unrelated: byte[8]
    fn host(i:int)->int=unrelated[i]
    fn πρστυφχψ(value:real)->real=smooth(value)
    pub fn sample(x:real,n:int=3)->real {
       var a=x
       var b=1.0
       for i in 1..=8 {
         if i>n {break}
         a,b=b,πρστυφχψ(a)
       }
       return sqr(a)+sqr(b)
    }`
  const shader = compileShader(text)
  assert.equal(shader.entry, 'vyEntry')
  assert.equal(shader.functions, 2)
  assert.equal(shader.narrowed, false)
  assert.equal(shader.parameters[1].default, 3)
  assert.equal(shader.glslResult, 'float')
  assert.match(shader.source, /for \(int vyI/)
  assert.match(shader.source, /vyTmp0/)
  assert.match(shader.source, /vySmooth\(/)
  assert.equal(shader.source.match(/float vySquare\(/g).length, 1)
  assert.doesNotMatch(shader.source, /πρστυφχψ|unrelated|host|#version/)
  assert.equal(shader.source, compileShader([{ source: text, name: 'sample.vey' }]).source)
})

test('shader diagnostics reject unsupported effects, loops and silent narrowing', () => {
  const cases = [
    ['fn sample()->int=1', /public/],
    ['state z=0 pub fn sample()->int=z', /global/],
    ['state z=0 pub fn sample()->int { z=3 return 1 }', /global/],
    ['buffer a: int[3] pub fn sample()->int=a[1]', /expression load/],
    ['pub fn sample(n:int)->int {for i in 0..n {} return n}', /constant loop/],
    ['pub fn sample()->int {repeat 4097 {} return 0}', /4096/],
    ['pub fn sample()->int {while true {} return 0}', /while/],
    ['pub fn sample()->int=sample()', /recursive/],
    ['pub fn sample(n:int)->int=3\/n', /divisor/],
    ['pub fn sample()->int {assert true return 0}', /assert/],
    ['pub fn sample(x:double)->real=real(x)', /allowNarrowing/],
  ]
  for (const [text, pattern] of cases) {
    assert.throws(
      () => compileShader(text, { file: 'bad.vey' }),
      error => {
        assert.ok(error instanceof ShaderError, text + ' · ' + error)
        assert.match(error.message, pattern)
        assert.equal(error.file, 'bad.vey')
        assert.equal(error.code, 'VSHADER')
        return true
      },
    )
  }
  assert.throws(() => compileShader('pub fn sample(x:real)->int=x'), Diagnostic)
  const narrowed = compileShader('pub fn total(x:double)->double=x*2.0', {
    entry: 'total',
    allowNarrowing: true,
  })
  assert.equal(narrowed.narrowed, true)
  assert.equal(narrowed.parameters[0].glsl, 'float')
  assert.equal(narrowed.result, 'double')
  assert.equal(narrowed.glslResult, 'float')
})

test('generated libraries match the current Veyra sources', () => {
  buildFractalShaders({ check: true })
})

for (const name of ['coral', 'bulb'])
  test(name + ' produces identical benchmark pixels in scalar and optimized Wasm', () => {
    const text = source(name)
    // Check the release SIMD kernel as well as both checked paths.
    const build = compile(text, { tests: true, checked: false })
    const artifacts = [
      build,
      compile(text, { tests: true }),
      compile(text, { simd: false, optimize: false, tests: true }),
    ]
    for (const program of artifacts)
      for (const check of program.manifest.tests) instantiate(program).call(check.name)
    const fast = instantiate(build)
    const result = fast.call('benchmark')
    assert.ok(result > 1000)
    for (const program of artifacts.slice(1)) {
      const other = instantiate(program)
      assert.equal(result, other.call('benchmark'))
      assert.deepEqual(
        new Uint8Array(fast.exports.memory.buffer),
        new Uint8Array(other.exports.memory.buffer),
      )
    }
    if (name === 'bulb') {
      assert.ok(build.manifest.optimizations.some(o => o.kind === 'f32x4' && o.fn === 'project'))
      const args = parameters(fast.exports, models[0])
      fast.call('block', 65, 41, 0, 41, ...args, 1)
      for (let i = 0; i < 65 * 41; i += 17) {
        const x = ((i % 65) + 0.5 - 65 / 2) / 41,
          y = (41 / 2 - Math.floor(i / 65) - 0.5) / 41
        const rgb = fast.call('sample', x, y, ...args, 1)
        const pixel = fast.arrays.pixels[i]
        assert.equal(pixel & 255, (rgb >> 16) & 255)
        assert.equal((pixel >> 8) & 255, (rgb >> 8) & 255)
        assert.equal((pixel >> 16) & 255, rgb & 255)
        assert.equal(pixel >>> 24, 255)
      }
    }
    assert.throws(() => fast.exports.block(4096, 100, 0, 12), WebAssembly.RuntimeError)
  })

function escape(px, py, cx, cy, julia, steps) {
  let x = julia ? px : 0,
    y = julia ? py : 0
  for (let i = 0; i < steps; i++) {
    const u = x * x - y * y + (julia ? cx : px)
    y = 2 * x * y + (julia ? cy : py)
    x = u
    const radius = x * x + y * y
    if (radius > 256) return Math.max(0, i + 3 - Math.log2(Math.log2(radius)))
  }
  return -1
}

test('each parameter orbit is the zero-start orbit of its Julia map', () => {
  const e = instantiate(compile(source('coral'))).exports
  for (let i = 0; i < 28; i++)
    for (let j = 0; j < 20; j++) {
      const x = (i - 17) / 8,
        y = (j - 10) / 7
      const reference = escape(x, y, 0, 0, false, 300)
      near(e.escape64(x, y, 0, 0, 0, 300), reference, 1e-9)
      near(e.escape64(0, 0, x, y, 1, 300), reference, 1e-9)
      near(e.escape64(x, y, -0.123, 0.745, 1, 300), escape(x, y, -0.123, 0.745, true, 300), 1e-9)
    }
  const position = { w: 1200, h: 850, x: 153, y: 627 }
  for (const chart of charts) {
    assert.ok(validChart(chart))
    const after = scaleAt(chart.map, 0.17, position)
    const a = coordinateAt(chart.map, position),
      b = coordinateAt(after, position)
    near(a[0], b[0], 4e-16)
    near(a[1], b[1], 4e-16)
  }
  assert.equal(scaleAt([0, 0, 1], 1e-20, position)[2], minimum)
  assert.equal(scaleAt([0, 0, 1], 5, position)[2], maximum)
  assert.ok(!validChart({ ...charts[0], point: [0, Infinity] }))
  assert.ok(!validChart({ ...charts[0], steps: 2049 }))
})

function estimate(x, y, z, power, twist, cut) {
  let u = x,
    v = y,
    w = z,
    dr = 1
  for (let i = 0; i < 12; i++) {
    const radius = Math.hypot(u, v, w)
    if (radius > 2.5 || radius < 1e-7) break
    const azimuth = power * Math.atan2(v, u) + Math.asin(twist)
    const polar = power * Math.acos(w / radius)
    dr = power * radius ** (power - 1) * dr + 1
    const magnitude = radius ** power
    u = x + magnitude * Math.sin(polar) * Math.cos(azimuth)
    v = y + magnitude * Math.sin(polar) * Math.sin(azimuth)
    w = z + magnitude * Math.cos(polar)
  }
  const radius = Math.hypot(u, v, w)
  return Math.max((0.5 * Math.log(Math.max(radius, 1e-7)) * radius) / dr, z - cut)
}

test('integer spherical power agrees with a separate trigonometric formula', () => {
  const e = instantiate(compile(source('bulb'))).exports
  for (const power of [4, 6, 8, 10])
    for (const twist of [-0.35, 0, 0.8]) {
      for (const point of [
        [1.21, 0.43, 0.22],
        [-1.02, 0.92, 0.16],
        [0.27, -1.31, 0.69],
        [0, 0, 0],
        [0.01, 0.12, 0.17],
      ]) {
        const reference = estimate(...point, power, twist, 1.6)
        near(e.fieldAt(...point, power, twist, 1.6, 12), reference, 2e-5)
      }
    }
  for (const model of models) {
    assert.ok(validModel(model))
    const cfg = copy(model),
      initial = pose(e, cfg)
    changeCamera(e, cfg, 'fly')
    assert.deepEqual(pose(e, cfg), initial)
    assert.ok(move(e, cfg, 0, 0, 0.06))
    assert.ok(Math.hypot(...cfg.eye) < model.distance)
    changeCamera(e, cfg, 'orbit')
    assert.ok(validModel(cfg))
  }
  assert.ok(!validModel({ ...models[0], power: 7 }))
  assert.ok(!validModel({ ...models[0], lens: 0 }))
})
