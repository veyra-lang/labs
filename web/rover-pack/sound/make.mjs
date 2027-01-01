#!/usr/bin/env node
// Compile motors.vey and write files/motors.wasm, files/motors.js and files/things.js.
//
//   node web/rover-pack/sound/make.mjs --veyra=<path of the Veyra compiler>
//
// motors.js is the code that runs on the audio thread of the browser: worklet.js
// with the addresses and constants of the program in front. things.js
// is things.mjs for a worker. The files are in the repository, so only a change to
// motors.vey, worklet.js or things.mjs needs this.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'

const here = path.dirname(fileURLToPath(import.meta.url))
const files = path.join(here, '../files')
const veyra =
  process.argv.find(a => a.startsWith('--veyra='))?.slice(8) ?? process.env.VEYRA ?? 'veyra'
const source = path.join(here, 'motors.vey')

/** The constants that the host needs, read from the source. */
export function constants(text) {
  const at = {}
  for (const [, name, value] of text.matchAll(
    /^const (V|CYL|MODES|SPEC|AIM|QUANTUM|[PA]_\w+) = (\d+)/gm,
  ))
    at[name] = +value
  return at
}

const text = fs.readFileSync(source, 'utf8')
const wasm = path.join(files, 'motors.wasm')
execFileSync(veyra, ['build', source, '--scalar', '--strip', '-o', wasm], { stdio: 'inherit' })
fs.chmodSync(wasm, 0o644)
const sheet = JSON.parse(execFileSync(veyra, ['inspect', source], { maxBuffer: 1 << 26 }))
const offset = name => sheet.arrays.find(a => a.name === name).offset
const at = constants(text)
const map = {
  spec: offset('spec'),
  aim: offset('aim'),
  out: offset('out'),
  contact: offset('contact'),
}
const write = async (file, code) =>
  fs.writeFileSync(file, await format(code, { ...(await resolveConfig(file)), filepath: file }))
await write(
  path.join(here, 'layout.mjs'),
  `// Written by make.mjs from motors.vey. Do not edit.
export const AT = ${JSON.stringify(at)}
export const MAP = ${JSON.stringify(map)}
export const SOURCE = '${createHash('sha256').update(text).digest('hex')}'
`,
)
await write(
  path.join(files, 'motors.js'),
  `// Written by sound/make.mjs from sound/worklet.js. Do not edit.
const AT = ${JSON.stringify(at)}
const MAP = ${JSON.stringify(map)}
${fs.readFileSync(path.join(here, 'exhaust.mjs'), 'utf8').replace('export class Exhaust', 'class Exhaust')}
${fs.readFileSync(path.join(here, 'worklet.js'), 'utf8')}`,
)
await write(
  path.join(files, 'things.js'),
  `// Written by sound/make.mjs from sound/things.mjs. Do not edit.
${fs.readFileSync(path.join(here, 'things.mjs'), 'utf8')}
// As a worker it makes everything once, sends it and is done.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  for (const [name, version] of ORDER) {
    const { data, rate } = thing(name, version)
    postMessage({ name, version, data, rate }, [data.buffer])
  }
  postMessage(null)
}
`,
)
console.log(`motors.wasm ${fs.statSync(wasm).size} bytes, memory ${sheet.memory >> 10} KB`)
