// This gate uses a configured Android SDK and a pre-populated Gradle cache.
// Optional launch uses only an explicitly named emulator. No physical device or store.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { cpSync, mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { examples } from './ports-fixtures.mjs'

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    out: { type: 'string' },
    gradle: { type: 'string' },
    apksigner: { type: 'string' },
    packages: { type: 'string' },
    'apksig-jar': { type: 'string' },
    java: { type: 'string' },
    emulator: { type: 'string' },
  },
})
assert.ok(values.root && values.out, 'Use --root PORTS_TEST_OUTPUT --out NEW_REPORT_DIRECTORY')
const source = resolve(values.root)
const dest = resolve(values.out)
const serial = values.emulator
if (serial !== undefined)
  assert.match(serial, /^emulator-\d+$/, 'Choose a dedicated emulator from adb devices.')
mkdirSync(dest)
const device = (...argv) =>
  execFileSync('adb', ['-s', serial, ...argv], {
    timeout: 60000,
    maxBuffer: 16 << 20,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
function nativeBinary(bytes, cpu) {
  const b = Buffer.from(bytes)
  assert.equal(b.toString('hex', 0, 6), '7f454c460201')
  assert.equal(b.readUInt16LE(16), 3)
  assert.equal(b.readUInt16LE(18), cpu === 'arm64-v8a' ? 183 : 62)
  assert.ok(b.includes('JNI_OnLoad\0'))
  const start = Number(b.readBigUInt64LE(32))
  const count = b.readUInt16LE(56)
  const stride = b.readUInt16LE(54)
  assert.ok(stride >= 56 && start >= 64 && start + stride * count <= b.length)
  let loads = 0
  for (let i = 0; i < count; i++) {
    const offset = start + i * stride
    if (b.readUInt32LE(offset) !== 1) continue
    const alignment = b.readBigUInt64LE(offset + 48)
    assert.ok(
      alignment >= 16384n && (alignment & (alignment - 1n)) === 0n,
      'Each ELF load needs 16 KiB alignment',
    )
    assert.equal(
      b.readBigUInt64LE(offset + 8) % alignment,
      b.readBigUInt64LE(offset + 16) % alignment,
    )
    loads++
  }
  assert.ok(loads >= 2)
  return {
    cpu,
    bytes: b.length,
    loadSegments: loads,
    sha256: createHash('sha256').update(b).digest('hex'),
  }
}

const verifyJava = `import com.android.apksig.ApkVerifier;
import java.io.File;
public class Verify {
    public static void main(String[] args) throws Exception {
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(args[0]))
            .setMinCheckedPlatformVersion(26).build().verify();
        if (!result.isVerified() || !result.isVerifiedUsingV2Scheme() || !result.isVerifiedUsingV3Scheme())
            throw new IllegalStateException("Expected valid v2 and v3 signatures: " + result.getErrors());
    }
}
`

async function verifyLaunch(apk, base, dir, native, expected) {
  const { applicationId: id } = JSON.parse(read(join(base, 'manifest.json')))
  assert.match(id, /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/)
  assert.equal(device('get-state').toString().trim(), 'device')
  assert.equal(
    device('shell', 'getprop', 'ro.kernel.qemu').toString().trim(),
    '1',
    'Only an emulator is supported',
  )
  const installed = device('shell', 'pm', 'list', 'packages', id).toString().trim().split(/\s+/)
  assert.ok(
    !installed.includes('package:' + id),
    'Choose a clean emulator. Existing apps are not replaced.',
  )
  assert.ok(device('install', apk).toString().includes('Success'))
  try {
    const launch = device(
      'shell',
      'am',
      'start',
      '-W',
      '-n',
      id + '/veyra.player.GameActivity',
      '--ez',
      native ? 'veyra.verify' : 'verifyGame',
      'true',
    ).toString()
    assert.match(launch, /Status:\s+ok/)
    let status
    for (let i = 0; i < 60; i++) {
      const response = spawnSync(
        'adb',
        [
          '-s',
          serial,
          'exec-out',
          'run-as',
          id,
          'cat',
          native ? 'files/verify.json' : 'files/startup.json',
        ],
        { timeout: 8000, encoding: 'utf8' },
      )
      if (response.status === 0 && response.stdout?.trim().startsWith('{')) {
        try {
          status = JSON.parse(response.stdout)
          break
        } catch {}
      }
      await delay(250)
    }
    if (native) {
      assert.equal(status?.match, true)
      assert.equal(status.tick, expected.tick)
      assert.equal(status.result, expected.result)
      assert.equal(status.frame, expected.finish)
    } else {
      assert.ok(
        status?.wasm && status.width > 0 && status.height > 0,
        'Game surface unavailable in Android WebView',
      )
      assert.equal(status.error, '')
      assert.equal(status.touch, JSON.parse(read(join(base, 'input.json'))).touch.length)
    }
    const image = device('exec-out', 'screencap', '-p')
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    write(join(dir, 'screen.png'), image)
    return status
  } finally {
    device('uninstall', id)
  }
}
const records = []
for (const id of examples) {
  const dir = join(dest, id)
  cpSync(join(source, id, 'android'), dir, { recursive: true })
  const shell = process.platform === 'win32'
  const gradle = values.gradle ?? (shell ? 'gradle.bat' : 'gradle')
  const signer = values.apksigner ?? (shell ? 'apksigner.bat' : 'apksigner')
  const run = (cmd, args) =>
    execFileSync(cmd, args, {
      cwd: dir,
      timeout: 300000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 2 << 20,
      shell,
    })
  if (!values.packages) run(gradle, ['--offline', '--no-daemon', ':app:assembleDebug'])
  const apk = values.packages
    ? resolve(values.packages, id, 'debug.apk')
    : join(dir, 'app/build/outputs/apk/debug/app-debug.apk')
  if (values['apksig-jar']) {
    write(join(dir, 'Verify.java'), verifyJava)
    run(values.java ?? 'java', ['-cp', resolve(values['apksig-jar']), 'Verify.java', apk])
  } else run(signer, ['verify', apk])
  const manifest = JSON.parse(read(join(source, id, 'manifest.json')))
  const native = manifest.mobileRuntime === 'native'
  const libraries = []
  const match = native
    ? JSON.parse(read(join(source, 'abi-results.json'))).find(a => a.name === id)
    : null
  const data = read(apk)
  const files = unzipSync(data, {
    filter: f =>
      ['classes.dex', 'assets/game.html', 'assets/art.bin', 'assets/profile.json'].includes(
        f.name,
      ) || /^lib\/[^/]+\/libveyra_game\.so$/.test(f.name),
  })
  assert.ok(files['classes.dex'].length > 100)
  if (native) {
    assert.equal(match.projectSHA256, manifest.projectSHA256)
    assert.equal(files['assets/game.html'], undefined)
    assert.ok(Buffer.from(files['classes.dex']).includes('Lveyra/player/NativeGame;'))
    for (const a of ['profile.json', 'art.bin'])
      assert.ok(read(join(dir, 'app/src/main/assets', a)).equals(files['assets/' + a]))
    for (const cpu of ['arm64-v8a', 'x86_64'])
      libraries.push(nativeBinary(files['lib/' + cpu + '/libveyra_game.so'], cpu))
  } else {
    assert.ok(
      read(join(source, id, 'android/app/src/main/assets/game.html')).equals(
        files['assets/game.html'],
      ),
    )
  }
  const startup = serial ? await verifyLaunch(apk, join(source, id), dir, native, match) : null
  records.push({
    id,
    startup,
    builder: values.packages ? 'provided-debug-apk' : 'offline-gradle',
    signatures: values['apksig-jar'] ? 'apksig-v2-v3' : 'apksigner',
    libraries,
    sha256: createHash('sha256').update(data).digest('hex'),
    bytes: data.length,
  })
  console.log(id, 'debug package verified')
}
write(join(dest, 'android.json'), JSON.stringify(records, null, 2) + '\n')
