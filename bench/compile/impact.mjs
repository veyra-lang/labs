// Read-only preflight for the two build-time reports. Compare the same
// fingerprints as the real verifiers. No output paths or replacement
// hashes are accepted, and no benchmark processes are started.
import { readFileSync as read, existsSync } from 'node:fs'
import { resolve, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as same } from 'node:util'
import { buildCompilerWasm } from '../../compiler/build.mjs'
import {
  sha,
  compatibilityIdentity,
  measuredPackage,
  evidenceIdentity,
  timingDigest,
  verifyCompilation,
} from './verify.mjs'
import { compilerSources, description, digest } from '../builder/cases.mjs'
import { implementationFiles, implementationHash, verifyBuilder } from '../builder/verify.mjs'
import { pinned } from '../builder/versions.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const json = path => JSON.parse(read(resolve(root, path), 'utf8'))
const projectPath = path => posix.normalize('bench/compile/' + path)
const languagePath = path => path.replace(/^language\//, 'src/')
const hostPath = path => (/^(?:src\/|compiler\/|package\.json$)/.test(path) ? path : 'src/' + path)

function changes(before, after, label = x => x) {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...paths].sort().flatMap(path => {
    if (same(before[path], after[path])) return []
    const kind = !Object.hasOwn(before, path)
      ? 'added'
      : !Object.hasOwn(after, path)
        ? 'removed'
        : 'changed'
    return [{ path: label(path), kind }]
  })
}
const grouped = rows =>
  Object.fromEntries(rows.map(({ path, group, source, tape }) => [path, { group, source, tape }]))
const byProject = projects => Object.fromEntries(projects.map(p => [p.id, p]))
const reason = error =>
  String(error.message ?? error)
    .split('\n')[0]
    .replaceAll(root, '')
    .slice(0, 320)
function check(fn) {
  try {
    fn()
    return null
  } catch (error) {
    return reason(error)
  }
}

export async function currentInputs() {
  const files = await compilerSources()
  const packaged = resolve(root, 'compiler/veyrac.wasm')
  const implementation = implementationFiles()
  return {
    compiler: {
      measured: evidenceIdentity(),
      corpus: compatibilityIdentity(),
      wasm: sha(buildCompilerWasm()),
      packaged: existsSync(packaged) ? sha(read(packaged)) : null,
    },
    builder: {
      implementation: implementationHash(implementation),
      implementationFiles: implementation,
      projects: description(files),
      inputs: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, digest(v)])),
      tools: { veyra: json('package.json').version, ...pinned },
    },
  }
}

export function compileImpact(report, current) {
  const { measured, corpus, wasm, packaged } = current
  const drivers = changes(report.inputs.files, measured.files, projectPath)
  const projects = changes(report.inputs.sources, measured.sources)
  const sourceChanged = report.inputs.source !== measured.source
  const moduleChanged = report.compiler.files['veyrac.wasm'] !== wasm
  const bootstrap = changes(measuredPackage(report).files, corpus.reference.files, hostPath)
  const reference = report.corpus.reference ?? measuredPackage(report)
  const dependencies = changes(report.corpus.inputs, corpus.inputs)
  const programs = changes(grouped(report.corpus.rows), grouped(corpus.rows))
  const checks = changes(reference.files, corpus.reference.files, hostPath)
  const invalid = check(() => verifyCompilation(report, { fresh: false }))
  const stale = !same(report.inputs, measured) || moduleChanged
  const update =
    dependencies.length || programs.length || checks.length || reference.id !== corpus.reference.id
  return {
    timing: invalid ? 'invalid' : stale ? 'rerun' : bootstrap.length ? 'historical' : 'current',
    compatibility: invalid ? 'invalid' : update ? 'refresh' : 'current',
    package: packaged === wasm ? 'current' : 'rebuild',
    drivers,
    projects,
    sourceChanged,
    moduleChanged,
    bootstrap,
    dependencies,
    programs,
    checks,
    samples: timingDigest(report),
    invalid,
  }
}
export function builderImpact(report, current) {
  const invalid = check(() => verifyBuilder(report, { fresh: false }))
  const implementation = report.implementation !== current.implementation
  const drivers = report.implementationFiles
    ? changes(report.implementationFiles, current.implementationFiles)
    : null
  const projects = changes(byProject(report.projects), byProject(current.projects))
  const sources = changes(report.inputs, current.inputs, languagePath)
  const tools = changes(report.tools, current.tools)
  const stale =
    implementation ||
    tools.length ||
    drivers?.length ||
    (!report.implementationFiles && current.implementationFiles)
  return {
    timing: invalid
      ? 'invalid'
      : stale
        ? 'rerun'
        : sources.length || projects.length
          ? 'historical'
          : 'current',
    implementation,
    drivers,
    projects,
    sources,
    tools,
    invalid,
  }
}

// A prospective path is a label, never a file to open. Only actual
// digests are authoritative. A named input may produce unchanged bytes.
export function pathImpact(path, { compiler, builder }) {
  const value = path.replaceAll('\\', '/')
  const local = posix.normalize(value)
  if (
    posix.isAbsolute(local) ||
    /^[A-Za-z]:/.test(local) ||
    local === '..' ||
    local.startsWith('../')
  )
    throw RangeError('Use paths relative to the project root.')
  const effects = []
  if (local === 'compiler/veyrac.wasm') effects.push('packaged compiler')
  if (Object.keys(compiler.measured.files).some(p => projectPath(p) === local))
    effects.push('compiler timings')
  if (
    /^src\/.*\.mjs$/.test(local) ||
    ['compiler/browser.mjs', 'compiler/veyrac.wasm', 'package.json'].includes(local)
  )
    effects.push('package snapshot')
  if (Object.hasOwn(compiler.corpus.inputs, local)) effects.push('compatibility checks')
  if (
    /^(?:examples|packages|web|gallery|bench|game)\/.*\.vey$/.test(local) &&
    !/(?:^|\/)(?:node_modules|dist|gen)\//.test(local)
  )
    effects.push('program inventory')
  if (
    Object.hasOwn(builder.implementationFiles, local) ||
    /^packages\/build\/.*\.(?:mjs|vey|wasm)$/.test(local)
  )
    effects.push('builder timings')
  if (Object.keys(builder.inputs).some(path => languagePath(path) === local))
    effects.push('builder compiler example')
  if (local === 'package.json') effects.push('builder version')
  return { path: local, effects }
}

export function plan(compiler, builder) {
  const actions = []
  if (compiler.package === 'rebuild') actions.push('node compiler/build.mjs --write-wasm')
  if (builder.timing !== 'current') actions.push('node bench/builder/run.mjs')
  if (compiler.timing !== 'current') actions.push('node bench/compile/run.mjs')
  else if (compiler.compatibility !== 'current') actions.push('node bench/compile/refresh.mjs')
  return actions
}

export async function impact(paths = []) {
  const current = await currentInputs()
  const compiler = compileImpact(json('results/compilation.json'), current.compiler)
  const builder = builderImpact(json('results/builder.json'), current.builder)
  const actions = plan(compiler, builder)
  return {
    schema: 'veyra-impact/1',
    current: actions.length === 0,
    compiler,
    builder,
    actions,
    paths: paths.map(p => pathImpact(p, current)),
  }
}
function format(report) {
  const { compiler: c, builder: b } = report
  const lines = [
    'Compiler timing · ' + c.timing,
    'Compiler programs · ' + c.compatibility,
    'Packaged compiler · ' + c.package,
    'Web builder timing · ' + b.timing,
  ]
  function list(key, items) {
    if (items?.length) lines.push(key, ...items.map(r => '  ' + r.kind + '  ' + r.path))
  }
  if (c.invalid) lines.push('Invalid compiler report · ' + c.invalid)
  if (b.invalid) lines.push('Invalid builder report · ' + b.invalid)
  if (c.sourceChanged) lines.push('The combined compiler source differs.')
  if (c.moduleChanged) lines.push('The rebuilt compiler module differs from the measured module.')
  if (c.drivers.some(change => change.kind === 'added'))
    lines.push('Added inputs include files now tracked individually for the first time.')
  list('Compiler timing inputs', c.drivers)
  list('Compiler timing projects', c.projects)
  list('Package snapshot used for timings', c.bootstrap)
  list('Program check drivers', c.dependencies)
  list('Program sources or command tapes', c.programs)
  if (!same(c.bootstrap, c.checks)) list('Package snapshot used for program checks', c.checks)
  if (b.implementation && !b.drivers)
    lines.push(
      'Builder implementation changed. The previous report stores only its combined fingerprint.',
    )
  list('Builder implementation', b.drivers)
  list('Builder versions', b.tools)
  list('Builder projects', b.projects)
  list('Builder compiler example inputs', b.sources)
  if (report.paths.length)
    lines.push(
      'Possible effects of the supplied paths',
      ...report.paths.map(
        ({ path, effects }) =>
          '  ' + path + ' · ' + (effects.join(', ') || 'outside these two reports'),
      ),
    )
  if (report.current) lines.push('Both reports match the tracked inputs.')
  else
    lines.push(
      'For measurements of the current sources, run',
      ...report.actions.map(cmd => '  ' + cmd),
    )
  if (c.timing === 'historical' && c.compatibility === 'refresh')
    lines.push(
      'To keep the earlier labelled timings, use node bench/compile/refresh.mjs instead of the compiler timing run.',
    )
  lines.push('No reports were written.')
  return lines.join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const machine = args.includes('--json')
  try {
    if (args.includes('--help'))
      console.log('node bench/compile/impact.mjs [--json] [--check] [project-relative paths...]')
    else {
      const input = args.filter(x => x !== '--json' && x !== '--check')
      if (input.some(s => s.startsWith('-')))
        throw Error('Use --json, --check or project-relative paths.')
      const report = await impact(input)
      console.log(machine ? JSON.stringify(report, null, 2) : format(report))
      if (args.includes('--check') && !report.current) process.exitCode = 1
    }
  } catch (error) {
    if (machine)
      console.log(
        JSON.stringify({ schema: 'veyra-impact/1', current: false, error: reason(error) }),
      )
    else console.error('Cannot determine build impact · ' + reason(error))
    process.exitCode = 2
  }
}
