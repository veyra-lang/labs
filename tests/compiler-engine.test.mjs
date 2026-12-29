import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  linkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import {
  bigInteger,
  collection,
  format,
  instantiate,
  loadWeights,
  packetCodec,
  saveWeights,
  version,
} from '../src/index.mjs'
// Independent historical emitter for differential checks only. The package
// and the direct adapter now call the same Veyra-compiled module.
import { compile } from './reference/index.mjs'
import { captureViews } from '../src/views.mjs'
import { buildCompiler, buildCompilerWasm, windowsLinkArgs } from '../compiler/build.mjs'
import { viewFixtures, linuxViewRunner, viewFaults } from '../bench/compile/view-fixtures.mjs'
import { windowsPrograms, windowsCases, wineRunner } from '../bench/compile/windows.mjs'
import { compilerSource, units } from '../compiler/source.mjs'
import { createCompiler, CompilerDiagnostic, compilerLimits } from '../compiler/browser.mjs'
import { atlas, project, checkWasm } from '../bench/compile/cases.mjs'

const source = compilerSource()
const engineBytes = buildCompilerWasm(source)
const engine = createCompiler(engineBytes)
const standalone = text => instantiate(engine.compile(text)).exports
const full = text => instantiate(compile(text, { simd: false, optimize: false })).exports
const supportsNative = process.platform !== 'win32' && !spawnSync('cc', ['--version']).error

function value(fn, args) {
  try {
    return fn(...args)
  } catch (error) {
    if (error instanceof WebAssembly.RuntimeError) return 'trap'
    throw error
  }
}

function sameResults(text, args) {
  const a = standalone(text)
  const b = full(text)
  for (const list of args) {
    assert.equal(value(a.main, list), value(b.main, list), text + ' on ' + list)
    if (a.memory) assert.deepEqual(new Uint8Array(a.memory.buffer), new Uint8Array(b.memory.buffer))
  }
}

test('self-build reaches a Wasm and C fixed point with no host imports', () => {
  const bootstrap = createCompiler(compile(source, { metadata: false }).bytes)
  const rebuilt = createCompiler(new WebAssembly.Module(engineBytes))
  assert.equal(bootstrap.emitC(source, { module: true }), rebuilt.emitC(source, { module: true }))
  assert.deepEqual(rebuilt.compile(source).bytes, engineBytes)
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(engineBytes)), [])
  assert.equal(engine.workspaceBytes, rebuilt.workspaceBytes)
  for (const name of units) {
    const file = 'compiler/engine/' + name + '.vey'
    const text = read(file, 'utf8')
    assert.equal(format(text, { file }), text)
  }
})

test('the direct compiler builds and runs the actual 120-function corpus before and after an edit', () => {
  for (const revision of [0, 1]) {
    const program = project('atlas', revision, 'wasm')
    const { bytes } = engine.compile(program.veyra[0].source)
    assert.equal(checkWasm(bytes, program, atlas), 480)
  }
})

test('examples, inferred precision, nested scopes and short-circuit evaluation match the historical reference compiler', () => {
  for (const name of [
    'hello',
    'fibonacci',
    'route',
    'text',
    'properties',
    'wave',
    'stars',
    'compute',
  ]) {
    const text = read('examples/' + name + '.vey', 'utf8')
    const meta = compile(text).manifest.functions.find(x => x.name === 'main')
    sameResults(text, [meta.params.map(p => p.default)])
  }
  sameResults(
    `
    /* Outer /* nested */ comment */
    state calls = 0
    fn tick() -> int { calls += 1 return calls }
    pub fn main(i: int) -> int {
        calls = 0
        let n = subtract(b: tick(), a: tick())
        let skip = i < 0 || (i != 0 && 19 / i > 0)
        if skip {
            let n = match i { -1 => tick(), 4 => 23, _ => 99 }
            return n * 100 + calls
        }
        return n + subtract(12) + calls
    }
    fn subtract(a: int, b: int = 4) -> int = a - b
  `,
    [[-1], [0], [4], [21]],
  )
  sameResults(
    `
    field car[6] { x: real, speed: real }
    pub fn main(k: int) -> real {
        each c in car {
            let x = real(c.index + k)
            c.x = mix(0.0, x, smooth(sat(x / 8.0)))
            c.speed = fract(-x / 3.0) + round(x / 2.0)
        }
        var result = 0.0
        for i in 0..car.len {
            if i == 2 { continue }
            result += car[i].x * car[i].speed
        }
        return result
    }
  `,
    [[-10], [2], [17]],
  )
  sameResults(
    `
    pub fn main(v: double) -> double =
      (v + .25) * 1.25e-3 + sin(v) + atan2(v, 2.0) + double(cos(real(v)))
  `,
    [[0], [-0], [1.5], [1e-22], [-0.001]],
  )
  sameResults(
    `
    pub fn main(a: int, b: int) -> int {
      var x = a
      var y = b
      x, y = y, x
      guard b != 0 else { return x ^ y }
      unless a == 0 { x ^= (a << b) + (a >>> b) }
      return (x + y / b) ^ (a % b)
    }
  `,
    [
      [0, 0],
      [2147483647, 33],
      [-2147483648, -1],
      [-1, -1],
      [42, 7],
    ],
  )
})

test('both sides of a range are evaluated once, continue increments, and the final signed index terminates', () => {
  const vm = standalone(`
    state calls = 0
    fn bound(n: int) -> int { calls += 1 return n }
    pub fn main() -> int {
        var count = 0
        for i in bound(2147483645)..=bound(2147483647) {
            if i == 2147483646 { continue }
            var j = 0
            while j < 5 {
                j += 1
                if j == 4 { break }
                count += 1
            }
        }
        return count * 10 + calls
    }
  `)
  assert.equal(vm.main(), 62)
})

test('indexed updates preserve a single address, fail before a bad write, and respect column boundaries', () => {
  const vm = standalone(`
    buffer a: byte[3]
    buffer b: double[2]
    state calls = 0
    fn pos() -> int { calls += 1 return calls - 1 }
    pub fn main() -> int {
        a[0] = 255
        a[1] = 2
        a[pos()] += a[pos()]
        return 10 * a[0] + calls
    }
    pub fn write(i: int) { a[i] = pos() }
    pub fn end(i: int) -> int = writeText(a, i, "ab")
    pub fn read(i: int) -> double = b[i]
  `)
  assert.equal(vm.main(), 12)
  for (const i of [-1, 3, 16, 2147483647])
    assert.throws(() => vm.write(i), WebAssembly.RuntimeError)
  assert.equal(vm.calls.value, 2)
  assert.equal(vm.end(2), -1)
  assert.equal(vm.end(1), 3)
  assert.equal(vm.read(0), 0)
  assert.throws(() => vm.read(2), WebAssembly.RuntimeError)
})

test('random streams preserve state, bounded draws and complete shuffle output across both algorithms', () => {
  for (const initial of ['0', 'xorshift32(0)']) {
    for (const ty of ['int', 'byte', 'bool', 'real', 'double']) {
      const assign = ty === 'bool' ? 'i % 3 == 0' : ty === 'int' || ty === 'byte' ? 'i' : ty + '(i)'
      const text = `
        rng dice = ${initial}
        buffer cards: ${ty}[32]
        pub fn main(seed: int) -> int {
          dice.seed(seed)
          for i in 0..cards.len { cards[i] = ${assign} }
          dice.shuffle(cards)
          let n = int(dice.pick(cards)) + dice.roll(6) * 100 + int(dice.signed() * 1000.0)
          if dice.chance(0.65) { return n ^ dice.state }
          return n ^ dice.next()
        }
        pub fn bounded(lo: int, hi: int) -> int = dice.int(lo, hi)
        pub fn saved() -> int = dice.state
        pub fn raw() -> int = dice.next()
      `
      const a = standalone(text)
      const b = full(text)
      assert.equal(a.saved(), b.saved())
      // A host can restore a stream by writing its exported i32 directly.
      a.dice.value = b.dice.value = 0
      assert.equal(a.raw(), b.raw())
      assert.equal(a.saved(), b.saved())
      a.dice.value = b.dice.value = 0
      assert.equal(a.bounded(1, 7), b.bounded(1, 7))
      assert.equal(a.saved(), b.saved())
      for (const seed of [0, 42, -42, -2147483648, 2147483647]) {
        assert.equal(a.main(seed), b.main(seed))
        assert.deepEqual(new Uint8Array(a.memory.buffer), new Uint8Array(b.memory.buffer))
        for (const [lo, hi] of [
          [1, 7],
          [-2147483648, 2147483647],
          [-1000, 1459724924],
          [-44, 0],
          [2147483646, 2147483647],
        ]) {
          for (let k = 0; k < 100; k++) assert.equal(a.bounded(lo, hi), b.bounded(lo, hi))
        }
        const saved = a.saved()
        assert.throws(() => a.bounded(2, 2), WebAssembly.RuntimeError)
        assert.equal(a.saved(), saved)
        assert.equal(saved, b.saved())
      }
    }
  }
})

test('diagnostics never return a stale module or switch compilers', () => {
  const invoice = 'pub fn main() -> int = 42'
  const first = engine.compile(invoice)
  const faults = [
    ['thisFeatureIsNotDefined abc', 8001],
    ['futureType xyz', 8001],
    ['δζη αβγδεζηθικλμνξ', 8001],
    ['pub wronglyExposed', 8004],
    [')', 8004],
    ['pub fn main() -> int = ' + '('.repeat(110) + '1' + ')'.repeat(110), 8002],
    ['/* comment', 8003],
    ['fn f(x: int) { return', 8004],
    ['state x=1 state x=2', 8005],
    ['pub fn main() -> int = n', 8006],
    ['pub fn main() -> int = true', 8007],
    ['fn f(x: int) { x += 1 }', 8008],
    ['fn f(n: int) {} fn g(){ f() }', 8009],
    ['fn f() -> int { if true { return 1 } }', 8010],
    ['state x = 1 buffer a: int[x]', 8011],
    ['buffer a:int[2] fn f()->int = a[2]', 8012],
    ['pub fn main() -> int = 2147483648', 8015],
    ['rng dice = 42 fn f() { dice.state = 2 }', 8008],
    ['rng dice = 42 fn f(dice:int) {}', 8005],
    ['test "bad" { assert 1 }', 8007],
    [
      'world Land[5,5,8] chunk 4 {air,rock} pub fn main()->int{Land[1,2,3]\nreturn Land.solid}',
      8004,
    ],
    ['world Land[5,5,8] chunk 4 {air,rock} pub fn main()->int{Land[1,2,3]return Land.solid}', 8004],
    ['big total[22] pub fn main(){total.digits}', 8004],
  ]
  for (const [text, code] of faults) {
    assert.throws(
      () => engine.compile(text),
      { name: 'CompilerDiagnostic', code: 'V' + code },
      text,
    )
    assert.equal(standalone(invoice).main(), 42)
  }
  assert.throws(() => engine.compile('buffer b: double[4]', { maxBytes: 31 }), { code: 'V8013' })
  assert.throws(() => engine.emitC('pub fn hidden() {}'), { code: 'V8014' })
  assert.throws(() => engine.compile(' '.repeat(compilerLimits.input + 1)), { code: 'V8002' })
  assert.throws(() => engine.compile(invoice, { maxBytes: -1 }), RangeError)
  const bad = '/* 🦉 */ pub fn main()->int = missing'
  assert.throws(() => engine.compile(bad, { file: 'case.vey' }), {
    line: 1,
    column: bad.indexOf('missing') + 1,
    file: 'case.vey',
  })
  const retry = engine.compile('pub fn main()->int {let ιζηθ=10 return ιζηθ}', {
    fallback: assert.fail,
  })
  assert.equal(retry.engine, 'veyrac')
  assert.equal(instantiate(retry).exports.main(), 10)
  for (const [extra, expected] of [
    ['pub fn main()->int {let résultat=12 return résultat}', 12],
    ['pub fn main()->int{let αβγδεζ=7 return αβγδεζ}', 7],
    ['pub fn main()->int = utf8len("\\u0041")', 1],
  ]) {
    const recovered = engine.compile(extra)
    assert.equal(recovered.engine, 'veyrac')
    assert.equal(instantiate(recovered).exports.main(), expected)
  }
  assert.equal(instantiate(first).exports.main(), 42)
})

function sameViews(source, plain) {
  const artifact = engine.compile(source, { metadata: true })
  assert.equal(artifact.engine, 'veyrac')
  const vm = instantiate(artifact.bytes)
  const reference = instantiate(compile(source))
  assert.deepEqual(vm.manifest.views, reference.manifest.views)
  assert.deepEqual(vm.manifest.arrays, reference.manifest.arrays)
  assert.equal(vm.call('main'), reference.call('main'))
  assert.deepEqual(captureViews(vm), captureViews(reference))
  // Strip each compiler's own output. The backends use different optimizations.
  for (const build of [engine.compile, compile]) {
    const stripped = build(source, { metadata: false }).bytes
    assert.deepEqual(stripped, build(plain, { metadata: false }).bytes)
    assert.equal(
      WebAssembly.Module.customSections(new WebAssembly.Module(stripped), 'veyra').length,
      0,
    )
  }
  assert.equal(engine.emitC(source), engine.emitC(plain))
  assert.equal(engine.emitC(source, { module: true }), engine.emitC(plain, { module: true }))
  return vm
}

test('direct views resolve later declarations, preserve chart labels and emit zero executable bytes', () => {
  const plain = `fn step() -> int = 2
buffer h: real[6]
const Height = 3
field P[6] { x: real, y: real }
pub fn main() -> real {
  h[step()] = 1.25
  P[0].x = 0.5
  P[0].y = -2.0
  return h[2]
}`
  const declarations = String.raw`view "Height" = plot(h)
view "Values" = bars(h)
view "Route" = path(P.x, P.y)
view "Dots" = scatter(P.x, P.y)
view "  Αβγδε \u2605 \ud83c\udfc1 \"quoted\" \\  " = heatmap(h, h.len / Height, Height)
`
  const vm = sameViews(plain.replace('buffer', declarations + 'buffer'), plain)
  assert.deepEqual(
    vm.manifest.views.map(v => v.kind),
    ['plot', 'bars', 'path', 'scatter', 'heatmap'],
  )
  assert.deepEqual(vm.manifest.views.at(-1), {
    title: 'Αβγδε ★ 🏁 "quoted" \\',
    kind: 'heatmap',
    width: 2,
    height: 3,
    count: 6,
    channels: [{ label: 'h', key: 'h' }],
  })
  assert.deepEqual(captureViews(vm).views.at(-1).values, [[0, 0, 1.25, 0, 0, 0]])
  const local = '// view "Example" = plot(h)\npub fn main()->int { let view = 4 return view }'
  assert.equal(standalone(local).main(), 4)
  assert.equal(tagged(local).manifest.views, undefined)
})

test('views of the particle path and trained network match the historical reference compiler after execution', () => {
  for (const name of ['current', 'radar']) {
    const source = read('examples/' + name + '.vey', 'utf8')
    const vm = sameViews(source, source.replace(/^view .*$/gm, ''))
    const samples = captureViews(vm).views
    assert.ok(samples.every(v => v.values.some(c => c.some(x => Number.isFinite(x) && x !== 0))))
    if (name === 'current') {
      assert.deepEqual(samples[0].labels, ['dotPath.x', 'dotPath.y'])
      assert.equal(samples[0].indices.length, 900)
    } else {
      assert.deepEqual(samples[0].grid, { width: 80, height: 80, columns: 80, rows: 80 })
      assert.deepEqual(vm.manifest.views.at(-1), {
        kind: 'bars',
        title: 'Weights after training',
        count: 36,
        channels: [{ key: 'Pilot_weights', label: 'Pilot.weights' }],
      })
    }
  }
})

test('chart metadata identifies only public field and extension storage', () => {
  const plain = `net N[2]{3 tanh 1 sigmoid}
world W[2,2,2] chunk 4 {air, rock}
volume V[3,3,3] chunk 4 {air, rock}
packet Wire[1]{x:int}
tensor m[2,3]
pub fn main()->int{m[1,2]=1.25 N.seed(42) W[0,0,0]=1 return Wire.pack(9)}`
  const names = [
    'N.input',
    'N.target',
    'N.output',
    'N.weights',
    'N.bias',
    'N.grad',
    'W.cells',
    'V.cells',
    'V.density',
    'Wire.bytes',
  ]
  const charts = names.map(n => `view "${n}"=plot(${n})`).join('\n')
  const vm = sameViews(plain + '\n' + charts + '\nview "Matrix"=heatmap(m, m.cols, m.rows)', plain)
  for (const [i, n] of names.entries()) {
    const key = n.replace('.', '_')
    const v = vm.manifest.views[i]
    assert.equal(v.count, vm.arrays[key].length)
    assert.deepEqual(v.channels, [{ key, label: n }])
  }
  const last = vm.manifest.views.at(-1)
  assert.equal(last.width, 3)
  assert.equal(last.height, 2)
  assert.equal(last.count, 6)
})

test('a chart never introduces a Wasm data section, even with long UTF-8 titles and constant expressions', () => {
  const text = 'long'.repeat(20)
  const title = '🌟'.repeat(50)
  for (const main of ['pub fn main()->int=h.len', `pub fn main()->int=writeText(h,0,"${text}")`]) {
    const plain = 'buffer h:byte[80] ' + main
    const charts = `view "  ${title}  "=heatmap(h,utf8len("${text}") - 70,byteAt("8") - 48)`
    const vm = sameViews(plain + ' ' + charts, plain)
    assert.equal(vm.manifest.views[0].title, title)
    assert.equal(vm.manifest.views[0].width, 10)
    assert.equal(vm.manifest.views[0].height, 8)
  }
  const nested = `const W = utf8len(("ø")) + (byteAt((("4"))) - 51)
buffer h: int[6] pub fn main()->int=42`
  sameViews('view "Map" = heatmap(h,\n  (byteAt("2") - 48) * 1,\n W)\n' + nested, nested)
  const fixed =
    'list items:int[2] const W = items.capacity const H = W+1 tensor a[2,H] pub fn main()->int=a.len'
  sameViews(fixed + ' view "Grid"=heatmap(a,W,H)', fixed)
})

test('view diagnostics enforce the same limits on stripped Wasm, metadata and C, then recover', () => {
  const base = 'buffer h:real[6] field P[4]{x:int,y:int} state n=2 '
  const many = Array.from({ length: 32 }, (_, i) => `view "Item ${i}" = path(P.x,P.y)`).join('\n')
  assert.equal(tagged(base + many).manifest.views.length, 32)
  const faults = [
    ['view h=plot(h)', 2401],
    ['view "A"=line(h)', 2402],
    [many + '\nview "Extra"=bars(h)', 2403],
    ...[
      '',
      ' '.repeat(400),
      'z'.repeat(101),
      '🕊'.repeat(51),
      'x\\ny',
      '\\u007f',
      '\\u009f',
      '\\ud800',
      '\\udc00',
      '\\u202e',
      '\\u2066',
      'a\\u2028b',
    ].map(title => [`view "${title}"=plot(h)`, 2404]),
    ['view " A " = bars(h) view "\\u0041" = plot(h)', 2405],
    ...['z', 'n', 'P', 'P.missing', 'h.len', 'h.index'].map(key => [`view "A"=plot(${key})`, 2406]),
    ['mask bits[4] view "Mask"=plot(bits)', 2406],
    ['list seq:int[] limit 5 view "List"=plot(seq)', 2406],
    ['ring queue:int[4] view "Ring"=plot(queue)', 2406],
    ['net N[2]{1 sigmoid} view "Scratch"=plot(N_weights)', 2406],
    ['net N[2]{1 sigmoid} view "Scratch"=plot(N.gradBias)', 2406],
    ['packet Wire[1]{x:int} view "Private"=plot(Wire.x)', 2406],
    ['view "Pair"=scatter(P.x,h)', 2407],
    ['view "Pair"=path(h,P.y)', 2407],
    ...[
      '2,4',
      '0,3',
      '3,-2',
      'n,3',
      'unknown,3',
      '1/0,3',
      '2.0,3',
      'true,3',
      '2147483647,2147483642',
      'true?2:n,3',
      'byteAt("é"),3',
      'utf8len(2),3',
      'utf8len(name:"ab"),3',
      '2n,3',
    ].map(dims => [`view "Map"=heatmap(h,${dims})`, 2408]),
    [
      'world W[2,2,2] chunk 4 {air,rock} const Z=W.width const A=Z+1 view "Grid"=heatmap(h,Z,A)',
      2408,
    ],
    [
      'net N[2]{1 sigmoid} const Z=N.input.len buffer a:int[Z] view "Grid"=heatmap(h,a.len,3)',
      2408,
    ],
    ['list seq:int[] limit 2 view "Map"=heatmap(h,seq.limit,3)', 2408],
  ]
  for (const [bad, n] of faults) {
    const src = base + bad
    const code = 'V' + n
    assert.throws(() => compile(src), { code }, src)
    for (const emit of [
      engine.compile,
      engine.emitC,
      s => engine.compile(s, { metadata: true }),
      s => engine.emitC(s, { module: true }),
    ])
      assert.throws(() => emit(src), { code }, src)
    assert.equal(tagged('buffer z:int[1] view "A"=plot(z)').manifest.views.length, 1)
  }
  const raw = base + 'view "\ud800"=plot(h)'
  assert.throws(() => engine.compile(raw), { code: 'V8001' })
  assert.throws(() => engine.compile(raw, { fallback: assert.fail }), { code: 'V8001' })
  const localized = 'buffer αβγδεζ:real[6] view "Αβγδεζ"=plot(αβγδεζ) pub fn main()->int=6'
  const recovered = engine.compile(localized, { metadata: true })
  assert.equal(recovered.engine, 'veyrac')
  assert.deepEqual(instantiate(recovered).manifest.views[0].channels, [
    { key: 'αβγδεζ', label: 'αβγδεζ' },
  ])
})

function tagged(text) {
  const module = engine.compile(text, { metadata: true })
  const vm = instantiate(module)
  assert.equal(vm.manifest.version, version)
  return vm
}

test('exact decimal fallback preserves subnormals, rounded ties and numeric default arguments', () => {
  let seed = 34822400
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed >>> 0
  }
  const numbers = [
    '1e100',
    '1e150',
    '1e308',
    '1e-300',
    '5e-324',
    '2.2250738585072014e-308',
    '1.7976931348623157e308',
    '9007199254740993.0',
    '1.' + '0'.repeat(1000) + '1',
    '3.402823466e38',
    '-0.0',
    '1e-325',
  ]
  for (let i = 0; i < 384; i++)
    numbers.push(
      1 +
        (next() % 9) +
        '.' +
        Array.from({ length: 1 + (next() % 75) }, () => next() % 10).join('') +
        'e' +
        ((next() % 633) - 325),
    )
  const text = numbers
    .map((v, i) => 'pub fn f' + i + '(v:double=' + v + 'f64)->double=v')
    .join('\n')
  const vm = tagged(text)
  for (const [i, v] of numbers.entries()) assert.equal(vm.call('f' + i), Number(v), v)
  assert.throws(() => engine.compile('pub fn main()->double=1e309f64'), { code: 'V8015' })
  const long = 'π'.repeat(1800)
  const values = tagged(
    'buffer bytes:byte[3800] pub fn put(i:int)->int=writeText(bytes,i,"' + long + '")',
  )
  assert.equal(values.call('put', 201), -1)
  assert.equal(values.call('put', 200), 3800)
  assert.equal(new TextDecoder().decode(values.arrays.bytes.subarray(200)), long)
})

test('packed masks use original word snapshots, preserve RHS side effects and ignore tail padding', () => {
  const text = `
    mask a[67]
    mask b[67]
    mask c[67]
    state calls=0
    fn tick(i:int)->int{calls+=1 return i}
    fn mark()->bool{a[2]=true return true}
    pub fn main(k:int)->int{
      a=a^a
      b=!(b^b)
      a[tick(k)]=mark()
      a[32]=true
      a[65]=true
      c=a&b
      c^=~b
      var result=0
      for i in c {
        if i==0 {c[1]=true c[33]=true}
        if i==2 {continue}
        if i==65 {break}
        result=result*100+i
      }
      return result+count(c)*10+calls
    }
    pub fn total()->int=count(c)
  `
  sameResults(text, [[0], [31], [66], [-1], [67], [0]])
  const vm = tagged(text)
  vm.arrays.c.fill(0xffffffff)
  assert.equal(vm.call('total'), 67)
  assert.throws(() => engine.compile('mask a[7] mask b[9] fn f(){a=!b}'), { code: 'V8007' })
  assert.throws(() => engine.compile('mask a[1] fn f(){a[1]=false}'), { code: 'V8012' })
  assert.throws(() => engine.compile('mask a[1]', { maxBytes: 15 }), { code: 'V8013' })
  for (const seed of [
    'city',
    'hourglass',
    'ink-relay',
    'night-shift',
    'paper',
    'print-rescue',
    'shadow',
    'theatre',
  ]) {
    const source = read('examples/seeds/' + seed + '.vey', 'utf8')
    const fn = tagged(source).manifest.functions.find(v => v.name === 'main')
    sameResults(source, [fn.params.map(p => p.default ?? 0)])
  }
})

test('packets preserve the Veyra binary interface, reject malformed fields and commit only after validation', () => {
  const text = read('examples/packet.vey', 'utf8') + '\npacket Receipt[81] {flag:bool,way:int}'
  const direct = tagged(text),
    reference = instantiate(compile(text))
  for (const k of ['globals', 'functions', 'arrays', 'packets', 'footprint'])
    assert.deepEqual(direct.manifest[k], reference.manifest[k])
  const codec = packetCodec(direct, 'Move'),
    baseline = packetCodec(reference, 'Move')
  const record = { seq: -2147483648, x: 3.75, y: -0, pressed: true, tool: 254 }
  const raw = codec.pack(record)
  assert.deepEqual(raw, baseline.pack(record))
  assert.deepEqual(codec.unpack(raw), record)
  const bad = raw.slice()
  bad[6] = 11
  bad[18] = 2
  assert.throws(() => codec.unpack(bad))
  assert.equal(direct.exports.Move_seq.value, record.seq)
  assert.equal(direct.exports.Move_pack(4, Infinity, 2, 1, 1), 0)
  assert.equal(direct.exports.Move_pack(4, 1, 2, 1, 256), 0)
  assert.deepEqual(direct.arrays.Move_bytes, bad)
  for (const source of [
    'packet P[0]{a:int}',
    'packet P[1]{a:int} packet Q[1]{a:int}',
    'packet A[3]{x:double}',
    'packet P[1]{size:byte}',
    'packet P[7]{name:int,name:int}',
  ])
    assert.throws(() => engine.compile(source), CompilerDiagnostic)
})

test('tensor kernels preserve every coefficient, deterministic reduction order and independent bounds', () => {
  const text = `
    tensor a[2,3] tensor b[3,2] tensor c[2,2] tensor x[4] tensor y[4]
    pub fn main()->real{ matmul(a,b,c) normalize(x) return cosine(x,y) }
    pub fn scores(){softmax(c)}
    pub fn write(i:int,j:int){ c[i,j]=4.0 }
    pub fn best()->int=argmax(x)
  `
  const direct = tagged(text),
    reference = instantiate(compile(text))
  for (const v of [direct, reference]) {
    v.arrays.a.set([1, 2, 3, 4, 5, 6])
    v.arrays.b.set([6, 3, 4, 5, 2, 1])
    v.arrays.x.set([3, 4])
    v.arrays.y.set([4, 3])
    v.call('main')
    v.call('scores')
    assert.equal(v.call('best'), 1)
    for (const args of [
      [0, 2],
      [1, -1],
      [2, 0],
      [-1, 0],
    ])
      assert.throws(() => v.call('write', ...args), WebAssembly.RuntimeError)
  }
  assert.deepEqual(direct.arrays, reference.arrays)
  assert.deepEqual(direct.manifest.kernels, reference.manifest.kernels)
  for (const length of [1, 2, 3, 4, 5, 7, 8, 13, 16, 63, 512]) {
    const source = `buffer a:real[${length + 3}] buffer b:real[${length + 7}] pub fn product(i:int)->real=dot(a,i,b,5,${length})`
    const a = tagged(source),
      b = instantiate(compile(source))
    for (const v of [a, b]) {
      for (let i = 0; i < v.arrays.a.length; i++) v.arrays.a[i] = Math.sin(i)
      for (let i = 0; i < v.arrays.b.length; i++) v.arrays.b[i] = Math.cos(i)
      assert.throws(() => v.call('product', 4), WebAssembly.RuntimeError)
    }
    for (let i = 0; i < 4; i++) assert.equal(a.call('product', i), b.call('product', i))
  }
  for (const name of ['attention', 'classifier'])
    sameResults(read('examples/' + name + '.vey', 'utf8'), [[]])
  for (const code of [
    'tensor x[2,3] tensor y[4,2] tensor dst[2,2] fn f(){matmul(x,y,dst)}',
    'tensor x[3] tensor y[2] fn f()->real=dot(x,y)',
    'tensor x[2,2] fn f(){matmul(x,x,x)}',
    'tensor x[2,2] fn f(){x[1,2]=3.0}',
    'tensor q[3,8] tensor k[4,8] tensor v[4,4] tensor o[3,4] fn f(){causal(q,k,v,o)}',
  ])
    assert.throws(() => engine.compile(code), CompilerDiagnostic)
})

test('trained networks agree byte for byte before and after int8 packing', () => {
  const text = 'net Tiny[7] { 6 relu 5 tanh 4 sigmoid 3 softmax }'
  const a = tagged(text),
    b = instantiate(compile(text))
  for (const v of [a, b]) {
    v.call('Tiny_seed', 319)
    for (let i = 0; i < 96; i++) {
      v.arrays.Tiny_target.fill(0)
      v.arrays.Tiny_target[i % 3] = 1
      for (let j = 0; j < 7; j++) v.arrays.Tiny_input[j] = Math.sin(i + j * 3)
      v.call('Tiny_train', 0.05, 0.14)
    }
  }
  assert.deepEqual(a.manifest.networks, b.manifest.networks)
  assert.deepEqual(a.arrays, b.arrays)
  for (const mode of ['f32', 'int8']) {
    const bytes = saveWeights(a, 'Tiny', mode)
    assert.deepEqual(bytes, saveWeights(b, 'Tiny', mode))
    const loaded = tagged(text)
    loadWeights(loaded, 'Tiny', bytes)
    loaded.arrays.Tiny_input.set(a.arrays.Tiny_input)
    const predict = mode === 'int8' ? 'Tiny_predict8' : 'Tiny_predict'
    loaded.call(predict)
    b.call(predict)
    assert.deepEqual(loaded.arrays.Tiny_output, b.arrays.Tiny_output)
  }
  for (const name of ['xor', 'mill', 'seeds/understudy'])
    sameResults(read('examples/' + name + '.vey', 'utf8'), [[]])
})

test('terrain calls, axis loops, dirty masks and both mesh formats share the standard kernels', () => {
  for (const kind of ['world', 'volume']) {
    const source =
      kind +
      ' Tile[12,9,10] chunk 4 {air,stone} pub fn main()->int{for x,z in Tile {Tile[x,2,z]=' +
      (kind === 'world' ? 'Tile.stone' : '1.0') +
      '} var sum=0 for j in Tile.dirty {sum+=Tile.mesh(j)} return sum}'
    const direct = tagged(source),
      reference = instantiate(compile(source))
    assert.deepEqual(direct.manifest.worlds, reference.manifest.worlds)
    assert.deepEqual(direct.manifest.volumes, reference.manifest.volumes)
    assert.equal(direct.call('main'), reference.call('main'))
    assert.deepEqual(direct.arrays, reference.arrays)
    for (const key of ['shift', 'colors', 'plane', 'touch', 'random', 'get', 'width']) {
      assert.throws(
        () => engine.compile(kind + ' Map[3,3,3] {air,' + key + '}'),
        CompilerDiagnostic,
      )
    }
  }
  for (const name of ['arch', 'island'])
    sameResults(read('examples/' + name + '.vey', 'utf8'), [[]])
  assert.throws(
    () => engine.compile('volume Q[4,4,4]{air,a} fn f(){Q.density[0]=0.5}'),
    CompilerDiagnostic,
  )
})

test('decimal arithmetic preserves the complete result and rejects a partial write on either target', () => {
  const text = read('examples/factorial.vey', 'utf8')
  const vm = tagged(text)
  let expected = 1n
  for (let n = 2n; n <= 1000n; n++) expected *= n
  assert.equal(vm.call('main'), 2568)
  assert.equal(bigInteger(vm, 'product').string(), String(expected))
  for (const name of ['ledger', 'calendar', 'pantry']) {
    const program = read('examples/seeds/' + name + '.vey', 'utf8')
    sameResults(program, [
      tagged(program)
        .manifest.functions.find(f => f.name === 'main')
        .params.map(p => p.default ?? 0),
    ])
  }
  const short = tagged(`
    big x[4]=9999n
    text out[12]
    pub fn overflow(){x+=1}
    pub fn divide(){x/=0}
    pub fn testSafe()->bool=x.tryMul(2)||x.tryDiv(0)||x.trySet("12345")
    pub fn show()->bool=x.writeTo(out)
  `)
  const value = bigInteger(short, 'x')
  for (const name of ['overflow', 'divide']) {
    assert.throws(() => short.call(name), WebAssembly.RuntimeError)
    assert.equal(value.value(), 9999n)
  }
  assert.equal(short.call('testSafe'), false)
  assert.equal(short.call('show'), true)
  assert.equal(collection(short, 'out').string(), '9999')
  for (const source of [
    'big b[4]=12345n',
    'big b[0]',
    'big b[12]=1.25',
    'big b[8] fn f()->int=b',
    'big b[8] fn f(){_wide_data[0]=1}',
    'big b[8] fn f(){b="--1"}',
  ])
    assert.throws(() => engine.compile(source), CompilerDiagnostic)
})

test('fixed queues, UTF-8 transfer and relocation during expression evaluation agree with the reference', () => {
  for (const name of ['collections', 'grow']) {
    const src = read('examples/' + name + '.vey', 'utf8')
    sameResults(src, name === 'grow' ? [[2048], [20000]] : [[], []])
  }
  const text = `
    list events: int[] limit 100000
    text label[] limit 120000
    list prices: double[] limit 190000
    text footer[] limit 64
    pub fn initialize(){
      events.push(19)
      label.set("Πρτυ")
      prices.push(2.5)
      footer.set("雪")
    }
    fn widen()->double {events.reserve(99898) return 7.5}
    pub fn shift(){
      prices[0]+=widen()
      label.append(footer)
    }
    pub fn twice()->bool=label.tryAppend(label)
    pub fn inspect()->int {
      var total=0
      for i,v in events {total+=v+i}
      return total
    }
  `
  const vm = tagged(text)
  assert.equal(vm.exports.memory.buffer.byteLength, 0)
  vm.call('initialize')
  assert.equal(vm.call('inspect'), 19)
  vm.call('shift')
  const label = collection(vm, 'label')
  assert.equal(label.string(), 'Πρτυ雪')
  assert.equal(collection(vm, 'prices').at(0), 10)
  for (let i = 0; i < 13; i++) assert.equal(vm.call('twice'), true)
  assert.equal(vm.call('twice'), false)
  assert.equal(label.string(), 'Πρτυ雪'.repeat(8192))
  assert.equal(collection(vm, 'prices').reserve(190000), true)
  assert.equal(collection(vm, 'footer').string(), '雪')
  assert.equal(vm.exports.memory.buffer.byteLength, vm.manifest.growth.maximumPages * 65536)
  const fixed = tagged(`
    ring recent:int[2]
    text name[8]
    pub fn start(){recent.push(7) recent.push(8) recent.push(9) name.set("Ω🙂")}
    pub fn countLetters()->int=name.codepoints()
    pub fn again()->bool=name.tryAppend("雪")
  `)
  fixed.call('start')
  assert.equal(collection(fixed, 'recent').at(0), 8)
  assert.equal(fixed.call('countLetters'), 2)
  assert.equal(fixed.call('again'), false)
  assert.equal(collection(fixed, 'name').string(), 'Ω🙂')
})

test('curve interpolation and velocity work in both directions and reject invalid segments', () => {
  const text = read('examples/lift.vey', 'utf8')
  const vm = tagged(text)
  assert.equal(vm.manifest.memory, 0)
  assert.equal(vm.manifest.curves[0].period, 2)
  for (const [t, h, v] of [
    [1, 2, 0],
    [0.25, 1, 6],
    [-0.25, 1, -6],
    [2, 0, 0],
    [2.25, 1, 6],
    [1.75, 1, -6],
    [0.5, 2, 0],
    [0.375, 1.6875, 4.5],
  ]) {
    assert.equal(vm.call('main', t), h)
    assert.equal(vm.call('Lift_velocity', t), v)
  }
  assert.equal(standalone('pub fn main()->int{let curve=42 return curve}').main(), 42)
  for (const body of [
    'once {0s:1}',
    'loop {1s:2,2s:3}',
    'once {0s:5,1s:3,1.00000001s:2}',
    'once {0s:1 smooth,1s:2}',
    'loop {0s:0,1s:1 bad}',
    'automatic {0s:3,1s:4}',
    'loop {0s:1,r:2}',
    'once {0s:1,1s:true}',
    '{0s:1,1s:2} pub fn main()->int=A.unknown()',
    '{0s:1,1s:2} pub fn main(){ A.keys=4 }',
    '{0s:1,1s:2} pub fn main(A:real){}',
    '{0s:1,1s:2} pub fn A_at(x:int){}',
  ]) {
    assert.throws(() => engine.compile('state r=1.0 curve A ' + body), CompilerDiagnostic)
  }
})

const foreignFlags = `
state enabled = false
buffer flags: bool[2]
pub fn readFlags(active: bool) -> int {
    let count = int(active) + 2 * int(enabled) + 4 * int(flags[0])
    return count + 8 * int(enabled && flags[0] && active)
}
`

test('a foreign boolean reads as zero or one in Wasm without overwriting the original value', () => {
  const values = [0, 1, 42, -1, -2147483648, 2147483647]
  const api = standalone(foreignFlags)
  const flags = new Int32Array(api.memory.buffer, 0, 2)
  for (const arg of values)
    for (const state of values)
      for (const cell of values) {
        api.enabled.value = state
        flags[0] = cell
        const want = Number(!!arg) + 2 * !!state + 4 * !!cell + 8 * !!(arg && state && cell)
        assert.equal(api.readFlags(arg), want)
        assert.equal(api.enabled.value, state)
        assert.equal(flags[0], cell)
      }
})

test(
  'the C backend normalizes numeric booleans at all three boundaries',
  { skip: !supportsNative },
  () => {
    mkdirSync('.tmp', { recursive: true })
    const root = mkdtempSync(resolve('.tmp/compile-flags-'))
    try {
      const source = join(root, 'check.c')
      const out = join(root, 'check')
      // Test the generated state directly in the same translation unit.
      write(
        source,
        engine.emitC(foreignFlags, { module: true }) +
          `
int main(void){
  int32_t values[]={0,1,42,-1,INT32_MIN,INT32_MAX};
  for(int i=0;i<6;i++)for(int j=0;j<6;j++)for(int k=0;k<6;k++){
    g0=values[j];
    vx_flags()[0]=values[k];
    int32_t want=!!values[i]+2*!!values[j]+4*!!values[k]+8*!!(values[i]&&values[j]&&values[k]);
    if(vx_readFlags(values[i])!=want || g0!=values[j] || vx_flags()[0]!=values[k])return 1;
  }
  return 0;
}
`,
      )
      execFileSync('cc', ['-O3', '-std=c11', '-ffp-contract=off', source, '-o', out, '-lm'])
      execFileSync(out)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  },
)

test('seeded expressions keep signed arithmetic, float and boolean results', () => {
  let seed = 17391
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
  const choose = list => list[next() % list.length]
  function expression(depth, ty) {
    const numeric = ty !== 'bool'
    if (depth === 0)
      return numeric
        ? choose(['x', 'y', '1', '-3', '0xfff0', '-2147483648', '0xff_ff_ff_ff', '0'])
        : choose(['x > y', 'true', 'false', 'y == x'])
    const a = expression(depth - 1, ty),
      b = expression(depth - 1, ty)
    if (numeric && next() % 4 === 0)
      return choose(['abs', 'popcnt', 'clz', 'ctz', 'sqr']) + '(' + a + ')'
    const op = choose(
      numeric
        ? ['+', '-', '*', '/', '%', '>>>', '>>', '<<', '&', '|', '^']
        : ['||', '&&', '==', '!='],
    )
    return '((' + a + ') ' + op + ' (' + b + '))'
  }
  const input = Array.from({ length: 128 }, (_, i) => {
    const ty = i % 4 === 0 ? 'bool' : 'int'
    return 'pub fn f' + i + '(x:int,y:int)->' + ty + ' = ' + expression(4, ty)
  }).join('\n')
  const a = standalone(input),
    b = full(input)
  for (const name of Object.keys(a))
    for (let j = 0; j < 64; j++) {
      const args = [next() | 0, choose([0, -1, 1, 31, 32, -2147483648, next() | 0])]
      assert.equal(value(a[name], args), value(b[name], args), name + ' on ' + args)
    }
})

test(
  'native driver self-builds, writes atomically, guards paths and invalidates the object cache',
  { skip: !supportsNative },
  () => {
    mkdirSync('.tmp', { recursive: true })
    const root = mkdtempSync(resolve('.tmp/compile-test-'))
    const path = name => join(root, name)
    try {
      buildCompiler(root)
      const driver = path('veyrac')
      function run(args, input) {
        return spawnSync(driver, args, { cwd: root, input, encoding: 'utf8', timeout: 30000 })
      }
      function ok(args, input) {
        const result = run(args, input)
        assert.equal(result.status, 0, result.stderr)
        return result
      }
      assert.deepEqual(read(path('veyrac.wasm')), Buffer.from(engineBytes))
      ok(['build', 'veyrac.vey', '-o', 'self.wasm'])
      assert.deepEqual(read(path('self.wasm')), Buffer.from(engineBytes))
      ok(['build', '-', '-o', 'stdin.wasm'], 'pub fn main()->int=17')
      assert.equal(instantiate(read(path('stdin.wasm'))).exports.main(), 17)
      write(path('rule.vey'), 'const PRICE = 14')
      write(path('main.vey'), 'pub fn main(units: int = 3) -> int = PRICE * units')
      const native = [
        'build',
        'main.vey',
        '--with',
        'rule.vey',
        '--native',
        '--incremental',
        'cache',
        '-o',
        'invoice',
      ]
      const app = (...args) => execFileSync(path('invoice'), args, { encoding: 'utf8' }).trim()
      assert.match(ok(native).stderr, /rebuilt object/)
      assert.equal(app(), '42')
      assert.match(ok(native).stderr, /reused object/)
      assert.equal(app('4'), '56')
      const saved = path('cache/veyrac-object.cache')
      const corruption = read(saved)
      corruption[corruption.length - 1] ^= 1
      write(saved, corruption)
      assert.match(ok(native).stderr, /rebuilt object/)
      const oldCache = read(saved)
      write(path('rule.vey'), 'const PRICE = 16')
      assert.match(ok(native).stderr, /rebuilt object/)
      assert.equal(app('4'), '64')
      // Even if the source hint matches, the old preprocessed bytes must
      // fail the exact unit comparison. The stale code would print 56.
      const currentCache = read(saved)
      oldCache.set(currentCache.subarray(32, 40), 32)
      write(saved, oldCache)
      assert.match(ok(native).stderr, /rebuilt object/)
      assert.equal(app('4'), '64')
      const committed = read(saved)
      write(path('rule.vey'), 'const PRICE = 17')
      const failed = spawnSync(driver, native, { cwd: root, env: { PATH: '' }, timeout: 30000 })
      assert.notEqual(failed.status, 0)
      assert.equal(app('4'), '64')
      assert.deepEqual(read(saved), committed)
      write(path('rule.vey'), 'const PRICE = 16')
      assert.match(ok(native).stderr, /reused object/)
      assert.notEqual(spawnSync(path('invoice'), ['9.2']).status, 0)
      write(path('broken.vey'), 'pub fn main() -> int = missing')
      assert.match(run(['build', 'broken.vey', '-o', 'invoice']).stderr, /broken.vey:1:24 .*V8006/)
      assert.equal(app('4'), '64')
      symlinkSync('main.vey', path('symbolic.vey'))
      linkSync(path('main.vey'), path('hard.vey'))
      for (const output of ['main.vey', 'symbolic.vey', 'hard.vey'])
        assert.notEqual(run(['build', 'main.vey', '-o', output]).status, 0)
      write(
        path('stream.vey'),
        'rng loot=42 pub fn main(seed:int)->int{loot.seed(seed) return loot.roll(6)+loot.int(-2147483648,2147483647)}',
      )
      ok(['build', 'stream.vey', '--native', '-o', 'stream'])
      const stream = full(read(path('stream.vey'), 'utf8'))
      for (const n of [42, -2147483648, 0])
        assert.equal(Number(execFileSync(path('stream'), [String(n)])), stream.main(n))
      write(path('extended.vey'), 'pub fn main()->int {let ιζηθ=10 return ιζηθ}')
      ok(['build', 'extended.vey', '-o', 'extended.wasm'])
      assert.equal(
        run(['build', 'extended.vey', '-o', 'extended.wasm', '--fallback', 'obsolete']).status,
        2,
      )
      assert.equal(instantiate(read(path('extended.wasm'))).exports.main(), 10)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  },
)
test('invalid edits and fixed workspace boundaries leave the compiler reusable', () => {
  const valid = 'pub fn main(x: int) -> int = x + 7'
  const wrap = depth => 'pub fn main() -> int = ' + '('.repeat(depth) + '1' + ')'.repeat(depth)
  assert.equal(standalone(wrap(95)).main(), 1)
  for (const text of [
    wrap(96),
    ';'.repeat(compilerLimits.tokens - 2),
    'fn many(' + Array.from({ length: 129 }, (_, i) => 'x' + i + ': int').join(',') + ') {}',
    'fn deep() {' + 'repeat 1 {'.repeat(97) + '}'.repeat(98),
  ])
    assert.throws(() => engine.compile(text), { code: 'V8002' })
  const corpus = [
    valid,
    'buffer a: int[4] pub fn main(i: int) -> int { a[i] = i return a[i] }',
    'fn f(x: int = 4) -> int = x * x pub fn main() -> int = f()',
    'rng dice = 42 pub fn main() -> int = dice.roll(6)',
    'pub fn main(i: int) -> int { var n = 0 for k in 0..i { n += k } return n }',
  ]
  const insert = [
    '?',
    '}',
    '(',
    '/*',
    ')',
    'a',
    '!',
    '||',
    '=>',
    '1',
    'true',
    '0x',
    'return',
    '\n',
    '"',
  ]
  let k = 730201
  const next = n => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0
    return Math.floor((k / 0x100000000) * n)
  }
  for (let j = 0; j < 4096; j++) {
    const original = corpus[next(corpus.length)]
    const at = next(original.length)
    const changed =
      original.slice(0, at) + insert[next(insert.length)] + original.slice(at + next(5))
    try {
      const result = engine.compile(changed)
      assert.ok(WebAssembly.validate(result.bytes))
      compile(changed)
    } catch (error) {
      assert.ok(error instanceof CompilerDiagnostic, String(error) + '\n' + changed)
    }
  }
  assert.equal(standalone(valid).main(35), 42)
})

test('experimental Windows and POSIX hosts agree with every compiler diagnostic', () => {
  const files = [read('compiler/host/messages.h', 'utf8')]
  assert.match(read('compiler/driver.c', 'utf8'), /#include "host\/messages\.h"/)
  for (const code of [
    ...Array.from({ length: 8 }, (_, i) => 2401 + i),
    ...Array.from({ length: 20 }, (_, i) => 8001 + i),
    ...Array.from({ length: 8 }, (_, i) => 2501 + i),
    ...Array.from({ length: 4 }, (_, i) => 2510 + i),
  ]) {
    const expected = new CompilerDiagnostic(code, new Uint8Array(), 0, 'input.vey')
    for (const text of files) {
      const match = text.match(new RegExp('case ' + code + ':\\s*return "([^"]+)"'))
      assert.equal(match?.[1], expected.message, String(code))
    }
  }
})

test('the Windows link plan preserves paths, uses Unicode startup, and selects the requested target', () => {
  const unit = 'C:\\work files\\compiler.c'
  const output = 'C:\\work files\\veyrac.exe'
  for (const name of ['gcc.exe', 'clang.exe', 'C:\\Program Files\\Zig\\zig.exe']) {
    const args = windowsLinkArgs(name, unit, output)
    assert.equal(args.includes('cc'), name.endsWith('zig.exe'))
    assert.ok(args.includes('-municode'))
    assert.ok(args.includes('-ffp-contract=off'))
    assert.ok(args.includes('-static'))
    assert.deepEqual(args.slice(-4), [unit, '-lm', '-o', output])
  }
  for (const cpu of ['aarch64', 'x86_64']) {
    const args = windowsLinkArgs('zig', unit, output, cpu)
    assert.deepEqual(args.slice(0, 3), ['cc', '-target', cpu + '-windows-gnu'])
  }
  assert.throws(() => windowsLinkArgs('zig', unit, output, 'unsupported'), /aarch64/)
})

test('the Windows verification cases cover both backends, UTF-8 paths, preserved output and numeric argument errors', () => {
  const tests = windowsCases()
  assert.equal(new Set(tests.map(t => t.id)).size, tests.length)
  assert.ok(tests.some(t => t.stdin))
  assert.ok(tests.some(t => t.file?.includes('πκλμν')))
  assert.ok(tests.some(t => t.file === 'saved.wasm' && t.status !== 0))
  assert.ok(tests.some(t => t.exe === 'compute-direct.exe'))
  assert.ok(tests.some(t => t.exe === 'compute.exe'))
  assert.ok(tests.some(t => t.error === 'V8013'))
  assert.ok(tests.some(t => t.expected === 'compiler.c'))
  for (const error of viewFaults)
    assert.ok(tests.some(t => t.error === error && t.expected === 'charts.wasm'))
  const files = new Map()
  viewFixtures(engine, (name, data) => files.set(name, data))
  assert.equal(instantiate(files.get('charts.wasm')).manifest.views.length, 5)
  assert.equal(
    new WebAssembly.Instance(new WebAssembly.Module(files.get('plain.wasm')), {
      math: Math,
    }).exports.main(),
    42,
  )
  if (process.platform !== 'win32') execFileSync('sh', ['-n'], { input: linuxViewRunner() })
  const script = wineRunner(tests)
  assert.equal(script.split('\n').filter(line => /^probe \d /.test(line)).length, tests.length)
  if (process.platform !== 'win32') execFileSync('sh', ['-n'], { input: script })
})

test(
  'the numeric Win32 fixture also agrees with the same generated C on the build host',
  { skip: !supportsNative },
  t => {
    mkdirSync('.tmp', { recursive: true })
    const root = mkdtempSync(resolve('.tmp/compile-validation-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const src = join(root, 'input.c'),
      bin = join(root, 'check')
    const programs = windowsPrograms()
    write(src, engine.emitC(programs.arguments))
    execFileSync('cc', ['-std=c11', '-O3', '-ffp-contract=off', src, '-lm', '-o', bin])
    const inputs = windowsCases(programs).filter(t => t.exe === 'arguments.exe')
    assert.equal(inputs.length, 12)
    for (const { args, status, stdout, error, id } of inputs) {
      const checked = spawnSync(bin, args, { encoding: 'utf8', timeout: 15000 })
      assert.equal(checked.status, status, id)
      if (stdout !== undefined) assert.equal(checked.stdout.trim(), stdout, id)
      if (error) assert.ok(checked.stderr.includes(error), id)
    }
  },
)
