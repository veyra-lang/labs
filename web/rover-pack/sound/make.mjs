#!/usr/bin/env node
// Compile motors.vey and write files/motors.wasm and files/motors.js.
//
//   node web/rover-pack/sound/make.mjs --veyra=<path of the Veyra compiler>
//
// motors.js is the code that runs on the audio thread of the browser: worklet.js
// with the addresses and constants of the program in front. Both files are in
// the repository, so only a change to motors.vey or worklet.js needs this.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const files = path.join(here, '../files')
const veyra =
  process.argv.find(a => a.startsWith('--veyra='))?.slice(8) ?? process.env.VEYRA ?? 'veyra'
const source = path.join(here, 'motors.vey')

/** The constants that the host needs, read from the source. */
export function constants(text) {
  const at = {}
  for (const [, name, value] of text.matchAll(/^const (V|CYL|MODES|SPEC|AIM|QUANTUM|[PA]_\w+) = (\d+)/gm))
    at[name] = +value
  return at
}

const text = fs.readFileSync(source, 'utf8')
const wasm = path.join(files, 'motors.wasm')
execFileSync(veyra, ['build', source, '--scalar', '-o', wasm], { stdio: 'inherit' })
fs.chmodSync(wasm, 0o644)
const sheet = JSON.parse(execFileSync(veyra, ['inspect', source], { maxBuffer: 1 << 26 }))
const offset = name => sheet.arrays.find(a => a.name === name).offset
const at = constants(text)
const map = { spec: offset('spec'), aim: offset('aim'), out: offset('out') }
fs.writeFileSync(
  path.join(here, 'layout.mjs'),
  `// Written by make.mjs from motors.vey. Do not edit.\nexport const AT = ${JSON.stringify(at)}\nexport const MAP = ${JSON.stringify(map)}\nexport const SOURCE = '${createHash('sha256').update(text).digest('hex')}'\n`,
)
const code = fs.readFileSync(path.join(here, 'worklet.js'), 'utf8')
fs.writeFileSync(
  path.join(files, 'motors.js'),
  `// Written by sound/make.mjs from sound/worklet.js. Do not edit.\nconst AT = ${JSON.stringify(at)}\nconst MAP = ${JSON.stringify(map)}\n${code}`,
)
console.log(`motors.wasm ${fs.statSync(wasm).size} bytes, memory ${sheet.memory >> 10} KB`)
