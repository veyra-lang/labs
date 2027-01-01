// Optional Node host. The Veyra module already produced the complete
// translation unit, ABI and header. This layer only handles tools and files.
import { execFileSync } from 'node:child_process'
import { dirname, resolve, join } from 'node:path'
import {
  linkSync,
  lstatSync,
  mkdtempSync,
  openSync,
  closeSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'

const zig = path => /(?:^|[\\/])zig(?:\.exe)?$/i.test(path)
const same = (a, b) => !!a && !!b && a.dev === b.dev && a.ino === b.ino
function destination(path, inputs) {
  const stat = lstatSync(path, { throwIfNoEntry: false, bigint: true })
  if (stat && !stat.isFile()) throw Error('Use a regular output file for ' + path)
  if (stat)
    for (const source of inputs) {
      if (source !== '-' && same(stat, statSync(source, { throwIfNoEntry: false, bigint: true })))
        throw Error('Output would replace an input.')
    }
  return stat
}

function prepared(path, archive = false) {
  const current = lstatSync(path, { throwIfNoEntry: false, bigint: true })
  if (!current?.isFile() || current.nlink !== 1n || !current.size)
    throw Error('The native toolchain did not produce a regular output file.')
  if (archive) {
    const fd = openSync(path, 'r')
    try {
      const magic = Buffer.alloc(8)
      if (readSync(fd, magic, 0, 8, 0) !== 8 || magic.toString('ascii') !== '!<arch>\n')
        throw Error('Expected a static archive from the archiver.')
    } finally {
      closeSync(fd)
    }
  }
  return current
}

function unchanged(path, original, inputs) {
  const current = destination(path, inputs)
  if (original === undefined && current === undefined) return
  if (
    !same(original, current) ||
    original.size !== current.size ||
    original.mtimeNs !== current.mtimeNs
  )
    throw Error('The output changed during the native build. Choose another file.')
}

export function linkNative(artifact, path, settings = {}) {
  const {
    library = false,
    emitC = false,
    simd = true,
    threads = 1,
    cc = process.env.CC || 'cc',
    archiver = process.env.AR || (zig(cc) ? cc : 'ar'),
    sources = [],
  } = settings
  if (settings.cpu !== undefined && (settings.cpu !== 'native' || emitC))
    throw TypeError('Expected cpu: "native" for a native executable or library.')
  const out = resolve(path)
  const suffix = emitC ? '.c' : '.a'
  const header = library ? (out.endsWith(suffix) ? out.slice(0, -2) : out) + '.h' : null
  const original = destination(out, sources)
  const oldHeader = library ? destination(header, sources) : undefined
  if (same(original, oldHeader)) throw Error('Choose separate files for the archive and header.')
  const dir = mkdtempSync(join(dirname(out), '.veyra-'))
  const unit = join(dir, 'unit.c'),
    object = join(dir, 'unit.o')
  const staged = emitC
    ? unit
    : join(dir, library ? 'unit.a' : process.platform === 'win32' ? 'program.exe' : 'program')
  const declaration = join(dir, 'unit.h'),
    backup = join(dir, 'previous.h')
  let keep = false
  try {
    writeFileSync(unit, artifact.code, { flag: 'wx' })
    if (library) writeFileSync(declaration, artifact.header, { flag: 'wx' })
    if (!emitC) {
      const command = zig(cc) ? ['cc'] : []
      const flags = [
        settings.optimize === 'size' ? '-Os' : '-O3',
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
      ]
      if (settings.cpu === 'native')
        flags.push(['arm', 'arm64'].includes(process.arch) ? '-mcpu=native' : '-march=native')
      if (!simd) {
        const clang = execFileSync(cc, [...command, '--version'], { encoding: 'utf8' })
          .toLowerCase()
          .includes('clang')
        flags.push(...(clang ? ['-fno-vectorize', '-fno-slp-vectorize'] : ['-fno-tree-vectorize']))
      }
      if (!library && threads > 1 && process.platform !== 'win32') flags.push('-pthread')
      if (!library && process.platform === 'win32') flags.push('-static')
      const args = library ? ['-c', unit, '-o', object] : [unit, '-o', staged, '-lm']
      const opts = { stdio: ['ignore', 'ignore', 'pipe'] }
      execFileSync(cc, [...command, ...flags, ...args], opts)
      if (library) {
        prepared(object)
        execFileSync(archiver, [...(zig(archiver) ? ['ar'] : []), 'rcs', staged, object], opts)
      }
    }
    const result = prepared(staged, library && !emitC)
    unchanged(out, original, sources)
    let installed
    if (library) {
      unchanged(header, oldHeader, sources)
      installed = prepared(declaration)
      if (oldHeader) linkSync(header, backup)
      renameSync(declaration, header)
    }
    try {
      renameSync(staged, out)
    } catch (error) {
      if (library) {
        try {
          if (!same(installed, destination(header, sources)))
            throw Error('Header changed concurrently.')
          if (oldHeader) renameSync(backup, header)
          else unlinkSync(header)
        } catch (rollback) {
          keep = !!oldHeader
          const detail = keep ? ' The previous header remains in ' + backup + '.' : ''
          throw new AggregateError(
            [error, rollback],
            'Could not restore the previous interface.' + detail,
          )
        }
      }
      throw error
    }
    return { path: out, bytes: Number(result.size) }
  } finally {
    if (!keep) rmSync(dir, { recursive: true, force: true })
  }
}
