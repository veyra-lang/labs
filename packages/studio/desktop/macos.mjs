// Shared by the editor builder, native game builder and offline ports command.
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const macMajor = 13
export const macMinimum = macMajor + '.0'

export function macOptions({ universal = false, signLocal = false } = {}) {
  if (typeof universal !== 'boolean') throw TypeError('Use a boolean for universal.')
  if (typeof signLocal !== 'boolean') throw TypeError('Use a boolean for signLocal.')
  return { universal, signLocal: universal || signLocal }
}

export function macFlags(universal) {
  return universal
    ? ['-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=' + macMinimum]
    : []
}

// Read only the architecture and deployment records. This also runs during
// an inventory check on Linux or Windows, where codesign is unavailable.
// The Apple linker emits a big-endian universal header and two little-endian
// 64-bit Mach-O executables for these targets.
export function checkUniversal(bytes) {
  const fail = () => {
    throw Error('Expected a universal macOS 13 app with arm64 and x86_64 executable slices.')
  }
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 48 ||
    bytes.readUInt32BE(0) !== 0xcafebabe ||
    bytes.readUInt32BE(4) !== 2
  )
    fail()
  const missing = new Set([0x0100000c, 0x01000007])
  const ranges = []
  for (const pos of [8, 28]) {
    const cpu = bytes.readUInt32BE(pos)
    const start = bytes.readUInt32BE(pos + 8)
    const size = bytes.readUInt32BE(pos + 12)
    const alignment = bytes.readUInt32BE(pos + 16)
    const end = start + size
    if (
      !missing.delete(cpu) ||
      start < 48 ||
      size < 32 ||
      end > bytes.length ||
      alignment > 30 ||
      start % 2 ** alignment ||
      ranges.some(([left, right]) => start < right && end > left)
    )
      fail()
    ranges.push([start, end])
    if (
      bytes.readUInt32LE(start) !== 0xfeedfacf ||
      bytes.readUInt32LE(start + 4) !== cpu ||
      bytes.readUInt32LE(start + 12) !== 2
    )
      fail()
    const commands = bytes.readUInt32LE(start + 16)
    let at = start + 32
    const limit = at + bytes.readUInt32LE(start + 20)
    if (limit > end || commands > (limit - at) / 8) fail()
    let deployment = false
    for (let i = 0; i < commands; i++) {
      if (at + 8 > limit) fail()
      const type = bytes.readUInt32LE(at)
      const length = bytes.readUInt32LE(at + 4)
      if (length < 8 || length % 8 || at + length > limit) fail()
      if (type === 0x32) {
        // LC_BUILD_VERSION, PLATFORM_MACOS and version 13.0.0.
        if (
          deployment ||
          length < 24 ||
          bytes.readUInt32LE(at + 8) !== 1 ||
          bytes.readUInt32LE(at + 12) !== macMajor << 16
        )
          fail()
        deployment = true
      }
      at += length
    }
    if (at !== limit || !deployment) fail()
  }
}

function apple(tool, args) {
  try {
    execFileSync('/usr/bin/' + tool, args, {
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    const detail = [error.stderr, error.stdout, error.message]
      .map(value => value?.toString().trim())
      .find(Boolean)
    throw Error(
      'Local macOS bundle check failed with ' +
        tool +
        '. ' +
        (detail || 'No diagnostic.').slice(-1600),
    )
  }
}

export function checkMacBundle(bundle, executable, universal) {
  const contents = join(bundle, 'Contents')
  const seal = lstatSync(join(contents, '_CodeSignature/CodeResources'), { throwIfNoEntry: false })
  if (!seal?.isFile() || !seal.size) throw Error('The Mac app is missing its resource signature.')
  if (universal) checkUniversal(readFileSync(join(contents, 'MacOS', executable)))
  if (process.platform !== 'darwin') return 'requires-macos'
  apple('codesign', ['--verify', '--strict', '--all-architectures', bundle])
  return 'verified'
}

export function sealMacBundle(bundle, executable, universal) {
  if (process.platform !== 'darwin') throw Error('Local app signing requires macOS.')
  apple('plutil', ['-lint', join(bundle, 'Contents/Info.plist')])
  // Always sign the finished bundle, including the final Info.plist and
  // game resources. A dash selects local ad hoc signing with no account.
  apple('codesign', ['--force', '--sign', '-', '--timestamp=none', bundle])
  checkMacBundle(bundle, executable, universal)
}
