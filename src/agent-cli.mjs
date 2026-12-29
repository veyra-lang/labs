// Called from the main CLI only for focus / patch. The output path uses
// exclusive creation, including for successful edits to existing projects.
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
  lstatSync,
  writeFileSync,
} from 'node:fs'
import { basename } from 'node:path'
import { Worker } from 'node:worker_threads'

const optionsWithValues = new Set([
  '--with',
  '--budget',
  '--max-bytes',
  '--goal',
  '--max-chars',
  '--base',
  '--replacement',
  '--find',
  '--tests',
  '-o',
])
function parse(args) {
  const values = {},
    positional = [],
    shared = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('-')) {
      positional.push(arg)
      continue
    }
    if (arg === '--json' || arg === '--module') {
      if (values[arg]) throw Error('Use ' + arg + ' once.')
      values[arg] = true
      continue
    }
    if (!optionsWithValues.has(arg)) throw Error('Unexpected option ' + arg + '.')
    const value = args[++i]
    if (!value || value.startsWith('--')) throw Error('Missing value for ' + arg + '.')
    if (arg === '--with') {
      if (shared.length >= 63) throw Error('Use up to 63 earlier files.')
      shared.push(value)
    } else {
      if (Object.hasOwn(values, arg)) throw Error('Use ' + arg + ' once.')
      values[arg] = value
    }
  }
  const [command, path, target] = positional
  if (command === 'focus') {
    if (!path || positional.length > 3 || (!target && values['--module']))
      throw Error('Use veyra focus FILE [FUNCTION] [--goal TEXT] [--max-chars N] [--module].')
    for (const key of ['--base', '--replacement', '--find', '--tests', '-o'])
      if (values[key]) throw Error('Use ' + key + ' with patch.')
    if (values['--max-chars'] && !/^\d{1,5}$/.test(values['--max-chars']))
      throw Error('Use --max-chars 256 through 65536.')
  } else if (command === 'patch') {
    if (!target || positional.length !== 3 || !values['--base'] || !values['--replacement'])
      throw Error(
        'Use veyra patch FILE FUNCTION --base HASH --replacement FILE [--find TEXT] [--tests FILE] [-o NEW].',
      )
    for (const key of ['--goal', '--max-chars', '--module'])
      if (values[key]) throw Error('Use ' + key + ' with focus.')
  } else throw Error('Use veyra focus or veyra patch.')
  for (const key of ['--budget', '--max-bytes']) {
    if (values[key] && !/^\d{1,8}$/.test(values[key]))
      throw Error('Use an integer for ' + key + '.')
  }
  return { command, path, target, shared, values }
}
function read(path, maximum) {
  // Check byte limits before allocating a buffer. Never wait on a pipe.
  const info = lstatSync(path)
  if (!info.isFile() || info.size > maximum)
    throw Error('Choose a smaller, regular file for ' + basename(path) + '.')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  try {
    const before = fstatSync(fd)
    if (!before.isFile() || before.size !== info.size)
      throw Error('The input changed while opening it.')
    const bytes = Buffer.alloc(before.size + 1)
    let size = 0
    while (size < bytes.length) {
      const n = readSync(fd, bytes, size, bytes.length - size)
      if (!n) break
      size += n
    }
    if (size !== before.size || fstatSync(fd).mtimeMs !== before.mtimeMs)
      throw Error('The input changed while reading it.')
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(0, size),
    )
    if (source.length > maximum) throw Error('The selected files exceed the source limit.')
    return source
  } finally {
    closeSync(fd)
  }
}

async function checked(command, source, options) {
  const task = new Worker(new URL('./agent-worker.mjs', import.meta.url), {
    workerData: { command, source, options },
    env: {},
    execArgv: [],
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
  })
  let timer
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(Error('The edit exceeded ten seconds. Try fewer tests.')),
        10000,
      )
      task.once('error', reject)
      task.once('exit', () =>
        reject(Error('The local check stopped. Review the source size and memory limits.')),
      )
      task.once('message', resolve)
    })
  } finally {
    clearTimeout(timer)
    await task.terminate()
  }
}

export async function agentCli(args) {
  const { command, path, target, shared, values } = parse(args)
  const json = !!values['--json']
  const file = basename(path)
  const source = read(path, 2097152)
  let room = 2097152 - Buffer.byteLength(source) - 3 * shared.length
  const dependencies = shared.map(path => {
    const unit = read(path, room)
    room -= Buffer.byteLength(unit)
    return { name: basename(path), source: unit }
  })
  const common = {
    file,
    target,
    dependencies,
    budget: values['--budget'] ? Number(values['--budget']) : undefined,
    maxBytes: values['--max-bytes'] ? Number(values['--max-bytes']) : undefined,
  }
  const result =
    command === 'focus'
      ? await checked(command, source, {
          ...common,
          goal: values['--goal'],
          module: values['--module'],
          maxChars: values['--max-chars'] ? Number(values['--max-chars']) : undefined,
        })
      : await checked(command, source, {
          ...common,
          revision: values['--base'],
          find: values['--find'],
          replacement: values['--find']
            ? read(values['--replacement'], 196608).replace(/\r?\n$/, '')
            : read(values['--replacement'], 196608),
          tests: values['--tests'] ? read(values['--tests'], 196608) : undefined,
        })
  if (!result.ok) {
    process.exitCode = 1
    if (json) console.error(JSON.stringify(result))
    else {
      const trouble = result.diagnostic
      const origin = trouble.file
        ? [trouble.file, trouble.line, trouble.column].filter(Boolean).join(':') + ' '
        : ''
      console.error(origin + trouble.code + '  ' + trouble.message)
      if (result.test) console.error('Failed test · ' + result.test)
      if (trouble.hint) console.error(trouble.hint)
      if (result.functions?.length)
        console.error('Try ' + result.functions.map(f => f.target).join(', ') + '.')
    }
    return
  }
  if (command === 'focus') {
    if (json) console.log(JSON.stringify(result))
    else if (result.kind === 'search') {
      if (!result.functions.length) console.log('No functions in ' + file + '.')
      for (const row of result.functions) console.log(row.line + '  ' + row.signature)
    } else if (values['--module']) console.log(result.module)
    else console.log('Base ' + result.revision + '\n' + result.prompt)
    return
  }
  const { source: replacement, ...answer } = result
  const destination = values['-o']
  if (
    read(path, 2097152) !== source ||
    shared.some((p, i) => read(p, 2097152) !== dependencies[i].source)
  )
    throw Error('The project changed during verification. Request fresh context.')
  if (destination) {
    try {
      writeFileSync(destination, replacement, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code === 'EEXIST')
        throw Error('Choose a new output file. Existing files are never replaced.')
      throw error
    }
    answer.output = destination
  }
  if (json) console.log(JSON.stringify(answer))
  else {
    const c = answer.checks
    console.log(
      'Checked ' +
        target +
        ' · original tests ' +
        c.original +
        ' · added ' +
        c.added +
        ' · failed on the old body ' +
        c.distinguished,
    )
    if (c.unresolved)
      console.log('Could not classify ' + c.unresolved + ' test(s) on the old body.')
    if (answer.notice) console.log(answer.notice)
    console.log(
      destination
        ? 'Wrote ' + destination
        : 'No files changed. Use -o NEW.vey to save a checked copy.',
    )
  }
}
