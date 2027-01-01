// Execute only the WebAssembly emitted by the direct Veyra compiler.
// Each test owns a fresh instance, including all globals and buffers.
const messages = {
  V3001: 'A buffer index was out of bounds.',
  V3002: 'The integer division or remainder failed.',
  V3003: 'An assertion failed.',
  V3004: 'Execution budget exhausted.',
  V3005: 'Collection limit or invalid position.',
  V3006: 'An empty random range was requested.',
  V3007: 'Large integer limit or invalid divisor.',
  V3008: 'The recursive call limit was reached.',
  V3009: 'An integer result was outside its representable range.',
}
function failure(message) {
  throw Object.assign(Error(message), { code: 'A1010' })
}
export function verifier(compiler, { budget, maxBytes }) {
  let remaining = 80000000,
    allocated = 0
  function build(files, debug, checked = true) {
    let start = 0
    const encoder = new TextEncoder()
    const units = files.map(({ name, source }) => {
      const unit = { name, start }
      start += encoder.encode(source).length + 3
      return unit
    })
    const { bytes } = compiler.compile(files.map(f => f.source).join('\n;\n'), {
      tests: true,
      checked,
      metadata: true,
      debug,
      simd: !debug,
      optimize: !debug,
      maxBytes,
      budget,
      units,
      file: files.at(-1).name,
    })
    const mod = new WebAssembly.Module(bytes)
    const raw = WebAssembly.Module.customSections(mod, 'veyra')[0]
    const info = JSON.parse(new TextDecoder().decode(raw))
    if (info.tests.length > 512) failure('Use up to 512 tests per program.')
    return { mod, info }
  }
  function run({ mod, info }, index) {
    const test = info.tests[index]
    let diagnostic
    function trap(id, a, b) {
      const sites = info.debug
      const { code, source, line, column, fn, op, ty } = sites.sites[id]
      diagnostic = {
        code,
        file: sites.files[source],
        line,
        column,
        fn,
        message: messages[code] ?? 'Simulation stopped.',
      }
      if (code === 'V3003' && op) {
        const typed = n => (ty === 'bool' ? !!n : Number.isFinite(n) ? n : String(n))
        const actual = typed(a),
          expected = typed(b)
        Object.assign(diagnostic, { operator: op, actual, expected })
        diagnostic.message =
          op === '=='
            ? 'Expected ' + expected + ', got ' + actual + '.'
            : 'Failed assertion · ' + actual + ' ' + op + ' ' + expected + '.'
      }
    }
    const { exports: e } = new WebAssembly.Instance(mod, {
      math: Math,
      debug: { step() {}, value() {}, trap },
    })
    try {
      e[test.name]()
    } catch (error) {
      if (!diagnostic) {
        const code = e.$fuel?.value <= 0 ? 'V3004' : 'V3000'
        diagnostic = {
          code,
          message: messages[code] ?? 'The WebAssembly test stopped.',
          line: e.$testLine?.value || test.line,
        }
      }
    }
    if (diagnostic?.code === 'V3004')
      diagnostic.hint = 'Check the loop or allow more steps, up to 10000000 per test.'
    allocated += e.memory?.buffer.byteLength ?? 0
    remaining -= budget - Math.max(0, e.$fuel?.value ?? 0)
    if (allocated > 512 * 1024 * 1024 || remaining < 0)
      failure(
        'The suite exceeded the cumulative test allowance. Split the input into smaller checks.',
      )
    return diagnostic
  }
  function suite(files, count, original, full) {
    const debug = build(files, true)
    if (debug.info.tests.length !== count) failure('The test inventory changed during the edit.')
    if (!count) return
    const builds = [['debug', debug]]
    if (full) builds.push(['optimized', build(files, false)])
    for (let i = 0; i < count; i++) {
      const test = debug.info.tests[i]
      for (const [kind, program] of builds) {
        const diagnostic = run(program, i)
        if (diagnostic)
          return {
            ok: false,
            phase: i < original ? 'original tests' : 'candidate tests',
            diagnostic,
            test: test.title,
            build: kind,
          }
      }
    }
  }
  // An invariant can pass on both versions. Count a difference only if
  // a new, passing assertion actually failed on the previous body.
  function contrast(files, extra, original, added) {
    if (!added) return { distinguished: 0 }
    const input = [...files.slice(0, -1), { ...files.at(-1), source: files.at(-1).source + extra }]
    const debug = build(input, true)
    if (debug.info.tests.length !== original + added)
      failure('The previous program has a different test inventory.')
    let release
    let distinguished = 0,
      unresolved = 0,
      example
    for (let i = original; i < original + added; i++) {
      let problem = run(debug, i)
      // A checked trap alone never proves the requested behavior. When
      // the old body overflows, also compare the shipped wrapping result.
      // Only an actual failed assertion can count as a distinction.
      if (problem?.code === 'V3009') {
        release ??= build(input, true, false)
        const previous = run(release, i)
        if (previous?.code === 'V3003') problem = previous
      }
      if (problem?.code === 'V3003') {
        distinguished++
        example ??= {
          test: debug.info.tests[i].title.slice(0, 160),
          actual: problem.actual,
          expected: problem.expected,
          operator: problem.operator,
        }
      } else if (problem) unresolved++
    }
    return { distinguished, ...(unresolved ? { unresolved } : {}), ...(example ? { example } : {}) }
  }
  return { suite, contrast }
}
