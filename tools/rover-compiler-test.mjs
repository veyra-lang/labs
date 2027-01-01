// Compare an installed Labs or native compiler with both shipped game modules.
// Example: node tools/rover-compiler-test.mjs --veyra=/path/to/veyra
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const compiler =
  process.argv.find(arg => arg.startsWith('--veyra='))?.slice(8) || process.env.VEYRA || 'veyra'
const pack = fileURLToPath(new URL('../web/rover-pack/', import.meta.url))
const staging = mkdtempSync(join(tmpdir(), 'rover-compiler-'))
try {
  const read = name => readFileSync(join(staging, name + '.wasm'))
  const check = name => {
    const bytes = read(name)
    const section = WebAssembly.Module.customSections(new WebAssembly.Module(bytes), 'veyra')
    assert.equal(section.length, name === 'rover' ? 1 : 0, name + ' metadata')
    assert.ok(
      bytes.equals(readFileSync(join(pack, 'files', name + '.wasm'))),
      name + ' differs from the shipped module',
    )
    console.log(name, bytes.length, 'bytes matched')
  }
  console.log('Checking Veyra', execFileSync(compiler, ['--version'], { encoding: 'utf8' }).trim())
  execFileSync(
    process.execPath,
    [join(pack, 'sim/build.mjs'), '--veyra=' + compiler, '--out=' + join(staging, 'rover.wasm')],
    { stdio: 'inherit' },
  )
  check('rover')
  execFileSync(
    compiler,
    [
      'build',
      join(pack, 'sound/motors.vey'),
      '--scalar',
      '--strip',
      '-o',
      join(staging, 'motors.wasm'),
    ],
    { stdio: 'inherit' },
  )
  check('motors')
} finally {
  rmSync(staging, { recursive: true, force: true })
}
