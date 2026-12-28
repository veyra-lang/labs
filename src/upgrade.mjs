// Public npm metadata or a local, pinned release kit. A preview never writes
// files. Only the Veyra dependencies in this manifest participate in a plan.
import {
  readFileSync as read,
  writeFileSync as write,
  lstatSync,
  realpathSync,
  renameSync,
  unlinkSync,
  existsSync,
} from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lex } from './parser.mjs'

const scope = '@veyra-lang/'
const versions = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
const prior = /^(?:0\.1\.\d+)$/
const groups = ['dependencies', 'devDependencies', 'optionalDependencies']
const registry = 'https://registry.npmjs.org/'
const packageKey = /^@veyra-lang\/[a-z][a-z0-9-]{0,62}$/
const hash = file => 'sha512-' + createHash('sha512').update(read(file)).digest('base64')
const ordinary = (path, optional = false) => {
  const item = lstatSync(path, { throwIfNoEntry: false })
  if (!item && optional) return null
  if (!item?.isFile() || item.nlink !== 1 || item.size > 32 * 1024 * 1024)
    throw Error('Expected a regular project file under 32 MiB at ' + basename(path))
  return read(path, 'utf8')
}
function compare(a, b) {
  const aa = a.split('.').map(Number),
    bb = b.split('.').map(Number)
  return aa[0] - bb[0] || aa[1] - bb[1] || aa[2] - bb[2]
}
function object(text, filename) {
  const value = JSON.parse(text)
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error(filename + ' must contain a JSON object.')
  return value
}
function direct(pkg) {
  const jobs = []
  for (const section of groups) {
    if (pkg[section] == null) continue
    for (const [name, source] of Object.entries(pkg[section])) {
      if (!name.startsWith(scope)) continue
      if (!packageKey.test(name) || typeof source !== 'string')
        throw Error('Invalid Veyra dependency.')
      // Local workspace links and explicit forks must not be sent to a registry.
      if (
        !/^(?:latest|[*]|[~^]?\d+\.\d+\.\d+|https:\/\/veyra-lang\.github\.io\/veyra\/downloads\/veyra-lang-[a-z0-9-]+-\d+\.\d+\.\d+\.tgz|file:.*[/\\]?veyra-lang-[a-z0-9-]+-\d+\.\d+\.\d+\.tgz)$/.test(
          source,
        )
      )
        throw Error(
          name +
            ' has a custom dependency source. Keep that pin or replace it explicitly before upgrading.',
        )
      jobs.push({ section, name, source })
    }
  }
  if (!jobs.length) throw Error('No direct @veyra-lang packages found in package.json.')
  return jobs
}
async function inspectRegistry(name) {
  const response = await fetch(registry + name.replace('/', '%2F'), {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(17500),
    redirect: 'error',
  })
  if (!response.ok) throw Error('Cannot read ' + name + ' from npm (HTTP ' + response.status + ').')
  const pack = await response.json()
  const latest = pack['dist-tags']?.latest
  const out = new Map()
  for (const [tag, data] of Object.entries(pack.versions ?? {})) {
    if (
      !versions.test(tag) ||
      !versions.test(latest) ||
      compare(tag, latest) > 0 ||
      data.deprecated
    )
      continue
    if (
      data.name !== name ||
      data.version !== tag ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(data.dist?.integrity ?? '')
    )
      continue
    out.set(tag, { integrity: data.dist.integrity })
  }
  return out
}
function fromKit(dir, names) {
  const manifest = JSON.parse(ordinary(join(dir, 'manifest.json')))
  if (!Array.isArray(manifest)) throw Error('Expected an extracted Veyra kit.')
  return new Map(
    names.map(name => {
      const items = manifest.filter(x => x.name === name)
      if (items.length !== 1) throw Error('Expected one kit entry for ' + name)
      const { archive, version, integrity } = items[0]
      const expected = 'veyra-lang-' + name.slice(scope.length) + '-' + version + '.tgz'
      if (!versions.test(version) || archive !== expected)
        throw Error('Invalid archive name for ' + name)
      const path = join(dir, expected)
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.size > 32 * 1024 * 1024 || hash(path) !== integrity)
        throw Error('Kit integrity mismatch for ' + name)
      return [name, new Map([[version, { integrity, path }]])]
    }),
  )
}
function relativeArchive(root, file) {
  const path = relative(root, file).split(sep).join('/')
  if (!path || path.startsWith('/') || /[:?#\x00-\x1f]/.test(path))
    throw Error('Keep the kit on the project drive in a directory with a plain path.')
  return 'file:' + path
}
function installed(root, name, source) {
  const locked = ordinary(join(root, 'node_modules', name, 'package.json'), true)
  if (locked) {
    const info = object(locked, 'installed package.json')
    if (info.name === name && versions.test(info.version)) return info.version
  }
  return source.match(/(\d+\.\d+\.\d+)(?:\.tgz)?$/)?.[1] ?? null
}
function readChecks(root, config, entries) {
  const all = entries.length
    ? entries
    : (config?.check ??
      (existsSync(join(root, 'main.vey'))
        ? ['main.vey']
        : existsSync(join(root, 'src', 'main.vey'))
          ? ['src/main.vey']
          : []))
  if (!Array.isArray(all) || all.length > 128)
    throw Error('Use an array of at most 128 Veyra entry files in veyra.check.')
  const files = new Map()
  const add = file => {
    if (typeof file !== 'string' || !file.endsWith('.vey'))
      throw Error('Expected a .vey entry file.')
    const target = resolve(root, file)
    const path = relative(root, target)
    if (
      !target.startsWith(root + sep) ||
      realpathSync(target) !== target ||
      path.split(sep).some(x => x.startsWith('.') || x === 'node_modules')
    )
      throw Error('Use a regular .vey file inside the project.')
    if (!files.has(path)) files.set(path, ordinary(target))
    return path
  }
  const checks = all.map(item => {
    if (typeof item === 'string') return { entry: add(item), with: [] }
    if (!Array.isArray(item?.with ?? [])) throw Error('Expected a list in entry.with.')
    return { entry: add(item.entry), with: (item.with ?? []).map(add) }
  })
  if (files.size > 512) throw Error('Too many linked Veyra files.')
  return { files, checks }
}
// Only cosmetic collisions introduced by the 0.2 grammar can be renamed
// automatically. Comments, quoted strings, and all other bytes survive.
export function reservedEdits(files) {
  const renamed = new Map(),
    used = new Set(),
    parsed = new Map()
  const palettes = new Map(),
    fields = new Set(),
    generated = new Set()
  const materials = ['shift', 'colors']
  for (const [name, source] of files) {
    if (/\r(?!\n)/.test(source)) throw Error('Use LF or CRLF before automatic migration.')
    const sourceTokens = lex(source, name)
    // Older releases allowed these two material names. Only rename their
    // declarations and matching World.material reads, never a local variable.
    for (let i = 0; i < sourceTokens.length; i++) {
      if (
        sourceTokens[i].text !== 'world' ||
        sourceTokens[i + 1]?.kind !== 'id' ||
        sourceTokens[i + 2]?.text !== '['
      )
        continue
      const owner = sourceTokens[i + 1].text
      const labels = palettes.get(owner) ?? new Set()
      palettes.set(owner, labels)
      for (const word of materials) generated.add(owner + '_' + word)
      let j = i + 3
      while (j < sourceTokens.length && sourceTokens[j].text !== '{') j++
      for (j++; j < sourceTokens.length && sourceTokens[j].text !== '}'; j++) {
        const token = sourceTokens[j]
        if (token.kind === 'id' && materials.includes(token.text)) {
          labels.add(token.text)
          fields.add(token)
        }
      }
    }
    for (const [i, t] of sourceTokens.entries())
      if (t.kind === 'id' && materials.includes(t.text) && sourceTokens[i - 1]?.text === '.') {
        t.materialOf = sourceTokens[i - 2]?.text
      }
    const tokens = sourceTokens.filter(t => t.kind === 'id')
    for (const t of tokens) used.add(t.text)
    parsed.set(name, tokens)
  }
  for (const word of used) {
    if (
      !materials.includes(word) &&
      !generated.has(word) &&
      !['rng', 'volume', 'big'].includes(word) &&
      !word.startsWith('_rnd_') &&
      !word.startsWith('_wide_')
    )
      continue
    let replacement = 'legacy' + word[0].toUpperCase() + word.slice(1)
    while (used.has(replacement)) replacement += '_'
    renamed.set(word, replacement)
    used.add(replacement)
  }
  const edits = new Map()
  for (const [name, tokens] of parsed) {
    const source = files.get(name)
    let after = source
    const lines = source.split('\n'),
      starts = [0]
    for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1)
    const replacements = []
    for (const t of tokens.slice().reverse()) {
      if (materials.includes(t.text) && !fields.has(t) && !palettes.get(t.materialOf)?.has(t.text))
        continue
      const n = renamed.get(t.text)
      if (!n) continue
      const pos = starts[t.line - 1] + t.col - 1
      if (source.slice(pos, pos + t.text.length) !== t.text)
        throw Error('Source location changed in ' + name)
      after = after.slice(0, pos) + n + after.slice(pos + t.text.length)
      replacements.push({ line: t.line, column: t.col, from: t.text, to: n })
    }
    if (after !== source) edits.set(name, { after, replacements: replacements.reverse() })
  }
  return edits
}
export async function planUpgrade(options = {}, lookup = inspectRegistry) {
  const root = realpathSync(resolve(options.dir ?? '.'))
  const original = ordinary(join(root, 'package.json'))
  const pkg = object(original, 'package.json'),
    changes = direct(pkg)
  if (options.offline && !options.kit)
    throw Error('--offline needs --kit and a local release directory.')
  if (options.to && !versions.test(options.to))
    throw Error('Use an exact stable release, such as 0.2.0.')
  const names = [...new Set(changes.map(item => item.name))]
  const table = options.kit
    ? fromKit(resolve(options.kit), names)
    : new Map(await Promise.all(names.map(async name => [name, await lookup(name)])))
  const common = [...table.get(names[0]).keys()]
    .filter(v => versions.test(v) && names.every(name => table.get(name).has(v)))
    .sort(compare)
  const target = options.to ?? common.at(-1)
  if (!target || !common.includes(target))
    throw Error(
      'No matching stable release is available for every installed Veyra package. The project is unchanged.',
    )
  for (const item of changes) {
    const info = table.get(item.name).get(target)
    item.current = installed(root, item.name, item.source)
    if (item.current && compare(target, item.current) < 0)
      throw Error(
        'Refusing to downgrade ' + item.name + ' from ' + item.current + ' to ' + target + '.',
      )
    item.next = info.path ? relativeArchive(root, info.path) : target
    item.integrity = info.integrity
    pkg[item.section][item.name] = item.next
  }
  const { files, checks } = readChecks(root, pkg.veyra, options.check ?? [])
  const old = changes.find(x => x.name === scope + 'veyra')?.current
  const edits =
    old && prior.test(old) && compare(target, '0.2.0') >= 0 ? reservedEdits(files) : new Map()
  const indent = /^[ \t]+(?=")/m.exec(original)?.[0] ?? '  '
  const newline = original.includes('\r\n') ? '\r\n' : '\n'
  const changed = changes.some(i => i.source !== i.next || i.current !== target)
  const proposed = changed
    ? JSON.stringify(pkg, null, indent).replaceAll('\n', newline) +
      (original.endsWith('\n') ? newline : '')
    : original
  return {
    root,
    original,
    proposed,
    target,
    changes,
    checks,
    files,
    edits,
    changed,
    manager: pkg.packageManager?.split('@')[0] ?? 'npm',
  }
}
const defaults = [
  '--ignore-scripts',
  '--no-fund',
  '--no-audit',
  '--loglevel=error',
  '--color=false',
]
function npm(root, offline) {
  let cmd = 'npm',
    args = []
  if (process.platform === 'win32') {
    cmd = process.execPath
    args = [join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')]
  }
  const result = spawnSync(
    cmd,
    [...args, 'install', ...defaults, ...(offline ? ['--offline'] : [])],
    { cwd: root, timeout: 180000, encoding: 'utf8', maxBuffer: 2 ** 21 },
  )
  if (result.status !== 0) {
    // npm may include project paths and registry URLs in its diagnostic.
    // Recognise the error code without forwarding the surrounding output.
    if (/^npm (?:error|ERR!) code ENOTCACHED[ \t]*\r?$/m.test(result.stderr ?? ''))
      throw Error(
        'ENOTCACHED. The local npm cache is missing a required dependency. Keep the Veyra kit and cache the remaining dependencies for this platform before trying again.',
      )
    throw Error(
      'npm could not install this package set. Inspect the dependency constraints and package manager configuration.',
    )
  }
}
function checkInstall(root, plan, checks) {
  const lock = object(ordinary(join(root, 'package-lock.json')), 'package-lock.json')
  for (const entry of plan.changes) {
    const key = 'node_modules/' + entry.name
    const info = lock.packages?.[key]
    if (
      info?.version !== plan.target ||
      info.integrity !== entry.integrity ||
      installed(root, entry.name, '') !== plan.target
    )
      throw Error('Installed bytes or version did not match ' + entry.name + '.')
  }
  if (!checks.length) return
  const cli = join(root, 'node_modules', '@veyra-lang', 'veyra', 'src', 'cli.mjs')
  if (!existsSync(cli))
    throw Error('Add the compiler as a direct dependency to check Veyra sources.')
  for (const task of checks) {
    const args = [
      cli,
      'check',
      resolve(root, task.entry),
      ...task.with.flatMap(f => ['--with', resolve(root, f)]),
      '--json',
    ]
    const run = spawnSync(process.execPath, args, {
      cwd: root,
      timeout: 25000,
      encoding: 'utf8',
      maxBuffer: 4 << 20,
    })
    if (run.status !== 0) {
      let message = 'Source check failed'
      try {
        const json = JSON.parse(run.stderr)
        message = json.error ?? message
      } catch {}
      throw Error(task.entry + ' — ' + message)
    }
  }
}
function atomic(file, text) {
  const temp = join(dirname(file), '.veyra-' + randomUUID())
  try {
    write(temp, text, {
      flag: 'wx',
      mode: lstatSync(file, { throwIfNoEntry: false })?.mode ?? 0o644,
    })
    renameSync(temp, file)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}
export function applyUpgrade(plan, opts = {}, services = {}) {
  const { root, original, proposed, edits, files, checks } = plan
  if (!plan.changed) return
  if (edits.size && !opts.migrate)
    throw Error(
      'Reserved identifiers need review. Inspect the preview and rerun with --apply --migrate to rename them.',
    )
  if (
    plan.manager !== 'npm' ||
    ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json'].some(f =>
      existsSync(join(root, f)),
    )
  )
    throw Error(
      'This project has a different lock format. Use the preview with its existing package manager.',
    )
  if (object(original, 'package.json').workspaces)
    throw Error(
      'Run the preview for each workspace and update the shared lockfile at the workspace root.',
    )
  let dir = dirname(root)
  while (dir !== dirname(dir)) {
    const parent = join(dir, 'package.json')
    if (existsSync(parent) && object(ordinary(parent), 'package.json').workspaces)
      throw Error(
        'A parent workspace owns this lockfile. Use the preview with the workspace package manager.',
      )
    dir = dirname(dir)
  }
  const lock = join(root, 'package-lock.json'),
    manifest = join(root, 'package.json')
  const lockBefore = ordinary(lock, true)
  if (ordinary(manifest) !== original) throw Error('package.json changed. Refresh the preview.')
  for (const [file, s] of files)
    if (ordinary(join(root, file)) !== s) throw Error(file + ' changed. Refresh the preview.')
  const installer = services.install ?? npm
  const inspect = services.check ?? checkInstall
  const lockGuard = join(root, '.veyra-upgrade-lock')
  write(lockGuard, JSON.stringify({ target: plan.target }), { flag: 'wx', mode: 0o600 })
  const touched = []
  let started = false
  try {
    for (const [file, { after }] of edits) {
      atomic(join(root, file), after)
      touched.push(file)
    }
    atomic(manifest, proposed)
    started = true
    installer(root, !!opts.offline)
    inspect(root, plan, checks)
  } catch (error) {
    for (const file of touched) atomic(join(root, file), files.get(file))
    if (started) {
      const restore = () => {
        atomic(manifest, original)
        if (lockBefore !== null) atomic(lock, lockBefore)
        else if (existsSync(lock) && lstatSync(lock).isFile()) unlinkSync(lock)
      }
      restore()
      let recovered = true
      try {
        installer(root, !!opts.offline)
      } catch {
        recovered = false
      } finally {
        restore()
      }
      throw Error(
        error.message +
          ' Restored the original manifest, lockfile and sources.' +
          (recovered
            ? ''
            : ' The previous dependency tree could not be reinstalled. After correcting the error, run npm install --ignore-scripts' +
              (opts.offline ? ' --offline.' : '.')),
      )
    }
    throw error
  } finally {
    unlinkSync(lockGuard)
  }
}
export async function upgrade(args, print) {
  const config = { check: [] }
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (['--check', '--dir', '--kit', '--to'].includes(arg)) {
      const value = args[++i]
      if (!value || value.startsWith('--')) throw Error('Missing value for ' + arg)
      if (arg === '--check') config.check.push(value)
      else config[arg.slice(2)] = value
    } else if (['--apply', '--migrate', '--offline'].includes(arg)) config[arg.slice(2)] = true
    else throw Error('Unknown upgrade option ' + arg)
  }
  const plan = await planUpgrade(config)
  if (config.apply) applyUpgrade(plan, config)
  const report = {
    ok: true,
    action: !plan.changed ? 'current' : config.apply ? 'updated' : 'preview',
    target: plan.target,
    packages: plan.changes.map(({ name, current, next, section }) => ({
      name,
      current,
      next,
      section,
    })),
    edits: [...plan.edits].map(([file, v]) => ({ file, replacements: v.replacements })),
    checks: plan.checks.map(c => c.entry),
  }
  const title = { current: 'Already current', updated: 'Updated', preview: 'Preview' }
  const lines = [title[report.action] + ' · Veyra ' + plan.target]
  for (const p of report.packages)
    lines.push(p.name + '   ' + (p.current ?? '?') + ' to ' + p.next + '   ' + p.section)
  for (const change of report.edits)
    for (const r of change.replacements)
      lines.push(change.file + ' ' + r.line + ':' + r.column + '   ' + r.from + ' to ' + r.to)
  if (report.checks.length) lines.push('Source checks   ' + report.checks.join(', '))
  else lines.push('No entry files selected. Use --check path/to/main.vey for a source check.')
  if (report.action === 'preview')
    lines.push(
      'Review the plan. Run again with --apply' +
        (report.edits.length ? ' --migrate' : '') +
        ' to update.',
    )
  print(report, lines.join('\n'))
}
