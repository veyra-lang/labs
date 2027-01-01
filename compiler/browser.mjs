// No Node imports, source transformation or eval. A compiler instance owns
// its reusable arenas. Copy the completed module before the next build.
export const compilerLimits = Object.freeze({
  input: 2 << 20,
  tokens: 393216,
  output: 8 << 20,
  defaultStorage: 256 << 20,
  maximumStorage: 0x7fff0000,
})

const errors = [
  'This declaration is not supported by this compiler version.',
  'A compiler workspace limit was reached.',
  'Invalid token or unterminated comment or string.',
  'Expected a different token.',
  'A name is already in use.',
  'Unknown name or field.',
  'The value has the wrong type or a result is missing.',
  'Expected a writable destination.',
  'Invalid arguments or parameter defaults.',
  'Check all return paths, guards and loop exits.',
  'A compile-time constant is required.',
  'Invalid storage size or constant index.',
  'Declared storage exceeds the memory limit.',
  'Export pub fn main or select an existing public function with --entry.',
  'Invalid number or number outside its type.',
  'Unknown compilation target.',
  'Use an ASCII letter followed by letters, digits or single underscores.',
  'Use the name of a declared big integer with --show.',
  'Incompatible native options.',
  'Use --trace with WebAssembly metadata and valid source units.',
]

const viewErrors = [
  'Give the view a quoted title.',
  'Choose plot, bars, scatter, path or heatmap.',
  'Use at most 32 views in one module.',
  'A view title needs 1 to 100 characters on one line.',
  'View titles must be unique.',
  'Choose a fixed buffer, a tensor or a named column such as particles.x.',
  'Both coordinates must have the same number of samples.',
  'Use positive constant dimensions that match the sample count.',
]

const kernelErrors = [
  'A kernel is a void block that takes only real arguments.',
  'Use one each loop or a single matmul or affine call.',
  'Only real arithmetic and supported math operations can run on a GPU.',
  'A GPU kernel must access the current row in a column long enough for every row.',
  'Write to a real column in this row. State changes need a sequential function.',
  'A GPU kernel constant must be finite.',
  'A kernel supports at most 4096 uniform inputs.',
  'Matrix dispatch exceeds the WebGPU limit.',
  undefined,
  'A flow is a void block that takes only real arguments.',
  'A flow can only call kernel functions.',
  'Pass a finite constant or a flow parameter to this kernel.',
  'Add at least one kernel call to this flow.',
]

const initErrors = [
  'Use elements of the same type or convert them explicitly.',
  'The number of initial values must match the declared buffer length.',
  'Provide at least one initial value or declare a positive buffer length.',
  'A buffer initializer needs constant values. Compute other values inside a function.',
  'A repeated value needs a positive constant count.',
  'Use 0 <= start <= end <= buffer.len. The end position is excluded.',
  'Use buffer.fill(value), buffer.fill(value, start) or buffer.fill(value, start, end).',
]

export class CompilerDiagnostic extends SyntaxError {
  constructor(code, input, offset, file) {
    super(
      viewErrors[code - 2401] ??
        kernelErrors[code - 2501] ??
        initErrors[code - 2601] ??
        errors[code - 8001] ??
        'Unexpected compiler failure.',
    )
    this.name = 'CompilerDiagnostic'
    this.code = 'V' + code
    this.file = file
    this.offset = offset
    const prefix = new TextDecoder('utf-8', { ignoreBOM: true }).decode(input.subarray(0, offset))
    const lines = prefix.split(/\r\n?|\n/)
    this.line = lines.length
    this.column = lines.at(-1).length + 1
    this.sourceCode = this.code
    this.length = 1
  }

  toString() {
    const reason = this.hint ? this.message + ' ' + this.hint : this.message
    return this.file + ':' + this.line + ':' + this.column + '  ' + this.code + '  ' + reason
  }
}

export function createCompiler(binary) {
  const module = binary instanceof WebAssembly.Module ? binary : new WebAssembly.Module(binary)
  const {
    memory,
    inputCapacity,
    outputCapacity,
    compile,
    agentSet,
    agentFile,
    agentHash,
    agentPlan,
    agentInfo,
    errorOffset,
    diagnosticCount,
    importPaths,
    captureSnapshots,
    selectDiagnostic,
    integerChecks,
    errorCode,
    errorWidth,
    errorText,
    isolateTrial,
    configure,
    tracing,
    traceUnit,
    chooseEntry,
    parallelism,
    chooseShow,
    choosePrefix,
    headerOffset,
    copyManifest: copyDescription,
  } = new WebAssembly.Instance(module).exports
  // Old bootstrap modules have a fixed 1 MiB input. A module tells us its
  // own boundaries so a larger compiler never borrows a smaller one's offset.
  const sourceBytes = inputCapacity ? inputCapacity() : 1 << 20
  const emittedBytes = outputCapacity ? outputCapacity() : 8 << 20
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof compile !== 'function' ||
    typeof errorOffset !== 'function' ||
    sourceBytes <= 0 ||
    emittedBytes <= 0 ||
    memory.buffer.byteLength < sourceBytes + emittedBytes
  )
    throw new TypeError('Expected the veyrac compiler module.')
  const input = new Uint8Array(memory.buffer, 0, sourceBytes)
  const output = new Uint8Array(memory.buffer, sourceBytes, emittedBytes)
  const encoder = new TextEncoder()
  // The compiler owns the token boundaries, visible names and suggestions.
  // Read its diagnostic before another request reuses the output arena.
  function diagnostic(code, offset, file, start) {
    const base = start ?? 0
    const error = new CompilerDiagnostic(code, input.subarray(base), offset - base, file)
    if (start !== undefined) error.unitStart = start
    if (errorText) {
      const decoder = new TextDecoder()
      const message = errorText(0)
      if (message > 0) error.message = decoder.decode(output.subarray(0, message))
      const hint = errorText(1)
      if (hint > 0) error.hint = decoder.decode(output.subarray(0, hint))
      error.length = errorWidth()
      const sourceCode = errorCode()
      if (sourceCode > 0) error.sourceCode = 'V' + sourceCode
    }
    return error
  }
  function emit(source, target, options) {
    const {
      file = '<source>',
      maxBytes = compilerLimits.defaultStorage,
      tests = false,
      checked = tests,
      entry,
      simd = true,
      optimize = true,
    } = options
    const { debug = false, record = false } = options
    if (typeof debug !== 'boolean' || typeof record !== 'boolean')
      throw new TypeError('Expected boolean debug and record flags.')
    const trace = record ? 2 : debug ? 1 : 0
    if (trace && (options.metadata === false || (target !== 3 && target !== 4)))
      throw new TypeError('Tracing requires WebAssembly metadata.')
    if (trace && (!tracing || !traceUnit))
      throw new TypeError('This compiler cannot emit debugging callbacks.')
    if (tracing && tracing(trace) !== 0) throw new RangeError('Invalid trace mode.')
    const budget =
      options.budget ??
      (options.fuel === true ? 100000 : options.fuel === false ? 0 : (options.fuel ?? 0))
    if (typeof optimize !== 'boolean' && optimize !== 'size' && optimize !== 'speed')
      throw new TypeError('Expected optimize: true, false, "size" or "speed".')
    // Level 3 copies complete charges with their failure sites. It never
    // inserts SIMD instructions and retains scalar accounting on all exits.
    const metered =
      optimize === 'speed' && budget && !tests && !trace && [0, 3, 4, 7].includes(target)
    const level = metered ? 3 : optimize === false ? 0 : !simd || optimize === 'size' ? 1 : 2
    if (typeof tests !== 'boolean' || typeof simd !== 'boolean')
      throw new TypeError('Expected boolean flags.')
    if (!Number.isInteger(budget) || budget < 0 || budget > 2147483647)
      throw new RangeError('Execution budget must be an integer from 0 to 2,147,483,647.')
    if (
      entry !== undefined &&
      (target !== 1 || typeof entry !== 'string' || entry.length < 1 || tests)
    )
      throw new TypeError('A named entry requires a native program.')
    if (entry && entry.length > 1024) throw new RangeError('Entry name is too long.')
    if (typeof checked !== 'boolean') throw new TypeError('Expected a boolean checked flag.')
    if (checked && !integerChecks)
      throw new TypeError('Compiler module needs integer check support.')
    // A single module serves ordinary, checked and release builds in turn.
    if (integerChecks && integerChecks(Number(checked)) !== 0)
      throw new RangeError('Invalid integer check mode.')
    if (configure) {
      if (configure(level, budget, Number(tests)) !== 0)
        throw new RangeError('Invalid compiler configuration.')
    } else if (level !== 2 || budget || tests)
      throw new TypeError('Compiler module needs configuration support.')
    const lanes = options.threads ?? 1
    if (
      !Number.isInteger(lanes) ||
      lanes < 1 ||
      lanes > 64 ||
      (lanes !== 1 && (!parallelism || target !== 1 || budget || tests))
    )
      throw new RangeError('Use 1 through 64 threads for an unmetered native executable.')
    if (parallelism && parallelism(lanes) !== 0) throw new RangeError('Invalid native threads.')
    if (chooseEntry) {
      const length = entry ? encoder.encodeInto(entry, input).written : 0
      if (chooseEntry(length) !== 0) throw new RangeError('Entry name is too long.')
    } else if (entry) throw new TypeError('Compiler module needs entry selection support.')
    for (const [key, set, cap, allowed] of [
      ['show', chooseShow, 1024, target === 1 && !tests],
      ['prefix', choosePrefix, 128, target === 6],
    ]) {
      const field = options[key]
      if (
        field !== undefined &&
        (!set || !allowed || typeof field !== 'string' || !field.length || field.length > cap)
      )
        throw new TypeError('Invalid native option ' + key)
      if (!set) continue
      const length = field ? encoder.encodeInto(field, input).written : 0
      if (set(length) !== 0) throw new RangeError('Invalid ' + key + ' option.')
    }
    if (typeof source !== 'string') throw new TypeError('Expected Veyra source text.')
    if (!Number.isInteger(maxBytes) || maxBytes < 0 || maxBytes > compilerLimits.maximumStorage)
      throw new RangeError('maxBytes must be an integer from 0 to 2,147,418,112.')
    const { read, written } = encoder.encodeInto(source, input)
    if (read !== source.length) throw new CompilerDiagnostic(8002, input, written, file)
    // Encoding would silently replace an unpaired surrogate in a caption.
    if (source.isWellFormed ? !source.isWellFormed() : /[\ud800-\udfff]/u.test(source)) {
      const first = source.search(/[\ud800-\udfff]/u)
      throw new CompilerDiagnostic(8001, input, encoder.encode(source.slice(0, first)).length, file)
    }
    const units = options.units
    const locations =
      trace ||
      ((target === 3 || target === 4 || (target === 1 && checked)) && traceUnit && errorText)
    if (locations) {
      const files = units ?? [{ name: file, start: 0 }]
      if (!Array.isArray(files) || !files.length || files.length > 256)
        throw new RangeError('Register one to 256 source units.')
      for (const unit of files) {
        if (
          !unit ||
          typeof unit.name !== 'string' ||
          !unit.name.length ||
          !Number.isInteger(unit.start) ||
          unit.start < 0 ||
          unit.start > written ||
          (unit.start < written && (input[unit.start] & 192) === 128)
        )
          throw new TypeError('Each source unit needs a name and a valid UTF-8 byte position.')
        const info = encoder.encodeInto(unit.name, output.subarray(0, 65536))
        if (info.read !== unit.name.length || traceUnit(info.written, unit.start) !== 0)
          throw new RangeError('Use increasing file offsets from zero and at most 64 KiB of names.')
      }
    }
    if (options.isolatedTest !== undefined) {
      if (
        !tests ||
        target !== 3 ||
        !isolateTrial ||
        !Number.isInteger(options.isolatedTest) ||
        options.isolatedTest < 0 ||
        options.isolatedTest >= 8192 ||
        isolateTrial(options.isolatedTest) !== 0
      )
        throw new TypeError('Expected an index of a sampled test in a WebAssembly test build.')
    }
    if (options.updateSnapshots) {
      const first = units?.at(-1)?.start ?? 0
      if (
        !captureSnapshots ||
        !tests ||
        !checked ||
        target !== 3 ||
        trace ||
        captureSnapshots(first) !== 0
      )
        throw new TypeError('Snapshot collection requires checked tests with metadata.')
    }
    const n = compile(written, target, maxBytes)
    if (n < 0) {
      function readIssue(code) {
        const offset = errorOffset()
        if (!locations || !units) return diagnostic(code, offset, file)
        let i = units.length - 1
        while (i > 0 && units[i].start > offset) i--
        const { name, start } = units[i]
        return diagnostic(code, offset, name, start)
      }
      const first = readIssue(-n)
      const count = diagnosticCount?.() ?? 1
      if (count > 1 && selectDiagnostic) {
        first.related = []
        for (let j = 1; j < count; j++) first.related.push(readIssue(selectDiagnostic(j)))
        selectDiagnostic(0)
      }
      throw first
    }
    if (n === 0 || n > output.length) throw new Error('Invalid compiler output length.')
    return output.subarray(0, n)
  }
  function manifest() {
    if (!copyDescription) throw new TypeError('This compiler cannot return detached metadata.')
    const n = copyDescription()
    if (n === -8016) throw Error('Copy metadata immediately after the associated build.')
    if (n < 0) throw diagnostic(-n, errorOffset(), '<source>')
    if (n === 0 || n > output.length) throw Error('Invalid metadata length.')
    return JSON.parse(new TextDecoder().decode(output.subarray(0, n)))
  }
  return Object.freeze({
    workspaceBytes: memory.buffer.byteLength,
    importPaths(source, file = '<source>') {
      if (typeof source !== 'string') throw new TypeError('Expected Veyra source text.')
      if (!source.includes('import') || !source.includes('from')) return []
      if (!importPaths) throw new TypeError('This compiler cannot read source paths.')
      const { read, written } = encoder.encodeInto(source, input)
      if (read !== source.length) throw RangeError('Source is too large.')
      const length = importPaths(0, written)
      if (length < 0) throw diagnostic(-length, errorOffset(), file)
      const data = new DataView(output.buffer, output.byteOffset, length)
      const decoder = new TextDecoder('utf-8', { fatal: true })
      const paths = []
      for (let at = 0; at < length;) {
        const offset = data.getUint32(at, true)
        const end = output.subarray(0, length).indexOf(0, at + 4)
        if (end < 0) throw Error('Invalid compiler path record.')
        paths.push({ offset, path: decoder.decode(output.subarray(at + 4, end)) })
        at = end + 1
      }
      return paths
    },
    // The Veyra compiler owns all declaration boundaries, name bindings,
    // selection, receipt calculation and source splicing. The host only
    // moves bounded strings. Use the context entry point to run the tests.
    prepareEdit(files, request) {
      if (!agentPlan || !agentFile || !agentHash || !agentInfo || !agentSet)
        throw Error('This compiler build has no editing support.')
      if (!Array.isArray(files) || !files.length || files.length > 64)
        throw TypeError('Expected one to 64 ordered files.')
      const {
        mode,
        target = '',
        goal = '',
        replacement = '',
        find = '',
        tests = '',
        maxChars = 6000,
        maxBytes = 16 << 20,
        revision = '',
      } = request
      if (![0, 1, 2, 3, 4].includes(mode)) throw RangeError('Choose an editing mode from 0 to 4.')
      if (!Number.isInteger(maxChars) || maxChars < 256 || maxChars > 65536)
        throw RangeError('Choose a prompt limit from 256 to 65536.')
      if (!Number.isInteger(maxBytes) || maxBytes < 0 || maxBytes > 64 << 20)
        throw RangeError('Use a storage limit up to 64 MiB.')
      const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
      function fill(text) {
        if (
          typeof text !== 'string' ||
          text.length > input.length ||
          /[\u0000\ud800-\udfff]/u.test(text)
        )
          throw TypeError('Use well-formed source within the compiler limit.')
        const { read, written } = encoder.encodeInto(text, input)
        if (read !== text.length)
          throw RangeError('Keep the combined UTF-8 input at or below ' + input.length + ' bytes.')
        return written
      }
      agentSet(0, 0)
      for (const [i, s] of [target, goal, replacement, find, tests].entries())
        if (agentSet(i + 1, fill(s)) !== 0)
          throw RangeError('The editing argument exceeds its size limit.')
      const units = []
      const names = new Set()
      let size = 0
      for (const item of files) {
        if (names.has(item.name)) throw RangeError('Choose distinct file names.')
        names.add(item.name)
        if (units.length) size += 3
        const n = fill(item.source)
        if (size + n > input.length)
          throw RangeError('Keep the ordered source files within ' + input.length + ' bytes.')
        if (agentFile(fill(item.name), n) !== 0)
          throw RangeError('Choose a short, distinct file name.')
        units.push({ name: item.name, start: size })
        size += n
      }
      const text = files.map(f => f.source).join('\n;\n')
      const primary = units.at(-1).start
      const length = fill(text)
      if (agentHash(length) !== 64) throw Error('Could not identify this source revision.')
      const receipt = decoder.decode(output.subarray(0, 64))
      if (mode === 3 && revision !== receipt) return { error: 9006 }
      const n = agentPlan(length, primary, maxChars, mode, maxBytes)
      if (n <= -9000) return { error: -n, minimum: agentInfo(12) }
      if (n < 0) {
        const at = errorOffset()
        let k = units.length - 1
        while (k > 0 && units[k].start > at) k--
        throw diagnostic(-n, at, units[k].name, units[k].start)
      }
      if (n > output.length) throw Error('Invalid edit result.')
      const data = output.slice(0, n)
      const details = Array.from({ length: 15 }, (_, slot) => agentInfo(slot))
      const [
        kind,
        total,
        shown,
        omitted,
        start,
        stop,
        witnessStart,
        witnessEnd,
        hops,
        body,
        testsBefore,
        added,
        ,
        changed,
        append,
      ] = details
      if (mode === 4) return JSON.parse(decoder.decode(data))
      if (mode === 3) {
        return {
          source: decoder.decode(data),
          changed: !!changed,
          testsBefore,
          added,
          extra: decoder.decode(data.subarray(append - primary)),
        }
      }
      let witness
      if (hops) {
        const label = decoder.decode(input.subarray(witnessStart, witnessEnd))
        try {
          witness = JSON.parse(label)
        } catch {
          witness = label.slice(1, -1)
        }
      }
      return {
        revision: receipt,
        kind: ['contract', 'compiled', 'tested'][kind],
        total,
        shown,
        omitted,
        line: start,
        endLine: stop,
        witness,
        hops,
        prompt: decoder.decode(data),
        module: decoder.decode(data.subarray(body)),
      }
    },
    compile(source, options = {}) {
      const bytes = emit(
        source,
        options.metadata || options.tests || options.debug || options.record ? 3 : 0,
        options,
      ).slice()
      if (!WebAssembly.validate(bytes)) throw new Error('Compiler produced invalid WebAssembly.')
      return { bytes, engine: 'veyrac' }
    },
    inspect(source, options = {}) {
      return JSON.parse(new TextDecoder().decode(emit(source, options.native ? 5 : 4, options)))
    },
    copyManifest: manifest,
    compileDetached(source, options = {}) {
      if (options.tests || options.debug || options.record || options.metadata)
        throw new TypeError('Use compile with embedded metadata for tests, traces and recording.')
      const bytes = emit(source, 7, options).slice()
      if (!WebAssembly.validate(bytes)) throw new Error('Compiler produced invalid WebAssembly.')
      return { bytes, engine: 'veyrac', manifest: manifest() }
    },
    emitLibrary(source, options = {}) {
      if (!headerOffset) throw new TypeError('This compiler cannot emit a native library.')
      const bytes = emit(source, 6, options)
      const cut = headerOffset()
      if (cut <= 0 || cut >= bytes.length) throw Error('Invalid header offset.')
      const decode = new TextDecoder()
      return {
        code: decode.decode(bytes.subarray(0, cut)),
        header: decode.decode(bytes.subarray(cut)),
      }
    },
    emitC(source, options = {}) {
      return new TextDecoder().decode(emit(source, options.module ? 2 : 1, options))
    },
  })
}
