import assert from 'node:assert/strict'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  rmSync,
  writeFileSync as write,
} from 'node:fs'
import { join, resolve } from 'node:path'
import {
  hash,
  integrity,
  save,
  scope,
  targets,
  verify,
  version,
  repository,
  checksumList,
} from './kit.mjs'
import { isolatedNpm } from './npm.mjs'

const args = process.argv.slice(2)
assert.equal(args.length, 2, 'Usage: node tools/native-npm/pack.mjs BUILD/out NEW_OUTPUT')
const [input, output] = args.map(dir => resolve(dir))
const kit = verify(input)
mkdirSync(output)
const scratch = mkdtempSync(join(output, '.work-'))
const npm = isolatedNpm(join(scratch, 'npm'))
const packages = []
const targetsById = {}

function description(target) {
  if (!target) return 'Install the native Veyra compiler for this computer.'
  const platform = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }[target.os]
  const arch = target.cpu === 'arm64' ? 'ARM64' : 'x86-64'
  return 'The native Veyra compiler for ' + platform + ' on ' + arch + '.'
}

function readme(name, target) {
  const install = target
    ? 'npm install -g --ignore-scripts ' + name + '@' + version
    : 'npm install -g ' + name + '@' + version
  const details = target
    ? 'This package has no dependencies or installation scripts. npm links the veyra command directly to the executable.'
    : 'For a script-free installation choose your platform below. These packages contain the native executable directly.\n\n' +
      targets
        .map(t => '- `npm install -g --ignore-scripts ' + t.name + '@' + version + '`')
        .join('\n')
  return [
    '# ' + name,
    description(target) + ' ' + details,
    'Verify the installed version with `veyra --version`. Expected output is `' + version + '`.',
    'Use one global package at a time. The @veyra-lang/veyra Labs package also provides the veyra command.',
    ...(target
      ? []
      : [
          'For automatic selection, allow npm to install optional dependencies and run the one-time setup script. It verifies the executable from the matching package and installs it before npm links the command. If setup is skipped, running the command explains how to switch to a direct installation.',
        ]),
    '```sh\n' + install + '\nveyra --version\n```',
    'To update, repeat the install command with the desired version. To roll back, install the earlier exact version. To remove this package, run `npm uninstall -g ' +
      name +
      '`. Uninstall it before switching between direct and automatic installs.',
    'Save this program as main.vey.',
    '```veyra\npub fn main() -> int = 42\n```',
    '```sh\nveyra check main.vey\nveyra build main.vey --strip -o main.wasm\n```',
    'Checking, inspection, and emitting WebAssembly or C need only the installed executable. Running native code also needs a C11 toolchain. On Linux and macOS use `veyra run main.vey` with cc available. On Windows use `veyra run main.vey --cc C:\\llvm\\bin\\clang.exe` with the full path to LLVM-MinGW. Both print 42.',
    ...(target ? ['SHA-256 of `' + target.binary + '` is `' + targetsById[target.id] + '`.'] : []),
    kit.rehearsal
      ? 'Private upgrade rehearsal at ' + kit.revision + '\n'
      : '[Source and build instructions](' +
        repository +
        '/tree/' +
        kit.revision +
        '/compiler) · [License](' +
        repository +
        '/blob/' +
        kit.revision +
        '/LICENSE)\n',
  ].join('\n\n')
}

async function pack(target) {
  const name = target?.name ?? scope
  const folder = join(scratch, target?.id ?? 'selector')
  mkdirSync(folder)
  const notices = target?.notices ?? Object.keys(kit.licenses)
  const files = ['README.md', ...notices]
  for (const file of notices) copyFileSync(join(input, 'notices', file), join(folder, file))
  const pkg = {
    name,
    version,
    description: description(target),
    license: 'SEE LICENSE IN LICENSE',
    homepage: 'https://veyra-lang.github.io/veyra/',
    repository: { type: 'git', url: 'git+' + repository + '.git' },
    bugs: { url: repository + '/issues' },
    ...(kit.rehearsal ? { private: true } : { publishConfig: { access: 'public' } }),
    veyra: { revision: kit.revision, compilerSHA256: kit.wasm },
    files,
  }
  if (target) {
    const file = 'bin/' + target.binary
    mkdirSync(join(folder, 'bin'))
    const binary = join(folder, file)
    copyFileSync(join(input, target.id, target.binary), binary)
    chmodSync(binary, 0o755)
    targetsById[target.id] = hash(read(binary))
    assert.equal(
      targetsById[target.id],
      kit.files.find(f => f.path === target.id + '/' + target.binary).sha256,
    )
    files.push(file)
    Object.assign(pkg, { os: [target.os], cpu: [target.cpu], bin: { veyra: file } })
  } else {
    files.push('targets.json', 'select.cjs', 'veyra.exe')
    const diagnostic = read(new URL('./skipped.cjs', import.meta.url))
    write(join(folder, 'veyra.exe'), diagnostic, { mode: 0o755 })
    targetsById.skipped = hash(diagnostic)
    copyFileSync(new URL('./select.cjs', import.meta.url), join(folder, 'select.cjs'))
    save(join(folder, 'targets.json'), targetsById)
    Object.assign(pkg, {
      engines: { node: '>=22.18' },
      os: [...new Set(targets.map(t => t.os))],
      cpu: [...new Set(targets.map(t => t.cpu))],
      bin: { veyra: 'veyra.exe' },
      optionalDependencies: Object.fromEntries(targets.map(t => [t.name, version])),
      scripts: { preinstall: 'node select.cjs' },
    })
  }
  save(join(folder, 'package.json'), pkg)
  write(join(folder, 'README.md'), readme(name, target))
  const [packed] = JSON.parse(
    await npm(
      folder,
      'pack',
      '--offline',
      '--ignore-scripts',
      '--json',
      '--pack-destination',
      output,
    ),
  )
  const names = packed.files.map(f => f.path).sort()
  assert.deepEqual(names, ['package.json', ...files].sort())
  assert.equal(packed.name, name)
  assert.equal(packed.version, version)
  const archive = packed.filename
  const bytes = read(join(output, archive))
  assert.equal(packed.integrity, integrity(bytes))
  packages.push({
    name,
    version,
    archive,
    bytes: bytes.length,
    sha256: hash(bytes),
    integrity: packed.integrity,
    ...(target ? { os: target.os, cpu: target.cpu, executableSHA256: targetsById[target.id] } : {}),
    files: names,
  })
  console.log(archive, bytes.length, 'bytes')
}

try {
  for (const t of targets) await pack(t)
  await pack()
  save(join(output, 'manifest.json'), {
    format: 'veyra.native-packages.2',
    version,
    binaryIndex: hash(read(join(input, 'manifest.json'))),
    ...(kit.rehearsal ? { rehearsal: true } : {}),
    revision: kit.revision,
    wasm: kit.sources['build/veyra.wasm'],
    packages,
  })
  write(join(output, 'SHA256SUMS'), checksumList(packages, 'archive'))
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
