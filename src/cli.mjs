#!/usr/bin/env node
import { readFileSync, writeFileSync, lstatSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { jsonNumber } from './binary.mjs'
import { parseArguments } from './arguments.mjs'

// Load only the host modules used by the selected Veyra command.
const help = async () => `Veyra ${(await import('./index.mjs')).version}

  veyra new <dir> [--template game]        Create a project ready for npm start
  veyra new --list                        List games, models, services and experiments
  veyra focus FILE FUNCTION --goal TEXT      Prepare one function with related declarations
  veyra patch FILE FUNCTION --base HASH --replacement FILE [--tests FILE] [-o NEW]
  veyra task FILE --goal "What to change"   Prepare a local coding request with examples
  veyra review ORIGINAL CANDIDATE           Run the old tests against the proposed code
      -o merged.vey     Save a verified copy with missing tests restored
      --repair          Check a fix when the original cannot compile
      --allow-changes   Report interface changes without rejecting them
      --with FILE       Share earlier source files in task or review (repeatable)
  veyra upgrade [--apply] [--migrate]      Preview or install a compatible Veyra package set
      --check FILE   Validate an entry   --to X.Y.Z   Choose a stable version
      --kit DIR      Local package kit   --offline    Only the npm cache
  veyra guide [topic]                     Read the language reference offline
  veyra test <file.vey> [--both] [--coverage]          Isolated tests, optionally repeat on optimized code
      --update      Preview snapshots. Add -o NEW.vey to save a checked copy\n      --no-shrink   Skip the search for a smaller failing input
  veyra view <file.vey> [entry] [args]    Plot declared views in a standalone HTML file
      -o file.html  Choose the report     --json       Print the data
      --points N    Total display limit (128 to 262144, default 65536)
      --against FILE  Compare charts with a previous view --json recording
      --threshold N   Highlight changes to the decision value >= N
  veyra trace <file.vey> [entry] [args]   Save an interactive, offline timeline
      -o file.html  Choose the report     --json       Print the recording
      --frames N    Limit snapshots       --line N     Sample visits to one line
      --test NAME   Replay a test         --focus ID   Include this state or buffer
      --trace-bytes N  Limit JSON size in bytes
  veyra debug <file.vey> [entry] [args]   Run with locations, values and a bounded trace
      --break LINE  Pause before a line    --step N    Replay up to statement N
      --trace N     Keep N recent events   --skip N    Ignore breakpoints for N events
  veyra fmt <file.vey> [--check|-o file] Print formatted code, check style or write a separate file\n  veyra check <file.vey>                  Parse, type check and validate
  veyra build <file.vey> -o out.wasm      Build a WebAssembly module
  veyra build <file.vey> --size -o a.wasm Favour smaller code (also -Os)
  veyra build <file.vey> --watch -o a.wasm Rebuild on save, keeping the last good output
  veyra build <file.vey> --native -o app  Build a standalone executable
  veyra build <file.vey> --lib -o app.a   Build a static library and C header
      --prefix NAME  Give this library its own C symbols and header guard
  veyra build <file.vey> --c -o app.c     Emit C11 source
      --show NAME  Print a big integer after run or a native executable build
  veyra inspect <file.vey|wasm>           Print layout and optimizations
  veyra run <file.vey|wasm> [entry] [arguments...]   Call an export (default main)
  veyra run lesson.vey main 8             Pass 8 to the function named main

  Use - as a source file to read UTF-8 from standard input.\n  --entry NAME  Native entry point        --with FILE  Add an earlier source file
  --threads N   Split native row kernels between 1 and 64 CPU threads
  --checked     Stop on integer overflow (default for run and test)
  --cpu native  Target this CPU for --native or --lib builds
  --scalar      Disable vectorization     --strip      Remove Wasm metadata
  --budget N    Meter calls and loops     --json       Machine-readable output
  --max-bytes N Limit declared storage (bytes, KiB or MiB)`
const args = process.argv.slice(2)
function take(key, hasValue = false) {
  const i = args.indexOf(key)
  if (i < 0) return null
  if (hasValue && !args[i + 1]) throw Error('Missing value for ' + key)
  const [flag, value] = args.splice(i, hasValue ? 2 : 1)
  return hasValue ? value : flag
}
const json = !!take('--json')
function print(value, text) {
  console.log(json ? JSON.stringify(value, jsonNumber) : text)
}
function commandError(message, hint, details) {
  return Object.assign(new Error(message), { hint, ...details })
}
function callEntry(vm, file, name, numbers, budget, binary) {
  const where = { file, entry: name }
  const functions = vm.manifest?.functions
  if (typeof vm.exports[name] !== 'function') {
    const names =
      functions?.map(f => f.name) ??
      Object.keys(vm.exports).filter(key => typeof vm.exports[key] === 'function')
    const argument = /^(true|false|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$/.test(name)
    const hint =
      argument && names.includes('main')
        ? 'Put the function name before the arguments. Try main ' + name + ' after the file name.'
        : names.length
          ? 'Available functions include ' + names.slice(0, 5).join(', ') + '.'
          : 'Declare a public entry in the source, for example pub fn main() -> int = 42.'
    throw commandError('No exported function named ' + name + '.', hint, where)
  }
  // Stripped modules lose parameter names, types and defaults. The Wasm
  // function still exposes its arity. Otherwise a missing number arrives at
  // the export as zero or NaN and a successful command prints a wrong answer.
  const arity = vm.exports[name].length
  if (binary && !functions && numbers.length !== arity) {
    const sample =
      arity > 0 && arity <= 6
        ? ' For example, put ' + name + ' 4' + ' 0'.repeat(arity - 1) + ' after the file name.'
        : ''
    throw commandError(
      'Expected ' +
        arity +
        ' argument' +
        (arity === 1 ? '' : 's') +
        ' for ' +
        name +
        ', received ' +
        numbers.length +
        '. This WebAssembly file has no Veyra parameter metadata.',
      (numbers.length > arity ? 'Remove the extra arguments.' : 'Pass every argument explicitly.') +
        sample +
        ' To retain defaults, use veyrac build with --metadata or veyra build without --strip.',
      { ...where, expectedArguments: arity, receivedArguments: numbers.length },
    )
  }
  try {
    return vm.call(name, ...parseArguments(vm.manifest, name, numbers))
  } catch (error) {
    if (vm.inspector) throw error
    if (error.code) {
      if (error.name === 'VeyraFault') {
        error.entry = name
        if (budget) error.remainingBudget = vm.exports.$fuel.value
        error.hint ??= 'Use veyra debug with the same source and arguments to inspect local values.'
      }
      throw error
    }
    if (error instanceof WebAssembly.RuntimeError) {
      // The final charged operation can itself fail a bounds check. Zero
      // remaining work alone cannot distinguish that from an exhausted budget.
      const remainingBudget = budget ? vm.exports.$fuel.value : undefined
      const message =
        error.message === 'unreachable'
          ? 'A run-time check stopped ' + name + '.'
          : name + ' stopped. ' + error.message
      const hint =
        (remainingBudget === 0 ? 'No work units remained when the call stopped. ' : '') +
        (binary
          ? 'Use veyra debug on the matching .vey source to locate the failure.'
          : 'Use veyra debug with the same file, function and arguments' +
            (budget ? ' and --budget ' + budget : '') +
            ' to locate the failure.')
      throw commandError(message, hint, { ...where, remainingBudget })
    }
    const fn = functions?.find(f => f.name === name)
    if (!fn) throw error
    const parameters = fn.params.map(
      p =>
        p.name + ': ' + p.type + (p.default === undefined ? '' : ' = ' + jsonNumber('', p.default)),
    )
    throw commandError(
      error.message,
      'Check the argument order for ' + name + '(' + parameters.join(', ') + ').',
      where,
    )
  }
}
function outputPath(path, inputs) {
  const dst = lstatSync(path, { throwIfNoEntry: false })
  if (dst && !dst.isFile()) throw Error('Output must be a regular file')
  for (const item of inputs) {
    if (item.name === '-') continue
    const src = statSync(item.name)
    if (resolve(item.name) === resolve(path) || (dst && src.ino === dst.ino && src.dev === dst.dev))
      throw Error('Output would replace an input')
  }
}
async function main() {
  if (!args.length || take('--help') || take('-h')) return console.log(await help())
  if (take('--version')) {
    const { version } = await import('./index.mjs')
    return print({ version }, version)
  }
  if (args[0] === 'focus' || args[0] === 'patch')
    return (await import('./agent-cli.mjs')).agentCli(process.argv.slice(2))
  if (args[0] === 'new') return (await import('./create.mjs')).create(args.slice(1), print)
  if (args[0] === 'upgrade') return (await import('./upgrade.mjs')).upgrade(args.slice(1), print)
  if (args[0] === 'guide') {
    const { guide } = await import('./guide.mjs')
    const topic = guide(args[1])
    return print(topic, topic.text)
  }
  if (args[0] === 'fmt') {
    const { format } = await import('./format.mjs')
    const check = !!take('--check'),
      out = take('-o', true)
    if (args.length !== 2 || (check && out) || args[1].startsWith('--'))
      throw Error('Use veyra fmt <file.vey|-> [--check|-o file]')
    const name = args[1],
      source = readFileSync(name === '-' ? 0 : name, 'utf8')
    const formatted = format(source, { file: name }),
      changed = formatted !== source
    if (check) {
      print(
        { ok: !changed, changed, file: name },
        name + (changed ? ' needs formatting' : ' matches the formatter'),
      )
      if (changed) process.exitCode = 1
    } else if (out) {
      outputPath(out, [{ name }])
      writeFileSync(out, formatted)
      print({ ok: true, changed, path: out }, out)
    } else if (json) print({ ok: true, changed, source: formatted })
    else process.stdout.write(formatted)
    return
  }
  const watch = !!take('--watch')
  const fast = !!take('--fast')
  const size = !!(take('--size') ?? take('-Os'))
  if ((fast || watch) && args[0] !== 'build') throw Error('Use --fast and --watch with build.')
  const simplify = !take('--no-shrink')
  if (!simplify && args[0] !== 'test') throw Error('Use --no-shrink with test.')
  const coverage = !!take('--coverage')
  const both = !!take('--both'),
    step = take('--step', true),
    line = take('--break', true),
    skip = take('--skip', true),
    trace = take('--trace', true)
  const scalar = take('--scalar'),
    strip = take('--strip'),
    out = take('-o', true),
    budget = take('--budget', true)
  const show = take('--show', true)
  const library = !!take('--lib'),
    emitC = !!take('--c'),
    entry = take('--entry', true),
    native = !!take('--native') || library || emitC
  const update = !!take('--update')
  if (update && (args[0] !== 'test' || both || coverage || strip))
    throw Error('Use --update with test, without --both, --strip or --coverage.')
  const checked = !!take('--checked')
  const cpu = take('--cpu', true)
  if (cpu !== null && (cpu !== 'native' || !native || emitC || args[0] !== 'build'))
    throw Error('Use --cpu native with build --native or --lib.')
  const threads = take('--threads', true)
  if (
    threads !== null &&
    (args[0] !== 'build' ||
      !native ||
      library ||
      !/^\d+$/.test(threads) ||
      +threads < 1 ||
      +threads > 64 ||
      (+threads > 1 && budget))
  )
    throw Error('Use --threads 1 to 64 for an unmetered native executable.')
  const prefix = take('--prefix', true)
  if (prefix !== null && (!library || args[0] !== 'build'))
    throw Error('Use --prefix NAME with build --lib.')
  const cap = take('--max-bytes', true)
  if (
    size &&
    !['build', 'check', 'inspect', 'run'].includes(args[0]) &&
    !(args[0] === 'test' && both)
  )
    throw Error('Use --size with build, check, inspect, run or test --both.')
  const limits = size ? { optimize: 'size' } : {}
  if (prefix !== null) limits.prefix = prefix
  if (cap !== null) {
    const value = /^(\d+)(KiB|MiB)?$/.exec(cap)
    if (!value) throw Error('Use an integer in bytes or a limit such as 512KiB or 16MiB.')
    limits.maxBytes = Number(value[1]) * ({ KiB: 1024, MiB: 1048576 }[value[2]] ?? 1)
  }
  const record = args[0] === 'trace'
  const viewing = args[0] === 'view'
  const points = viewing ? take('--points', true) : null
  const against = viewing ? take('--against', true) : null
  if (against === '-') throw Error('Use a saved .json file with --against.')
  const cut = viewing ? take('--threshold', true) : null
  const threshold = cut === null ? undefined : Number(cut)
  if (cut !== null && (!against || !cut.trim() || !Number.isFinite(threshold)))
    throw Error('Use a finite --threshold with --against.')
  const frames = record ? take('--frames', true) : null,
    testTitle = record ? take('--test', true) : null,
    lineOnly = record ? take('--line', true) : null,
    traceSize = record ? take('--trace-bytes', true) : null,
    focus = record ? take('--focus', true) : null
  const files = []
  while (args.includes('--with')) files.push(take('--with', true))
  if (args[0] === 'task' || args[0] === 'review') {
    const { task, review } = await import('./review.mjs')
    const ask = args[0] === 'task'
    const goal = ask ? take('--goal', true) : null
    const allowChanges = ask ? false : !!take('--allow-changes')
    const repair = ask ? false : !!take('--repair')
    if (
      args.length !== (ask ? 2 : 3) ||
      scalar ||
      (ask && out) ||
      step ||
      strip ||
      line ||
      skip ||
      trace ||
      both ||
      coverage ||
      record ||
      show ||
      library ||
      native ||
      entry
    )
      throw Error('Use task FILE [--goal TEXT] or review ORIGINAL CANDIDATE [--allow-changes].')
    const file = args[1],
      read = name => readFileSync(name === '-' ? 0 : name, 'utf8')
    if ([...files, ...args.slice(1)].filter(name => name === '-').length > 1)
      throw Error('Read standard input only once. Give the other source files a path.')
    const settings = {
      ...limits,
      budget: budget ? Number(budget) : undefined,
      dependencies: files.map(name => ({ name, source: read(name) })),
    }
    if (ask) {
      const packet = task(read(file), { ...settings, file, goal: goal ?? undefined })
      return print(packet, packet.prompt)
    }
    const candidate = read(args[2])
    if (out && (!out.endsWith('.vey') || lstatSync(out, { throwIfNoEntry: false })))
      throw Error('Choose an unused .vey file for the reviewed copy.')
    const result = review(read(file), candidate, {
      ...settings,
      originalFile: file,
      candidateFile: args[2],
      allowChanges,
      repair,
      keepTests: !!out,
    })
    if (out && result.ok) {
      writeFileSync(out, result.candidate ?? candidate, { flag: 'wx' })
      result.path = out
    }
    const issue = result.diagnostic ?? result.checks.find(c => !c.ok)?.diagnostic
    const replay = result.checks.find(c => c.replay)?.replay
    const lines = [
      result.ok
        ? result.repair
          ? 'Repair checks passed'
          : 'Review passed'
        : 'Review failed during ' + result.phase,
      result.repair?.note,
      result.tests?.missing.length && !out
        ? 'The proposal omits ' +
          result.tests.missing.length +
          ' original test(s). Use -o merged.vey to keep them.'
        : '',
      result.path
        ? 'Wrote ' + result.path + ' with ' + (result.tests?.restored ?? 0) + ' restored test(s).'
        : '',
      result.repair?.original.message,
      ...result.changes.map(c => c.kind + ' · ' + c.name + ' ' + c.reason),
      ...result.checks.map(c =>
        [
          c.group,
          ...(files.length && c.file ? [c.file] : []),
          c.ok ? 'passed' : 'FAILED',
          c.title,
        ].join(' · '),
      ),
      issue
        ? [issue.file, issue.line, issue.column].filter(Boolean).join(':') +
          '  ' +
          issue.code +
          '  ' +
          issue.message
        : '',
      result.storage
        ? 'Array data · ' +
          result.storage.original +
          ' B before, ' +
          result.storage.candidate +
          ' B after'
        : '',
      result.storage?.moved?.length
        ? 'Buffer offsets changed: ' +
          result.storage.moved
            .slice(0, 5)
            .map(m => m.name + ' (' + m.before + ' → ' + m.after + ')')
            .join(', ') +
          (result.storage.moved.length > 5
            ? ' and ' + (result.storage.moved.length - 5) + ' more'
            : '') +
          '. Read the new byte offsets before using raw memory.'
        : '',
      replay ? replay.summary + '\n' + replay.source : '',
      result.ok && !result.repair && !result.checks.length
        ? 'No tests found. Only compilation and public layout were checked.'
        : '',
    ].filter(Boolean)
    print(result, lines.join('\n'))
    if (!result.ok) process.exitCode = 1
    return
  }
  const [command, file, name = 'main', ...numbers] = args
  if (
    !file ||
    !['check', 'build', 'run', 'debug', 'inspect', 'test', 'trace', 'view'].includes(command)
  )
    throw Error(await help())
  if ((step || line || skip || trace) && command !== 'debug')
    throw Error('Use debug with tracing flags.')
  if (coverage && command !== 'test') throw Error('Use --coverage with test.')
  if (both && command !== 'test') throw Error('Use --both with test.')
  if (!['run', 'debug', 'trace', 'view'].includes(command) && args.length !== 2)
    throw Error('Unexpected argument ' + args[2])
  if (budget && !(Number.isInteger(+budget) && +budget >= 1 && +budget <= 2147483647))
    throw Error('Expected a positive signed 32-bit budget')
  const binary = file.endsWith('.wasm')
  if (binary && !['inspect', 'run'].includes(command)) throw Error('Expected a .vey file')
  if (binary && (checked || files.length || budget || scalar || strip || size || cap !== null))
    throw Error('These flags only apply to source files')
  if ((native || (out && !record && !viewing && !update) || entry) && command !== 'build')
    throw Error('Target flags require build')
  if (emitC && library) throw Error('Choose either --c or --lib')
  if (entry && (!native || library)) throw Error('--entry needs a native executable')
  if (strip && native) throw Error('--strip only applies to Wasm')
  if (checked || ['run', 'test', 'debug'].includes(command)) limits.checked = true
  if (cpu) limits.cpu = cpu
  if (viewing && strip) throw Error('Views need module metadata. Remove --strip.')
  if (points !== null && (!Number.isInteger(+points) || +points < 128 || +points > 262144))
    throw Error('Set --points between 128 and 262144.')
  if (show && command !== 'run' && !(command === 'build' && native && !library))
    throw Error('--show needs run or a native executable')
  let inputs = binary
    ? []
    : [...files, file].map(name => ({
        name,
        source: readFileSync(name === '-' ? 0 : name, 'utf8'),
      }))
  if (
    !binary &&
    command !== 'build' &&
    inputs.some(i => i.source.includes('from') && i.source.includes('import'))
  ) {
    const { localSources } = await import('./local-sources.mjs')
    inputs = localSources(inputs)
  }
  if (record) {
    if (testTitle && args.length !== 2)
      throw Error('Use either a test name or a function and its arguments.')
    if (strip || scalar) throw Error('Trace always records scalar code with source locations.')
    const { recordTrace, traceHTML } = await import('./trace.mjs')
    const report = recordTrace(inputs, {
      ...limits,
      entry: name,
      args: numbers,
      test: testTitle,
      budget: budget ? +budget : undefined,
      frames: frames ? +frames : undefined,
      line: lineOnly ? +lineOnly : undefined,
      traceBytes: traceSize ? +traceSize : undefined,
      focus,
    })
    const dest =
      out ?? (json ? null : (file === '-' ? 'main' : file.replace(/\.vey$/, '')) + '.trace.html')
    if (dest) {
      outputPath(dest, inputs)
      if (!dest.endsWith('.html'))
        throw Error('Use a .html output or --json to print the recording.')
      writeFileSync(dest, await traceHTML(report))
    }
    print(
      report,
      [
        dest,
        report.frames.length + ' snapshots from ' + report.events + ' events',
        report.ok
          ? 'Returned ' + (report.result ?? 'void')
          : report.fault.code + '  ' + report.fault.message,
      ].join(' · '),
    )
    if (!report.ok) process.exitCode = 1
    return
  }
  const suffix = emitC ? '.c' : library ? '.a' : native ? '' : '.wasm'
  const path = out || (file.endsWith('.vey') ? file.slice(0, -4) : file + '.out') + suffix
  if (command === 'build') {
    if (file === '-' && !out) throw Error('Use -o with standard input.')
    outputPath(path, inputs)
    if (library) outputPath(path.slice(0, -2) + '.h', inputs)
    if (suffix && !path.endsWith(suffix)) throw Error('Expected output suffix ' + suffix)
    {
      if (watch && inputs.some(d => d.name === '-'))
        throw Error('A watched build needs named source files.')
      if (watch && library)
        throw Error(
          'Use a single output file with --watch. Build the .a and header together without --watch.',
        )
      const { develop } = await import('./development.mjs')
      const linkNative = native ? (await import('./native-link.mjs')).linkNative : undefined
      return develop(
        inputs,
        path,
        {
          ...limits,
          watch,
          native,
          library,
          emitC,
          entry,
          show,
          budget: Number(budget || 0),
          threads: threads === null ? 1 : Number(threads),
          scalar: !!scalar,
          strip: !!strip,
        },
        { outputPath, print, json, linkNative },
      )
    }
  }
  const { compile, instantiate, readManifest, supportsSIMD, bigInteger } =
    await import('./index.mjs')
  if (update) {
    if (inputs.at(-1).name !== file)
      throw Error('The file under test must be the final source unit.')
    const options = { ...limits, tests: true, checked: true, fuel: Number(budget || 10000000) }
    const artifact = compile(inputs, { ...options, updateSnapshots: true })
    const sites = artifact.manifest.snapshots
    if (!sites || !artifact.manifest.tests.length) throw Error('No tests to update.')
    const values = new Map()
    const module = new WebAssembly.Module(artifact.bytes)
    for (const test of artifact.manifest.tests) {
      const vm = instantiate(module)
      vm.call(test.name)
      for (let i = 0; i < sites.length; ++i) {
        if (!vm.exports['$seen' + i].value) continue
        if (values.has(i)) throw Error('A snapshot ran more than once.')
        values.set(i, vm.exports['$expect' + i].value)
      }
    }
    if (values.size !== sites.length) throw Error('Each snapshot must run once.')
    const original = Buffer.from(inputs.at(-1).source)
    const changes = []
    const chunks = []
    let offset = 0,
      seen = 0,
      line = 1
    for (const [i, { start, end, ty, prior }] of sites.entries()) {
      const value = values.get(i)
      if (value === prior) continue
      if (start < offset || end < start || end > original.length)
        throw Error('Invalid snapshot span.')
      const text = (start === end ? ' == ' : '') + (ty === 'bool' ? String(!!value) : String(value))
      chunks.push(original.subarray(offset, start), Buffer.from(text))
      while (seen < start) {
        const c = original[seen++]
        if (c === 13 || (c === 10 && original[seen - 2] !== 13)) line++
      }
      const before = original.subarray(start, end).toString('utf8')
      changes.push({ line, start, end, before, text })
      offset = end
    }
    chunks.push(original.subarray(offset))
    const proposed = Buffer.concat(chunks)
    if (changes.length) {
      const files = [...inputs.slice(0, -1), { name: file, source: proposed.toString('utf8') }]
      const verified = compile(files, options)
      for (const test of verified.manifest.tests) instantiate(verified).call(test.name)
    }
    if (out) {
      outputPath(out, inputs)
      writeFileSync(out, proposed, { flag: 'wx' })
    }
    const lines = changes.map(
      ({ line, before, text }) =>
        file + ':' + line + '  ' + (before ? before + ' -> ' : '+') + text,
    )
    lines.push(
      out
        ? 'Checked copy written to ' + out
        : changes.length
          ? 'Preview only. Use --update -o NEW.vey to save a checked copy.'
          : 'Snapshots are current.',
    )
    return print({ ok: true, written: !!out, file, changes }, lines.join('\n'))
  }
  const artifact = binary
    ? readFileSync(file)
    : compile(inputs, {
        ...limits,
        simd: !scalar && (command === 'build' || supportsSIMD()),
        metadata: !strip,
        tests: ['test', 'check'].includes(command),
        debug: ['debug', 'test'].includes(command),
        fuel: budget
          ? Number(budget)
          : viewing
            ? 28000000
            : ['test', 'debug'].includes(command)
              ? 10000000
              : false,
      })
  if (command === 'test') {
    const { counterexample, explainFailure } = await import('./counterexample.mjs')
    const tests = artifact.manifest.tests
    if (!tests.length)
      throw commandError(
        'No tests found.',
        'Use veyra check to validate the file, or add a test such as test "sum" { assert 2 + 3 == 5 }.',
        { file },
      )
    const module = new WebAssembly.Module(artifact.bytes)
    const optimized = both
      ? new WebAssembly.Module(
          compile(inputs, {
            ...limits,
            checked: false,
            tests: true,
            simd: !scalar && supportsSIMD(),
          }).bytes,
        )
      : null
    const counters = new Map()
    const records = tests.map(t => {
      let mode = 'debug'
      try {
        const vm = instantiate(module)
        if (coverage) vm.inspector.watch({ coverage: true })
        try {
          vm.call(t.name)
        } finally {
          if (coverage)
            for (const item of vm.inspector.coverage()) {
              const prev = counters.get(item.id)
              if (prev) prev.hits += item.hits
              else counters.set(item.id, item)
            }
        }
        // The second pass is an explicit opt-in for trusted local programs.
        if (optimized) {
          mode = 'optimized'
          instantiate(optimized).call(t.name)
        }
        return { ...t, ok: true, mode: both ? 'both' : mode }
      } catch (e) {
        const replay =
          simplify && mode === 'debug'
            ? counterexample(inputs, t, e, { ...limits, budget: Number(budget) || undefined })
            : undefined
        return { ...t, ok: false, mode, ...e, reason: String(e), ...(replay ? { replay } : {}) }
      }
    })
    const ok = records.every(t => t.ok)
    const rows = records.map(
      t =>
        (t.ok ? 'ok   ' : 'FAIL ') +
        t.title +
        (t.samples ? ' (' + t.samples.count + ' samples, seed ' + t.samples.seed + ')' : '') +
        (t.ok
          ? ''
          : ' (' +
            t.file +
            ':' +
            t.line +
            ') ' +
            t.reason +
            (t.locals ? '\n  ' + JSON.stringify(t.locals) : '') +
            (t.replay ? '\n  ' + explainFailure(t.replay) + '\n\n' + t.replay.source : '')),
    )
    const report = { ok, records }
    if (coverage) {
      const sites = [...counters.values()],
        uncovered = sites.filter(v => !v.hits)
      const covered = sites.length - uncovered.length
      report.coverage = { covered, total: sites.length, sites }
      rows.push(covered + ' / ' + sites.length + ' statements reached')
      for (const s of uncovered)
        rows.push('  missed ' + s.fn + ' at ' + s.file + ':' + s.line + ':' + s.column)
    }
    print(report, rows.join('\n'))
    if (!ok) process.exitCode = 1
    return
  }
  if (command === 'check')
    return print(
      { ok: true, bytes: artifact.bytes.length, manifest: artifact.manifest },
      `Checked • ${artifact.bytes.length} bytes • ${artifact.manifest.functions.length} exports`,
    )
  if (command === 'inspect') {
    // Reading a module description needs neither a live instance nor imports.
    const module = binary ? new WebAssembly.Module(artifact) : null
    const description = module
      ? (readManifest(module) ?? WebAssembly.Module.exports(module))
      : artifact.manifest
    return console.log(JSON.stringify(description, jsonNumber, json ? 0 : 2))
  }
  if (viewing && !artifact.manifest.views?.length)
    throw commandError(
      'This program declares no views.',
      'Use view "Training error" = plot(loss) for a numeric buffer called loss.',
      { file },
    )
  const vm = instantiate(artifact)
  if (budget) vm.exports.$fuel.value = +budget
  if (vm.inspector)
    vm.inspector.watch({
      trace: Number(trace ?? 12),
      step: step ? +step : undefined,
      line: line ? +line : undefined,
      file,
      skip: Number(skip ?? 0),
    })
  let result, reason
  try {
    result = callEntry(vm, file, name, numbers, budget, binary)
  } catch (e) {
    if (!vm.inspector) throw e
    reason = e
  }
  if (vm.inspector) {
    const paused = reason?.code === 'V0000'
    const globals = Object.fromEntries(
      vm.manifest.globals.map(({ name }) => [name, vm.exports[name].value]),
    )
    const value = {
      ok: !reason || paused,
      paused,
      steps: vm.inspector.steps,
      history: vm.inspector.history(),
      globals,
      ...reason,
      ...(reason ? { message: reason.message } : { result: result ?? null }),
    }
    const history = value.history
      .map(r => r.step + '  ' + r.fn + '  ' + r.file + ':' + r.line + '  ' + r.excerpt.trim())
      .join('\n')
    print(
      value,
      [
        history,
        reason ? String(reason) : 'Returned ' + String(result),
        reason?.locals ? 'Locals ' + JSON.stringify(reason.locals) : '',
        Object.keys(globals).length ? 'State ' + JSON.stringify(globals) : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    if (!value.ok) process.exitCode = 1
    return
  }
  if (viewing) {
    const { captureViews, readViews, compareViews, viewsHTML } = await import('./views.mjs')
    let baseline
    if (against) {
      const fileInfo = statSync(against)
      if (!fileInfo.isFile() || fileInfo.size > 32 * 1024 * 1024)
        throw Error('Choose a view report up to 32 MiB.')
      let raw
      try {
        raw = JSON.parse(readFileSync(against, 'utf8'))
      } catch {
        throw Error('Cannot read this report. Use the JSON from veyra view --json.')
      }
      baseline = readViews(raw)
    }
    const report = captureViews(vm, points ? { maxPoints: +points } : undefined)
    const comparison = baseline && compareViews(baseline, report, { threshold })
    if (threshold !== undefined && !comparison.views.some(v => v.crossings))
      throw Error('A threshold needs matching plot, bars or heatmap charts.')
    const dest =
      out ?? (json ? null : (file === '-' ? 'main' : file.replace(/\.vey$/, '')) + '.views.html')
    if (dest) {
      outputPath(dest, against ? [...inputs, { name: against }] : inputs)
      if (!dest.endsWith('.html')) throw Error('Use an .html file for views, or --json for data.')
      writeFileSync(dest, await viewsHTML(report, { baseline, threshold }))
    }
    return print(
      { ...report, result: result ?? null, path: dest, comparison },
      [
        dest + ' · ' + report.views.length + ' views · returned ' + (result ?? 'void'),
        ...(comparison?.views.map(
          v =>
            v.title +
            ' · ' +
            (v.status === 'matched'
              ? v.changed +
                ' of ' +
                v.samples +
                ' samples changed' +
                (v.first === null ? '' : ' · first index ' + v.first) +
                (v.gaps ? ' · ' + v.gaps + ' with gaps' : '') +
                (v.crossings
                  ? ' · at ' +
                    threshold +
                    ' · ' +
                    v.crossings.up +
                    ' crossed up, ' +
                    v.crossings.down +
                    ' crossed down'
                  : '')
              : v.status === 'added'
                ? 'new chart'
                : v.reason),
        ) ?? []),
        ...(comparison?.removed.map(name => name + ' · removed') ?? []),
      ].join('\n'),
    )
  }
  if (show) result = bigInteger(vm, show).string()
  if (result !== undefined || json)
    print(
      { ok: true, result: result ?? null },
      Array.isArray(result) ? JSON.stringify(result, jsonNumber) : result,
    )
}
try {
  await main()
} catch (err) {
  if (json)
    console.error(
      JSON.stringify({
        ok: false,
        error: err.message,
        code: err.code ?? 'V0001',
        hint: err.hint,
        file: err.file,
        entry: err.entry,
        remainingBudget: err.remainingBudget,
        expectedArguments: err.expectedArguments,
        receivedArguments: err.receivedArguments,
        line: err.line,
        column: err.column,
        length: err.length,
        excerpt: err.excerpt,
        index: err.index,
        tag: err.tag,
        caseCount: err.caseCount,
        buffer: err.buffer,
        operation: err.operation,
        left: err.left,
        right: err.right,
        diagnostics:
          err.related &&
          [err, ...err.related].map(
            ({ code, message, file, line, column, offset, length, hint }) => ({
              code,
              message,
              file,
              line,
              column,
              byte: offset,
              length,
              hint,
            }),
          ),
      }),
    )
  else
    for (const issue of [err, ...(err.related ?? [])])
      console.error(
        issue.name === 'Error' && issue.hint ? issue.message + '\n' + issue.hint : String(issue),
      )
  process.exitCode = 1
}
